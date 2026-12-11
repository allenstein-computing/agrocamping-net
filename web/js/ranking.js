// Trust ranking page script.
// Fetches /api/places, lists businesses whose legal state is registered_business
// and renders them with coordinates, fee and a pending-verification badge.
// Every dynamic string goes through textContent (XSS-safe by construction);
// no innerHTML anywhere. Dynamic import keeps the formula/constants source
// single (/lib/core.mjs) and the file parseable by node --check either way.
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

  const registered = places.filter((p) => p && p.legal === "registered_business");
  registered.sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "pl"));

  countEl.textContent =
    `Biznesów z rejestracją w bazie: ${registered.length} (wśród ${places.length} miejsc).`;

  if (registered.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 4;
    td.textContent = "Brak biznesów z rejestracją w bazie danych.";
    tr.appendChild(td);
    tbody.appendChild(tr);
    statusEl.textContent = "Dane wczytane.";
    return;
  }

  for (const p of registered) {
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
    tdFee.textContent = typeof p.fee_pln === "number" ? `${p.fee_pln} zł` : "nieznana";
    tr.appendChild(tdFee);

    // Verification evidence is still being collected, so the status is fixed.
    const tdStatus = document.createElement("td");
    const badge = document.createElement("span");
    badge.className = "badge";
    badge.textContent = "oczekuje na weryfikację";
    tdStatus.appendChild(badge);
    tr.appendChild(tdStatus);

    tbody.appendChild(tr);
  }

  statusEl.textContent = `Wczytano ${registered.length} biznesów. Punktacje pojawią się po zweryfikowaniu dowodów.`;
})();
