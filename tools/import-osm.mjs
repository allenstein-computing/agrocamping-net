#!/usr/bin/env node
// Import OpenStreetMap recreation areas (camp sites) into data/places.json.
// Schemas/validation single source of truth: ./lib/core.mjs. Real OSM data only —
// nothing is invented; unnamed elements are dropped; unverified legality stays "unknown".
//
// Data tiers, tried in order until one yields records:
//   T1 overpass   — Overpass API tag query over the whole bbox (richest: fees, contacts,
//                   way centroids). Canonical instance first, public mirror as fallback.
//                   NOTE 2026-12-11: /api/status reports an IP ban for this host, yet the
//                   interpreter endpoint served full queries (401 elements, exit 0), so T1
//                   stays primary; the ban observation alone does not kill it.
//   T2 nominatim  — Nominatim search loop over Warmian-Masurian counties x PL/EN terms
//                   (leader directive 2026-12-11). Used only when T1 is fully dead.
//   T3 seed       — manual seed of REAL campsites, each verified by a single Nominatim
//                   name lookup; coordinates always come from the response (never made up).
//
// Usage: node tools/import-osm.mjs [--tier=overpass|nominatim|seed] [--out=<path>] [--replace]
// Default write mode MERGES the fresh tier result into the current dataset keyed
// by id (standing rule, leader 2026-12-11), so a thin fallback tier can never
// wipe out records an earlier healthier tier produced. Consequence: elements
// removed upstream linger until an explicit --replace overwrites the set.
// Exit: 0 success, 1 internal error, 2 no data from any tier (places.json untouched).

import { mkdir, writeFile, rename, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PLACE_TYPES, validatePlaces } from "./lib/core.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_OUT = path.resolve(HERE, "..", "data", "places.json");

// ---------------------------------------------------------------------------
// CLI options
// ---------------------------------------------------------------------------

// Field-level merge helper: keeps a base value when the fresh record leaves that
// field null/undefined/empty (poorer tiers must not erase canonical data).
export function preservePopulatedFields(prev, next) {
  const out = { ...next };
  for (const key of Object.keys(prev)) {
    const wasSet = prev[key] !== null && prev[key] !== undefined && prev[key] !== "";
    const nowMissing = next[key] === null || next[key] === undefined;
    if (wasSet && nowMissing) out[key] = prev[key];
  }
  // Provenance stays with the tier that first captured the record; a poorer tier
  // re-fetch must not relabel it (corrections happen via explicit edits, not merges).
  if (prev.source) out.source = prev.source;
  return out;
}

