// HTTP server for the agrocamping.net MVP.
// Serves static files from web/, exposes the shared contract at /lib/core.mjs and a small
// JSON API: places, tenant registry, session login/logout and per-campground arrivals CRUD.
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

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
  "X-Frame-Options": "SAMEORIGIN",
};

// Single strict CSP for every response (contract D2, 2026-12-11): no inline styles anywhere —
// pages must load external CSS. The only external allowances: Leaflet script+style from unpkg
// (/mapa.html) and OSM raster tiles (img). One policy, no per-path exceptions.
const CSP =
  "default-src 'self'; " +
  "script-src 'self' https://unpkg.com; " +
  "style-src 'self' https://unpkg.com; " +
  "img-src 'self' https://tile.openstreetmap.org; " +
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

    let match;
    if ((match = pathname.match(/^\/api\/tenant\/([^/]+)$/)) && req.method === "GET") {
      return apiTenantGet(req, res, decodeSegment(match[1]));
    }
    if ((match = pathname.match(/^\/api\/tenant\/([^/]+)\/arrivals$/)) && req.method === "POST") {
      return apiArrivalCreate(req, res, decodeSegment(match[1]));
    }
    if ((match = pathname.match(/^\/api\/tenant\/([^/]+)\/arrivals\/([^/]+)$/)) && req.method === "DELETE") {
      return apiArrivalDelete(req, res, decodeSegment(match[1]), decodeSegment(match[2]));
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