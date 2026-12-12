// E2E suite for the wave-2 routes (fleet polish, 2026-12-11): OSM tile proxy (/tiles/...),
// onboarding submissions (POST /api/profiles), admin profile listing (GET /api/profiles)
// and tenant settings (PATCH /api/tenant/:slug/settings).
// Run: node --test 'web/test/*.test.mjs' — na Node v22 (Artix) spec katalogu jest zepsuty.
// Fixtures live in os.tmpdir() and never touch the repo data dir. The tile upstream is
// ALWAYS stubbed locally (either via the createServer({tileUpstream}) seam or a global
// fetch interceptor) — this suite must never dial tile.openstreetmap.org.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { createServer } from "../server.mjs";
import { tenantSlug, validatePlaces } from "../../tools/lib/core.mjs";

const KNOWN_PASSWORD = "demo-haslo-123!";
const ADMIN_TOKEN = "e2e-admin-token-123";
const ORIG_ADMIN_TOKEN = process.env.AGRO_ADMIN_TOKEN;
const REAL_FETCH = globalThis.fetch;

// 1x1 transparent PNG — stands in for any OSM raster.
const PNG_BYTES = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mNkAAIAAAoAAv/lxKUAAAAASUVORK5CYII=",
  "base64",
);

const XFWR = { "X-Requested-With": "fetch" };

// --- fixture helpers -------------------------------------------------------

function fixturePlace(id, name, lat, lon) {
  return { id, osm_id: `node-${id}`, name, type: "camp_site", lat, lon };
}

function makeSecretsEntry(password) {
  // scrypt hash with random salt, hex-encoded; same params as server verification.
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64, {
    cost: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024,
  });
  return { salt: salt.toString("hex"), hash: hash.toString("hex") };
}

function writeFixtures(root) {
  const places = [
    fixturePlace("p1", "Kemping Sosnowy", 52.23, 21.01),
    fixturePlace("p2", "Nad Buławką", 50.06, 19.94),
  ];
  const vr = validatePlaces(places);
  assert.equal(vr.ok, true, "fixture places must pass core validation");

  fs.mkdirSync(path.join(root, "tenants", "state"), { recursive: true });
  fs.writeFileSync(path.join(root, "places.json"), JSON.stringify(places, null, 2));

  const registry = places.map((p) => ({
    slug: tenantSlug(p),
    name: p.name,
    place_id: p.id,
    lat: p.lat,
    lon: p.lon,
    created: null,
    seeded: false,
    arrivals: [],
    settings: { currency: "PLN", night_price: null },
  }));
  fs.writeFileSync(path.join(root, "tenants", "registry.json"), JSON.stringify(registry, null, 2));

  const secrets = {};
  for (const t of registry) secrets[t.slug] = makeSecretsEntry(KNOWN_PASSWORD);
  fs.writeFileSync(path.join(root, "tenants", "secrets.json"), JSON.stringify(secrets, null, 2));

  return { places, registry, slugs: registry.map((t) => t.slug) };
}