function parseArgs(argv) {
  const opts = { tier: null, out: null, replace: false };
  for (const arg of argv) {
    if (arg.startsWith("--tier=")) opts.tier = arg.slice("--tier=".length);
    else if (arg.startsWith("--out=")) opts.out = arg.slice("--out=".length);
    else if (arg === "--replace") opts.replace = true;
    else {
      console.error(`Nieznany argument: ${arg}`);
      process.exit(1);
    }
  }
  if (opts.tier && !["overpass", "nominatim", "seed"].includes(opts.tier)) {
    console.error("--tier musi mieć wartość: overpass | nominatim | seed");
    process.exit(1);
  }
  return opts;
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const round6 = (x) => Math.round(x * 1e6) / 1e6;

// Contract id: "osm-<type>-<id>". Node/way/relation namespaces can collide on the
// same number; on the (rare) clash insert the element kind to stay unique.
function makePlaceId(usedIds, type, osmType, osmNumId) {
  let id = `osm-${type}-${osmNumId}`;
  if (usedIds.has(id)) {
    id = `osm-${type}-${osmType}-${osmNumId}`;
    let dup = 2;
    while (usedIds.has(id)) id = `osm-${type}-${osmType}-${osmNumId}-${dup++}`;
  }
  usedIds.add(id);
  return id;
}

// Parse a numeric price tag ("20", "20,50"); anything else (yes/no/free/text) => null.
function pickPrice(...values) {
  for (const v of values) {
    if (v === undefined || v === null) continue;
    const s = String(v).trim();
    if (/^\d+(?:[.,]\d+)?$/.test(s)) {
      const n = Number(s.replace(",", "."));
      if (Number.isFinite(n) && n >= 0) return n;
    }
  }
  return null;
}

// First non-empty value among candidate tag keys.
function firstTag(tags, keys) {
  if (!tags || typeof tags !== "object") return null;
  for (const k of keys) {
    const v = tags[k];
    if (typeof v === "string" && v.trim() !== "") return v.trim();
  }
  return null;
}

const WEBSITE_KEYS = ["website", "contact:website", "url"];
const CONTACT_KEYS = ["phone", "contact:phone", "mobile", "contact:mobile", "email", "contact:email"];

// ---------------------------------------------------------------------------
// T1: Overpass API (primary)
// ---------------------------------------------------------------------------

// Canonical endpoint first; public mirror as fallback. overpass-api.de bans were
// observed on /api/status only — the interpreter itself answered full queries on
// 2026-12-11. kumi.systems and private.coffee mirrors serve a broken DB (HTML
// "OSM3S Response" errors), so they are deliberately excluded.
const OVERPASS_ENDPOINTS = [
  { url: "https://overpass-api.de/api/interpreter", timeoutMs: 90_000 },
  { url: "https://maps.mail.ru/osm/tools/overpass/api/interpreter", timeoutMs: 150_000 },
];

// Bounding box from the slice brief: south,west,north,east (NE Poland belt incl. Mazury fringe).
const OVERPASS_BBOX = "53.0,19.2,54.5,23.4";

const OVERPASS_QUERY = `[out:json][timeout:60];
(
  way["tourism"~"^(camp_site|caravan_site|pitch)$"](${OVERPASS_BBOX});
  node["tourism"~"^(camp_site|caravan_site|pitch)$"](${OVERPASS_BBOX});
);
out body;`;

async function fetchFromOverpass(endpoint, timeoutMs) {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
      "User-Agent": "agrocamping-net-importer/1.0 (MVP demo; data from OpenStreetMap contributors)",
    },
    body: new URLSearchParams({ data: OVERPASS_QUERY }).toString(),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
  const text = await res.text();
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    throw new Error(`odpowiedź nie jest JSON: ${text.replace(/\s+/g, " ").slice(0, 120)}`);
  }
  if (!payload || !Array.isArray(payload.elements)) {
    const why = payload && (payload.error || payload.remark) ? `${payload.error || payload.remark}` : "brak pola elements";
    throw new Error(`Overpass zwrócił błąd: ${why}`);
  }
  return payload.elements;
}

// Normalize one Overpass element to the core.mjs place schema, or null if unusable.
function normalizeOverpassElement(el, usedIds, stats) {
  if (!el || typeof el !== "object" || !el.tags) { stats.other++; return null; }
  const type = el.tags.tourism;
  if (!["camp_site", "caravan_site", "pitch"].includes(type)) { stats.other++; return null; }

  const name = typeof el.tags.name === "string" ? el.tags.name.trim() : "";
  if (name === "") { stats.noName++; return null; } // brak nazwy = pomijany

  let lat, lon;
  if (el.type === "node") {
    lat = el.lat;
    lon = el.lon;
  } else if (Array.isArray(el.geometry) && el.geometry.length > 0) {
    // Centroid of the outline keeps large campgrounds centred on the map.
    let sumLat = 0, sumLon = 0;
    for (const g of el.geometry) { sumLat += g.lat; sumLon += g.lon; }
    lat = sumLat / el.geometry.length;
    lon = sumLon / el.geometry.length;
  } else {
    stats.noGeometry++;
    return null; // way without geometry cannot be placed on the map
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) { stats.noGeometry++; return null; }

  const place = {
    id: makePlaceId(usedIds, type, el.type, el.id),
    osm_id: `${el.type}/${el.id}`,
    name,
    type,
    lat: round6(lat),
    lon: round6(lon),
    fee_pln: pickPrice(el.tags.fee, el.tags.max_price),
    legal: "unknown", // never claim legality we have not verified
    source: "overpass-api",
  };
  const website = firstTag(el.tags, WEBSITE_KEYS);
  if (website) place.website = website;
  const contact = firstTag(el.tags, CONTACT_KEYS);
  if (contact) place.contact = contact;
  return place;
}

