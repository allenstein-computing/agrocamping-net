// Onboarding wizard: profil -> zdjecia -> kalendarz -> podsumowanie.
// Shared constants (PLACE_TYPES, tenantSlug) come from tools/lib/core.mjs, served
// at /lib/core.mjs. User values are rendered exclusively via textContent.
// Photos never leave the browser (objectURL previews); the JSON profile carries
// photo metadata only. Unknown geography stays null — never invented.
import { PLACE_TYPES, tenantSlug } from "/lib/core.mjs";

const TYPE_LABELS = {
  camp_site: "Kemping — pola biwakowe",
  caravan_site: "Stojące kempery / caravany",
  pitch: "Pojedyncze pole biwakowe",
  wild: "Miejsce dzikie (z warstwą prawną)",
};

const MONTHS_PL = ["styczeń", "luty", "marzec", "kwiecień", "maj", "czerwiec",
  "lipiec", "sierpień", "wrzesień", "październik", "listopad", "grudzień"];

const MAX_PHOTOS = 8;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const $ = (id) => document.getElementById(id);

const steps = [$("step-profile"), $("step-photos"), $("step-calendar"), $("step-summary")];
const btnBack = $("btn-back");
const btnNext = $("btn-next");
const indicator = $("step-indicator");

const state = {
  name: "",
  type: "",
  email: "",
  gmina: "",
  photos: [],            // {name, size, mime, url} — url is an objectURL, revoked on remove
  available: new Set(),  // day numbers (1-based) of the current month
};

const now = new Date();
const YEAR = now.getFullYear();
const MONTH = now.getMonth(); // 0-based
const DAYS_IN_MONTH = new Date(YEAR, MONTH + 1, 0).getDate();
const MONTH_STR = `${YEAR}-${String(MONTH + 1).padStart(2, "0")}`;

let current = 0;

// ---- helpers -----------------------------------------------------------------

function setErrors(listEl, messages) {
  listEl.replaceChildren();
  if (!messages.length) { listEl.hidden = true; return; }
  for (const m of messages) {
    const li = document.createElement("li");
    li.textContent = m;
    listEl.append(li);
  }
  listEl.hidden = false;
}

const isoDay = (day) => `${MONTH_STR}-${String(day).padStart(2, "0")}`;

// ---- step 1: profile ----------------------------------------------------------

// Populate the type select from the shared contract — never hardcode the list.
for (const t of PLACE_TYPES) {
  const opt = document.createElement("option");
  opt.value = t;
  opt.textContent = TYPE_LABELS[t] || t;
  $("f-type").append(opt);
}

function validateProfile() {
  const messages = [];
  state.name = $("f-name").value.trim();
  state.type = $("f-type").value;
  state.email = $("f-email").value.trim();
  state.gmina = $("f-gmina").value.trim();
  if (!state.name) messages.push("Podaj nazwę biznesu.");
  if (!PLACE_TYPES.includes(state.type)) messages.push("Wybierz typ miejsca.");
  if (!EMAIL_RE.test(state.email)) messages.push("Podaj poprawny adres email (np. kontakt@przyklad.pl).");
  if (!state.gmina) messages.push("Podaj gminę.");
  setErrors($("err-profile"), messages);
  return messages.length === 0;
}

// ---- step 2: photos -----------------------------------------------------------

function handleFiles(fileList) {
  const messages = [];
  for (const file of fileList) {
    if (state.photos.length >= MAX_PHOTOS) {
      messages.push(`Osiągnięto limit ${MAX_PHOTOS} zdjęć — pominięto „${file.name}".`);
      continue;
    }
    const isImage = file.type.startsWith("image/")
      || /\.(jpe?g|png|gif|webp|avif|bmp|svg)$/i.test(file.name);
    if (!isImage) {
      messages.push(`To nie jest obrazem — pominięto „${file.name}".`);
      continue;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      messages.push(`Plik przekracza 5 MB — pominięto „${file.name}".`);
      continue;
    }
    state.photos.push({
      name: file.name,
      size: file.size,
      mime: file.type || "image/*",
      url: URL.createObjectURL(file),
    });
  }
  renderPhotos(messages);
}

function renderPhotos(messages) {
  const preview = $("photo-preview");
  preview.replaceChildren();
  state.photos.forEach((p, i) => {
    const card = document.createElement("figure");
    const img = document.createElement("img");
    img.src = p.url;
    img.alt = p.name;
    const cap = document.createElement("figcaption");
    cap.textContent = `${p.name} — ${Math.max(1, Math.round(p.size / 1024))} KB`;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "Usuń";
    remove.addEventListener("click", () => {
      URL.revokeObjectURL(p.url);
      state.photos.splice(i, 1);
      renderPhotos([]);
    });
    card.append(img, cap, remove);
    preview.append(card);
  });
  $("photo-count").textContent = `Zdjęć: ${state.photos.length}/${MAX_PHOTOS}`;
  setErrors($("err-photos"), messages);
}

