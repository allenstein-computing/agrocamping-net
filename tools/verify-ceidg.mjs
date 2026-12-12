#!/usr/bin/env node
// CEIDG evidence lookup for ranked places (fleet wave 2, slice 6).
// Contract: docs/research/ceidg-api-spec.md (research 2026-12-11).
//
// Only official programmatic route is API v3 Hurtowni danych CEIDG (dane.biznes.gov.pl),
// Bearer-JWT authorized (spec sections 2, 7). There is NO official offline batch dump
// (spec section 3), so without a token the run exits 2.
// A hit is a HINT (podpowiedź), never confirmation of legal status (fleet contract).
//
// Usage: node tools/verify-ceidg.mjs [--dry-run] [--limit=N]
//   --dry-run   only logs the planned run (no network, no writes)
//   --limit=N   process only the first N places (smoke testing)
// Env: CEIDG_JWT — JWT token for API v3 (required for a real run).

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SPEC_PATH = path.join(ROOT, "docs", "research", "ceidg-api-spec.md");
const PLACES_PATH = path.join(ROOT, "data", "places.json");
const OUT_PATH = path.join(ROOT, "data", "verification-ceidg.json");
const API_BASE = "https://dane.biznes.gov.pl/api/ceidg/v3";

const SPEC_RETRIES = 5;          // brief: co 60 s maks. 5 prób
const SPEC_RETRY_MS = 60_000;
const REQ_INTERVAL_MS = 1_000;   // 1 req/s (spec section 7)
const BACKOFF_429_MS = 180_000;  // spec 2.5/7: no requests during the break
const BACKOFF_ERR_MS = 10_000;
const MAX_ATTEMPTS = 3;
const PAGE_LIMIT = 25;           // API default per spec 2.3
const MAX_PAGES = 4;

function parseArgs(argv) {
  const opts = { dryRun: false, limit: null };
  for (const arg of argv) {
    if (arg === "--dry-run") opts.dryRun = true;
    else if (arg === "-h" || arg === "--help") { opts.help = true; }
    else if (arg.startsWith("--limit=")) {
      const n = Number(arg.slice("--limit=".length));
      if (!Number.isInteger(n) || n < 1) throw new Error("--limit wymaga dodatniej liczby całkowitej");
      opts.limit = n;
    } else throw new Error(`nieznana opcja: ${arg}`);
  }
  return opts;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Normalize for name matching (spec 7.3): diacritics, case, whitespace.
function normalizeName(s) {
  return String(s ?? "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/\s+/g, " ").trim();
}

// Spec gate: file must exist (non-empty). Real mode retries 5x/60 s; dry-run probes once.
async function readSpec(dryRun) {
  for (let attempt = 1; attempt <= SPEC_RETRIES; attempt++) {
    try {
      const txt = await readFile(SPEC_PATH, "utf8");
      if (txt.trim().length > 0) return true;
    } catch { /* not there yet */ }
    if (dryRun || attempt === SPEC_RETRIES) break;
    console.log(`spec CEIDG nie gotowy (próba ${attempt}/${SPEC_RETRIES}); ponownie za 60 s...`);
    await sleep(SPEC_RETRY_MS);
  }
  return false;
}

async function fetchFirmyPage(url, token) {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
  });
  if (res.status === 204) return { status: 204, body: null }; // empty result, not an error
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}

// One name -> {hit, regon} or throws {fatal:true} on 401/403.
async function searchName(name, token, pace) {
  let lastNote = "";
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const qs = new URLSearchParams();
    qs.append("nazwa[]", name);
    qs.append("limit", String(PAGE_LIMIT));
    qs.append("page", "0");
    let url = `${API_BASE}/firmy?${qs}`;
    try {
      await pace();
      let pagesFetched = 0;
      const entries = [];
      while (url && pagesFetched < MAX_PAGES) {
        const { status, body } = await fetchFirmyPage(url, token);
        pagesFetched++;
        if (status === 401 || status === 403) {
          const err = new Error(`API odrzuciło autoryzację (HTTP ${status}) — token/uguprawnienia; szczegóły: docs/research/ceidg-api-spec.md sekcja 2.1`);
          err.fatal = true;
          throw err;
        }
        if (status === 204 || status === 404) break; // no data / bad id
        if (status === 429) {
          lastNote = "429 — przerwa 180 s";
          console.log(`  rate-limit (429) dla „${name}”; przerwa 180 s, bez żądań w trakcie...`);
          await sleep(BACKOFF_429_MS);
          continue; // retry same page after the break (attempt budget applies)
        }
        if (status !== 200 || !body) {
          lastNote = `nieoczekiwany HTTP ${status}`;
          await sleep(BACKOFF_ERR_MS);
          continue;
        }
        if (Array.isArray(body.firmy)) entries.push(...body.firmy);
        url = body.links?.next ?? null;
      }
      if (lastNote.startsWith("nieoczekiwany") || lastNote === "429 — przerwa 180 s") {
        if (attempt === MAX_ATTEMPTS) throw new Error(`brak stabilnej odpowiedzi dla „${name}” (${lastNote})`);
        continue;
      }
      // Match: normalized equality or containment in either direction (spec 7.3:
      // nazwa[] semantics untested — treat list results as candidates).
      const q = normalizeName(name);
      let match = null;
      for (const e of entries) {
        const n = normalizeName(e.nazwa);
        if (n && (n === q || n.includes(q) || q.includes(n))) { match = e; break; }
      }
      const regon = match ? (match.wlasciciel?.regon ?? match.regon ?? null) : null;
      return { hit: Boolean(match), regon: regon == null ? null : String(regon) };
    } catch (err) {
      if (err.fatal) throw err;
      lastNote = err.message;
      if (attempt === MAX_ATTEMPTS) throw new Error(`żądanie nie powiodło się dla „${name}”: ${err.message}`);
      await sleep(BACKOFF_ERR_MS);
    }
  }
  throw new Error(`wyczerpane próby dla „${name}” (${lastNote})`);
}

