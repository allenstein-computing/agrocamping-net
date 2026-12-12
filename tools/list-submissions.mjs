// tools/list-submissions.mjs
// List onboarding submissions recorded by POST /api/profiles under
// data/submissions/<stamp>-<slug>.json: one line per record with id, name and
// date (receivedAt). METADATA ONLY — submission content (email, photos,
// calendar) is parsed but never printed: each row picks exactly three fields
// from the record object, so nothing beyond those columns can reach stdout or
// logs. Corrupted single records are skipped with a stderr warning; the rest
// still print (same behaviour as GET /api/profiles on the server).
//
// Usage: node tools/list-submissions.mjs [--dir=<katalog>] [--help]
//   --dir  submissions directory; defaults to <repo>/data/submissions.
// Exit codes: 0 = ok (a missing or empty directory is a valid empty listing),
//             1 = bad arguments or unreadable directory.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_DIR = resolve(REPO_ROOT, "data/submissions");
const EMPTY = "—";

function fail(msg) {
  console.error(`list-submissions: ${msg}`);
  process.exit(1);
}

// Keep one record on one terminal line: tabs/newlines inside values would break
// the column alignment.
function oneLine(value) {
  return String(value).replace(/[\t\n\r]+/g, " ").trim();
}

function pad(value, width) {
  return value + " ".repeat(Math.max(0, width - value.length));
}

function main(argv) {
  let dir = DEFAULT_DIR;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      console.log("Użycie: node tools/list-submissions.mjs [--dir=<katalog zgłoszeń>] [--help]");
      return 0;
    }
    const eq = arg.indexOf("=");
    const name = eq === -1 ? arg : arg.slice(0, eq);
    const inline = eq === -1 ? null : arg.slice(eq + 1);
    if (name !== "--dir") {
      fail(`nieznany argument: ${arg} (dozwolone: --dir=<katalog>, --help)`);
    }
    const value = inline !== null ? inline : argv[++i];
    if (!value) fail("argument --dir wymaga ścieżki");
    dir = resolve(value);
  }

  // A missing directory simply means nothing was ever submitted (the server's
  // admin listing behaves the same way); the path is printed so a typo stays visible.
  if (!existsSync(dir)) {
    console.log(`list-submissions: brak katalogu ${dir} — nie ma zgłoszeń na record.`);
    return 0;
  }

  let entries;
  try {
    entries = readdirSync(dir);
  } catch (err) {
    fail(`${dir}: nie da się odczytać katalogu (${err.message})`);
  }

  const rows = [];
  let skipped = 0;
  for (const entry of entries.sort()) {
    if (!entry.endsWith(".json")) continue;
    let rec;
    try {
      rec = JSON.parse(readFileSync(join(dir, entry), "utf8"));
    } catch {
      skipped += 1;
      console.error(`list-submissions: pominięto uszkodzone zgłoszenie ${entry}`);
      continue;
    }
    if (!rec || typeof rec !== "object" || Array.isArray(rec)) {
      skipped += 1;
      console.error(`list-submissions: pominięto nieobsługiwany rekord ${entry}`);
      continue;
    }
    rows.push({
      // id falls back to the file name, exactly like the server listing; sorting
      // uses the raw receivedAt so display placeholders never reorder rows.
      id: typeof rec.id === "string" && rec.id !== "" ? oneLine(rec.id) : basename(entry, ".json"),
      name: typeof rec.name === "string" && rec.name.trim() !== "" ? oneLine(rec.name) : EMPTY,
      dateRaw: typeof rec.receivedAt === "string" ? rec.receivedAt : "",
      date: typeof rec.receivedAt === "string" && rec.receivedAt !== "" ? oneLine(rec.receivedAt) : EMPTY,
    });
  }

  // Newest first; ties broken by id — same ordering as GET /api/profiles.
  rows.sort((a, b) => b.dateRaw.localeCompare(a.dateRaw) || a.id.localeCompare(b.id));

  if (rows.length === 0) {
    console.log(`list-submissions: brak zgłoszeń w ${dir}.`);
  } else {
    const widths = [
      Math.max("ID".length, ...rows.map((r) => r.id.length)),
      Math.max("NAZWA".length, ...rows.map((r) => r.name.length)),
      Math.max("DATA".length, ...rows.map((r) => r.date.length)),
    ];
    console.log(`${pad("ID", widths[0])}  ${pad("NAZWA", widths[1])}  ${pad("DATA", widths[2])}`);
    for (const r of rows) {
      console.log(`${pad(r.id, widths[0])}  ${pad(r.name, widths[1])}  ${pad(r.date, widths[2])}`);
    }
  }
  console.log(`Razem: ${rows.length} zgłoszeń${skipped > 0 ? ` (pominięto uszkodzone: ${skipped})` : ""}.`);
  return 0;
}

process.exitCode = main(process.argv.slice(2));