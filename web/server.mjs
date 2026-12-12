// HTTP server for the agrocamping.net MVP.
// Serves static files from web/, exposes the shared contract at /lib/core.mjs and a small
// JSON API: places, tenant registry, session login/logout, per-campground arrivals CRUD,
// onboarding submissions (/api/profiles), tenant settings (PATCH), public bookings
// (POST /api/tenant/:slug/bookings), the guest-free month calendar, admin stats (/api/stats),
// single-place lookup (/api/place/:osm_id) and the OSM tile proxy
// (/tiles/<z>/<x>/<y>.png, wave 2026-12-11).
// Zero npm dependencies — node stdlib only. Schemas/validation/slugs come from
// tools/lib/core.mjs (imported, never duplicated). Importing this module has no side effects;
// it starts listening only when `port` is passed to createServer().

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { validatePlaces, validateTenant, safeEqual, tenantSkeleton } from "../tools/lib/core.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// --- contract constants -------------------------------------------------------

export const SESSION_COOKIE = "sid";
export const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 h per contract
const MAX_BODY_BYTES = 64 * 1024; // hard cap for any request body
const LOGIN_WINDOW_MS = 10 * 60 * 1000; // rate-limit window: 10 minutes
const LOGIN_MAX_FAILS = 5; // more than 5 failures per slug inside the window -> 429
const SCRYPT_OPTS = { cost: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }; // N=2^14, r=8, p=1
const SCRYPT_KEYLEN = 64;
const DUMMY_SALT = crypto.randomBytes(16); // burned on unknown slugs so timing stays flat
const DEFAULT_HOST = "127.0.0.1"; // loopback by default; HOST env / options.host can override

// --- OSM tile proxy (wave 2026-12-11) ------------------------------------------
// The owner's browser gets OSM "403 Access blocked — tile usage policy" because it sends no
// identifiable User-Agent; tiles therefore go through this server with the UA/Referer below
// (OSM policy requires an identifiable client) and a disk cache under <dataDir>/cache/tiles.
const TILE_UPSTREAM_DEFAULT = "https://tile.openstreetmap.org";
const TILE_USER_AGENT = "agrocamping-net-demo/1.0 (kontakt@agrocamping.net)";
const TILE_REFERER = "http://127.0.0.1:8787/";
const TILE_TIMEOUT_MS = 10_000;
const TILE_MAX_ZOOM = 18; // slippy-map zoom bounds we serve
const TILE_CACHE_CONTROL = "public, max-age=604800"; // 7 days, sent with every served tile

// --- onboarding submissions & tenant settings (wave 2026-12-11) ------------------
const SUBMISSION_WINDOW_MS = 60 * 60 * 1000; // rate-limit window for POST /api/profiles: 1 h
const SUBMISSION_MAX_PER_IP = 10; // simple per-IP counter map; in-memory like the login limiter
const PROFILE_NAME_MAX = 200;
const PROFILE_EMAIL_MAX = 254;
const CALENDAR_MAX_DAYS = 28; // brief contract: calendar is a flat bool[] of at most 28 entries
const NIGHT_PRICE_MAX = 100000;

// --- public bookings & month calendar (wave 2026-12-11, fleet slice 1) ------------------
const BOOKING_WINDOW_MS = 60 * 60 * 1000; // rate-limit window for POST .../bookings: 1 h
const BOOKING_MAX_PER_IP = 20;            // past 20 bookings/hour/IP -> 429
const BOOKING_NAME_MAX = 120;             // guest name lands in arrival.guest_name
const BOOKING_EMAIL_MAX = 254;
const BOOKING_UNIT_MAX = 40;
const BOOKING_NOTE_MAX = 200;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const MS_PER_DAY = 86_400_000;

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
  "X-Frame-Options": "SAMEORIGIN",
};

// Single strict CSP for every response (contract D2, 2026-12-11): no inline styles anywhere —
// pages must load external CSS. The only external allowance: Leaflet script+style from unpkg
// (/mapa.html). OSM raster tiles are proxied same-origin via /tiles (wave 2026-12-11), so
// img-src stays 'self'. One policy, no per-path exceptions.
const CSP =
  "default-src 'self'; " +
  "script-src 'self' https://unpkg.com; " +
  "style-src 'self' https://unpkg.com; " +
  "img-src 'self'; " +
  "connect-src 'self'; " +
  "frame-ancestors 'self'; " +
  "base-uri 'self'";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
  ".ico": "image/x-icon",
};

// Sentinel returned by body readers when the response was already sent/rejected.
const NOTHING = Symbol("no-body");

// Sentinel returned by ensureTenantState when the state file exists but is corrupt: callers
// answer 503 (fail-closed, contract D1) — the state is never silently rebuilt from the registry.
const CORRUPT_STATE = Symbol("corrupt-state");

// --- password hashing (shared with tools/bootstrap-secrets.mjs) ----------------

// scrypt N=16384, r=8, p=1. salt/hash are stored as hex strings in secrets.json.
// `salt` may be omitted (fresh random), a Buffer or a hex string.
export function hashPassword(password, salt) {
  const saltBuf =
    salt === undefined || salt === null
      ? crypto.randomBytes(16)
      : Buffer.isBuffer(salt)
        ? salt
        : Buffer.from(String(salt), "hex");
  if (saltBuf.length === 0) throw new Error("hashPassword: empty salt");
  const hash = crypto.scryptSync(String(password), saltBuf, SCRYPT_KEYLEN, SCRYPT_OPTS).toString("hex");
  return { salt: saltBuf.toString("hex"), hash };
}

// Constant-time-ish comparison via safeEqual from core.mjs; fails closed on bad records.
export function verifyPassword(password, record) {
  if (!record || typeof record.salt !== "string" || typeof record.hash !== "string") return false;
  const saltBuf = Buffer.from(record.salt, "hex");
  if (saltBuf.length === 0) return false;
  try {
    const derived = crypto.scryptSync(String(password), saltBuf, SCRYPT_KEYLEN, SCRYPT_OPTS).toString("hex");
    return safeEqual(derived, record.hash);
  } catch {
    return false;
  }
}

function burnTime(password) {
  try {
    crypto.scryptSync(String(password), DUMMY_SALT, SCRYPT_KEYLEN, SCRYPT_OPTS);
  } catch {
    /* dummy work must never break the request */
  }
}

// --- registry helpers (tolerant reader, reused by bootstrap-secrets.mjs) --------

// Accepts [{slug,name,...}] or {slug:{name,...}}; yields records with validated slug first.
export function normalizeRegistry(raw) {
  const out = [];
  const seen = new Set();
  const push = (slug, rec) => {
    if (typeof slug !== "string" || !/^[a-z0-9-]+$/.test(slug) || seen.has(slug)) return;
    seen.add(slug);
    const name = rec && typeof rec.name === "string" && rec.name.trim() ? rec.name : slug;
    out.push({ ...(rec && typeof rec === "object" ? rec : {}), slug, name });
  };
  if (Array.isArray(raw)) {
    for (const rec of raw) if (rec && typeof rec === "object") push(rec.slug, rec);
  } else if (raw && typeof raw === "object") {
    for (const [key, value] of Object.entries(raw)) push(key, value);
  }
  return out;
}