function printHelp() {
  console.log(`Użycie: node tools/verify-ceidg.mjs [--dry-run] [--limit=N]

Weryfikacja dowodów CEIDG dla miejsc z data/places.json (API v3 Hurtowni danych,
wymaga zmiennej środowiskowej CEIDG_JWT). Wynik: data/verification-ceidg.json
[{place_id, hit, regon, query_date}]. Trafienie (hit) to PODPOWIEDŃ, nie
potwierdzenie statusu prawnego.

  --dry-run   tylko loguje zaplanowane zapytania (bez sieci, bez zapisu)
  --limit=N   przetwarzaj tylko pierwsze N miejsc (test)

Szczegóły API i prawne: docs/research/ceidg-api-spec.md`);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) { printHelp(); return 0; }

  const specReady = await readSpec(opts.dryRun);
  if (!specReady) {
    console.error("BŁĄD: docs/research/ceidg-api-spec.md nie istnieje po 5 próbach (co 60 s).");
    console.error("Ścieżka alternatywna (offline dump): wg sekcji 3 specu oficjalny wsadowy");
    console.error("dump CEIDG nie istnieje — jedyne bazy offline to komercyjne i płatne.");
    console.error("Exit 2.");
    return 2;
  }
  console.log(`Spec CEIDG: OK (${path.relative(ROOT, SPEC_PATH)})`);

  let places;
  try {
    places = JSON.parse(await readFile(PLACES_PATH, "utf8"));
  } catch (err) {
    console.error(`BŁĄD: nie można odczytać ${PLACES_PATH}: ${err.message}`);
    return 2;
  }
  if (!Array.isArray(places)) {
    console.error("BŁĄD: data/places.json musi być tablicą miejsc.");
    return 2;
  }
  if (opts.limit != null) places = places.slice(0, opts.limit);
  console.log(`Miejsca do sprawdzenia: ${places.length} (źródło: data/places.json)`);

  if (opts.dryRun) {
    const tokenSet = Boolean(process.env.CEIDG_JWT);
    console.log(`Tryb --dry-run: tylko logowanie, bez żądań i bez zapisu.`);
    console.log(`CEIDG_JWT: ${tokenSet ? "ustawione" : "BRAK (realny run wymaga tokenu)"}`);
    console.log(`Plan: GET ${API_BASE}/firmy?nazwa[]=<nazwa>, 1 req/s, output ${path.relative(ROOT, OUT_PATH)}`);
    for (const [i, p] of places.entries()) {
      console.log(`  [${i + 1}/${places.length}] ${p.id} — „${p.name}” (zapytanie: ${JSON.stringify(normalizeName(p.name))})`);
    }
    console.log("Przypomnienie: hit = PODPOWIEDŃ, nie potwierdzenie statusu prawnego.");
    return 0;
  }

  const token = process.env.CEIDG_JWT;
  if (!token) {
    console.error("BŁĄD: brak tokenu CEIDG_JWT. Oficjalny offline dump CEIDG nie istnieje");
    console.error("(spec sekcja 3) — jedyna droga to API v3 z tokenem JWT (spec sekcja 2.1:");
    console.error("konto Biznes.gov.pl + wniosek o uprawnienia). Exit 2.");
    return 2;
  }

  let lastRequestAt = 0;
  const pace = async () => {
    const wait = lastRequestAt + REQ_INTERVAL_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastRequestAt = Date.now();
  };

  const queryDate = new Date().toISOString().slice(0, 10);
  const records = [];
  const failures = [];
  let hits = 0;

  for (const [i, p] of places.entries()) {
    process.stdout.write(`[${i + 1}/${places.length}] ${p.id} — „${p.name}”... `);
    try {
      const { hit, regon } = await searchName(p.name, token, pace);
      records.push({ place_id: p.id, hit, regon, query_date: queryDate });
      if (hit) hits++;
      console.log(hit ? `HIT (podpowiedź)${regon ? `, regon=${regon}` : ""}` : "brak trafienia");
    } catch (err) {
      if (err.fatal) { console.error(`\nBŁĄD: ${err.message}`); return 2; }
      console.log(`BŁĄD: ${err.message}`);
      failures.push(p.id);
    }
  }

  console.log("\nPodsumowanie:");
  console.log(`  sprawdzone: ${records.length}, trafienia (PODPOWIEDZI): ${hits}, błędy: ${failures.length}`);
  if (failures.length > 0) {
    console.error(`Nie zapisano ${path.relative(ROOT, OUT_PATH)} — częściowe dowody gorzej niż brak.`);
    console.error(`Ponów po usunięciu przeszkód (błędy: ${failures.join(", ")}). Exit 1.`);
    return 1;
  }
  await writeFile(OUT_PATH, JSON.stringify(records, null, 2) + "\n", "utf8");
  console.log(`Zapisano ${path.relative(ROOT, OUT_PATH)} (${records.length} rekordów, query_date=${queryDate}).`);
  console.log("Hit = PODPOWIEDŃ, nie potwierdzenie statusu prawnego (kontrakt floty).");
  return 0;
}

main().then((code) => process.exit(code)).catch((err) => {
  console.error(`BŁĄD: ${err.message}`);
  process.exit(2);
});