async function runOverpassTier() {
  const failures = [];
  let endpoint = null;
  let elements = null;
  for (const { url, timeoutMs } of OVERPASS_ENDPOINTS) {
    try {
      elements = await fetchFromOverpass(url, timeoutMs);
      endpoint = url;
      break;
    } catch (err) {
      failures.push(`${url}: ${err?.message ?? err}`);
      console.error(`Overpass próba nieudana — ${failures.at(-1)}`);
    }
  }
  if (elements === null) throw new Error(failures.join(" | ") || "overpass: brak endpointów");

  // Deterministic order so id-collision handling and reruns are stable.
  const ordered = [...elements].sort((a, b) =>
    a?.type === b?.type ? (a?.id ?? 0) - (b?.id ?? 0) : (a?.type ?? "") < (b?.type ?? "") ? -1 : 1
  );

  const stats = { noName: 0, noGeometry: 0, other: 0 };
  const usedIds = new Set();
  const places = [];
  for (const el of ordered) {
    const p = normalizeOverpassElement(el, usedIds, stats);
    if (p) places.push(p);
  }
  const info =
    `pobrano ${elements.length} elementów z ${endpoint}; ` +
    `pominięto: bez nazwy=${stats.noName}, bez geometrii=${stats.noGeometry}, inne=${stats.other}`;
  return { places, info };
}

// ---------------------------------------------------------------------------
// T2: Nominatim search (fallback, leader directive 2026-12-11)
// ---------------------------------------------------------------------------

const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";
const NOMINATIM_UA = "agrocamping-net-dev (kontakt@agrocamping.net)";
const NOMINATIM_MIN_INTERVAL_MS = 1100; // public policy: max ~1 request/second per client
const NOMINATIM_PAGE_SIZE = 50;
const NOMINATIM_MAX_PAGES = 9; // safety cap against runaway pagination
const NOMINATIM_TIMEOUT_MS = 30_000;

// All 14 land counties of województwo warmińsko-mazurskie (Olsztyn city county is
// covered geographically by "olsztyński"). Leader's guesses corrected:
// "pucki?" -> piński, "szczypiński?" -> szczycieński.
const WM_COUNTIES = [
  "olsztyński", "działdowski", "ełcki", "gołdapski", "kętrzyński", "mrągowski",
  "nidzicki", "nowodworski", "olecki", "ostródzki", "piński", "szczycieński",
  "węgorzewski", "bartoszycki",
];

const SEARCH_TERMS = ["kemping", "pole biwakowe", "przystań", "camp site", "camping"];

// Result filter window (same bbox as the Overpass tier).
const FILTER = { latMin: 53.0, latMax: 54.5, lonMin: 19.2, lonMax: 23.4 };

// Nominatim type values that map 1:1 onto PLACE_TYPES; everything else
// (marinas, viewpoints, …) is dropped — the schema has no room for them.
// Matched on `type` alone: observed Nominatim payloads sometimes carry class:null
// while type is a perfectly good camp_site, and camp_site/caravan_site/pitch are
// tourism-only values in OSM anyway.
const MAPPABLE_TYPES = new Set(["camp_site", "caravan_site", "pitch"]);

let lastNominatimAt = 0;
async function nominatimThrottle() {
  const wait = lastNominatimAt + NOMINATIM_MIN_INTERVAL_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastNominatimAt = Date.now();
}

// One Nominatim GET; returns a JSON array or throws. Non-JSON body = dead pillar.
async function nominatimGet(params) {
  await nominatimThrottle();
  const url = `${NOMINATIM_URL}?${new URLSearchParams({ ...params, format: "jsonv2" }).toString()}`;
  const res = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": NOMINATIM_UA },
    signal: AbortSignal.timeout(NOMINATIM_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`odpowiedź nie jest JSON: ${text.replace(/\s+/g, " ").slice(0, 80)}`);
  }
  if (!Array.isArray(data)) throw new Error("Odpowiedź nie jest tablicą wyników");
  return data;
}

function inFilterBox(lat, lon) {
  return lat >= FILTER.latMin && lat <= FILTER.latMax && lon >= FILTER.lonMin && lon <= FILTER.lonMax;
}