export function loadRegistry(dataDir) {
  const file = path.join(dataDir, "tenants", "registry.json");
  if (!fs.existsSync(file)) return [];
  try {
    return normalizeRegistry(JSON.parse(fs.readFileSync(file, "utf8")));
  } catch (err) {
    console.error(`[tenants] registry.json unreadable: ${err.message}`);
    return [];
  }
}

// places.json may be a bare array or {places:[...]}; invalid entries are filtered, never fatal.
// Returns null when the dataset file does not exist. Throws on malformed content.
function loadPlaces(dataDir) {
  const file = path.join(dataDir, "places.json");
  if (!fs.existsSync(file)) return null;
  const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
  const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.places) ? parsed.places : null;
  if (!list) throw new Error("places.json must be an array or {places:[...]}");
  return validatePlaces(list);
}

function parseCookies(header) {
  const cookies = {};
  for (const part of String(header ?? "").split(";")) {
    const eq = part.indexOf("=");
    if (eq > 0) cookies[part.slice(0, eq).trim()] = part.slice(eq + 1).trim();
  }
  return cookies;
}

// --- server ---------------------------------------------------------------------

/**
 * Build the MVP server. Options:
 *   dataDir — directory holding places.json and tenants/ (default <repo>/data)
 *   webDir  — static root served at / (default <repo>/web)
 *   toolsDir— where lib/core.mjs lives (default <repo>/tools)
 *   tileUpstream — base URL of the OSM tile proxy (default https://tile.openstreetmap.org);
 *                  tests may point it at a local stub to stay off the real network
 *   port    — when given (number, 0 allowed) the server listens immediately;
 *             otherwise the caller gets an unbound http.Server and calls listen() itself
 *   host    — bind address when listening (default 127.0.0.1)
 */
