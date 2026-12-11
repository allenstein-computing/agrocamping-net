// tools/provision-tenants.mjs
// Build the tenant registry (data/tenants/registry.json) from data/places.json.
// One registry entry per camp_site / caravan_site place:
//   {slug, name, place_id, lat, lon}
// Slugs come from core.tenantSlug (transliterated name + osm_id suffix), so the
// script is idempotent: same inputs -> byte-identical output, always sorted by slug.
// It NEVER creates tenant state files (those appear lazily on the first arrival
// write) and NEVER touches passwords — see docs/TENANTS.md.
//
// Usage: node tools/provision-tenants.mjs [--places <path>] [--out <path>]
// Exit codes: 0 = ok (including "places.json missing" -> empty registry), 1 = error.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { tenantSkeleton, validatePlaces } from "./lib/core.mjs";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_PLACES = resolve(REPO_ROOT, "data/places.json");
const DEFAULT_OUT = resolve(REPO_ROOT, "data/tenants/registry.json");

// Only these place types get a reception panel.
const PANEL_TYPES = new Set(["camp_site", "caravan_site"]);

function fail(msg) {
  console.error(`provision-tenants: ${msg}`);
  process.exit(1);
}

// Mirrors the slug charset enforced by core.validateTenant; used only to warn
// when an upstream osm_id leaks characters (e.g. "node/303") into the slug.
const SLUG_CHARSET = /^[a-z0-9-]+$/;

// Pure: map a places dataset to sorted registry entries.
// Returns { entries, warnings }. Records failing validation are reported and skipped.
// Throws on duplicate slugs (defensive: place ids are unique, so slugs must be too).
export function buildRegistry(list) {
  const warnings = [];
  const { ok, errors, good } = validatePlaces(list);
  if (!ok) for (const e of errors) warnings.push(e);
  const seen = new Set();
  const entries = [];
  for (const p of good) {
    if (!PANEL_TYPES.has(p.type)) continue; // pitch / wild places have no panel
    const { slug, name, place_id, lat, lon } = tenantSkeleton(p);
    if (seen.has(slug)) {
      throw new Error(`duplicate slug "${slug}" (place ${p.id}) — fix places.json before provisioning`);
    }
    seen.add(slug);
    if (!SLUG_CHARSET.test(slug)) {
      warnings.push(
        `slug "${slug}" (place ${p.id}) contains characters outside [a-z0-9-] — ` +
          `osm_id likely leaked into core.tenantSlug; such tenants will fail validateTenant`,
      );
    }
    entries.push({ slug, name, place_id, lat, lon });
  }
  entries.sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  return { entries, warnings };
}

function main(argv) {
  let placesPath = DEFAULT_PLACES;
  let outPath = DEFAULT_OUT;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--places" && argv[i + 1]) placesPath = resolve(argv[++i]);
    else if (argv[i] === "--out" && argv[i + 1]) outPath = resolve(argv[++i]);
    else fail(`unknown argument: ${argv[i]} (allowed: --places <path>, --out <path>)`);
  }

  if (!existsSync(placesPath)) {
    // No import yet: keep any existing registry intact, but make sure an empty
    // one exists so the API always has a file to read. The integrator reruns
    // this script after the OSM importer lands data/places.json.
    if (!existsSync(outPath)) {
      mkdirSync(dirname(outPath), { recursive: true });
      writeFileSync(outPath, "[]\n");
      console.log(`provision-tenants: utworzono pusty rejestr ${outPath}`);
    }
    console.log("places.json brak — rejestr pusty");
    return 0;
  }

  let raw;
  try {
    raw = JSON.parse(readFileSync(placesPath, "utf8"));
  } catch (err) {
    fail(`${placesPath}: nie da się sparsować JSON (${err.message})`);
  }
  if (!Array.isArray(raw)) fail(`${placesPath}: oczekiwano tablicy miejsc, otrzymano ${typeof raw}`);

  let built;
  try {
    built = buildRegistry(raw);
  } catch (err) {
    fail(err.message);
  }
  for (const w of built.warnings) console.warn(`provision-tenants: ostrzeżenie: ${w}`);

  let prev = [];
  if (existsSync(outPath)) {
    try {
      const parsed = JSON.parse(readFileSync(outPath, "utf8"));
      if (Array.isArray(parsed)) prev = parsed;
    } catch {
      // Corrupt existing registry: overwritten below.
    }
  }

  const next = JSON.stringify(built.entries, null, 2) + "\n";
  const current = existsSync(outPath) ? readFileSync(outPath, "utf8") : null;
  if (current === next) {
    console.log(`provision-tenants: rejestr bez zmian (${built.entries.length} wpisów)`);
    return 0;
  }

  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, next);
  const prevSlugs = new Set(prev.map((e) => e && e.slug));
  const added = built.entries.filter((e) => !prevSlugs.has(e.slug)).length;
  const removed = prev.filter((e) => e && !new Set(built.entries.map((x) => x.slug)).has(e.slug)).length;
  console.log(
    `provision-tenants: zapisano ${outPath} — ${built.entries.length} wpisów (+${added} dodanych, -${removed} usuniętych)`,
  );
  return 0;
}

process.exitCode = main(process.argv.slice(2));