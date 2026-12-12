// Mapa miejsc: Leaflet + dane OSM z /api/places, warstwa prawna z core.mjs.
// Filtry i popupy działają bez przeładowania strony.
import { PLACE_TYPES } from "/lib/core.mjs";

// Marker colors per place type (contract: camp_site/caravan_site/pitch/wild).
const TYPE_COLORS = {
  camp_site: "#2f6b46",
  caravan_site: "#31618e",
  pitch: "#b06a2a",
  wild: "#7c4d4d",
};

const TYPE_LABELS = {
  camp_site: "Kemping",
  caravan_site: "Miejsce dla przyczepy",
  pitch: "Pole kempingowe",
  wild: "Miejsce dzikie",
};

// PL labels for the legal layer; anything missing reads as "unknown".
const LEGAL_LABELS = {
  registered_business: "działalność zarejestrowana",
  municipal_allowed: "nocleg dozwolony aktem gminy",
  private_land_contract: "umowa z właścicielem",
  unknown: "status nieznany — brak danych",
};

// PL labels for amenity tags (additive importer contract); unknown tags fall
// back to the raw tag text in chips.
const AMENITY_LABELS = {
  internet_access: "Wi-Fi",
  toilets: "Toalety",
  showers: "Prysznice",
  drinking_water: "Woda pitna",
  power_point: "Prąd",
  waste_basket: "Pojemnik na odpady",
  fire_ppi: "Miejsce na ognisko",
};

// Amenity tags offered as sidebar filters (subset of the contract).
const AMENITY_FILTERS = ["internet_access", "toilets", "showers"];

const statusEl = document.getElementById("status");
const typeFiltersEl = document.getElementById("type-filters");
const onlyUnknownEl = document.getElementById("only-unknown");
const amenityFiltersEl = document.getElementById("amenity-filters");
const onlyActiveEl = document.getElementById("only-active");

const map = L.map("map").setView([52.2, 19.5], 6);
L.tileLayer("/tiles/{z}/{x}/{y}.png", {
  attribution: '&copy; OpenStreetMap contributors',
  maxZoom: 19,
}).addTo(map);

// entries: {place, marker}; total = all loaded places.
const entries = [];
let total = 0;

// Legal state of a place; missing/invalid falls back to "unknown" (honest default).
function legalState(place) {
  return Object.hasOwn(LEGAL_LABELS, place.legal) ? place.legal : "unknown";
}

// A place is "czynny" when the OSM data carries opening hours (additive field;
// absent on data imported before the field existed).
function isOperational(place) {
  return typeof place.opening_hours === "string" && place.opening_hours.trim() !== "";
}

// Amenity list of a place; additive field, missing reads as empty.
function amenitiesOf(place) {
  return Array.isArray(place.amenities) ? place.amenities : [];
}

// One amenity chip (PL label, textContent only — XSS-safe per contract).
function amenityChip(tag) {
  const chip = document.createElement("span");
  chip.className = "chip";
  chip.textContent = Object.hasOwn(AMENITY_LABELS, tag) ? AMENITY_LABELS[tag] : tag;
  return chip;
}

// Popup built as DOM nodes with textContent only (XSS-safe per contract).
function buildPopup(place, slug) {
  const box = document.createElement("div");

  const name = document.createElement("div");
  name.className = "popup-name";
  name.textContent = place.name;
  box.appendChild(name);

  const legal = document.createElement("div");
  legal.className = "popup-row";
  legal.textContent = `Warstwa prawna: ${LEGAL_LABELS[legalState(place)]}`;
  box.appendChild(legal);

  const fee = document.createElement("div");
  fee.className = "popup-row";
  fee.textContent =
    typeof place.fee_pln === "number" ? `Opłata: ${place.fee_pln} zł` : "Opłata: brak danych";
  box.appendChild(fee);

  // Amenity chips; honest "no data" chip when the importer field is absent.
  const chips = document.createElement("div");
  chips.className = "popup-chips";
  const amenities = amenitiesOf(place);
  if (amenities.length > 0) {
    for (const tag of amenities) chips.appendChild(amenityChip(tag));
  } else {
    const none = document.createElement("span");
    none.className = "chip chip-muted";
    none.textContent = "Udogodnienia: brak danych";
    chips.appendChild(none);
  }
  box.appendChild(chips);

  if (slug) {
    const link = document.createElement("a");
    link.className = "popup-link";
    link.href = `/panel/${slug}/`;
    link.textContent = "Panel recepcji";
    box.appendChild(link);
  }
  return box;
}