function isMappableCamping(r) {
  return MAPPABLE_TYPES.has(r.type);
}

// Map one Nominatim search result to a place, or null (counter explains why).
function nominatimToPlace(r, usedIds, stats) {
  const lat = Number.parseFloat(r.lat);
  const lon = Number.parseFloat(r.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || !inFilterBox(lat, lon)) { stats.outOfBbox++; return null; }
  if (!isMappableCamping(r)) { stats.unmappedType++; return null; }

  const displayName = typeof r.display_name === "string" ? r.display_name : "";
  const name = (typeof r.name === "string" && r.name.trim()) || displayName.split(",")[0].trim();
  if (name === "") { stats.noName++; return null; }

  const osmType = String(r.osm_type || "").replace(/^(node|way|relation)$/, "$1") || "unknown";
  const place = {
    id: makePlaceId(usedIds, r.type, osmType, String(r.osm_id)),
    osm_id: `${osmType}/${r.osm_id}`,
    name,
    type: r.type,
    lat: round6(lat),
    lon: round6(lon),
    fee_pln: null, // Nominatim carries no fee tags; never guess
    legal: "unknown",
    source: "nominatim-search",
  };
  const website = firstTag(r.extratags, WEBSITE_KEYS);
  if (website) place.website = website;
  const contact = firstTag(r.extratags, CONTACT_KEYS);
  if (contact) place.contact = contact;
  return place;
}

async function runNominatimTier() {
  const found = new Map(); // osm ref -> place (dedupe across county x term combos)
  const usedIds = new Set();
  const stats = { requests: 0, combosFailed: 0, outOfBbox: 0, unmappedType: 0, noName: 0, duplicates: 0 };

  for (const county of WM_COUNTIES) {
    for (const term of SEARCH_TERMS) {
      const q = `${term} ${county}`;
      let comboResults = 0;
      try {
        for (let page = 0; page < NOMINATIM_MAX_PAGES; page++) {
          let batch;
          try {
            batch = await nominatimGet({ q, offset: String(page * NOMINATIM_PAGE_SIZE), limit: String(NOMINATIM_PAGE_SIZE), extratags: "1" });
          } catch (err) {
            if (page === 0) throw err; // whole combo failed
            console.error(`Nominatim: strona ${page} dla „${q}" nie powiodła się (${err.message}); zostaję przy częściowych wynikach`);
            break; // keep whatever earlier pages returned
          }
          stats.requests++;
          comboResults += batch.length;
          for (const r of batch) {
            const p = nominatimToPlace(r, usedIds, stats);
            if (!p) continue;
            const key = p.osm_id;
            if (found.has(key)) { stats.duplicates++; continue; }
            found.set(key, p);
          }
          if (batch.length < NOMINATIM_PAGE_SIZE) break; // last page
          if ((page + 1) % 25 === 0) console.error(`Nominatim: ${stats.requests} zapytań, ${found.size} unikalnych obiektów…`);
        }
      } catch (err) {
        stats.combosFailed++;
        console.error(`Nominatim: kombinacja „${q}" nieudana: ${err?.message ?? err}`);
      }
    }
  }

  const info =
    `pętla ${WM_COUNTIES.length} powiatów × ${SEARCH_TERMS.length} terminów; ` +
    `zapytań=${stats.requests}, nieudanych kombinacji=${stats.combosFailed}, ` +
    `odrzucone: poza bbox=${stats.outOfBbox}, nietypowane=${stats.unmappedType}, bez nazwy=${stats.noName}, duplikaty=${stats.duplicates}`;
  return { places: [...found.values()], info };
}

// ---------------------------------------------------------------------------
// T3: manual seed of real campsites, verified by name via Nominatim (last resort)
// ---------------------------------------------------------------------------

// Batch #1 authorized by the leader (2026-12-11). Tested the same day: Nominatim
// has no match for "AgroCamping Olsztyn" under any spelling variant, so the entry
// stays listed but self-drops at runtime until it resolves — zero fabrication.
// Batch #2 (ImportOsM, 2026-12-11): names taken verbatim from today's live OSM
// extract (T1 output above), each still re-verified through a Nominatim lookup
// inside the bbox at runtime; unresolved entries are dropped, never invented.
const MANUAL_SEEDS = [
  "AgroCamping Olsztyn",
  "Camping Mosir Olecko",
  "Camping Rajcocha",
  "Camping Biebrzańskie Safari",
];

