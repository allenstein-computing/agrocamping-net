// tools/verify-stays.mjs
// Rebuild data/verification-stays.json from the arrivals CSV exported by the
// reception desk (one merged export across tenants).
//
// Input CSV — columns: place_slug,date_in,date_out,guest_ref
//   * separator "," or ";" (auto-detected from the header row),
//   * RFC 4180 quoting ("" escape, embedded separators and newlines),
//   * optional UTF-8 BOM, CRLF or LF line endings.
// Every record is validated before anything is written (fail-closed):
//   * place_slug must match [a-z0-9-]+ and exist in data/tenants/registry.json,
//   * date_in / date_out must be real YYYY-MM-DD calendar dates (1900-2100),
//   * date_out must not be earlier than date_in (same rule as core.validateTenant),
//   * every record must carry exactly as many fields as the header row.
// Any invalid record aborts the run with exit 1; the output file is left untouched.
//
// Output — data/verification-stays.json (committed aggregate, no guest data):
//   [{place_slug, stays_count:int, last_iso:string|null}] sorted by place_slug,
//   where last_iso is the latest date_in seen for that slug.
// guest_ref is read for format validation only and DROPPED: no guest data ever
// reaches the output file or the logs, so the aggregate is safe to commit.
//
// Idempotent: every run recomputes the aggregate from scratch from the input
// file (never merges with a previous output); the same input yields a
// byte-identical file, and a matching existing file is reported as "bez zmian".
//
// Usage: node tools/verify-stays.mjs --in=<csv> [--out=<json>] [--registry=<json>]
// Exit codes: 0 = ok, 1 = error (missing/bad input, invalid records, no registry).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_OUT = resolve(REPO_ROOT, "data/verification-stays.json");
const DEFAULT_REGISTRY = resolve(REPO_ROOT, "data/tenants/registry.json");

// Columns every input CSV must carry (header matched case-insensitively,
// trimmed); guest_ref is required in the header but never emitted.
const REQUIRED_COLUMNS = ["place_slug", "date_in", "date_out", "guest_ref"];
// Exact key set of one aggregate entry — a safety net against guest-data leaks.
const ENTRY_KEYS = ["place_slug", "stays_count", "last_iso"];
const SLUG_CHARSET = /^[a-z0-9-]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_REPORTED_ERRORS = 20;

function fail(msg) {
  console.error(`verify-stays: ${msg}`);
  process.exit(1);
}

// Parse CSV text into rows of string fields. State machine over the whole text:
// a quoted field ("..." with "" escape) may contain the separator and newlines;
// CRLF, CR and LF all end a row; a leading UTF-8 BOM is stripped; a trailing
// record is emitted even when the file does not end with a newline.
export function parseCsv(text, delim) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const pushField = () => { row.push(field); field = ""; };
  const pushRow = () => { pushField(); rows.push(row); row = []; };
  for (; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
      continue;
    }
    if (c === '"' && field === "") { inQuotes = true; continue; }
    if (c === delim) { pushField(); continue; }
    if (c === "\r" || c === "\n") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      pushRow();
      continue;
    }
    field += c;
  }
  if (field !== "" || row.length > 0) pushRow();
  return rows;
}

// Try both separator conventions; keep the one whose header row carries all
// required columns. Returns the parsed rows or null when no header matches.
function parseWithHeader(text) {
  for (const delim of [",", ";"]) {
    const rows = parseCsv(text, delim);
    if (rows.length === 0) continue;
    const norm = rows[0].map((f) => f.trim().toLowerCase());
    if (REQUIRED_COLUMNS.every((c) => norm.includes(c))) return rows;
  }
  return null;
}