async function startServer(root, extra = {}) {
  const server = createServer({ dataDir: root, ...extra });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return {
    server,
    base: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

async function req(base, method, urlPath, { body, headers = {}, cookie } = {}) {
  const h = { ...headers };
  if (cookie) h.Cookie = cookie;
  if (body !== undefined && !("Content-Type" in h)) h["Content-Type"] = "application/json";
  const res = await fetch(base + urlPath, {
    method,
    headers: h,
    body: body === undefined ? undefined : body,
  });
  const setCookie = res.headers.getSetCookie?.() ?? [];
  return { res, status: res.status, headers: res.headers, setCookie, text: await res.text() };
}

// Binary-safe GET for tile responses (text() would mangle image bytes).
async function rawGet(base, urlPath) {
  const res = await fetch(base + urlPath);
  return { status: res.status, headers: res.headers, bytes: Buffer.from(await res.arrayBuffer()) };
}

function json(r) {
  return JSON.parse(r.text);
}

// Log in with the fixture password and return the session cookie header value.
async function loginAs(base, slug) {
  const r = await req(base, "POST", "/api/login", {
    body: JSON.stringify({ slug, password: KNOWN_PASSWORD }),
    headers: XFWR,
  });
  assert.equal(r.status, 200, `logowanie dla ${slug}: ${r.status} ${r.text}`);
  const cookie = r.setCookie.find((c) => c.startsWith("sid="));
  assert.ok(cookie, "logowanie musi ustawić cookie sid");
  return cookie.split(";")[0];
}

// Accept both a bare array and wrapped listings ({items:[...]}, {submissions:[...]} ...).
function listOf(body) {
  if (Array.isArray(body)) return body;
  for (const key of ["items", "submissions", "profiles", "data"]) {
    if (Array.isArray(body?.[key])) return body[key];
  }
  return [];
}

// Pull the settings object out of a PATCH/GET response, whichever shape it ships in.
function settingsOf(body) {
  if (body && typeof body === "object") {
    if (body.settings && typeof body.settings === "object") return body.settings;
    if ("currency" in body || "night_price" in body) return body;
  }
  return {};
}

// --- tile upstream stubs ----------------------------------------------------

// Candidate option keys for a tile-upstream seam in createServer(). Unknown keys are
// ignored by an options bag, so passing every plausible name costs nothing; slice A
// ships `tileUpstream` (confirmed 2026-12-11), the rest future-proof the spelling.
function tileSeamOptions(baseUrl) {
  return {
    tileUpstream: baseUrl,
    tileUpstreamBase: baseUrl,
    tileUpstreamUrl: baseUrl,
    tileBaseUrl: baseUrl,
    tilesUpstream: baseUrl,
  };
}

// Local HTTP stand-in for tile.openstreetmap.org. behaviorFn(urlPath) may return
// {status, contentType, body} to simulate upstream failures; otherwise every request
// gets a 200 PNG. Every request is recorded with its User-Agent/Referer headers.
async function startTileStub() {
  const state = { behaviorFn: null, calls: [] };
  const server = http.createServer((upReq, upRes) => {
    state.calls.push({
      url: upReq.url,
      userAgent: upReq.headers["user-agent"] ?? null,
      referer: upReq.headers["referer"] ?? null,
    });
    const behavior = state.behaviorFn ? state.behaviorFn(upReq.url) : null;
    if (behavior) {
      upRes.writeHead(behavior.status, { "Content-Type": behavior.contentType ?? "image/png" });
      upRes.end(behavior.body ?? PNG_BYTES);
      return;
    }
    upRes.writeHead(200, { "Content-Type": "image/png", "Content-Length": PNG_BYTES.length });
    upRes.end(PNG_BYTES);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return {
    base: `http://127.0.0.1:${port}`,
    state,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

function normalizeHeaderBag(headers) {
  const out = {};
  if (!headers) return out;
  if (typeof headers.entries === "function" && typeof headers.get === "function") {
    for (const [k, v] of headers.entries()) out[String(k).toLowerCase()] = String(v);
    return out;
  }
  if (Array.isArray(headers)) {
    for (const [k, v] of headers) out[String(k).toLowerCase()] = String(v);
    return out;
  }
  for (const [k, v] of Object.entries(headers)) out[String(k).toLowerCase()] = String(v);
  return out;
}

// Interceptor for fetch-based tile implementations: only URLs aimed at
// tile.openstreetmap.org are faked; everything else falls through to the real fetch.
// Returns the call recorder; the patch is restored automatically in t.after.
function withFetchTileStub(t, handler) {
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = typeof input === "string" ? input : String(input?.url ?? input);
    if (!/tile\.openstreetmap\.org/.test(url)) return REAL_FETCH(input, init);
    const headers = normalizeHeaderBag(init?.headers ?? (input?.headers ?? undefined));
    calls.push({ url, userAgent: headers["user-agent"] ?? null, referer: headers["referer"] ?? null });
    const out = handler(url, headers);
    return out ?? new Response(null, { status: 504 });
  };
  t.after(() => {
    globalThis.fetch = REAL_FETCH;
  });
  return calls;
}

function pngResponse() {
  return new Response(PNG_BYTES, { status: 200, headers: { "Content-Type": "image/png" } });
}

// Count .png files under a directory tree (0 when the tree does not exist).
function countPngFiles(dir) {
  if (!fs.existsSync(dir)) return 0;
  let n = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) n += countPngFiles(full);
    else if (entry.name.endsWith(".png")) n += 1;
  }
  return n;
}

// Total upstream attempts across both possible stub channels.
function upstreamCalls(stubState, fetchCalls) {
  return stubState.calls.length + fetchCalls.length;
}

function pickRecorder(stubState, fetchCalls) {
  return stubState.calls[0] ?? fetchCalls[0] ?? null;
}

// --- tile route guards (never reach upstream) --------------------------------

test("kafelki: złe z i nietypowe współrzędne -> 4xx, zero zapytań do upstreamu", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "agro-e2e-guards-"));
  writeFixtures(root);
  let externalAttempts = 0;
  withFetchTileStub(t, () => {
    externalAttempts += 1;
    return new Response(null, { status: 502 });
  });
  const srv = await startServer(root);
  t.after(async () => {
    await srv.close();
    fs.rmSync(root, { recursive: true, force: true });
  });

  // Out-of-range coordinates are rejected with 400 BEFORE any fetch (validation
  // precedes the cache lookup), so these stay network-hermetic by construction.
  const badPaths = [
    "/tiles/19/0/0.png", // z > 18
    "/tiles/-1/0/0.png", // ujemne z
    "/tiles/abc/0/0.png", // z nie-liczbowe
    "/tiles/2.5/0/0.png", // z niedopuszczalne
    "/tiles/2/4/0.png", // x >= 2^z
    "/tiles/2/0/4.png", // y >= 2^z
    "/tiles/1/0/0.gif", // złe rozszerzenie
  ];
  for (const p of badPaths) {
    const r = await rawGet(srv.base, p);
    assert.ok(r.status >= 400 && r.status < 500, `${p} powinno dać 4xx, dostano ${r.status}`);
  }

  // Traversale: encoded-dot forms survive URL parsing and must be rejected by the
  // route/static guards, never escaped towards the filesystem root.
  const traversals = [
    "/tiles/%2e%2e%2f%2e%2e%2fetc%2fpasswd",
    "/tiles/..%2f..%2fetc%2fpasswd",
    "/tiles/%2E%2E/%2E%2E/etc/passwd",
  ];
  for (const p of traversals) {
    const r = await rawGet(srv.base, p);
    assert.ok(r.status >= 400 && r.status < 500, `${p} powinno dać 4xx, dostano ${r.status}`);
  }

  assert.equal(externalAttempts, 0, "żadne żądanie guardowe nie może dotrzeć do upstreamu OSM");
  assert.equal(countPngFiles(path.join(root, "cache")), 0, "guardy nie mogą niczego zapisywać do cache");
});

