// Place page script (fleet slice 3).
// Single place view for ?id=<osm_id>: basic data, legal layer, fees & contact,
// amenity chips, evidence progress and action links (tenant panel / booking form /
// public calendar), plus the regional demand-index box.
// Data sources (all public, all same-origin):
//   GET /api/place/<osm_id>  — the single place record (contract endpoint); on any
//                              failure the page falls back to filtering /api/places
//   GET /api/places          — dataset length for the demand index + fallback lookup
//   GET /api/evidence        — {ceidg:[...]|null, stays:[...]|null} verification aggregates
//   GET /api/tenants         — registry slug check before linking panel/booking/calendar
// The tenant slug is computed with tenantSlug() from /lib/core.mjs (the same function
// the provisioner uses) and linked only when present in the public registry — no dead
// links to unprovisioned tenants. Pure helpers are exported and the DOM wiring is
// guarded below, so the logic can be smoked in node without a DOM. Every dynamic
// string goes through textContent (XSS-safe by construction); no innerHTML anywhere.

const TYPE_PL = {
  camp_site: "Kemping",
  caravan_site: "Pola dla kamperów",
  pitch: "Pojedyncze stanowisko",
  wild: "Dziki nocleg",
};

// Legal-layer labels (values from core.LEGAL_STATES). The legal layer is the
// differentiator vs review portals: only the verified basis is ever shown, and
// "unknown" is phrased as missing evidence — never as illegal, never as registered.
const LEGAL_PL = {
  registered_business: "Zarejestrowana działalność",
  municipal_allowed: "Podstawa w akcie gminy",
  private_land_contract: "Umowa z właścicielem terenu",
  unknown: "Brak zweryfikowanej podstawy",
};

// Amenity chips: OSM tag values from the importer contract mapped to PL labels.
// Unknown values fall through as raw chips — the amenity layer stays additive.
const AMENITY_PL = {
  internet_access: "Wi-Fi",
  toilets: "Toalety",
  showers: "Prysznice",
  drinking_water: "Woda pitna",
  power_point: "Punkt prądu",
  waste_basket: "Pojemnik na odpady",
  fire_ppi: "Miejsce na ognisko",
};

const MONTHS_PL = ["styczeń", "luty", "marzec", "kwiecień", "maj", "czerwiec",
                   "lipiec", "sierpień", "wrzesień", "październik", "listopad", "grudzień"];

const isNonEmptyString = (v) => typeof v === "string" && v.trim() !== "";

// --- pure helpers (smoke-testable without a DOM) -----------------------------

export function typeLabel(type) {
  return TYPE_PL[type] ?? (isNonEmptyString(type) ? type : "—");
}

export function legalLabel(legal) {
  return LEGAL_PL[legal] ?? LEGAL_PL.unknown;
}

export function amenityLabel(value) {
  return AMENITY_PL[value] ?? String(value ?? "");
}

export function amenityChips(place) {
  const list = Array.isArray(place?.amenities) ? place.amenities : [];
  return list.map((v) => amenityLabel(v)).filter((s) => s !== "");
}

// Evidence available from the OSM layer — the same three raw markers the ranking
// page counts (contact / website / fee). Data points for verification, not proof.
export function osmEvidenceMarks(place) {
  return [
    [isNonEmptyString(place?.contact), "kontakt"],
    [isNonEmptyString(place?.website), "strona"],
    [typeof place?.fee_pln === "number" && Number.isFinite(place.fee_pln), "opłata"],
  ];
}

export function osmEvidenceFilled(place) {
  return osmEvidenceMarks(place).filter(([ok]) => ok).length;
}

// Merge helpers for the verification aggregates (contract: CEIDG by place_id,
// stays by place_slug). Missing array or record -> null (section degrades).
export function ceidgRecord(evidence, placeId) {
  const list = Array.isArray(evidence?.ceidg) ? evidence.ceidg : [];
  return list.find((r) => r && r.place_id === placeId) ?? null;
}

export function staysRecord(evidence, slug) {
  if (!isNonEmptyString(slug)) return null;
  const list = Array.isArray(evidence?.stays) ? evidence.stays : [];
  return list.find((r) => r && r.place_slug === slug) ?? null;
}