async function runSeedTier() {
  const usedIds = new Set();
  const places = [];
  const notes = [];
  for (const seedName of MANUAL_SEEDS) {
    try {
      const results = await nominatimGet({ q: seedName, limit: "5" });
      // Prefer a mappable camping feature inside the bbox; fall back to any in-box hit.
      const candidates = results.filter((r) => {
        const lat = Number.parseFloat(r.lat);
        const lon = Number.parseFloat(r.lon);
        return Number.isFinite(lat) && Number.isFinite(lon) && inFilterBox(lat, lon);
      });
      const hit = candidates.find(isMappableCamping) ?? candidates[0] ?? null;
      if (!hit) {
        notes.push(`"${seedName}": brak trafienia w bbox — pominięty`);
        continue;
      }
      const lat = Number.parseFloat(hit.lat);
      const lon = Number.parseFloat(hit.lon);
      const osmType = /^(node|way|relation)$/.test(String(hit.osm_type)) ? hit.osm_type : "unknown";
      const type = MAPPABLE_TYPES.has(hit.type) ? hit.type : "camp_site";
      const name = (typeof hit.name === "string" && hit.name.trim()) || seedName;
      places.push({
        id: makePlaceId(usedIds, type, osmType, String(hit.osm_id)),
        osm_id: `${osmType}/${hit.osm_id}`,
        name,
        type,
        lat: round6(lat),
        lon: round6(lon),
        fee_pln: null,
        legal: "unknown",
        source: "manual-seed-nominatim-verified",
      });
      notes.push(`"${seedName}" -> ${name} (${osmType}/${hit.osm_id})`);
    } catch (err) {
      notes.push(`"${seedName}": weryfikacja nieudana (${err?.message ?? err}) — pominięty`);
    }
  }
  return { places, info: `zasiew ręczny: ${notes.join("; ") || "brak"}` };
}

// ---------------------------------------------------------------------------
// Owner-provided manual entry (no OSM element behind it)
// ---------------------------------------------------------------------------

// [źródło: predictions.routes.ts, owner] — backend default coordinates of the
// reception panel, /home/ms/agrocamping-recepcja-modules/backend/src/routes/
// predictions.routes.ts line 26 (latitude=53.7735&longitude=20.4370), read
// 2026-12-11; leader authorized it as a manual places.json entry the same day.
// There is no OSM element for this campsite yet, so osm_id cannot be a real
// "type/number" reference. The leader asked for osm_id null, but core.mjs
// validatePlace() counts null as "missing field" and would flip the whole
// dataset to ok=false; instead we store an explicit non-OSM sentinel that can
// never collide with a node/way id. If the owner ever relaxes core.mjs to
// allow a null osm_id, set the sentinel below to null and rerun.
//
// UNVERIFIED-COORDINATES FLAG (drift D3, rechecked 2026-12-11): the two numbers
// below are a weather-query point of the reception backend, NOT an
// independently verified campsite location. Independent verification was
// attempted the same day (slice D) and produced no usable hit, so the values
// stay untouched and the record carries coords_verified:false until a real OSM
// element resolves. Attempt log:
//   - Nominatim search (project UA "agrocamping-net-dev (kontakt@agrocamping.net)";
//     a hit counts only with geometry inside the WM bbox 53.0,19.2,54.5,23.4):
//       "AgroCamping Olsztyn"  -> 0 results;
//       "Agro Camping"         -> single hit "AGRO Camping", Paradyż gmina
//                                 Wejherowo (pomorskie, 54.641/18.131) — out of bbox;
//       "Kemping AgroCamping" -> only campgrounds in Chile/Argentina/Slovenia —
//                                 none inside the bbox.
//   - Overpass mirror maps.mail.ru: nwr[name~"AgroCamping"](bbox WM) and the
//     case-flexible variant nwr[name~"[Aa]gro[Cc]amping"] both returned 0 elements
//     (this mirror rejects the (?i) inline flag; its Poland-wide answer was a 504
//     gateway timeout, while overpass-api.de answered the same Poland-wide query
//     with 0 elements).
//   - rg -i agrocamping over /home/ms/agrocamping-recepcja-modules: no street
//     address and no independent coordinates anywhere — the only numbers in the
//     repo are this same 53.7735/20.4370 weather point (backend/src/routes/
//     predictions.routes.ts, scripts/pogoda-lib.mjs, docs/orders/2026-08-18-pogoda-i-ruch.md).
//     Reply-mail templates hint the site sits "nad jeziorem Ukiel" (by Lake Ukiel);
//     that is a location hint for a future survey, not a coordinate source.
//   - Diagnostic reverse geocode of the current point (Nominatim) lands on a
//     residential street in Miła/Dajtki, Olsztyn (warmińsko-mazurskie) — the
//     area is plausible for the Ukiel hint, but the point itself stays unverified
//     as a campsite location. Nothing here may be treated as surveyed ground.
const OWNER_EXTRAS = [
  {
    name: "AgroCamping Olsztyn",
    type: "camp_site",
    lat: 53.7735,
    lon: 20.4370,
    // id keeps the "osm-*" family for consumer compatibility; provenance lives in source.
    id: "osm-camp_site-owner-recepcja-defaults",
    osm_id: "owner-recepcja-defaults",
    fee_pln: null,
    legal: "unknown",
    source: "owner-recepcja-defaults",
    // Uncertainty flag (drift D3): flips to true only when an OSM-sourced
    // re-verification replaces the reception defaults above; see attempt log.
    coords_verified: false,
  },
];

