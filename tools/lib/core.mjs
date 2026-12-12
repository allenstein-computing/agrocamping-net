// Shared contract for the agrocamping.net web app.
// Single source of truth for data schemas, validation and pure helpers.
// Imported by: tools/import-osm.mjs, tools/provision-tenants.mjs, web/server.mjs,
// page scripts (copied constants) and web/test/*.test.mjs. Never add side effects here.

// Place types accepted in data/places.json.
export const PLACE_TYPES = ["camp_site", "caravan_site", "pitch", "wild"];

// Legal layer states (the differentiator vs review portals).
export const LEGAL_STATES = [
  "registered_business",      // registered business, stay allowed
  "municipal_allowed",        // municipal act allows wild/stay
  "private_land_contract",    // contract with landowner
  "unknown",                  // no verified basis yet
];

// Arrival lifecycle states. Additive field on tenant arrivals: records written before
// wave 2 simply omit `status`; validated only when present (null/undefined tolerated).
export const ARRIVAL_STATUSES = ["pending", "confirmed", "declined"];

const REQUIRED_PLACE_FIELDS = ["id", "osm_id", "name", "type", "lat", "lon"];

// Validate one place object. Returns {ok:true} or {ok:false, errors:[...]}.
export function validatePlace(p) {
  const errors = [];
  if (!p || typeof p !== "object") return { ok: false, errors: ["place is not an object"] };
  for (const f of REQUIRED_PLACE_FIELDS) {
    if (p[f] === undefined || p[f] === null || p[f] === "") errors.push(`missing field: ${f}`);
  }
  if (p.type !== undefined && !PLACE_TYPES.includes(p.type)) errors.push(`bad type: ${p.type}`);
  if (p.legal !== undefined && !LEGAL_STATES.includes(p.legal)) errors.push(`bad legal: ${p.legal}`);
  if (typeof p.lat === "number" && !(p.lat >= 49 && p.lat <= 54.9)) errors.push(`lat out of PL range: ${p.lat}`);
  if (typeof p.lon === "number" && !(p.lon >= 14.1 && p.lon <= 24.2)) errors.push(`lon out of PL range: ${p.lon}`);
  if (p.fee_pln !== undefined && p.fee_pln !== null && (typeof p.fee_pln !== "number" || p.fee_pln < 0)) {
    errors.push(`fee_pln must be a non-negative number`);
  }
  return errors.length ? { ok: false, errors } : { ok: true };
}

// Validate a whole places dataset. Returns {ok, errors, good} where good = valid items.
export function validatePlaces(list) {
  const errors = [];
  const seen = new Set();
  const good = [];
  if (!Array.isArray(list)) return { ok: false, errors: ["dataset is not an array"], good };
  list.forEach((p, i) => {
    const r = validatePlace(p);
    if (!r.ok) { errors.push(`#${i}: ${r.errors.join("; ")}`); return; }
    if (seen.has(p.id)) { errors.push(`#${i}: duplicate id ${p.id}`); return; }
    seen.add(p.id);
    good.push(p);
  });
  return { ok: errors.length === 0, errors, good };
}

// Tenant slug: ascii, lowercase, dashes only; suffix keeps uniqueness stable across
// reruns. The osm_id suffix is sanitized because raw OSM ids contain "/" (node/303),
// which would break the slug charset, URLs and state file paths.
const PL_TO_ASCII = { ą: "a", ć: "c", ę: "e", ł: "l", ń: "n", ó: "o", ś: "s", ź: "z", ż: "z" };

export function tenantSlug(place) {
  const clean = (value) =>
    String(value ?? "")
      .toLowerCase()
      .replace(/[ąćęłńóśźż]/g, (c) => PL_TO_ASCII[c])
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  const base = clean(place.name || place.osm_id).slice(0, 40) || "kemping";
  const suffix = clean(place.osm_id).slice(0, 20);
  return suffix ? `${base}-${suffix}` : base;
}

// Empty tenant skeleton provisioned from a place. Password hash lives outside git
// (data/tenants/secrets.json, gitignored); never store plaintext passwords here.
export function tenantSkeleton(place) {
  return {
    slug: tenantSlug(place),
    name: place.name,
    place_id: place.id,
    lat: place.lat,
    lon: place.lon,
    created: null,          // filled by provisioner (ISO date)
    seeded: false,          // true when demo bookings were written
    arrivals: [],           // {id, date_in, date_out, unit, guest_name|null, note, status?}
    settings: { currency: "PLN", night_price: null },
  };
}

// Validate a tenant file. Arrivals must be date-ordered objects with ISO dates.
export function validateTenant(t) {
  const errors = [];
  if (!t || typeof t !== "object") return { ok: false, errors: ["tenant is not an object"] };
  for (const f of ["slug", "name", "place_id"]) {
    if (!t[f]) errors.push(`missing field: ${f}`);
  }
  if (t.slug && !/^[a-z0-9-]+$/.test(t.slug)) errors.push(`bad slug charset: ${t.slug}`);
  if (!Array.isArray(t.arrivals)) errors.push("arrivals is not an array");
  else {
    const ids = new Set();
    t.arrivals.forEach((a, i) => {
      if (!a || !a.id || ids.has(a.id)) errors.push(`arrival #${i}: missing or duplicate id`);
      if (a.date_in && !/^\d{4}-\d{2}-\d{2}$/.test(a.date_in)) errors.push(`arrival #${i}: bad date_in`);
      if (a.date_out && !/^\d{4}-\d{2}-\d{2}$/.test(a.date_out)) errors.push(`arrival #${i}: bad date_out`);
      if (a.date_in && a.date_out && a.date_out < a.date_in) errors.push(`arrival #${i}: date_out before date_in`);
      if (a.status !== undefined && a.status !== null && !ARRIVAL_STATUSES.includes(a.status)) {
        errors.push(`arrival #${i}: bad status: ${a.status}`);
      }
      ids.add(a && a.id);
    });
  }
  return errors.length ? { ok: false, errors } : { ok: true };
}

// Demand index (0-100): season shape x regional density, deterministic.
// Season weights by calendar month (index 0 = January); northern Poland peaks in July.
export const SEASON_WEIGHTS = [0.25, 0.28, 0.4, 0.55, 0.75, 0.95, 1.0, 0.95, 0.7, 0.45, 0.3, 0.25];

// Density factor: logarithmic in place count so growth reads without exploding.
export function demandIndex({ placeCount, month }) {
  const density = Math.log10(Math.max(placeCount, 1) + 1) / Math.log10(2001);
  const season = SEASON_WEIGHTS[((month % 12) + 12) % 12];
  return Math.round(Math.min(100, 20 + 80 * density * (0.5 + 0.5 * season)));
}

// Escape user-supplied strings before embedding in HTML (XSS defence for panel UI).
export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Constant-time-ish string compare for tokens (avoids early-exit leaks).
export function safeEqual(a, b) {
  const sa = String(a ?? "");
  const sb = String(b ?? "");
  if (sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i++) diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  return diff === 0;
}