// --- tile happy path: proxy, disk cache, Cache-Control ------------------------

test("kafelki: poprawny kafelek -> 200 image/png, plik w cache, drugi raz z Cache-Control", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "agro-e2e-tiles-"));
  writeFixtures(root);
  const stub = await startTileStub();
  const fetchCalls = withFetchTileStub(t, () => pngResponse());
  const srv = await startServer(root, tileSeamOptions(stub.base));
  t.after(async () => {
    await srv.close();
    await stub.close();
    fs.rmSync(root, { recursive: true, force: true });
  });

  const r1 = await rawGet(srv.base, "/tiles/5/9/15.png");
  assert.equal(r1.status, 200, `pierwsze pobranie kafla: ${r1.status}`);
  assert.match(String(r1.headers.get("content-type")), /^image\/png/);
  assert.equal(Buffer.compare(r1.bytes, PNG_BYTES), 0, "bajty kafla muszą zgadzać się z upstreamem");
  assert.equal(String(r1.headers.get("x-tile-cache")), "MISS", "pierwsze wejście musi być oznaczone jako MISS");

  // Exactly one upstream hit across whichever channel the implementation uses,
  // carrying an identifiable User-Agent and a loopback Referer (OSM tile policy).
  assert.equal(upstreamCalls(stub.state, fetchCalls), 1, "upstream musi zostać pytany dokładnie raz");
  const rec = pickRecorder(stub.state, fetchCalls);
  assert.match(String(rec.userAgent), /agrocamping-net-demo/i, "User-Agent musi identyfikować aplikację");
  assert.ok(rec.referer && /127\.0\.0\.1/.test(rec.referer), "Referer musi wskazywać na nas");

  // Disk cache: dataDir/cache/tiles/<z>/<x>/<y>.png with the upstream bytes.
  const cached = path.join(root, "cache", "tiles", "5", "9", "15.png");
  assert.ok(fs.existsSync(cached), `plik kafla musi trafić do cache: ${cached}`);
  assert.equal(Buffer.compare(fs.readFileSync(cached), PNG_BYTES), 0);

  // Second hit: served from cache, still identical bytes, with the long-lived policy.
  const r2 = await rawGet(srv.base, "/tiles/5/9/15.png");
  assert.equal(r2.status, 200);
  assert.equal(Buffer.compare(r2.bytes, PNG_BYTES), 0);
  const cc = String(r2.headers.get("cache-control") ?? "");
  assert.match(cc, /public/, `Cache-Control musi być public: ${cc}`);
  assert.match(cc, /max-age=604800/, `Cache-Control musi mieć max-age=604800: ${cc}`);
  assert.equal(String(r2.headers.get("x-tile-cache")), "HIT", "drugie wejście musi być oznaczone jako HIT");
  assert.equal(upstreamCalls(stub.state, fetchCalls), 1, "drugie żądanie musi wyjść z cache, nie z upstreamu");
});

