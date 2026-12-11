// Security test suite for the agrocamping.net MVP server.
// Run: node --test 'web/test/*.test.mjs' — na Node v22 (Artix) spec katalogu jest zepsuty
// Fixtures live in os.tmpdir() and never touch the repo data dir.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { createServer } from "../server.mjs";
import { tenantSlug, validatePlaces, validateTenant, escapeHtml } from "../../tools/lib/core.mjs";

const KNOWN_PASSWORD = "demo-haslo-123!";
const MAX_BODY = 64 * 1024;

// --- fixture helpers -------------------------------------------------------

function fixturePlace(id, name, lat, lon) {
  return { id, osm_id: `node-${id}`, name, type: "camp_site", lat, lon };
}

function makeSecretsEntry(password) {
  // scrypt hash with random salt, hex-encoded; same params as server verification
  // (Node calls N "cost"): cost 16384, r 8, p 1.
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

async function startServer(root) {
  const server = createServer({ dataDir: root });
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

function json(r) {
  return JSON.parse(r.text);
}

const XFWR = { "X-Requested-With": "fetch" };

// --- tests ------------------------------------------------------------------

test("suite setup: fixtures boot a server on an ephemeral port", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "agro-sec-"));
  const fx = writeFixtures(root);
  const srv = await startServer(root);
  t.after(async () => {
    await srv.close();
    fs.rmSync(root, { recursive: true, force: true });
  });

  // Sanity: public places endpoint reflects the fixture dataset.
  const r = await req(srv.base, "GET", "/api/places");
  assert.equal(r.status, 200);
  const body = json(r);
  const list = Array.isArray(body) ? body : body.places ?? [];
  assert.ok(list.length >= 2, "expected fixture places to be served");

  await t.test("a) GET /api/tenant/:slug bez cookie => 401", async () => {
    const r = await req(srv.base, "GET", `/api/tenant/${fx.slugs[0]}`);
    assert.equal(r.status, 401);
  });

  await t.test("c) dobry login => 200 + cookie HttpOnly SameSite=Strict", async () => {
    const slug = fx.slugs[1];
    const r = await req(srv.base, "POST", "/api/login", {
      body: JSON.stringify({ slug, password: KNOWN_PASSWORD }),
      headers: XFWR,
    });
    assert.equal(r.status, 200);
    const cookies = r.setCookie.join("; ");
    assert.match(cookies, /HttpOnly/i);
    assert.match(cookies, /SameSite=Strict/i);
    // Cookie works: session endpoint reports this tenant authenticated.
    const raw = r.setCookie.find((c) => c.startsWith("sid=")) ?? r.setCookie[0];
    const cookieHeader = raw.split(";")[0];
    const s = await req(srv.base, "GET", "/api/session", { cookie: cookieHeader });
    assert.equal(s.status, 200);
    const sess = json(s);
    assert.equal(sess.authenticated, true);
    assert.equal(sess.slug, slug);
  });

  await t.test("d) POST bez X-Requested-With => 403", async () => {
    const slug = fx.slugs[1];
    const login = await req(srv.base, "POST", "/api/login", {
      body: JSON.stringify({ slug, password: KNOWN_PASSWORD }),
      headers: XFWR,
    });
    const cookie = login.setCookie[0].split(";")[0];
    const r = await req(srv.base, "POST", `/api/tenant/${slug}/arrivals`, {
      body: JSON.stringify({ date_in: "2026-07-01", date_out: "2026-07-03", unit: "A1", guest_name: "Jan", note: "" }),
      // no X-Requested-With on purpose
      cookie,
    });
    assert.equal(r.status, 403);
  });

  await t.test("e) date_out < date_in => 400 i brak zapisu w state", async () => {
    const slug = fx.slugs[1];
    const login = await req(srv.base, "POST", "/api/login", {
      body: JSON.stringify({ slug, password: KNOWN_PASSWORD }),
      headers: XFWR,
    });
    const cookie = login.setCookie[0].split(";")[0];
    const r = await req(srv.base, "POST", `/api/tenant/${slug}/arrivals`, {
      body: JSON.stringify({
        date_in: "2026-07-05",
        date_out: "2026-07-01",
        unit: "B2",
        guest_name: "Anna",
        note: "",
      }),
      headers: XFWR,
      cookie,
    });
    assert.equal(r.status, 400);
    // Nothing persisted: state file absent or without this arrival.
    const statePath = path.join(root, "tenants", "state", `${slug}.json`);
    if (fs.existsSync(statePath)) {
      const st = JSON.parse(fs.readFileSync(statePath, "utf8"));
      const bad = (st.arrivals ?? []).filter(
        (a) => a.date_in === "2026-07-05" && a.date_out === "2026-07-01",
      );
      assert.equal(bad.length, 0, "invalid arrival must not be written to state");
      const vt = validateTenant(st);
      assert.equal(vt.ok, true, "persisted state must stay valid: " + (vt.errors ?? []).join("; "));
    }
  });

  await t.test(`f) body > 64 KB => 413`, async () => {
    const slug = fx.slugs[1];
    const login = await req(srv.base, "POST", "/api/login", {
      body: JSON.stringify({ slug, password: KNOWN_PASSWORD }),
      headers: XFWR,
    });
    const cookie = login.setCookie[0].split(";")[0];
    const fat = "x".repeat(MAX_BODY + 1024);
    const r = await req(srv.base, "POST", `/api/tenant/${slug}/arrivals`, {
      body: JSON.stringify({
        date_in: "2026-07-01",
        date_out: "2026-07-02",
        unit: "C3",
        guest_name: fat,
        note: "",
      }),
      headers: XFWR,
      cookie,
    });
    assert.equal(r.status, 413);
  });

  await t.test("g) path traversal => 4xx i brak treści poza korzeniem", async () => {
    const r = await fetch(srv.base + "/..%2f..%2fetc/passwd");
    assert.ok(r.status >= 400 && r.status < 500, `expected 4xx, got ${r.status}`);
    const text = await r.text();
    assert.ok(!text.includes("root:"), "must not leak /etc/passwd contents");
  });

  await t.test("h) nagłówki bezpieczeństwa na odpowiedziach", async () => {
    const r = await req(srv.base, "GET", "/api/places");
    assert.equal(r.headers.get("x-content-type-options"), "nosniff");
    const csp = r.headers.get("content-security-policy") ?? "";
    assert.match(csp, /default-src 'self'/);
    assert.equal(r.headers.get("x-frame-options"), "SAMEORIGIN");
    assert.equal(r.headers.get("referrer-policy"), "same-origin");
  });

  await t.test("i) XSS: guest_name zapisuje się dosłownie (serwer nie renderuje)", async () => {
    // The server stores user strings verbatim and returns them in JSON; it never
    // interpolates them into HTML. Rendering happens in the panel UI exclusively
    // via textContent or escapeHtml(core.mjs) — see docs/SECURITY.md. This test
    // asserts the raw round-trip; it is NOT an assertion that the API escapes.
    const slug = fx.slugs[1];
    const evil = "<script>alert(1)</script>";
    const login = await req(srv.base, "POST", "/api/login", {
      body: JSON.stringify({ slug, password: KNOWN_PASSWORD }),
      headers: XFWR,
    });
    const cookie = login.setCookie[0].split(";")[0];
    const post = await req(srv.base, "POST", `/api/tenant/${slug}/arrivals`, {
      body: JSON.stringify({ date_in: "2026-08-01", date_out: "2026-08-04", unit: "D4", guest_name: evil, note: "" }),
      headers: XFWR,
      cookie,
    });
    assert.equal(post.status, 201, `arrival should be accepted, got ${post.status}: ${post.text}`);

    const get = await req(srv.base, "GET", `/api/tenant/${slug}`, { cookie });
    assert.equal(get.status, 200);
    const t = json(get);
    const found = (t.arrivals ?? t.tenant?.arrivals ?? []).find((a) => a.guest_name === evil);
    assert.ok(found, "API must echo the raw string back (no server-side mangling)");

    // And the defense in depth: escapeHtml would neutralise it for HTML embedding.
    assert.equal(escapeHtml(evil), "&lt;script&gt;alert(1)&lt;/script&gt;");

    // Cleanup so other assertions are not polluted.
    const del = await req(srv.base, "DELETE", `/api/tenant/${slug}/arrivals/${found.id}`, {
      headers: XFWR,
      cookie,
    });
    assert.ok(del.status === 200 || del.status === 204, `delete failed: ${del.status}`);
  });

  await t.test("b) login złe hasło => 401; po 5 nieudanych => 429", async () => {
    const slug = fx.slugs[0];
    for (let i = 0; i < 5; i++) {
      const r = await req(srv.base, "POST", "/api/login", {
        body: JSON.stringify({ slug, password: "zle-haslo" }),
        headers: XFWR,
      });
      assert.equal(r.status, 401, `attempt ${i + 1} should be 401, got ${r.status}`);
    }
    const r6 = await req(srv.base, "POST", "/api/login", {
      body: JSON.stringify({ slug, password: "zle-haslo" }),
      headers: XFWR,
    });
    assert.equal(r6.status, 429, "sixth failed attempt must be rate-limited");
  });
});
