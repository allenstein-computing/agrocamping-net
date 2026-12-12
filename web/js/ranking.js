// Trust ranking page script.
// Fetches /api/places and /api/evidence and renders the FULL list of places
// (sorted by name): name, coordinates, fee, an OSM evidence-progress column
// (contact / website / fee present, filled x/3), a CEIDG column (tak / nie /
// nie-sprawdzane) and a stays column (count + last arrival), plus the fixed
// status "oczekuje na weryfikację". Legal state stays "unknown" until a human
// checks the evidence, so nothing is ever presented as a registered business —
// zero fictional registrations; a CEIDG hit is a HINT, never confirmation.
// Counters above the table: total / with contact / with website / with fee /
// CEIDG hits / with stays. Evidence merges by place_id (CEIDG) and tenant slug
// (stays); tenantSlug comes from the shared contract served at /lib/core.mjs.
// Every dynamic string goes through textContent (XSS-safe by construction);
// no innerHTML anywhere.
import { tenantSlug } from "/lib/core.mjs";

(async () => {
  const countEl = document.getElementById("count");
  const statusEl = document.getElementById("status");
  const tbody = document.getElementById("rows");

  let places;
  try {
    const res = await fetch("/api/places");
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    places = Array.isArray(data) ? data : Array.isArray(data?.places) ? data.places : [];
  } catch (err) {
    countEl.textContent = "";
    statusEl.textContent = "Nie udało się pobrać danych miejsc. Spróbuj odświeżyć stronę.";
    return;
  }

  // Evidence aggregates are optional: a missing file or endpoint degrades every
  // CEIDG cell to "nie-sprawdzane" and every stays cell to "brak" — the ranking
  // still renders. /api/evidence returns {ceidg, stays}, each an array or null.
  let evidence = { ceidg: null, stays: null };
  try {
    const res = await fetch("/api/evidence");
    if (res.ok) {
      const data = await res.json();
      evidence = {
        ceidg: Array.isArray(data?.ceidg) ? data.ceidg : null,
        stays: Array.isArray(data?.stays) ? data.stays : null,
      };
    }
  } catch { /* evidence optional — keep nulls */ }

  // Index the aggregates for an O(1) merge: CEIDG by place_id, stays by slug.
  const ceidgById = new Map();
  for (const rec of evidence.ceidg ?? []) {
    if (rec && typeof rec === "object" && typeof rec.place_id === "string") {
      ceidgById.set(rec.place_id, rec);
    }
  }
  const staysBySlug = new Map();
  for (const rec of evidence.stays ?? []) {
    if (rec && typeof rec === "object" && typeof rec.place_slug === "string") {
      staysBySlug.set(rec.place_slug, rec);
    }
  }

  const all = places
    .filter((p) => p && typeof p === "object")
    .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "pl"));

  // Evidence available from the OSM layer: phone, website, fee. These are raw
  // data points for verification, not proof of legal registration (that is
  // the CEIDG wave, second phase).
  const hasContact = (p) => typeof p.contact === "string" && p.contact.trim() !== "";
  const hasWebsite = (p) => typeof p.website === "string" && p.website.trim() !== "";
  const hasFee = (p) => typeof p.fee_pln === "number" && Number.isFinite(p.fee_pln);

  const nContact = all.filter(hasContact).length;
  const nWebsite = all.filter(hasWebsite).length;
  const nFee = all.filter(hasFee).length;

  // CEIDG hits and recorded stays are evidence counters, not confirmed legal
  // status: a hit only means a similarly-named business exists in the register.
  const nCeidgHit = all.filter((p) => ceidgById.get(p.id)?.hit === true).length;
  const nWithStays = all.filter((p) => staysBySlug.has(tenantSlug(p))).length;

  countEl.textContent =
    `Miejsc razem: ${all.length} · z kontaktem: ${nContact} · ` +
    `ze stroną: ${nWebsite} · z opłatą: ${nFee} · ` +
    `miejsca z trafieniem CEIDG: ${nCeidgHit} · z pobytami: ${nWithStays}`;

  for (const p of all) {
    const tr = document.createElement("tr");

    const tdName = document.createElement("td");
    tdName.textContent = p.name || "bez nazwy";
    tr.appendChild(tdName);

    // Coordinates shown as raw lat/lon; gmina/region guesses are forbidden.
    const tdCoords = document.createElement("td");
    tdCoords.className = "num";
    tdCoords.textContent =
      typeof p.lat === "number" && typeof p.lon === "number"
        ? `${p.lat}, ${p.lon}`
        : "—";
    tr.appendChild(tdCoords);

    const tdFee = document.createElement("td");
    tdFee.className = "num";
    tdFee.textContent = hasFee(p) ? `${p.fee_pln} zł` : "brak";
    tr.appendChild(tdFee);

    // Evidence progress: one check per OSM datum present, filled x/3.
    const marks = [
      [hasContact(p), "kontakt"],
      [hasWebsite(p), "strona"],
      [hasFee(p), "opłata"],
    ];
    const filled = marks.filter(([ok]) => ok).length;

    const tdProfile = document.createElement("td");
    const tdMarks = document.createElement("span");
    tdMarks.textContent = marks.map(([ok, label]) => `${ok ? "✓" : "–"} ${label}`).join(" · ");
    const tdFill = document.createElement("strong");
    tdFill.textContent = `${filled}/3`;
    tdProfile.appendChild(tdMarks);
    tdProfile.appendChild(document.createTextNode(" — "));
    tdProfile.appendChild(tdFill);
    tr.appendChild(tdProfile);

    // CEIDG column: three states. "tak" = a hit was found (a HINT, never legal
    // confirmation); "nie" = checked, no match; "nie-sprawdzane" = no record yet.
    const tdCeidg = document.createElement("td");
    const ceidgRec = ceidgById.get(p.id);
    if (!ceidgRec) {
      tdCeidg.textContent = "nie-sprawdzane";
    } else if (ceidgRec.hit === true) {
      tdCeidg.textContent = "tak";
      const bits = ["Trafienie w CEIDG to podpowiedź, nie potwierdzenie statusu prawnego"];
      if (typeof ceidgRec.regon === "string" && ceidgRec.regon) bits.push(`REGON ${ceidgRec.regon}`);
      if (typeof ceidgRec.query_date === "string" && ceidgRec.query_date) bits.push(`sprawdzono ${ceidgRec.query_date}`);
      tdCeidg.title = bits.join(", ");
    } else {
      tdCeidg.textContent = "nie";
      if (typeof ceidgRec.query_date === "string" && ceidgRec.query_date) {
        tdCeidg.title = `Brak trafienia w CEIDG (sprawdzono ${ceidgRec.query_date})`;
      }
    }
    tr.appendChild(tdCeidg);

    // Stays column: verified arrival count + latest arrival date, merged by the
    // tenant slug. No record = no stays reported for this place ("brak").
    const tdStays = document.createElement("td");
    tdStays.className = "num";
    const staysRec = staysBySlug.get(tenantSlug(p));
    if (!staysRec) {
      tdStays.textContent = "brak";
    } else {
      const staysCount = Number.isInteger(staysRec.stays_count) ? staysRec.stays_count : 0;
      const lastIso = typeof staysRec.last_iso === "string" ? staysRec.last_iso : null;
      tdStays.textContent = lastIso ? `${staysCount} (ostatni ${lastIso})` : `${staysCount}`;
    }
    tr.appendChild(tdStays);

    // Verification is still being collected, so the status is fixed and never
    // claims a registration that has not been checked.
    const tdStatus = document.createElement("td");
    const badge = document.createElement("span");
    badge.className = "badge";
    badge.textContent = "oczekuje na weryfikację";
    tdStatus.appendChild(badge);
    tr.appendChild(tdStatus);

    tbody.appendChild(tr);
  }

  // Replaces the old empty state: the list is never empty now, and ranking
  // positions only appear after the evidence itself is checked.
  statusEl.textContent =
    "Trafienie CEIDG to podpowiedź, nie potwierdzenie statusu prawnego. Pozycje " +
    "rankingu pojawią się po sprawdzeniu dowodów (rejestr, zdjęcia, pobyt) " +
    "przez człowieka — szczegóły w docs/EVIDENCE.md.";
})();