test("kafelki: błędu upstreamu nie cachujemy — kolejne wejście znów idzie do źródła", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "agro-e2e-negcache-"));
  writeFixtures(root);
  const behavior = { flipped: false };

  const stub = await startTileStub();
  stub.state.behaviorFn = (url) =>
    !behavior.flipped && url.endsWith("/1/0/0.png")
      ? { status: 404, contentType: "text/plain", body: Buffer.from("not found") }
      : null;

  const fetchCalls = withFetchTileStub(t, (url) =>
    !behavior.flipped && url.includes("1/0/0")
      ? new Response("not found", { status: 404 })
      : pngResponse(),
  );

  const srv = await startServer(root, tileSeamOptions(stub.base));
  t.after(async () => {
    await srv.close();
    await stub.close();
    fs.rmSync(root, { recursive: true, force: true });
  });

  const cached = path.join(root, "cache", "tiles", "1", "0", "0.png");

  const r1 = await rawGet(srv.base, "/tiles/1/0/0.png");
  assert.equal(r1.status, 502, `błąd upstreamu ma wracać jako 502, dostano ${r1.status}: ${r1.bytes.toString("utf8").slice(0, 120)}`);
  assert.ok(!fs.existsSync(cached), "odpowiedzi negatywnej nie wolno zapisywać do cache");

  behavior.flipped = true; // upstream starts serving the tile properly
  const r2 = await rawGet(srv.base, "/tiles/1/0/0.png");
  assert.equal(r2.status, 200);
  assert.equal(Buffer.compare(r2.bytes, PNG_BYTES), 0);
  assert.ok(fs.existsSync(cached), "po sukcesie kafelek musi zostać zapisany do cache");

  const hits =
    stub.state.calls.filter((c) => c.url.endsWith("/1/0/0.png")).length +
    fetchCalls.filter((c) => c.url.includes("1/0/0")).length;
  assert.equal(hits, 2, "zarówno niepowodzenie, jak i kolejna próba muszą pójść do upstreamu");
});