$("photo-input").addEventListener("change", (e) => {
  handleFiles(e.target.files);
  e.target.value = ""; // allow re-picking the same file later
});

// ---- step 3: calendar ----------------------------------------------------------

$("cal-title").textContent =
  `Miesiąc: ${MONTHS_PL[MONTH]} ${YEAR} — kliknij dzień, aby przełączyć dostępność.`;

function updateCalCount() {
  $("cal-count").textContent = `Dostępne dni: ${state.available.size}`;
}

function renderCalendar() {
  const grid = $("cal-grid");
  grid.replaceChildren();
  for (let day = 1; day <= DAYS_IN_MONTH; day++) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = String(day);
    const sync = () => {
      const on = state.available.has(day);
      btn.setAttribute("aria-pressed", String(on));
      btn.classList.toggle("on", on);
    };
    btn.addEventListener("click", () => {
      if (state.available.has(day)) state.available.delete(day);
      else state.available.add(day);
      sync();
      updateCalCount();
    });
    sync();
    grid.append(btn);
  }
  updateCalCount();
}

$("btn-cal-all").addEventListener("click", () => {
  for (let day = 1; day <= DAYS_IN_MONTH; day++) state.available.add(day);
  renderCalendar();
});
$("btn-cal-clear").addEventListener("click", () => {
  state.available.clear();
  renderCalendar();
});

function validateCalendar() {
  const messages = state.available.size === 0
    ? ["Zaznacz przynajmniej jeden dostępny dzień w kalendarzu."]
    : [];
  setErrors($("err-calendar"), messages);
  return messages.length === 0;
}

// ---- step 4: summary ------------------------------------------------------------

// Place-shaped draft: required place fields present, unknown geography stays null
// (geocoding happens after verification); contacts/photos/calendar are onboarding
// extensions. id/slug reuse tenantSlug from the shared contract.
function buildProfile() {
  return {
    id: tenantSlug({ name: state.name, osm_id: "onboarding" }),
    osm_id: null,
    name: state.name,
    type: state.type,
    legal: "unknown",
    lat: null,
    lon: null,
    gmina: state.gmina,
    contacts: { email: state.email },
    photos: state.photos.map((p) => ({ name: p.name, size_bytes: p.size, mime: p.mime })),
    calendar: {
      month: MONTH_STR,
      available: [...state.available].sort((a, b) => a - b).map(isoDay),
    },
    source: "onboarding",
    created: new Date().toISOString().slice(0, 10),
  };
}

function renderSummary() {
  const profile = buildProfile();
  $("sum-name").textContent = profile.name;
  $("sum-type").textContent = TYPE_LABELS[profile.type] || profile.type;
  $("sum-email").textContent = profile.contacts.email;
  $("sum-gmina").textContent = profile.gmina;
  $("sum-photos").textContent = profile.photos.length
    ? profile.photos.map((p) => `${p.name} (${Math.max(1, Math.round(p.size / 1024))} KB)`).join(", ")
    : "brak zdjęć";
  $("sum-calendar").textContent =
    `${MONTHS_PL[MONTH]} ${YEAR}: ${profile.calendar.available.join(", ")}`;

  const json = JSON.stringify(profile, null, 2);
  const filename = `${profile.id}.json`;

  $("btn-download").onclick = () => {
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  // mailto with URL-encoded (percent-encoded) subject and body — no base64.
  const subject = `Profil biznesu: ${profile.name}`;
  const body = [
    json,
    "",
    "Profil wygenerowany w onboardingu agrocamping.net.",
    "Plik wysyłamy pocztą lub wniesiemy na miejscu.",
  ].join("\n");
  $("btn-mail").href =
    `mailto:kontakt@agrocamping.net?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

// ---- navigation ------------------------------------------------------------------

function go(i) {
  current = i;
  steps.forEach((s, idx) => { s.hidden = idx !== i; });
  indicator.textContent = `Krok ${i + 1} z ${steps.length}`;
  btnBack.disabled = i === 0;
  btnNext.hidden = i === steps.length - 1;
  if (i === steps.length - 1) renderSummary();
}

btnBack.addEventListener("click", () => { if (current > 0) go(current - 1); });
btnNext.addEventListener("click", () => {
  if (current === 0 && !validateProfile()) return;
  if (current === 2 && !validateCalendar()) return;
  go(current + 1);
});

renderCalendar();
go(0);