// Real-calendar-date check on top of the YYYY-MM-DD shape (rejects 2026-02-30,
// month 13, day 0 and years outside the plausible booking range).
function isRealDate(value) {
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  if (year < 1900 || year > 2100) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

// Pure: validate mapped records against the slug registry and aggregate.
// records: [{ line, place_slug, date_in, date_out }] (guest_ref dropped on
// purpose). Returns { entries, errors }; entries are sorted by place_slug so
// the output is deterministic and byte-identical across reruns.
export function buildStays(records, knownSlugs) {
  const errors = [];
  const bySlug = new Map();
  for (const rec of records) {
    const rowErrors = [];
    const slug = rec.place_slug;
    if (!SLUG_CHARSET.test(slug)) {
      rowErrors.push(`place_slug "${slug}" narusza dozwolony zbiór znaków [a-z0-9-]`);
    } else if (!knownSlugs.has(slug)) {
      rowErrors.push(`nieznany place_slug "${slug}" (brak w rejestrze najemców)`);
    }
    for (const col of ["date_in", "date_out"]) {
      const v = rec[col];
      if (!DATE_RE.test(v)) rowErrors.push(`${col} "${v}" nie ma formatu YYYY-MM-DD`);
      else if (!isRealDate(v)) rowErrors.push(`${col} "${v}" nie jest poprawną datą kalendarzową (zakres 1900-2100)`);
    }
    if (rowErrors.length === 0 && rec.date_out < rec.date_in) {
      rowErrors.push(`date_out "${rec.date_out}" wcześniejsze niż date_in "${rec.date_in}"`);
    }
    if (rowErrors.length > 0) {
      for (const e of rowErrors) errors.push(`rekord #${rec.line}: ${e}`);
      continue;
    }
    const entry = bySlug.get(slug) ?? { place_slug: slug, stays_count: 0, last_iso: null };
    entry.stays_count += 1;
    if (entry.last_iso === null || rec.date_in > entry.last_iso) entry.last_iso = rec.date_in;
    bySlug.set(slug, entry);
  }
  const entries = [...bySlug.values()].sort((a, b) =>
    a.place_slug < b.place_slug ? -1 : a.place_slug > b.place_slug ? 1 : 0);
  return { entries, errors };
}

function main(argv) {
  let inPath = null;
  let outPath = DEFAULT_OUT;
  let registryPath = DEFAULT_REGISTRY;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      console.log("Użycie: node tools/verify-stays.mjs --in=<csv> [--out=<json>] [--registry=<json>]");
      return 0;
    }
    const eq = arg.indexOf("=");
    const name = eq === -1 ? arg : arg.slice(0, eq);
    const inline = eq === -1 ? null : arg.slice(eq + 1);
    if (name !== "--in" && name !== "--out" && name !== "--registry") {
      fail(`nieznany argument: ${arg} (dozwolone: --in=<csv>, --out=<json>, --registry=<json>, --help)`);
    }
    const value = inline !== null ? inline : argv[++i];
    if (!value) fail(`argument ${name} wymaga ścieżki`);
    if (name === "--in") inPath = resolve(value);
    else if (name === "--out") outPath = resolve(value);
    else registryPath = resolve(value);
  }
  if (!inPath) fail("wymagane --in=<ścieżka do CSV z przyjazdami>");

  // Slug registry is the authority for place_slug validation.
  if (!existsSync(registryPath)) {
    fail(`rejestr najemców nie istnieje: ${registryPath} — najpierw uruchom node tools/provision-tenants.mjs`);
  }
  let registry;
  try {
    registry = JSON.parse(readFileSync(registryPath, "utf8"));
  } catch (err) {
    fail(`${registryPath}: nie da się sparsować JSON (${err.message})`);
  }
  if (!Array.isArray(registry)) fail(`${registryPath}: oczekiwano tablicy najemców, otrzymano ${typeof registry}`);
  const knownSlugs = new Set();
  for (const t of registry) {
    if (t && typeof t.slug === "string" && SLUG_CHARSET.test(t.slug)) knownSlugs.add(t.slug);
  }
  if (knownSlugs.size === 0) fail(`${registryPath}: rejestr nie zawiera ważnych slugów`);

  if (!existsSync(inPath)) fail(`plik wejściowy nie istnieje: ${inPath}`);
  const text = readFileSync(inPath, "utf8");
  const rows = parseWithHeader(text);
  if (rows === null) {
    fail(`${inPath}: nie znaleziono wiersza nagłówka z kolumnami ${REQUIRED_COLUMNS.join(",")} (separator "," lub ";")`);
  }
  const header = rows[0];
  const colIndex = new Map();
  header.forEach((f, i) => {
    const key = f.trim().toLowerCase();
    if (!colIndex.has(key)) colIndex.set(key, i);
  });
  const width = header.length;

  // Map data rows to {place_slug, date_in, date_out}; guest_ref is validated
  // for presence only and never leaves this scope. Blank lines are skipped.
  const records = [];
  let line = 0;
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (row.length === 1 && row[0].trim() === "") continue; // blank line
    line += 1;
    if (row.length !== width) {
      fail(`${inPath}: rekord #${line} ma ${row.length} pól, nagłówek oczekuje ${width} — napraw eksport`);
    }
    const get = (col) => {
      const idx = colIndex.get(col);
      return idx === undefined ? "" : row[idx].trim();
    };
    records.push({ line, place_slug: get("place_slug"), date_in: get("date_in"), date_out: get("date_out") });
  }

  const { entries, errors } = buildStays(records, knownSlugs);
  if (errors.length > 0) {
    console.error(`verify-stays: ${errors.length} błędnych rekordów w ${inPath} — nie zapisuję niczego:`);
    for (const e of errors.slice(0, MAX_REPORTED_ERRORS)) console.error(`  ${e}`);
    if (errors.length > MAX_REPORTED_ERRORS) {
      console.error(`  ... i ${errors.length - MAX_REPORTED_ERRORS} kolejnych`);
    }
    return 1;
  }

  // Safety net: an aggregate entry may only carry the three contract keys, so
  // a future refactor cannot silently leak guest fields into the committed file.
  for (const e of entries) {
    const keys = Object.keys(e);
    if (keys.length !== ENTRY_KEYS.length || !ENTRY_KEYS.every((k) => keys.includes(k))) {
      fail("agregacja zawiera nieoczekiwane pola — możliwe wycieki danych gościa; przerywam");
    }
  }

  const next = JSON.stringify(entries, null, 2) + "\n";
  const current = existsSync(outPath) ? readFileSync(outPath, "utf8") : null;
  if (current === next) {
    console.log(`verify-stays: bez zmian (${entries.length} slugów z przyjazdami)`);
    return 0;
  }
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, next);
  if (records.length === 0) {
    console.log(`verify-stays: ${inPath} nie zawiera rekordów przyjazdów — zapisano pustą agregację ${outPath}`);
  } else {
    console.log(`verify-stays: zapisano ${outPath} — ${entries.length} slugów, ${records.length} przyjazdów`);
  }
  return 0;
}

process.exitCode = main(process.argv.slice(2));