export function createServer(options = {}) {
  const dataDir = path.resolve(options.dataDir ?? path.join(REPO_ROOT, "data"));
  const webDir = path.resolve(options.webDir ?? path.join(REPO_ROOT, "web"));
  const toolsDir = path.resolve(options.toolsDir ?? path.join(REPO_ROOT, "tools"));

  /** token(hex) -> {slug, expiresAt}; memory-only, gone on restart (fine for the MVP). */
  const sessions = new Map();
  /** slug -> [failure timestamps]; pruned to the rolling window on every login attempt. */
  const loginFails = new Map();
  /** "<z>/<x>/<y>" -> in-flight upstream fetch promise; dedupes concurrent cache misses. */
  const tileInflight = new Map();
  /** ip -> [timestamps]; hourly limiter for POST /api/profiles (in-memory, like logins). */
  const profileSubmits = new Map();
  /** ip -> [timestamps]; hourly limiter for public bookings (same pattern as profiles). */
  const bookingSubmits = new Map();
  const tileUpstream = String(options.tileUpstream ?? TILE_UPSTREAM_DEFAULT).replace(/\/+$/, "");

  // ----- response helpers ------------------------------------------------------

  function sendJson(res, status, body) {
    const payload = Buffer.from(JSON.stringify(body), "utf8");
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Length": payload.length,
      "Cache-Control": "no-store",
    });
    res.end(payload);
  }

  function sendText(res, status, text) {
    const payload = Buffer.from(text, "utf8");
    res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8", "Content-Length": payload.length });
    res.end(payload);
  }

  // ----- sessions ---------------------------------------------------------------

  function pruneSessions() {
    const now = Date.now();
    for (const [token, session] of sessions) {
      if (session.expiresAt <= now) sessions.delete(token);
    }
  }

  function getSession(req) {
    pruneSessions();
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
    const session = sessions.get(token);
    if (!session || session.expiresAt <= Date.now()) {
      sessions.delete(token);
      return null;
    }
    return { token, slug: session.slug };
  }

  function startSession(slug) {
    const token = crypto.randomBytes(32).toString("hex");
    sessions.set(token, { slug, expiresAt: Date.now() + SESSION_TTL_MS });
    return token;
  }

  function sessionCookieValue(token, maxAgeSeconds) {
    return `${SESSION_COOKIE}=${token ?? ""}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSeconds}`;
  }

  // ----- tenant state (lazy creation per contract) --------------------------------

  function tenantStateFile(slug) {
    return path.join(dataDir, "tenants", "state", `${slug}.json`);
  }

  function saveTenantState(tenant) {
    const file = tenantStateFile(tenant.slug);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(tenant, null, 2)}\n`);
    fs.renameSync(tmp, file); // atomic swap for concurrent readers
  }

  function findPlaceById(placeId) {
    if (!placeId) return null;
    try {
      const result = loadPlaces(dataDir);
      return result ? (result.good.find((p) => p.id === placeId) ?? null) : null;
    } catch {
      return null; // a corrupt dataset must not block the panel
    }
  }

  // Versions of each corrupt file already quarantined this process (path -> mtimeMs:size),
  // so a polling client hitting a corrupt tenant cannot grow the state dir without bound.
  const quarantinedVersions = new Map();

  // Best-effort forensic copy of a corrupt state file, stored next to the original
  // (.corrupt-<ts>) so an operator can inspect it and restore manually. One copy per
  // distinct corruption; never throws — a failed copy is logged and the request still
  // fails closed with 503.
  function quarantineCorruptState(file) {
    let stats;
    try {
      stats = fs.statSync(file);
    } catch {
      return; // vanished between detection and copy — nothing to preserve
    }
    const version = `${stats.mtimeMs}:${stats.size}`;
    if (quarantinedVersions.get(file) === version) return;
    const stamp = new Date().toISOString().replace(/:/g, "-");
    const copy = `${file}.corrupt-${stamp}`;
    try {
      fs.copyFileSync(file, copy, fs.constants.COPYFILE_EXCL);
      quarantinedVersions.set(file, version);
    } catch (err) {
      console.error(`[tenant] cannot save corrupt-state copy ${copy}: ${err.message}`);
    }
  }

  // Fail-closed (contract D1): a state file that exists but cannot be loaded as a valid
  // tenant is NEVER rebuilt from the registry — quarantine a copy, log, and let callers
  // answer 503. A missing file is still lazily created on first authenticated access.
  function ensureTenantState(slug) {
    const file = tenantStateFile(slug);
    if (fs.existsSync(file)) {
      let tenant = null;
      try {
        const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
        if (parsed && parsed.slug === slug && validateTenant(parsed).ok) tenant = parsed;
      } catch {
        /* unreadable JSON — handled by the corrupt branch below */
      }
      if (tenant) return tenant;
      console.error(`[tenant] ${slug}: state file corrupted; refusing to rebuild from registry`);
      quarantineCorruptState(file);
      return CORRUPT_STATE;
    }
    // No state file yet: registry entry (+ matching place) -> skeleton, per contract.
    const entry = loadRegistry(dataDir).find((e) => e.slug === slug);
    if (!entry) return null; // unknown slug -> 404 upstream
    const place = findPlaceById(entry.place_id);
    const base = place
      ? tenantSkeleton(place)
      : {
          slug,
          name: entry.name,
          place_id: entry.place_id ?? null,
          lat: typeof entry.lat === "number" ? entry.lat : null,
          lon: typeof entry.lon === "number" ? entry.lon : null,
        };
    const tenant = {
      ...base,
      slug,
      name: entry.name || base.name,
      created: new Date().toISOString().slice(0, 10),
      seeded: false,
      arrivals: [],
      settings: base.settings ?? { currency: "PLN", night_price: null },
    };
    saveTenantState(tenant);
    return tenant;
  }

  // ----- request guards (POST/DELETE) ----------------------------------------------

  function requireFetchHeader(req, res) {
    const value = String(req.headers["x-requested-with"] ?? "").trim().toLowerCase();
    if (value !== "fetch") {
      sendJson(res, 403, { error: "wymagany nagłówek X-Requested-With: fetch" });
      return false;
    }
    return true;
  }

  function requireJsonContentType(req, res) {
    const type = String(req.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
    if (type !== "application/json") {
      sendJson(res, 415, { error: "Content-Type musi być application/json" });
      return false;
    }
    return true;
  }

  // Streams the body with a hard 64 KB cap; answers 413 itself and resolves NOTHING past it.
  function readJsonBody(req, res) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (value) => {
        if (!settled) {
          settled = true;
          resolve(value);
        }
      };
      const rejectTooLarge = () => {
        res.setHeader("Connection", "close");
        sendJson(res, 413, { error: "payload przekracza limit 64 KB" });
        req.resume(); // drain, then node closes the socket after the flush
        finish(NOTHING);
      };
      const declared = Number(req.headers["content-length"]);
      if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
        rejectTooLarge();
        return;
      }
      const chunks = [];
      let size = 0;
      req.on("data", (chunk) => {
        if (settled) return;
        size += chunk.length;
        if (size > MAX_BODY_BYTES) {
          rejectTooLarge();
          return;
        }
        chunks.push(chunk);
      });
      req.on("end", () => finish(Buffer.concat(chunks).toString("utf8")));
      req.on("error", () => finish(NOTHING));
    });
  }

  function decodeSegment(segment) {
    try {
      return decodeURIComponent(segment);
    } catch {
      return null;
    }
  }

  function isKnownSlug(slug) {
    return typeof slug === "string" && /^[a-z0-9-]+$/.test(slug);
  }

  // Auth gate for tenant-scoped routes: 401 without a session, 403 for another campground.
  function requireOwnSession(req, res, slug) {
    const session = getSession(req);
    if (!session) {
      sendJson(res, 401, { error: "wymagane logowanie" });
      return null;
    }
    if (session.slug !== slug) {
      sendJson(res, 403, { error: "sesja dotyczy innego kempingu" });
      return null;
    }
    return session;
  }

  // ----- arrival payload rules -------------------------------------------------------

  const ARRIVAL_LIMITS = { unit: 80, guest_name: 120, note: 1000 };

  // Type/length pre-filter; shape/order rules then come from core.validateTenant on the candidate.
  function arrivalInputErrors(body) {
    if (!body || typeof body !== "object" || Array.isArray(body)) return ["payload musi być obiektem JSON"];
    const errors = [];
    const { date_in, date_out, unit, guest_name, note } = body;
    if (typeof date_in !== "string" || date_in.trim() === "") errors.push("date_in: wymagane");
    if (typeof date_out !== "string" || date_out.trim() === "") errors.push("date_out: wymagane");
    if (typeof unit !== "string" || unit.trim() === "") errors.push("unit: wymagane");
    else if (unit.length > ARRIVAL_LIMITS.unit) errors.push(`unit: maks. ${ARRIVAL_LIMITS.unit} znaków`);
    if (guest_name != null && (typeof guest_name !== "string" || guest_name.length > ARRIVAL_LIMITS.guest_name)) {
      errors.push(`guest_name: tekst lub null, maks. ${ARRIVAL_LIMITS.guest_name} znaków`);
    }
    if (note != null && (typeof note !== "string" || note.length > ARRIVAL_LIMITS.note)) {
      errors.push(`note: tekst lub null, maks. ${ARRIVAL_LIMITS.note} znaków`);
    }
    return errors;
  }

  // Whitelist into the stored shape; unknown fields are dropped on purpose.
  function normalizeArrival(body) {
    const clean = (value) => (typeof value === "string" && value.trim() !== "" ? value.trim() : null);
    return {
      id: crypto.randomUUID(),
      date_in: String(body.date_in).trim(),
      date_out: String(body.date_out).trim(),
      unit: String(body.unit).trim(),
      guest_name: clean(body.guest_name),
      note: clean(body.note),
    };
  }

  // ----- public booking payload rules ---------------------------------------------------

  // Real-calendar check on top of the ISO shape regex (rejects 2026-02-30 and friends).
  function isRealIsoDate(value) {
    if (!ISO_DATE_RE.test(value)) return false;
    const [y, m, d] = value.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }

  // Field rules straight from the brief contract; unknown fields are dropped downstream.
  function bookingInputErrors(body) {
    if (!body || typeof body !== "object" || Array.isArray(body)) return ["payload musi być obiektem JSON"];
    const errors = [];
    const { name, email, date_in, date_out, unit, note, consent } = body;
    if (typeof name !== "string" || name.trim() === "") errors.push("name: wymagane");
    else if (name.trim().length > BOOKING_NAME_MAX) errors.push(`name: maks. ${BOOKING_NAME_MAX} znaków`);
    if (email != null && (typeof email !== "string" || email.length > BOOKING_EMAIL_MAX ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email))) {
      errors.push("email: nieprawidłowy format");
    }
    const din = typeof date_in === "string" ? date_in.trim() : "";
    const dout = typeof date_out === "string" ? date_out.trim() : "";
    if (!isRealIsoDate(din)) errors.push("date_in: wymagana data ISO (RRRR-MM-DD)");
    if (!isRealIsoDate(dout)) errors.push("date_out: wymagana data ISO (RRRR-MM-DD)");
    if (isRealIsoDate(din) && isRealIsoDate(dout) && dout <= din) {
      errors.push("date_out: musi być późniejsza niż date_in");
    }
    if (unit != null && (typeof unit !== "string" || unit.trim() === "" || unit.trim().length > BOOKING_UNIT_MAX)) {
      errors.push(`unit: tekst lub pominięty, maks. ${BOOKING_UNIT_MAX} znaków`);
    }
    if (note != null && (typeof note !== "string" || note.length > BOOKING_NOTE_MAX)) {
      errors.push(`note: tekst lub pominięty, maks. ${BOOKING_NOTE_MAX} znaków`);
    }
    if (consent !== true) errors.push("consent: wymagana zgoda na przetwarzanie danych (true)");
    return errors;
  }

  // Whitelist into the stored arrival shape. Guest PII (name/email) only ever lands in the
  // gitignored tenant state file; status starts pending until the owner confirms.
  function normalizeBooking(body) {
    const clean = (value) => (typeof value === "string" && value.trim() !== "" ? value.trim() : null);
    return {
      id: crypto.randomUUID(),
      date_in: String(body.date_in).trim(),
      date_out: String(body.date_out).trim(),
      unit: clean(body.unit),
      guest_name: String(body.name).trim(),
      email: typeof body.email === "string" ? body.email.trim() : null,
      note: clean(body.note),
      status: "pending",
    };
  }

  // ----- API handlers ------------------------------------------------------------------

  function apiPlaces(req, res) {
    let result;
    try {
      result = loadPlaces(dataDir);
    } catch (err) {
      console.error(`[places] ${err.message}`);
      return sendJson(res, 500, { error: "nie udało się odczytać places.json" });
    }
    if (!result) {
      return sendJson(res, 404, { error: "brak danych miejsc — URUCHOM tools/import-osm.mjs" });
    }
    if (result.errors.length) {
      console.warn(`[places] pominięto ${result.errors.length} nieprawidłowych wpisów`);
    }
    sendJson(res, 200, result.good);
  }

  function apiTenants(req, res) {
    const publicFields = loadRegistry(dataDir).map(({ slug, name }) => ({ slug, name }));
    sendJson(res, 200, publicFields);
  }

  async function apiLogin(req, res) {
    if (!requireFetchHeader(req, res)) return;
    if (!requireJsonContentType(req, res)) return;
    const raw = await readJsonBody(req, res);
    if (raw === NOTHING) return;

    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return sendJson(res, 400, { error: "nieprawidłowy JSON w ciele żądania" });
    }
    const slug = body && typeof body === "object" ? body.slug : undefined;
    const password = body && typeof body === "object" ? body.password : undefined;
    const errors = [];
    if (typeof slug !== "string" || !/^[a-z0-9-]{1,64}$/.test(slug)) {
      errors.push("slug: wymagany (małe litery, cyfry, myślniki)");
    }
    if (typeof password !== "string" || password.length === 0 || password.length > 512) {
      errors.push("hasło: wymagane");
    }
    if (errors.length) return sendJson(res, 400, { error: "niepoprawne dane logowania", errors });

    // Rate limit BEFORE any hashing: >5 failures per slug inside 10 minutes -> 429.
    const now = Date.now();
    const fails = (loginFails.get(slug) ?? []).filter((ts) => now - ts < LOGIN_WINDOW_MS);
    if (fails.length >= LOGIN_MAX_FAILS) {
      loginFails.set(slug, fails);
      res.setHeader("Retry-After", String(Math.ceil(LOGIN_WINDOW_MS / 1000)));
      return sendJson(res, 429, { error: "za dużo nieudanych prób; spróbuj ponownie za 10 minut" });
    }

    let secrets;
    try {
      const file = path.join(dataDir, "tenants", "secrets.json");
      secrets = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
      if (!secrets || typeof secrets !== "object" || Array.isArray(secrets)) throw new Error("not an object");
    } catch (err) {
      console.error(`[secrets] ${err.message}`);
      return sendJson(res, 500, { error: "brak poprawnej konfiguracji haseł" });
    }

    const record = secrets[slug];
    if (!record) {
      burnTime(password); // keep unknown-slug responses time-comparable
      loginFails.set(slug, [...fails, now]);
      return sendJson(res, 401, { error: "nieprawidłowy slug lub hasło" });
    }
    if (!verifyPassword(password, record)) {
      loginFails.set(slug, [...fails, now]);
      return sendJson(res, 401, { error: "nieprawidłowy slug lub hasło" });
    }

    loginFails.delete(slug); // success resets the failure budget for this slug
    const token = startSession(slug);
    res.setHeader("Set-Cookie", sessionCookieValue(token, SESSION_TTL_MS / 1000));
    sendJson(res, 200, { ok: true, slug });
  }

  function apiLogout(req, res) {
    req.resume(); // DELETE-style endpoints carry no body; drain whatever arrived
    if (!requireFetchHeader(req, res)) return;
    const session = getSession(req);
    if (!session) return sendJson(res, 401, { error: "brak aktywnej sesji" });
    sessions.delete(session.token);
    res.setHeader("Set-Cookie", sessionCookieValue(null, 0));
    sendJson(res, 200, { ok: true });
  }

  function apiSession(req, res) {
    const session = getSession(req);
    sendJson(res, 200, session
      ? { authenticated: true, slug: session.slug }
      : { authenticated: false, slug: null });
  }

  function apiTenantGet(req, res, slug) {
    if (!isKnownSlug(slug)) return sendJson(res, 404, { error: "nie znaleziono najemcy" });
    if (!requireOwnSession(req, res, slug)) return;
    const tenant = ensureTenantState(slug);
    if (tenant === CORRUPT_STATE) {
      return sendJson(res, 503, {
        error: "stan najemcy uszkodzony — obsługa wstrzymana; kopia .corrupt-* obok pliku stanu",
      });
    }
    if (!tenant) return sendJson(res, 404, { error: "najemca nie istnieje w rejestrze" });
    // Public place record rides along so the panel can show the legal layer without a second call.
    sendJson(res, 200, { ...tenant, place: findPlaceById(tenant.place_id) });
  }

  async function apiArrivalCreate(req, res, slug) {
    if (!requireFetchHeader(req, res)) return;
    if (!requireJsonContentType(req, res)) return;
    const raw = await readJsonBody(req, res);
    if (raw === NOTHING) return;
    if (!isKnownSlug(slug)) return sendJson(res, 404, { error: "nie znaleziono najemcy" });
    if (!requireOwnSession(req, res, slug)) return;

    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return sendJson(res, 400, { error: "nieprawidłowy JSON w ciele żądania" });
    }
    const tenant = ensureTenantState(slug);
    if (tenant === CORRUPT_STATE) {
      return sendJson(res, 503, {
        error: "stan najemcy uszkodzony — obsługa wstrzymana; kopia .corrupt-* obok pliku stanu",
      });
    }
    if (!tenant) return sendJson(res, 404, { error: "najemca nie istnieje w rejestrze" });

    const inputErrors = arrivalInputErrors(body);
    if (inputErrors.length) {
      return sendJson(res, 400, { error: "arrivals: odrzucono", errors: inputErrors });
    }
    const arrival = normalizeArrival(body);
    // Contract rule: core.validateTenant decides on the WHOLE tenant after appending;
    // on any error nothing is written.
    const candidate = { ...tenant, arrivals: [...tenant.arrivals, arrival] };
    const verdict = validateTenant(candidate);
    if (!verdict.ok) {
      return sendJson(res, 400, { error: "arrivals: odrzucono", errors: verdict.errors });
    }
    saveTenantState(candidate);
    sendJson(res, 201, { ok: true, arrival });
  }

  function apiArrivalDelete(req, res, slug, id) {
    req.resume(); // bodies are ignored on DELETE; drain to keep keep-alive clean
    if (!requireFetchHeader(req, res)) return;
    if (!isKnownSlug(slug) || typeof id !== "string" || id.length === 0 || id.length > 128) {
      return sendJson(res, 404, { error: "nie znaleziono zasobu" });
    }
    if (!requireOwnSession(req, res, slug)) return;
    const tenant = ensureTenantState(slug);
    if (tenant === CORRUPT_STATE) {
      return sendJson(res, 503, {
        error: "stan najemcy uszkodzony — obsługa wstrzymana; kopia .corrupt-* obok pliku stanu",
      });
    }
    if (!tenant) return sendJson(res, 404, { error: "najemca nie istnieje w rejestrze" });
    const index = tenant.arrivals.findIndex((a) => a && a.id === id);
    if (index === -1) return sendJson(res, 404, { error: "nie znaleziono zapisu przyjazdu" });
    const updated = { ...tenant, arrivals: tenant.arrivals.filter((_, i) => i !== index) };
    saveTenantState(updated);
    sendJson(res, 200, { ok: true, removed: id });
  }

  // ----- public bookings (POST /api/tenant/:slug/bookings) --------------------------------

  async function apiBookingCreate(req, res, slug) {
    if (!requireFetchHeader(req, res)) return;
    if (!requireJsonContentType(req, res)) return;

    // Hourly per-IP limiter checked BEFORE parsing, same rationale as /api/profiles: every
    // request past the CSRF guards counts, invalid bodies included.
    const ip = req.socket.remoteAddress ?? "unknown";
    const now = Date.now();
    const stamps = (bookingSubmits.get(ip) ?? []).filter((ts) => now - ts < BOOKING_WINDOW_MS);
    if (stamps.length >= BOOKING_MAX_PER_IP) {
      bookingSubmits.set(ip, stamps);
      const retryAfter = Math.ceil((BOOKING_WINDOW_MS - (now - stamps[0])) / 1000);
      res.setHeader("Retry-After", String(Math.max(1, retryAfter)));
      return sendJson(res, 429, { error: "limit rezerwacji wyczerpany (20/godz.); spróbuj później" });
    }
    stamps.push(now);
    bookingSubmits.set(ip, stamps);

    const raw = await readJsonBody(req, res);
    if (raw === NOTHING) return;
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return sendJson(res, 400, { error: "nieprawidłowy JSON w ciele żądania" });
    }
    if (!isKnownSlug(slug)) return sendJson(res, 404, { error: "nie znaleziono najemcy" });
    const tenant = ensureTenantState(slug);
    if (tenant === CORRUPT_STATE) {
      return sendJson(res, 503, {
        error: "stan najemcy uszkodzony — obsługa wstrzymana; kopia .corrupt-* obok pliku stanu",
      });
    }
    if (!tenant) return sendJson(res, 404, { error: "najemca nie istnieje w rejestrze" });

    const inputErrors = bookingInputErrors(body);
    if (inputErrors.length) return sendJson(res, 400, { error: "rezerwacja: odrzucono", errors: inputErrors });
    const arrival = normalizeBooking(body);
    // Same whole-tenant gate as panel arrivals: core.validateTenant decides, nothing is
    // written on any error.
    const candidate = { ...tenant, arrivals: [...tenant.arrivals, arrival] };
    const verdict = validateTenant(candidate);
    if (!verdict.ok) return sendJson(res, 400, { error: "rezerwacja: odrzucono", errors: verdict.errors });
    saveTenantState(candidate);
    sendJson(res, 201, { ok: true, id: arrival.id, status: arrival.status });
  }

  // ----- public month calendar (GET /api/tenant/:slug/calendar?month=YYYY-MM) -------------

  // Accepts ?month=YYYY-MM (canonical) or the bare ?YYYY-MM shorthand from the brief.
  function calendarMonthParam(searchParams) {
    const month = searchParams.get("month");
    if (month != null && month !== "") return month;
    for (const [key, value] of searchParams.entries()) {
      if (value === "" && MONTH_RE.test(key)) return key;
    }
    return null; // absent -> caller defaults to the current month
  }

  // Nights are [date_in, date_out): the checkout morning frees the pitch. Declined bookings
  // never block dates; pending, confirmed and legacy records (no status) do occupy them.
  // Payload is strictly dates — guest names, emails and notes never leave this function.
  function buildCalendar(tenant, ym) {
    const [year, mon] = ym.split("-").map(Number);
    const monthStart = Date.UTC(year, mon - 1, 1);
    const monthEnd = Date.UTC(year, mon, 1); // exclusive
    const occupied = new Set();
    let pendingCount = 0;
    for (const a of tenant.arrivals ?? []) {
      if (!a || typeof a !== "object" || a.status === "declined") continue;
      const din = Date.parse(`${a.date_in}T00:00:00Z`);
      const dout = Date.parse(`${a.date_out}T00:00:00Z`);
      if (!Number.isFinite(din) || !Number.isFinite(dout) || dout <= din) continue;
      const lo = Math.max(din, monthStart);
      const hi = Math.min(dout, monthEnd);
      let overlapsMonth = false;
      for (let t = lo; t < hi; t += MS_PER_DAY) {
        occupied.add(new Date(t).toISOString().slice(0, 10));
        overlapsMonth = true;
      }
      if (overlapsMonth && a.status === "pending") pendingCount += 1;
    }
    return { month: ym, occupied: [...occupied].sort(), pending_count: pendingCount };
  }

  function apiCalendarMonth(req, res, slug, searchParams) {
    if (!isKnownSlug(slug)) return sendJson(res, 404, { error: "nie znaleziono najemcy" });
    const month = calendarMonthParam(searchParams) ?? new Date().toISOString().slice(0, 7);
    if (!MONTH_RE.test(month)) {
      return sendJson(res, 400, { error: "month: oczekiwany format YYYY-MM (?month=RRRR-MM)" });
    }
    const tenant = ensureTenantState(slug);
    if (tenant === CORRUPT_STATE) {
      return sendJson(res, 503, {
        error: "stan najemcy uszkodzony — obsługa wstrzymana; kopia .corrupt-* obok pliku stanu",
      });
    }
    if (!tenant) return sendJson(res, 404, { error: "najemca nie istnieje w rejestrze" });
    sendJson(res, 200, buildCalendar(tenant, month));
  }

  // ----- admin statistics (GET /api/stats, X-Admin-Token gate like /api/profiles) ----------

  function countCachedTiles() {
    try {
      return fs
        .readdirSync(path.join(dataDir, "cache", "tiles"), { recursive: true })
        .filter((entry) => String(entry).endsWith(".png")).length;
    } catch {
      return 0; // cache dir appears on the first tile fetch
    }
  }

  // Read-only sweep of tenant states; unreadable files are skipped, never quarantined here.
  function countPendingBookings() {
    let entries;
    try {
      entries = fs.readdirSync(path.join(dataDir, "tenants", "state"));
    } catch {
      return 0;
    }
    let total = 0;
    for (const entry of entries) {
      if (!entry.endsWith(".json")) continue;
      try {
        const tenant = JSON.parse(fs.readFileSync(tenantStateFile(entry.slice(0, -".json".length)), "utf8"));
        if (Array.isArray(tenant?.arrivals)) {
          total += tenant.arrivals.filter((a) => a && a.status === "pending").length;
        }
      } catch { /* corrupt/unreadable state — excluded from the counter */ }
    }
    return total;
  }

  function apiStats(req, res) {
    const expected = process.env.AGRO_ADMIN_TOKEN;
    if (!expected) return sendJson(res, 503, { error: "admin token nie skonfigurowany" });
    const provided = String(req.headers["x-admin-token"] ?? "");
    if (!provided || !safeEqual(provided, expected)) {
      return sendJson(res, 401, { error: "nieprawidłowy token administratora" });
    }
    let places = 0;
    try {
      const result = loadPlaces(dataDir);
      places = result ? result.good.length : 0;
    } catch (err) {
      console.error(`[stats] places.json: ${err.message}`);
    }
    let submissions = 0;
    try {
      submissions = fs.readdirSync(path.join(dataDir, "submissions"))
        .filter((entry) => entry.endsWith(".json")).length;
    } catch { /* directory appears on the first submission */ }
    sendJson(res, 200, {
      places,
      tenants: loadRegistry(dataDir).length,
      submissions,
      tiles_cached: countCachedTiles(),
      bookings_pending_total: countPendingBookings(),
    });
  }

  // ----- evidence aggregates (GET /api/evidence) ------------------------------------------
  // Committed verification aggregates written by tools/verify-ceidg.mjs and
  // tools/verify-stays.mjs: CEIDG hits and stay counts, merged downstream by place_id/slug.
  // Public by design — the files are gitignored-free aggregates with zero guest data, and
  // the public ranking/place pages consume them. Missing file -> null; malformed content is
  // logged and degraded to null so one bad aggregate never breaks the whole payload.
  function readEvidenceFile(name) {
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(dataDir, name), "utf8"));
      return Array.isArray(parsed) ? parsed : null;
    } catch (err) {
      if (err.code !== "ENOENT") console.error(`[evidence] ${name}: ${err.message}`);
      return null;
    }
  }

  function apiEvidence(req, res) {
    sendJson(res, 200, {
      ceidg: readEvidenceFile("verification-ceidg.json"),
      stays: readEvidenceFile("verification-stays.json"),
    });
  }

  // ----- single place record (GET /api/place/<osm_id>) ------------------------------------

  function apiPlaceGet(req, res, id) {
    let result;
    try {
      result = loadPlaces(dataDir);
    } catch (err) {
      console.error(`[places] ${err.message}`);
      return sendJson(res, 500, { error: "nie udało się odczytać places.json" });
    }
    if (!result) return sendJson(res, 404, { error: "brak danych miejsc — URUCHOM tools/import-osm.mjs" });
    // osm_id carries the raw OSM form (node/123); id is the sanitized tenant-facing alias.
    const rec = result.good.find((p) => String(p.osm_id) === id) ??
      result.good.find((p) => String(p.id) === id);
    if (!rec) return sendJson(res, 404, { error: "nie znaleziono miejsca" });
    sendJson(res, 200, rec);
  }

  // ----- OSM tile proxy (GET /tiles/:z/:x/:y.png) -----------------------------------------

  function tileCacheFile(z, x, y) {
    return path.join(dataDir, "cache", "tiles", String(z), String(x), `${y}.png`);
  }

  function sendTile(res, req, buf, cached) {
    res.writeHead(200, {
      "Content-Type": "image/png",
      "Content-Length": buf.length,
      "Cache-Control": TILE_CACHE_CONTROL,
      "X-Tile-Cache": cached ? "HIT" : "MISS",
    });
    res.end(req.method === "HEAD" ? undefined : buf);
  }

  // Fetches one tile from upstream. Resolves {ok:true, body} on HTTP 200 with an image/*
  // content type, {ok:false} otherwise; never throws. Callers never cache failures.
  async function fetchTileFromUpstream(z, x, y) {
    const url = `${tileUpstream}/${z}/${x}/${y}.png`;
    try {
      const resp = await fetch(url, {
        headers: { "User-Agent": TILE_USER_AGENT, Referer: TILE_REFERER },
        signal: AbortSignal.timeout(TILE_TIMEOUT_MS),
      });
      const type = String(resp.headers.get("content-type") ?? "").toLowerCase();
      if (!resp.ok || !type.startsWith("image/")) {
        console.error(`[tiles] ${z}/${x}/${y}: upstream HTTP ${resp.status}`);
        // Missing tiles (404) and policy blocks (403) are permanent for this key:
        // retrying wastes volunteer-server capacity. Throttling (429) and 5xx are not.
        return { ok: false, retryable: resp.status >= 500 || resp.status === 429 };
      }
      const body = Buffer.from(await resp.arrayBuffer());
      if (body.length === 0) {
        console.error(`[tiles] ${z}/${x}/${y}: upstream zwrócił puste ciało`);
        return { ok: false };
      }
      return { ok: true, body };
    } catch (err) {
      // Log without secrets: coordinates and the transport error only, nothing else.
      console.error(`[tiles] ${z}/${x}/${y}: błąd upstream: ${err.message}`);
      return { ok: false, retryable: true };
    }
  }

  // Upstream politeness cap: OSM volunteer servers throttle bursts from proxies. Limit
  // concurrent upstream fetches and retry once after a short pause on transport errors.
  const TILE_MAX_INFLIGHT = 4;
  let tileInflightCount = 0;
  const tileSlotWaiters = [];

  function acquireTileSlot() {
    if (tileInflightCount < TILE_MAX_INFLIGHT) {
      tileInflightCount += 1;
      return Promise.resolve();
    }
    return new Promise((resolve) => tileSlotWaiters.push(resolve));
  }

  function releaseTileSlot() {
    tileInflightCount -= 1;
    const next = tileSlotWaiters.shift();
    if (next) next();
  }

  async function fetchTileWithRetry(z, x, y) {
    await acquireTileSlot();
    try {
      let result = await fetchTileFromUpstream(z, x, y);
      if (!result.ok && result.retryable) {
        await new Promise((resolve) => setTimeout(resolve, 300));
        result = await fetchTileFromUpstream(z, x, y);
      }
      return result;
    } finally {
      releaseTileSlot();
    }
  }

  async function apiTile(req, res, z, x, y) {
    if (req.method !== "GET" && req.method !== "HEAD") {
      return sendJson(res, 405, { error: "metoda niedozwolona dla /tiles" });
    }
    // Slippy-map bounds: zoom 0..18, coordinates within [0, 2^z). Checked BEFORE any fetch,
    // so garbage input never touches the network.
    if (!Number.isInteger(z) || z < 0 || z > TILE_MAX_ZOOM ||
        !Number.isInteger(x) || x < 0 || x >= 2 ** z ||
        !Number.isInteger(y) || y < 0 || y >= 2 ** z) {
      return sendJson(res, 400, { error: "nieprawidłowe współrzędne kafelka (z 0..18, x/y < 2^z)" });
    }
    const file = tileCacheFile(z, x, y);
    try {
      const cached = await fs.promises.readFile(file);
      return sendTile(res, req, cached, true);
    } catch { /* miss or unreadable — fall through to upstream */ }

    const key = `${z}/${x}/${y}`;
    const existing = tileInflight.get(key);
    const pending = existing ?? fetchTileWithRetry(z, x, y);
    if (!existing) tileInflight.set(key, pending);
    let result;
    try {
      result = await pending;
    } finally {
      tileInflight.delete(key);
    }
    if (!result.ok) return sendJson(res, 502, { error: "upstream kafelków niedostępny" });

    // Only the request that STARTED the fetch persists; waiters sharing the in-flight
    // promise would otherwise race each other on the same tmp path.
    if (!existing) {
      try {
        await fs.promises.mkdir(path.dirname(file), { recursive: true });
        const tmp = `${file}.${process.pid}.tmp`;
        await fs.promises.writeFile(tmp, result.body);
        await fs.promises.rename(tmp, file); // atomic swap for concurrent readers
      } catch (err) {
        // Best-effort persistence: still serve the freshly fetched tile.
        console.error(`[tiles] nie zapisano do cache ${key}: ${err.message}`);
      }
    }
    return sendTile(res, req, result.body, false);
  }

  // ----- onboarding submissions (POST/GET /api/profiles) ----------------------------------

  const PL_TO_ASCII_LOCAL = { ą: "a", ć: "c", ł: "l", ń: "n", ó: "o", ś: "s", ź: "z", ż: "z" };

  function submissionSlug(name) {
    const clean = String(name ?? "")
      .toLowerCase()
      .replace(/[ąćęłńóśźż]/g, (c) => PL_TO_ASCII_LOCAL[c])
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40);
    return clean || "zgloszenie";
  }

  // Meta-only validation (no file uploads): name required; email/photos/calendar optional but
  // shape-checked when present. Unknown fields are dropped, never rejected.
  function submissionErrors(body) {
    if (!body || typeof body !== "object" || Array.isArray(body)) return ["payload musi być obiektem JSON"];
    const errors = [];
    const name = body.name;
    if (typeof name !== "string" || name.trim() === "") errors.push("name: wymagane (nazwa biznesu)");
    else if (name.trim().length > PROFILE_NAME_MAX) errors.push(`name: maks. ${PROFILE_NAME_MAX} znaków`);
    if (body.email != null) {
      const email = String(body.email);
      if (email.length > PROFILE_EMAIL_MAX || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        errors.push("email: nieprawidłowy format");
      }
    }
    if (body.photos != null) {
      if (!Array.isArray(body.photos)) {
        errors.push("photos: tablica obiektów {name,size,type}");
      } else {
        body.photos.forEach((photo, i) => {
          const okShape = photo && typeof photo === "object" && !Array.isArray(photo) &&
            typeof photo.name === "string" &&
            Number.isInteger(photo.size) && photo.size >= 0 &&
            typeof photo.type === "string" && photo.type !== "";
          if (!okShape) {
            errors.push(`photos[${i}]: wymagane pola name (tekst), size (liczba całkowita >= 0), type (tekst)`);
          }
        });
      }
    }
    if (body.calendar != null) {
      const cal = body.calendar;
      if (!Array.isArray(cal) || cal.length > CALENDAR_MAX_DAYS || cal.some((v) => typeof v !== "boolean")) {
        errors.push(`calendar: tablica wartości logicznych (maks. ${CALENDAR_MAX_DAYS})`);
      }
    }
    return errors;
  }

  // Timestamped, slug-named submission file; numeric suffix keeps same-millisecond names apart.
  function uniqueSubmissionPath(dir, base) {
    let candidate = path.join(dir, `${base}.json`);
    let n = 2;
    while (fs.existsSync(candidate)) {
      candidate = path.join(dir, `${base}-${n}.json`);
      n += 1;
    }
    return candidate;
  }

  async function apiProfileCreate(req, res) {
    if (!requireFetchHeader(req, res)) return;
    if (!requireJsonContentType(req, res)) return;

    // Hourly per-IP limiter checked BEFORE parsing: every request past the CSRF guards counts,
    // invalid bodies included, so junk cannot cycle through validation unbounded.
    const ip = req.socket.remoteAddress ?? "unknown";
    const now = Date.now();
    const stamps = (profileSubmits.get(ip) ?? []).filter((ts) => now - ts < SUBMISSION_WINDOW_MS);
    if (stamps.length >= SUBMISSION_MAX_PER_IP) {
      profileSubmits.set(ip, stamps);
      const retryAfter = Math.ceil((SUBMISSION_WINDOW_MS - (now - stamps[0])) / 1000);
      res.setHeader("Retry-After", String(Math.max(1, retryAfter)));
      return sendJson(res, 429, { error: "limit zgłoszeń wyczerpany (10/godz.); spróbuj później" });
    }
    stamps.push(now);
    profileSubmits.set(ip, stamps);

    const raw = await readJsonBody(req, res);
    if (raw === NOTHING) return;
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return sendJson(res, 400, { error: "nieprawidłowy JSON w ciele żądania" });
    }
    const errors = submissionErrors(body);
    if (errors.length) return sendJson(res, 400, { error: "zgłoszenie: odrzucono", errors });

    const record = {
      id: "", // filled from the file name below
      receivedAt: new Date().toISOString(),
      name: String(body.name).trim(),
      email: body.email != null ? String(body.email) : null,
      photos: Array.isArray(body.photos) ? body.photos : [],
      calendar: Array.isArray(body.calendar) ? body.calendar : null,
    };
    const dir = path.join(dataDir, "submissions");
    try {
      await fs.promises.mkdir(dir, { recursive: true });
      const stamp = record.receivedAt.replace(/:/g, "-");
      const file = uniqueSubmissionPath(dir, `${stamp}-${submissionSlug(record.name)}`);
      record.id = path.basename(file, ".json");
      const tmp = `${file}.${process.pid}.tmp`;
      await fs.promises.writeFile(tmp, JSON.stringify(record, null, 2));
      await fs.promises.rename(tmp, file);
    } catch (err) {
      console.error(`[profiles] zapis zgłoszenia nieudany: ${err.message}`);
      return sendJson(res, 500, { error: "nie udało się zapisać zgłoszenia" });
    }
    sendJson(res, 201, { ok: true, id: record.id });
  }

  // Admin listing: X-Admin-Token must match AGRO_ADMIN_TOKEN (unset => 503, mismatch => 401).
  // Returns id+name+date only — photo contents never leave the submissions directory.
  function apiProfileList(req, res) {
    const expected = process.env.AGRO_ADMIN_TOKEN;
    if (!expected) return sendJson(res, 503, { error: "admin token nie skonfigurowany" });
    const provided = String(req.headers["x-admin-token"] ?? "");
    if (!provided || !safeEqual(provided, expected)) {
      return sendJson(res, 401, { error: "nieprawidłowy token administratora" });
    }
    const dir = path.join(dataDir, "submissions");
    let entries;
    try {
      entries = fs.readdirSync(dir);
    } catch {
      entries = []; // directory not created yet — no submissions on record
    }
    const items = [];
    for (const entry of entries) {
      if (!entry.endsWith(".json")) continue;
      try {
        const rec = JSON.parse(fs.readFileSync(path.join(dir, entry), "utf8"));
        items.push({
          id: rec.id ?? path.basename(entry, ".json"),
          name: typeof rec.name === "string" ? rec.name : null,
          date: typeof rec.receivedAt === "string" ? rec.receivedAt : null,
        });
      } catch {
        console.error(`[profiles] pominięto uszkodzone zgłoszenie ${entry}`);
      }
    }
    items.sort((a, b) =>
      String(b.date ?? "").localeCompare(String(a.date ?? "")) || String(b.id).localeCompare(String(a.id)));
    sendJson(res, 200, items);
  }

  // ----- tenant settings (PATCH /api/tenant/:slug/settings) -------------------------------

  async function apiTenantSettingsPatch(req, res, slug) {
    if (!requireFetchHeader(req, res)) return;
    if (!requireJsonContentType(req, res)) return;
    const raw = await readJsonBody(req, res);
    if (raw === NOTHING) return;
    if (!isKnownSlug(slug)) return sendJson(res, 404, { error: "nie znaleziono najemcy" });
    if (!requireOwnSession(req, res, slug)) return;
    const tenant = ensureTenantState(slug);
    if (tenant === CORRUPT_STATE) {
      return sendJson(res, 503, {
        error: "stan najemcy uszkodzony — obsługa wstrzymana; kopia .corrupt-* obok pliku stanu",
      });
    }
    if (!tenant) return sendJson(res, 404, { error: "najemca nie istnieje w rejestrze" });

    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return sendJson(res, 400, { error: "nieprawidłowy JSON w ciele żądania" });
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return sendJson(res, 400, { error: "settings: odrzucono", errors: ["payload musi być obiektem JSON"] });
    }
    const hasCurrency = body.currency !== undefined;
    const hasPrice = body.night_price !== undefined;
    if (!hasCurrency && !hasPrice) {
      return sendJson(res, 400, { error: "settings: odrzucono", errors: ["co najmniej jedno pole: currency lub night_price"] });
    }
    const errors = [];
    const patch = {};
    if (hasCurrency) {
      if (body.currency === "PLN" || body.currency === "EUR") patch.currency = body.currency;
      else errors.push("currency: dozwolone wartości PLN lub EUR");
    }
    if (hasPrice) {
      const price = body.night_price;
      if (price === null) {
        patch.night_price = null;
      } else if (typeof price === "number" && Number.isFinite(price) && price >= 0 && price <= NIGHT_PRICE_MAX) {
        patch.night_price = price;
      } else {
        errors.push(`night_price: liczba od 0 do ${NIGHT_PRICE_MAX} lub null`);
      }
    }
    if (errors.length) return sendJson(res, 400, { error: "settings: odrzucono", errors });

    const updated = { ...tenant, settings: { ...tenant.settings, ...patch } };
    saveTenantState(updated);
    sendJson(res, 200, { ok: true, settings: updated.settings });
  }

  // ----- static files --------------------------------------------------------------------

  function serveStatic(req, res, pathname) {
    // /lib/core.mjs exposes the shared contract to browser ES modules.
    let root = webDir;
    let rel = pathname;
    if (rel === "/lib/core.mjs") {
      root = path.join(toolsDir, "lib");
      rel = "/core.mjs";
    }

    // Path-traversal guard: decode, strip NULs, normalize, then require the root prefix.
    let decoded;
    try {
      decoded = decodeURIComponent(rel);
    } catch {
      return sendText(res, 400, "Bad request");
    }
    if (decoded.includes("\0")) return sendText(res, 400, "Bad request");
    const resolved = path.normalize(path.join(root, decoded));
    if (resolved !== root && !resolved.startsWith(root + path.sep)) {
      return sendText(res, 403, "Forbidden");
    }

    let file = resolved;
    let stats = null;
    try {
      stats = fs.statSync(file);
    } catch {
      stats = null;
    }
    if (stats && stats.isDirectory()) {
      file = path.join(resolved, "index.html");
      try {
        stats = fs.statSync(file);
      } catch {
        stats = null;
      }
    }
    if (!stats || !stats.isFile()) return sendText(res, 404, "Not found");

    let body;
    try {
      body = fs.readFileSync(file);
    } catch {
      return sendText(res, 500, "Internal error");
    }
    const type = MIME_TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream";
    res.writeHead(200, {
      "Content-Type": type,
      "Content-Length": body.length,
      "Cache-Control": "no-cache",
    });
    res.end(req.method === "HEAD" ? undefined : body);
  }

  // ----- routing ----------------------------------------------------------------------------

  async function route(req, res) {
    const url = new URL(req.url, "http://localhost");
    let pathname = url.pathname;
    if (pathname.length > 1) pathname = pathname.replace(/\/+$/, "") || "/";

    if (pathname === "/api/places" && req.method === "GET") return apiPlaces(req, res);
    if (pathname === "/api/tenants" && req.method === "GET") return apiTenants(req, res);
    if (pathname === "/api/login" && req.method === "POST") return apiLogin(req, res);
    if (pathname === "/api/logout" && req.method === "POST") return apiLogout(req, res);
    if (pathname === "/api/session" && req.method === "GET") return apiSession(req, res);
    if (pathname === "/api/profiles" && req.method === "POST") return apiProfileCreate(req, res);
    if (pathname === "/api/profiles" && req.method === "GET") return apiProfileList(req, res);
    if (pathname === "/api/stats" && req.method === "GET") return apiStats(req, res);
    if (pathname === "/api/evidence" && req.method === "GET") return apiEvidence(req, res);

    let match;
    if ((match = pathname.match(/^\/api\/tenant\/([^/]+)\/settings$/)) && req.method === "PATCH") {
      return apiTenantSettingsPatch(req, res, decodeSegment(match[1]));
    }
    if ((match = pathname.match(/^\/tiles\/(\d+)\/(\d+)\/(\d+)\.png$/))) {
      return apiTile(req, res, Number(match[1]), Number(match[2]), Number(match[3]));
    }
    if ((match = pathname.match(/^\/api\/tenant\/([^/]+)$/)) && req.method === "GET") {
      return apiTenantGet(req, res, decodeSegment(match[1]));
    }
    if ((match = pathname.match(/^\/api\/tenant\/([^/]+)\/arrivals$/)) && req.method === "POST") {
      return apiArrivalCreate(req, res, decodeSegment(match[1]));
    }
    if ((match = pathname.match(/^\/api\/tenant\/([^/]+)\/arrivals\/([^/]+)$/)) && req.method === "DELETE") {
      return apiArrivalDelete(req, res, decodeSegment(match[1]), decodeSegment(match[2]));
    }
    if ((match = pathname.match(/^\/api\/tenant\/([^/]+)\/bookings$/)) && req.method === "POST") {
      return apiBookingCreate(req, res, decodeSegment(match[1]));
    }
    if ((match = pathname.match(/^\/api\/tenant\/([^/]+)\/calendar$/)) && req.method === "GET") {
      return apiCalendarMonth(req, res, decodeSegment(match[1]), url.searchParams);
    }
    if ((match = pathname.match(/^\/api\/place\/([^/]+)$/)) && req.method === "GET") {
      return apiPlaceGet(req, res, decodeSegment(match[1]));
    }

    // Panel deep links (/panel/<slug>/ coming from the map) all resolve to the single static
    // page; PanelUI extracts the slug from location.pathname/query on the client side.
    if ((req.method === "GET" || req.method === "HEAD") &&
        (pathname === "/panel" || pathname.startsWith("/panel/"))) {
      return serveStatic(req, res, "/panel.html");
    }

    if (pathname.startsWith("/api/")) return sendJson(res, 404, { error: "nie znaleziono endpointu" });
    return serveStatic(req, res, pathname);
  }

  const server = http.createServer((req, res) => {
    // Security headers on EVERY response, errors included (contract requirement).
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
    res.setHeader("Content-Security-Policy", CSP);

    route(req, res).catch((err) => {
      console.error("[server]", err);
      if (!res.headersSent) sendJson(res, 500, { error: "wewnętrzny błąd serwera" });
      else res.destroy();
    });
  });

  if (options.port !== undefined && options.port !== null) {
    const port = Number(options.port);
    if (!Number.isInteger(port) || port < 0 || port > 65535) {
      throw new TypeError(`createServer: nieprawidłowy port: ${options.port}`);
    }
    server.listen(port, options.host ?? DEFAULT_HOST);
  }
  return server;
}