function applyFilters() {
  const active = new Set(
    [...typeFiltersEl.querySelectorAll("input:checked")].map((cb) => cb.dataset.type)
  );
  // Checked amenity tags combine with AND: the place must have all of them.
  const activeAmenities = new Set(
    [...amenityFiltersEl.querySelectorAll("input:checked")].map((cb) => cb.dataset.amenity)
  );
  const unknownOnly = onlyUnknownEl.checked;
  const activeOnly = onlyActiveEl.checked;
  let visible = 0;
  for (const entry of entries) {
    const place = entry.place;
    const show =
      active.has(place.type) &&
      (!unknownOnly || legalState(place) === "unknown") &&
      (!activeOnly || isOperational(place)) &&
      [...activeAmenities].every((tag) => amenitiesOf(place).includes(tag));
    if (show) {
      if (!map.hasLayer(entry.marker)) entry.marker.addTo(map);
      visible++;
    } else if (map.hasLayer(entry.marker)) {
      map.removeLayer(entry.marker);
    }
  }
  // Combined counter: reflects every active filter, not just the type layer.
  statusEl.textContent = `Widoczne miejsca: ${visible} z ${total}`;
}

// Build type filter checkboxes from PLACE_TYPES (single source of truth).
for (const type of PLACE_TYPES) {
  const label = document.createElement("label");
  const cb = document.createElement("input");
  cb.type = "checkbox";
  cb.checked = true;
  cb.dataset.type = type;
  cb.addEventListener("change", applyFilters);
  const swatch = document.createElement("span");
  swatch.className = "swatch";
  swatch.style.background = TYPE_COLORS[type];
  label.append(cb, swatch, document.createTextNode(` ${TYPE_LABELS[type]}`));
  typeFiltersEl.appendChild(label);
}

// Build amenity filter checkboxes (unchecked = no constraint).
for (const tag of AMENITY_FILTERS) {
  const label = document.createElement("label");
  const cb = document.createElement("input");
  cb.type = "checkbox";
  cb.dataset.amenity = tag;
  cb.addEventListener("change", applyFilters);
  label.append(cb, document.createTextNode(` ${AMENITY_LABELS[tag]}`));
  amenityFiltersEl.appendChild(label);
}
onlyUnknownEl.addEventListener("change", applyFilters);
onlyActiveEl.addEventListener("change", applyFilters);

async function loadJson(url) {
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

// Accept either a bare array or an object wrapper ({places}/{tenants}).
function listOf(json, key) {
  return Array.isArray(json) ? json : json?.[key] ?? [];
}

async function init() {
  try {
    const [placesJson, tenantsJson] = await Promise.all([
      loadJson("/api/places"),
      // Panel links are best-effort: the registry may not exist yet.
      loadJson("/api/tenants").catch(() => null),
    ]);
    const places = listOf(placesJson, "places");
    const tenants = listOf(tenantsJson, "tenants");

    // Map place.id -> tenant slug for the "Panel recepcji" popup link.
    const slugByPlaceId = new Map();
    for (const t of tenants) {
      if (t && t.place_id && t.slug) slugByPlaceId.set(t.place_id, t.slug);
    }

    for (const place of places) {
      const marker = L.circleMarker([place.lat, place.lon], {
        radius: 7,
        fillColor: TYPE_COLORS[place.type],
        fillOpacity: 0.85,
        color: "#ffffff",
        weight: 1,
      });
      marker.bindPopup(buildPopup(place, slugByPlaceId.get(place.id)));
      marker.addTo(map);
      entries.push({ place, marker });
    }
    total = entries.length;
    applyFilters();
  } catch (err) {
    statusEl.textContent = "Nie udało się wczytać miejsc.";
    console.error(err);
  }
}

init();