// --- POST /api/profiles: onboarding submissions --------------------------------

const CAL28 = Array.from({ length: 28 }, (_, i) => i % 3 !== 2); // boundary: exactly 28 slots

function profilePayload(name, overrides = {}) {
  return {
    name,
    email: `${tenantSlug(name) || "adres"}@przyklad.pl`,
    photos: [
      { name: "boisko.jpg", size: 20480, type: "image/jpeg" },
      { name: "nawa.jpg", size: 15360, type: "image/jpeg" },
    ],
    calendar: CAL28,
    ...overrides,
  };
}

test("POST /api/profiles: poprawny profil -> 201 {id} + plik w dataDir/submissions", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "agro-e2e-sub-ok-"));
  writeFixtures(root);
  const srv = await startServer(root);
  t.after(async () => {
    await srv.close();
    fs.rmSync(root, { recursive: true, force: true });
  });

  const payload = profilePayload("Kemping Pod Lipą");
  const r = await req(srv.base, "POST", "/api/profiles", { body: JSON.stringify(payload), headers: XFWR });
  assert.equal(r.status, 201, `happy path zgłoszenia: ${r.status} ${r.text}`);
  const body = json(r);
  assert.ok(body && body.id !== undefined && body.id !== null, `oczekiwane {id}, dostano: ${r.text}`);

  const dir = path.join(root, "submissions");
  assert.ok(fs.existsSync(dir), `katalog submissions musi powstać w ${dir}`);
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json"));
  assert.equal(files.length, 1, `dokładnie jeden zapis po jednym zgłoszeniu, jest: ${files.length}`);
  const stored = JSON.parse(fs.readFileSync(path.join(dir, files[0]), "utf8"));
  assert.equal(stored.name, "Kemping Pod Lipą", "zapisany profil musi nosić nazwę biznesu");
});

test("POST /api/profiles: zły email i puste body -> 400 z listą błędów", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "agro-e2e-sub-bad-"));
  writeFixtures(root);
  const srv = await startServer(root);
  t.after(async () => {
    await srv.close();
    fs.rmSync(root, { recursive: true, force: true });
  });

  const badEmail = profilePayload("Zły Adres", { email: "nie-email" });
  const r1 = await req(srv.base, "POST", "/api/profiles", { body: JSON.stringify(badEmail), headers: XFWR });
  assert.equal(r1.status, 400, `zły email musi dać 400, dostano ${r1.status}: ${r1.text}`);
  const b1 = json(r1);
  assert.ok(Array.isArray(b1.errors) && b1.errors.length >= 1, `400 musi nieść listę błędów: ${r1.text}`);

  const r2 = await req(srv.base, "POST", "/api/profiles", { body: JSON.stringify({}), headers: XFWR });
  assert.equal(r2.status, 400, `puste body musi dać 400, dostano ${r2.status}: ${r2.text}`);
  const b2 = json(r2);
  assert.ok(Array.isArray(b2.errors) && b2.errors.length >= 1, `400 musi nieść listę błędów: ${r2.text}`);

  const dir = path.join(root, "submissions");
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".json")) : [];
  assert.equal(files.length, 0, "odrzucone zgłoszenia nie tworzą plików");
});

test("POST /api/profiles: limit 10/godz/IP -> 11. żądanie dostaje 429", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "agro-e2e-sub-limit-"));
  writeFixtures(root);
  const srv = await startServer(root);
  t.after(async () => {
    await srv.close();
    fs.rmSync(root, { recursive: true, force: true });
  });

  for (let i = 0; i < 10; i += 1) {
    const r = await req(srv.base, "POST", "/api/profiles", {
      body: JSON.stringify(profilePayload(`Limit Test ${i}`)),
      headers: XFWR,
    });
    assert.equal(r.status, 201, `żądanie #${i + 1} musi przejść (limit to 10), dostano ${r.status}: ${r.text}`);
  }

  const r11 = await req(srv.base, "POST", "/api/profiles", {
    body: JSON.stringify(profilePayload("Limit Test 10")),
    headers: XFWR,
  });
  assert.equal(r11.status, 429, `11. żądanie w oknie musi być odcinane limitem, dostano ${r11.status}: ${r11.text}`);
});