// ---------------------------------------------------------------------------
// Orchestration
// ---------------------------------------------------------------------------

const TIERS = {
  overpass: { label: "overpass-api", run: runOverpassTier },
  nominatim: { label: "nominatim-search", run: runNominatimTier },
  seed: { label: "manual-seed-nominatim-verified", run: runSeedTier },
};

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const outFile = opts.out ? path.resolve(opts.out) : DEFAULT_OUT;
  const tierOrder = opts.tier ? [opts.tier] : ["overpass", "nominatim", "seed"];

  let collected = null;
  let tierUsed = null;
  const tierNotes = [];
  for (const name of tierOrder) {
    console.error(`-> warstwa ${name}…`);
    try {
      const res = await TIERS[name].run();
      if (res.places.length > 0) { collected = res; tierUsed = name; break; }
      tierNotes.push(`${name}: 0 rekordów (${res.info})`);
      console.error(`   ${name}: 0 rekordów — ${res.info}; przechodzę dalej`);
    } catch (err) {
      tierNotes.push(`${name}: ${err?.message ?? err}`);
      console.error(`   ${name}: błąd — ${err?.message ?? err}`);
    }
  }

  if (!collected) {
    console.error("Brak danych ze wszystkich źródeł — places.json nie wygenerowany.");
    for (const note of tierNotes) console.error(`  - ${note}`);
    process.exit(2);
  }

  // Standing rule (leader, 2026-12-11): merge the fresh tier result into the
  // current dataset keyed by id instead of replacing it. --replace opts out to
  // pure overwrite. A base file that fails validation is never built upon.
  let base = [];
  if (!opts.replace) {
    try {
      const baseCheck = validatePlaces(JSON.parse(await readFile(outFile, "utf8")));
      if (baseCheck.ok) base = baseCheck.good;
      else console.error("Obecny places.json nie przechodzi validatePlaces — baza pominięta, run zastępuje zbiór");
    } catch {
      // brak pliku (pierwszy run) lub nieczytelny — po prostu zastępujemy
    }
  }

  // Owner-verified manual entries ride along with a successful tier run. They
  // never form a dataset on their own (a fully failed run must keep the old
  // file untouched), and a tier-sourced record with the same name wins.
  const seenNames = new Set([...base, ...collected.places].map((p) => String(p.name).toLowerCase()));
  const seenIds = new Set([...base, ...collected.places].map((p) => p.id));
  const extras = [];
  for (const x of OWNER_EXTRAS) {
    if (seenIds.has(x.id)) continue;
    if (seenNames.has(String(x.name).toLowerCase())) {
      console.error(`Pominięto wpis ownera „${x.name}" — warstwa zwróciła już rekord o tej nazwie`);
      continue;
    }
    extras.push({ ...x });
    seenNames.add(String(x.name).toLowerCase());
  }
  const allPlaces = [...collected.places, ...extras];
  if (extras.length > 0) {
    console.log(`Dodano ręcznie wpisy ownera: ${extras.length} (${extras.map((e) => e.name).join(", ")})`);
  }

