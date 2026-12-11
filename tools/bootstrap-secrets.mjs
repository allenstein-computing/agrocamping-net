#!/usr/bin/env node
// Bootstrap passwords for reception-panel tenants.
// Reads data/tenants/registry.json, generates a random password per slug that has none yet
// (or per every slug with --force), stores ONLY salt+hash in data/tenants/secrets.json and
// prints each plaintext ONCE to stdout. Plaintext never touches disk — copy it somewhere safe.
//
// Usage: node tools/bootstrap-secrets.mjs [--data-dir DIR] [--force]
//   --data-dir DIR  data directory (default <repo>/data)
//   --force         regenerate passwords even when hashes already exist

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { hashPassword, normalizeRegistry } from "../web/server.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function parseArgs(argv) {
  const opts = { dataDir: null, force: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--force") {
      opts.force = true;
    } else if (arg === "--data-dir" || arg.startsWith("--data-dir=")) {
      const value = arg.includes("=") ? arg.slice("--data-dir=".length) : argv[++i];
      if (!value) throw new Error("--data-dir wymaga ścieżki");
      opts.dataDir = value;
    } else if (arg === "-h" || arg === "--help") {
      console.log("Użycie: node tools/bootstrap-secrets.mjs [--data-dir DIR] [--force]");
      process.exit(0);
    } else {
      throw new Error(`nieznany argument: ${arg}`);
    }
  }
  return opts;
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }

  const dataDir = path.resolve(opts.dataDir ?? path.join(REPO_ROOT, "data"));
  const registryFile = path.join(dataDir, "tenants", "registry.json");
  const secretsFile = path.join(dataDir, "tenants", "secrets.json");

  if (!fs.existsSync(registryFile)) {
    console.error(`Brak ${registryFile} — najpierw provisionuj kempingi (registry.json).`);
    process.exit(1);
  }
  let registry;
  try {
    registry = normalizeRegistry(JSON.parse(fs.readFileSync(registryFile, "utf8")));
  } catch (err) {
    console.error(`registry.json jest nieczytelny: ${err.message}`);
    process.exit(1);
  }
  if (registry.length === 0) {
    console.error("registry.json nie zawiera żadnych ważnych slugów — nic nie generuję.");
    process.exit(1);
  }

  let secrets = {};
  if (fs.existsSync(secretsFile)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(secretsFile, "utf8"));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("oczekiwano obiektu {slug:{salt,hash}}");
      secrets = parsed;
    } catch (err) {
      console.error(`secrets.json jest uszkodzony (${err.message}) — napraw ręcznie, przerywam bez zapisu.`);
      process.exit(1);
    }
  }

  // Existing healthy hashes are kept unless --force; a record without a hash counts as missing.
  const targets = registry.filter((entry) => {
    const record = secrets[entry.slug];
    return opts.force || !record || typeof record.hash !== "string" || record.hash === "";
  });
  const skipped = registry.length - targets.length;
  if (targets.length === 0) {
    console.log(`Bez zmian: wszystkie ${skipped} slugów ma już hasła (użyj --force, aby wygenerować od nowa).`);
    return;
  }

  const generated = [];
  for (const entry of targets) {
    const password = crypto.randomBytes(12).toString("base64url"); // 16-znakowe losowe hasło
    const { salt, hash } = hashPassword(password);
    secrets[entry.slug] = { salt, hash };
    generated.push({ slug: entry.slug, password });
  }

  fs.mkdirSync(path.dirname(secretsFile), { recursive: true });
  const tmp = `${secretsFile}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(secrets, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(tmp, secretsFile);

  console.log("Wygenerowane hasła — ZAPISZ POZA REPO (menedżer haseł; tego nie odtworzę):");
  for (const { slug, password } of generated) {
    console.log(`${slug}\t${password}`);
  }
  console.log(
    `Gotowe: ${generated.length} nowych haseł w ${secretsFile}` +
      (skipped > 0 ? `; pominięto ${skipped} istniejących` : "") +
      ".",
  );
}

main();