export function formatFee(feePln) {
  return typeof feePln === "number" && Number.isFinite(feePln) ? `${feePln} zł` : null;
}

export function formatCoords(lat, lon) {
  return typeof lat === "number" && typeof lon === "number" ? `${lat}, ${lon}` : null;
}

// --- DOM wiring (browser only) ------------------------------------------------

function init() {
  const els = {
    title: document.getElementById("title"),
    status: document.getElementById("status"),
    content: document.getElementById("content"),
    errorSection: document.getElementById("error-section"),
    error: document.getElementById("error"),
    basicList: document.getElementById("basic-list"),
    legalValue: document.getElementById("legal-value"),
    legalNote: document.getElementById("legal-note"),
    feesList: document.getElementById("fees-list"),
    chips: document.getElementById("amenity-chips"),
    amenitiesNote: document.getElementById("amenities-note"),
    evidenceList: document.getElementById("evidence-list"),
    evidenceNote: document.getElementById("evidence-note"),
    linkRow: document.getElementById("link-row"),
    linksNote: document.getElementById("links-note"),
    demandValue: document.getElementById("demand-value"),
    demandBar: document.getElementById("demand-bar"),
    demandMonth: document.getElementById("demand-month"),
    demandNote: document.getElementById("demand-note"),
  };

  function showError(message) {
    els.content.hidden = true;
    els.errorSection.hidden = false;
    els.error.textContent = message;
    els.status.textContent = "";
  }

  // Fetch JSON or null (never throws); best-effort endpoints degrade silently.
  async function fetchJsonOrNull(url) {
    try {
      const res = await fetch(url, { headers: { Accept: "application/json" } });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  // dl row helper: label + value, both via textContent only.
  function addRow(dl, label, value) {
    const dt = document.createElement("dt");
    dt.textContent = label;
    const dd = document.createElement("dd");
    dd.textContent = value;
    dl.append(dt, dd);
  }

  function addLi(list, text, className) {
    const li = document.createElement("li");
    if (className) li.className = className;
    li.textContent = text;
    list.appendChild(li);
  }

  function renderPlace(place, evidence, slug, core, placeCount) {
    // --- Podstawowe -----------------------------------------------------------
    els.title.textContent = isNonEmptyString(place.name) ? place.name : "Miejsce bez nazwy";
    els.basicList.replaceChildren();
    addRow(els.basicList, "Nazwa", isNonEmptyString(place.name) ? place.name : "bez nazwy");
    addRow(els.basicList, "Typ miejsca", typeLabel(place.type));
    // Raw lat/lon only — gmina/region guesses stay forbidden (same policy as ranking).
    addRow(els.basicList, "Współrzędne (lat/lon)", formatCoords(place.lat, place.lon) ?? "—");
    addRow(els.basicList, "Identyfikator OSM", isNonEmptyString(place.osm_id) ? place.osm_id : "—");
    addRow(els.basicList, "Identyfikator miejsca", isNonEmptyString(place.id) ? place.id : "—");
    addRow(els.basicList, "Źródło danych", isNonEmptyString(place.source) ? place.source : "—");

    // --- Warstwa prawna ---------------------------------------------------------
    const legalKnown = isNonEmptyString(place.legal) && place.legal !== "unknown";
    els.legalValue.textContent = legalLabel(place.legal);
    els.legalValue.className = "legal-state " + (legalKnown ? "ok" : "warn");
    els.legalNote.textContent = legalKnown
      ? "Podstawa pobytu zapisana w warstwie miejsca; jej potwierdzeniem są sprawdzenie w CEIDG " +
        "i potwierdzone pobyty gości poniżej."
      : "„Brak zweryfikowanej podstawy” nie oznacza braku legalności — oznacza, że dowody (rejestr, " +
        "potwierdzony pobyt gościa) nie zostały jeszcze zebrane. Nic tu nie jest prezentowane jako " +
        "fikcyjna rejestracja.";

    // --- Opłaty i kontakt ---------------------------------------------------------
    els.feesList.replaceChildren();
    addRow(els.feesList, "Opłata za dobę", formatFee(place.fee_pln) ?? "brak danych w warstwie OSM");
    const phone = isNonEmptyString(place.contact) ? place.contact
      : isNonEmptyString(place.phone) ? place.phone : null;
    addRow(els.feesList, "Telefon", phone ?? "brak");
    addRow(els.feesList, "Strona internetowa", isNonEmptyString(place.website) ? place.website : "brak");
    addRow(els.feesList, "Godziny otwarcia", isNonEmptyString(place.opening_hours) ? place.opening_hours : "brak danych");

    // --- Udogodnienia (chips z tagów OSM) ------------------------------------------
    els.chips.replaceChildren();
    const chips = amenityChips(place);
    for (const label of chips) {
      const chip = document.createElement("span");
      chip.className = "chip";
      chip.textContent = label;
      els.chips.appendChild(chip);
    }
    els.amenitiesNote.textContent = chips.length > 0
      ? "Chipy pochodzą z tagów udogodnień w warstwie OpenStreetMap."
      : "Warstwa OSM nie zawiera jeszcze tagów udogodnień dla tego miejsca.";

    // --- Postęp dowodów --------------------------------------------------------------
    els.evidenceList.replaceChildren();
    const marks = osmEvidenceMarks(place);
    const filled = marks.filter(([ok]) => ok).length;
    addLi(els.evidenceList,
      `Warstwa OSM (surowe dane do weryfikacji): ${marks.map(([ok, label]) => `${ok ? "✓" : "–"} ${label}`).join(" · ")} — ${filled}/3`);

    const ceidg = ceidgRecord(evidence, place.id);
    if (!ceidg) {
      addLi(els.evidenceList, "CEIDG: nie-sprawdzane (brak wpisu w agregacie weryfikacji)");
    } else if (ceidg.hit === true) {
      const regon = isNonEmptyString(String(ceidg.regon ?? "")) ? ` · REGON: ${ceidg.regon}` : "";
      const date = isNonEmptyString(ceidg.query_date) ? ` · zapytanie: ${ceidg.query_date}` : "";
      addLi(els.evidenceList,
        `CEIDG: trafienie${regon}${date} — to podpowiedź do weryfikacji, nie potwierdzenie rejestracji`,
        "hit");
    } else {
      const date = isNonEmptyString(ceidg.query_date) ? ` (zapytanie: ${ceidg.query_date})` : "";
      addLi(els.evidenceList, `CEIDG: brak trafienia w wyszukiwaniu${date}`);
    }

    const stays = staysRecord(evidence, slug);
    if (!stays) {
      addLi(els.evidenceList, "Pobyty gości: nie-sprawdzane (brak konta najemcy albo brak danych w agregacie)");
    } else if (typeof stays.stays_count === "number" && stays.stays_count > 0) {
      const last = isNonEmptyString(stays.last_iso) ? ` · ostatni przyjazd: ${stays.last_iso}` : "";
      addLi(els.evidenceList,
        `Pobyty gości (agregat recepcji, bez danych gościa): ${stays.stays_count}${last}`);
    } else {
      addLi(els.evidenceList, "Pobyty gości (agregat recepcji, bez danych gościa): 0");
    }

    els.evidenceNote.textContent = evidence
      ? "Trafienie w CEIDG to podpowiedź, nie potwierdzenie — dowód prawny zbieramy osobno. " +
        "Agregat pobytów nie zawiera danych gościa."
      : "Agregaty dowodów (verification-ceidg.json / verification-stays.json) nie są jeszcze " +
        "dostępne — postęp opiera się na warstwie OSM.";

    // --- Działania: panel / rezerwacja / kalendarz ------------------------------------
    els.linkRow.replaceChildren();
    if (slug) {
      const links = [
        [`/panel/${encodeURIComponent(slug)}`, "Panel najemcy"],
        [`/rezerwacja.html?slug=${encodeURIComponent(slug)}`, "Zgłoś rezerwację"],
        [`/kalendarz.html?slug=${encodeURIComponent(slug)}`, "Kalendarz zajętości"],
      ];
      for (const [href, label] of links) {
        const a = document.createElement("a");
        a.className = "btn";
        a.href = href;
        a.textContent = label;
        els.linkRow.appendChild(a);
      }
      els.linksNote.textContent = "Rezerwacja trafia do panelu najemcy jako zgłoszenie oczekujące; " +
        "kalendarz pokazuje wyłącznie zajęte daty, bez danych gościa.";
    } else {
      els.linksNote.textContent = "To miejsce nie ma jeszcze konta najemcy w rejestrze — linki do " +
        "panelu, rezerwacji i kalendarza pojawią się po rejestracji miejsca. ";
      const a = document.createElement("a");
      a.href = "/onboarding.html";
      a.textContent = "Zarejestruj miejsce (onboarding)";
      els.linksNote.appendChild(a);
    }

    // --- Indeks popytu regionalnego (demandIndex z core) --------------------------------
    if (core && typeof placeCount === "number") {
      const now = new Date();
      const value = core.demandIndex({ placeCount, month: now.getMonth() });
      els.demandValue.textContent = String(value);
      els.demandBar.style.width = value + "%"; // CSSOM width — CSP-safe (no inline style markup)
      els.demandMonth.textContent = `${MONTHS_PL[now.getMonth()]} ${now.getFullYear()}`;
      els.demandNote.textContent = "Regionalny indeks popytu (model: sezonowość × gęstość miejsc " +
        "w regionie, deterministyczny, skala 0–100) dla bieżącego miesiąca.";
    } else {
      els.demandValue.textContent = "—";
      els.demandMonth.textContent = "";
      els.demandNote.textContent = core
        ? "Indeks niedostępny — nie udało się pobrać listy miejsc."
        : "Model indeksu niedostępny (/lib/core.mjs).";
    }
  }

  async function run() {
    const params = new URLSearchParams(location.search);
    const id = params.get("id");
    if (!isNonEmptyString(id)) {
      showError("Brak identyfikatora miejsca w adresie. Otwórz stronę z parametrem ?id=<osm_id> — " +
        "na przykład klikając miejsce na mapie.");
      return;
    }

    // Places dataset: placeCount for the demand index + fallback single lookup.
    const placesJson = await fetchJsonOrNull("/api/places");
    const places = Array.isArray(placesJson) ? placesJson
      : Array.isArray(placesJson?.places) ? placesJson.places : null;

    // Single record: contract endpoint first; client-side filter as fallback.
    let place = null;
    const single = await fetchJsonOrNull(`/api/place/${encodeURIComponent(id)}`);
    if (single && typeof single === "object" && !Array.isArray(single) && !Array.isArray(single.places)) {
      place = single;
    }
    if (!place && Array.isArray(places)) {
      place = places.find((p) => p && p.osm_id === id) ?? null;
    }
    if (!place) {
      showError(`Nie znaleziono miejsca o identyfikatorze „${id}". Sprawdź adres lub wybierz ` +
        "miejsce z mapy.");
      return;
    }

    const evidence = await fetchJsonOrNull("/api/evidence");

    // Core model (tenantSlug + demandIndex); the slug is only linked when the
    // public registry confirms the tenant exists.
    let core = null;
    let slug = null;
    try {
      core = await import("/lib/core.mjs");
      const tenants = await fetchJsonOrNull("/api/tenants");
      const list = Array.isArray(tenants) ? tenants
        : Array.isArray(tenants?.tenants) ? tenants.tenants : [];
      const known = new Set(list.filter((t) => t && isNonEmptyString(t.slug)).map((t) => t.slug));
      const computed = core.tenantSlug(place);
      if (isNonEmptyString(computed) && known.has(computed)) slug = computed;
    } catch {
      core = null; // no slug, no demand value — both degrade with an explanation
    }

    renderPlace(place, evidence, slug, core, Array.isArray(places) ? places.length : null);
    els.content.hidden = false;
    els.errorSection.hidden = true;
    els.status.textContent = "Wczytano dane miejsca.";
  }

  run();
}

if (typeof document !== "undefined") init();