// --- GET /api/profiles: admin token gate ---------------------------------------

test("GET /api/profiles: brak AGRO_ADMIN_TOKEN w środowisku -> 503", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "agro-e2e-adm-noenv-"));
  writeFixtures(root);
  delete process.env.AGRO_ADMIN_TOKEN;
  const srv = await startServer(root);
  t.after(async () => {
    await srv.close();
    fs.rmSync(root, { recursive: true, force: true });
    if (ORIG_ADMIN_TOKEN !== undefined) process.env.AGRO_ADMIN_TOKEN = ORIG_ADMIN_TOKEN;
  });

  const r = await req(srv.base, "GET", "/api/profiles");
  assert.equal(r.status, 503, `bez skonfigurowanego tokenu kontrakt życzy 503, dostano ${r.status}: ${r.text}`);
});

test("GET /api/profiles: bez nagłówka lub złym tokenem -> odrzucone (401/403)", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "agro-e2e-adm-bad-"));
  writeFixtures(root);
  process.env.AGRO_ADMIN_TOKEN = ADMIN_TOKEN;
  const srv = await startServer(root);
  t.after(async () => {
    await srv.close();
    fs.rmSync(root, { recursive: true, force: true });
    if (ORIG_ADMIN_TOKEN !== undefined) process.env.AGRO_ADMIN_TOKEN = ORIG_ADMIN_TOKEN;
    else delete process.env.AGRO_ADMIN_TOKEN;
  });

  const rNo = await req(srv.base, "GET", "/api/profiles");
  assert.ok([401, 403].includes(rNo.status), `brak tokenu musi być odrzucony, dostano ${rNo.status}: ${rNo.text}`);

  const rWrong = await req(srv.base, "GET", "/api/profiles", { headers: { "X-Admin-Token": "definitely-wrong" } });
  assert.ok([401, 403].includes(rWrong.status), `zły token musi być odrzucony, dostano ${rWrong.status}: ${rWrong.text}`);
});

test("GET /api/profiles: poprawny token -> 200 z listą id+name+date, bez treści zdjęć", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "agro-e2e-adm-ok-"));
  writeFixtures(root);
  process.env.AGRO_ADMIN_TOKEN = ADMIN_TOKEN;
  const srv = await startServer(root);
  t.after(async () => {
    await srv.close();
    fs.rmSync(root, { recursive: true, force: true });
    if (ORIG_ADMIN_TOKEN !== undefined) process.env.AGRO_ADMIN_TOKEN = ORIG_ADMIN_TOKEN;
    else delete process.env.AGRO_ADMIN_TOKEN;
  });

  const post = await req(srv.base, "POST", "/api/profiles", {
    body: JSON.stringify(profilePayload("Bona Fides Sp zoo")),
    headers: XFWR,
  });
  assert.equal(post.status, 201, `seedowanie zgłoszenia: ${post.status} ${post.text}`);

  const r = await req(srv.base, "GET", "/api/profiles", { headers: { "X-Admin-Token": ADMIN_TOKEN } });
  assert.equal(r.status, 200, `dobry token musi odsłonić listę, dostano ${r.status}: ${r.text}`);
  const items = listOf(json(r));
  assert.ok(items.length >= 1, "lista musi zawierać zgłoszone profile");
  const entry = items.find((e) => e && e.name === "Bona Fides Sp zoo");
  assert.ok(entry, `zgłoszony biznes musi być na liście, dostano: ${r.text.slice(0, 300)}`);
  assert.ok(entry.id !== undefined && entry.id !== null, "każdy wpis niesie id");
  assert.equal(typeof entry.date, "string", "każdy wpis niesie datę jako string");
  assert.ok(!("photos" in entry), "lista admina zwraca id+name+date — bez pól zdjęciowych");
});

