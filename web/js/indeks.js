// Demand index page script.
// Fetches /api/places, takes placeCount = dataset length and renders a bar
// chart for the current month plus six ahead, using demandIndex() imported
// from /lib/core.mjs. The formula and season weights live ONLY in core —
// they are never duplicated here. All strings go through textContent.
(async () => {
  const countEl = document.getElementById("count");
  const statusEl = document.getElementById("status");
  const chartEl = document.getElementById("chart");

  const MONTHS_FULL = ["styczeń","luty","marzec","kwiecień","maj","czerwiec",
                       "lipiec","sierpień","wrzesień","październik","listopad","grudzień"];
  const MONTHS_SHORT = ["sty","lut","mar","kwi","maj","cze","lip","sie","wrz","paź","lis","gru"];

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

  // Single source of truth for the model; dynamic import keeps node --check happy.
  let demandIndex;
  try {
    ({ demandIndex } = await import("/lib/core.mjs"));
  } catch (err) {
    statusEl.textContent = "Nie udało się wczytać modelu indeksu z /lib/core.mjs.";
    return;
  }

  const placeCount = places.length;
  countEl.textContent =
    `Miejsc w bazie: ${placeCount}. Indeks liczony dla bieżącego miesiąca i kolejnych sześciu.`;

  const now = new Date();
  const baseMonth = now.getMonth();
  const baseYear = now.getFullYear();

  chartEl.textContent = "";
  for (let i = 0; i < 7; i++) {
    const monthIdx = (baseMonth + i) % 12;
    const year = baseYear + Math.floor((baseMonth + i) / 12);
    const value = demandIndex({ placeCount, month: monthIdx });

    const col = document.createElement("div");
    col.className = "col" + (i === 0 ? " now" : "");
    col.setAttribute("aria-label", `${MONTHS_FULL[monthIdx]} ${year}: indeks ${value} na 100`);

    const plot = document.createElement("div");
    plot.className = "plot";

    const bar = document.createElement("div");
    bar.className = "bar";
    bar.style.height = value + "%";
    plot.appendChild(bar);

    const val = document.createElement("span");
    val.className = "val";
    val.style.bottom = `calc(${value}% + 4px)`;
    val.textContent = String(value);
    plot.appendChild(val);

    const mo = document.createElement("span");
    mo.className = "mo";
    // Show the year on the first column and whenever January starts a new year.
    mo.textContent = (i === 0 || monthIdx === 0)
      ? `${MONTHS_SHORT[monthIdx]} ${year}`
      : MONTHS_SHORT[monthIdx];

    col.append(plot, mo);
    chartEl.appendChild(col);
  }

  statusEl.textContent = placeCount > 0
    ? "Wykres gotowy."
    : "Baza miejsc jest pusta — model liczy wariant minimalny (1 miejsce), skala nadal 0–100.";
})();