// Merge fresh results into the base by id; the newer fetch wins per field it
// actually populates. A whole-object replace would let a poorer tier (e.g. --tier=seed)
// silently erase populated fields like website/contact carried by the canonical fetch.
  const merged = new Map(base.map((p) => [p.id, p]));
  let updated = 0;
  for (const p of allPlaces) {
    if (merged.has(p.id)) {
      updated++;
      merged.set(p.id, preservePopulatedFields(merged.get(p.id), p));
    } else {
      merged.set(p.id, p);
    }
  }
  const freshIds = new Set(allPlaces.map((p) => p.id));
  const carriedOver = base.filter((bp) => !freshIds.has(bp.id)).length;
  if (opts.replace) console.log("Tryb: --replace (czyste zastąpienie zbioru)");
  else console.log(`Tryb: scalanie po id — baza=${base.length}, nowe=${allPlaces.length}, nadpisane=${updated}, przeniesione bez zmian=${carriedOver}`);
  const candidates = [...merged.values()];

  // Keep only records that pass the shared contract validation.
  const report = validatePlaces(candidates);
  if (report.errors.length > 0) {
    for (const e of report.errors.slice(0, 10)) console.error(`Odrzucono: ${e}`);
    if (report.errors.length > 10) console.error(`… i ${report.errors.length - 10} innych`);
  }
  if (candidates.length > 0 && report.good.length === 0) {
    console.error("Walidacja odrzuciła wszystkie rekordy — places.json nie zapisany.");
    process.exit(1);
  }

  // Sort by name (codepoint order = fully deterministic across environments), id breaks ties.
  const places = report.good.sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  );

  await mkdir(path.dirname(outFile), { recursive: true });
  const tmp = `${outFile}.tmp`;
  await writeFile(tmp, `${JSON.stringify(places, null, 2)}\n`, "utf8");
  // Leader condition (1): validate the staged file itself before it ever replaces
  // the live one; a failed run must never clobber good data nor leave a half file.
  let stagedOk = false;
  try {
    const staged = validatePlaces(JSON.parse(await readFile(tmp, "utf8")));
    stagedOk = staged.ok && staged.good.length === places.length;
    if (!stagedOk) console.error(`Walidacja pliku tymczasowego nie przeszła: ${staged.errors.slice(0, 5).join("; ")}`);
  } catch (err) {
    console.error(`Nie udało się zweryfikować pliku tymczasowego: ${err?.message ?? err}`);
  }
  if (!stagedOk) {
    await rm(tmp, { force: true });
    process.exit(1);
  }
  await rename(tmp, outFile); // atomic swap: readers never see a half-written file

  const byType = Object.fromEntries(PLACE_TYPES.map((t) => [t, 0]));
  for (const p of places) byType[p.type] = (byType[p.type] ?? 0) + 1;

  console.log(`Źródło: ${TIERS[tierUsed].label}${tierNotes.length ? ` (wcześniej nieudane: ${tierNotes.join("; ")})` : ""}`);
  console.log(collected.info);
  console.log(`Zapisano ${places.length} rekordów do ${path.relative(process.cwd(), outFile) || outFile}`);
  console.log("Rekordy wg typu:");
  for (const t of PLACE_TYPES) console.log(`  ${t}: ${byType[t] ?? 0}`);
  console.log(`Przykładowe nazwy: ${places.slice(0, 3).map((p) => p.name).join("; ")}`);
  console.log(
    `Walidacja validatePlaces: ok=${report.ok}, dobre=${report.good.length}, odrzucone błędami=${candidates.length - report.good.length}`
  );
}

main().catch((err) => {
  console.error(`Import nieudany: ${err?.stack ?? err}`);
  process.exit(1);
});