// --- PATCH /api/tenant/:slug/settings ------------------------------------------

test("PATCH /api/tenant/:slug/settings: bez sesji właściciela -> 401", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "agro-e2e-set-401-"));
  const fx = writeFixtures(root);
  const srv = await startServer(root);
  t.after(async () => {
    await srv.close();
    fs.rmSync(root, { recursive: true, force: true });
  });

  const r = await req(srv.base, "PATCH", `/api/tenant/${fx.slugs[0]}/settings`, {
    body: JSON.stringify({ currency: "EUR" }),
    headers: XFWR,
  });
  assert.equal(r.status, 401, `bez sesji ustawienia muszą być zamknięte, dostano ${r.status}: ${r.text}`);
});

test("PATCH /api/tenant/:slug/settings: z sesją -> 200, walidacja pól, stan trwały", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "agro-e2e-set-ok-"));
  const fx = writeFixtures(root);
  const srv = await startServer(root);
  t.after(async () => {
    await srv.close();
    fs.rmSync(root, { recursive: true, force: true });
  });

  const slug = fx.slugs[0];
  const cookie = await loginAs(srv.base, slug);

  // Valid write: EUR + a concrete night price.
  const ok = await req(srv.base, "PATCH", `/api/tenant/${slug}/settings`, {
    body: JSON.stringify({ currency: "EUR", night_price: 42.5 }),
    headers: XFWR,
    cookie,
  });
  assert.equal(ok.status, 200, `ważny PATCH musi przejść, dostano ${ok.status}: ${ok.text}`);
  const okSettings = settingsOf(json(ok));
  assert.equal(okSettings.currency, "EUR", "200 zwraca aktualny stan ustawień");
  assert.equal(Number(okSettings.night_price), 42.5);

  // Invalid writes are refused with 400 and change nothing.
  for (const bad of [{ currency: "USD" }, { night_price: -5 }, { night_price: 100001 }]) {
    const r = await req(srv.base, "PATCH", `/api/tenant/${slug}/settings`, {
      body: JSON.stringify(bad),
      headers: XFWR,
      cookie,
    });
    assert.equal(r.status, 400, `${JSON.stringify(bad)} musi zostać odrzucone, dostano ${r.status}: ${r.text}`);
  }

  // Inclusive boundaries: 0 and 100000 are legal.
  for (const edge of [{ currency: "PLN", night_price: 0 }, { currency: "PLN", night_price: 100000 }]) {
    const r = await req(srv.base, "PATCH", `/api/tenant/${slug}/settings`, {
      body: JSON.stringify(edge),
      headers: XFWR,
      cookie,
    });
    assert.equal(r.status, 200, `brzeg ${JSON.stringify(edge)} musi przejść, dostano ${r.status}: ${r.text}`);
  }

  // Durability: the tenant record reflects the last accepted write.
  const tenant = await req(srv.base, "GET", `/api/tenant/${slug}`, { cookie });
  assert.equal(tenant.status, 200);
  const persisted = settingsOf(json(tenant));
  assert.equal(persisted.currency, "PLN");
  assert.equal(Number(persisted.night_price), 100000);

  // Another tenant's session cannot touch this slug's settings (owner-only scope).
  const otherCookie = await loginAs(srv.base, fx.slugs[1]);
  const foreign = await req(srv.base, "PATCH", `/api/tenant/${slug}/settings`, {
    body: JSON.stringify({ currency: "EUR" }),
    headers: XFWR,
    cookie: otherCookie,
  });
  assert.equal(foreign.status, 403, `sesja innego najemcy musi być odcięta, dostano ${foreign.status}`);
});