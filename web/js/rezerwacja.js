// Public booking form (one page serves every campground, per ?slug=).
// Flow: resolve the slug from the URL (fallback: picker fed by the public
// /api/tenants list) -> validate the booking contract client-side (server stays
// authoritative) -> POST /api/tenant/<slug>/bookings with X-Requested-With: fetch
// -> confirmation screen carrying the server-assigned id. A small PL/EN/DE
// dictionary drives the live host-message preview. The pure helpers below are
// exported so `node --test` can smoke them outside a browser; the DOM wiring at
// the bottom is guarded and never runs under Node. ALL user-supplied strings are
// rendered exclusively via textContent — there is no innerHTML in this file.
"use strict";

// --- contract limits (mirror of the server contract; server checks stay authoritative) ---
const NAME_MAX = 120;
const EMAIL_MAX = 254;
const UNIT_MAX = 40;
const NOTE_MAX = 200;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const SLUG_RE = /^[a-z0-9-]{1,80}$/;

// Real-calendar check mirroring the server (rejects 2026-02-30 and friends).
function isRealIsoDate(value) {
  if (!ISO_DATE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

// --- host-message preview dictionaries ----------------------------------------
// TEMPLATES structure the booking message per language; CANNED_MESSAGES are
// ready-made guest notes offered as chips, each stored in all three languages.
// A free-typed note travels to the host in its original language unless it
// matches a canned message exactly (then the dictionary translation is shown).
const TEMPLATES = {
  pl: { request: "Prośba o rezerwację", guest: "Gość", dates: "Termin",
        unit: "Jednostka", contact: "Kontakt", note: "Wiadomość" },
  en: { request: "Booking request", guest: "Guest", dates: "Dates",
        unit: "Unit", contact: "Contact", note: "Message" },
  de: { request: "Buchungsanfrage", guest: "Gast", dates: "Zeitraum",
        unit: "Einheit", contact: "Kontakt", note: "Nachricht" },
};

const CANNED_MESSAGES = [
  { pl: "Przyjeżdżam z psem.", en: "We are arriving with a dog.", de: "Wir kommen mit einem Hund." },
  { pl: "Potrzebujemy prądu 230 V.", en: "We need a 230 V power hookup.", de: "Wir benötigen einen 230-V-Stromanschluss." },
  { pl: "Mamy małe dzieci.", en: "We have small children.", de: "Wir haben kleine Kinder." },
  { pl: "Planujemy przyjazd wieczorem.", en: "We plan to arrive in the evening.", de: "Wir planen am Abend anzukommen." },
  { pl: "Rezerwacja na jeden weekend.", en: "Booking for one weekend.", de: "Buchung für ein Wochenende." },
  { pl: "Prosimy o fakturę.", en: "We would like an invoice.", de: "Wir möchten eine Rechnung." },
];

// --- pure helpers (exported for the Node smoke; browser ignores the exports) ---

// Local (not UTC) ISO day — input[type=date] values are local calendar days,
// and toISOString() would shift the date for evening users.
export function localIsoDate(d) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// Client-side mirror of the booking contract; server-side checks stay
// authoritative. Returns a list of Polish rejection reasons (empty = pass).
// v = {name, email, dateIn, dateOut, unit, note, consent, todayIso}.
export function validateBooking(v) {
  const errors = [];
  const name = String(v.name ?? "").trim();
  if (!name) errors.push("Imię i nazwisko: wymagane");
  else if (name.length > NAME_MAX) errors.push(`Imię i nazwisko: maks. ${NAME_MAX} znaków`);

  const email = String(v.email ?? "").trim();
  if (email && (email.length > EMAIL_MAX || !EMAIL_RE.test(email))) {
    errors.push("Email: nieprawidłowy format");
  }

  const dateIn = String(v.dateIn ?? "");
  const dateOut = String(v.dateOut ?? "");
  if (!isRealIsoDate(dateIn)) errors.push("Data przyjazdu: wymagana (format RRRR-MM-DD)");
  else if (v.todayIso && dateIn < v.todayIso) errors.push("Data przyjazdu: nie może być w przeszłości");
  if (!isRealIsoDate(dateOut)) errors.push("Data wyjazdu: wymagana (format RRRR-MM-DD)");
  else if (isRealIsoDate(dateIn) && dateOut <= dateIn) {
    errors.push("Data wyjazdu: musi być późniejsza niż data przyjazdu");
  }

  if (String(v.unit ?? "").trim().length > UNIT_MAX) errors.push(`Jednostka: maks. ${UNIT_MAX} znaków`);
  if (String(v.note ?? "").length > NOTE_MAX) errors.push(`Wiadomość: maks. ${NOTE_MAX} znaków`);

  if (v.consent !== true) errors.push("Zgoda na przetwarzanie danych jest wymagana");
  return errors;
}

// Wire payload per the server contract: required fields always; optional fields
// (email, unit, note) only when provided — omitted keys read as "not given".
// v = {name, email, dateIn, dateOut, unit, note}.
export function buildBookingPayload(v) {
  const payload = {
    name: String(v.name ?? "").trim(),
    date_in: String(v.dateIn ?? ""),
    date_out: String(v.dateOut ?? ""),
    consent: true,
  };
  const email = String(v.email ?? "").trim();
  if (email) payload.email = email;
  const unit = String(v.unit ?? "").trim();
  if (unit) payload.unit = unit;
  const note = String(v.note ?? "");
  if (note.trim()) payload.note = note;
  return payload;
}

// Human-readable rejection reasons: the server may answer {errors:[…]}, {error:"…"}
// or {message:"…"}; fall back to status-specific Polish wording otherwise.
export function errorMessages(status, data) {
  const out = [];
  const pushStrings = (value) => {
    if (typeof value === "string" && value) out.push(value);
    else if (Array.isArray(value)) for (const v of value) if (typeof v === "string" && v) out.push(v);
  };
  if (data) { pushStrings(data.errors); pushStrings(data.error); pushStrings(data.message); }
  if (out.length) return out;
  if (status === 0) return ["Brak połączenia z serwerem — rezerwacja nie została wysłana."];
  if (status === 404) return ["Nie znaleziono kempingu o tym identyfikatorze — sprawdź adres (?slug=…)."];
  if (status === 413) return ["Żądanie jest za duże — limit rozmiaru zgłoszenia."];
  if (status === 415) return ["Serwer wymaga treści w formacie JSON."];
  if (status === 429) return ["Przekroczono limit zgłoszeń z tego adresu (20/godz.) — spróbuj ponownie później."];
  if (status >= 500) return ["Błąd serwera podczas przyjmowania rezerwacji — spróbuj ponownie."];
  return [`Rezerwacja nie została przyjęta (HTTP ${status}).`];
}

// Composed host-facing message lines for one language. The guest note is shown
// in its original form unless it matches a canned message exactly, in which
// case the dictionary translation for the target language is used.
// values = {name, email, dateIn, dateOut, unit, note}; lang = "pl"|"en"|"de".
export function composeMessageLines(values, lang) {
  const t = TEMPLATES[lang] ?? TEMPLATES.pl;
  const lines = [t.request];
  const name = String(values.name ?? "").trim();
  if (name) lines.push(`${t.guest}: ${name}`);
  const dateIn = String(values.dateIn ?? "");
  const dateOut = String(values.dateOut ?? "");
  if (isRealIsoDate(dateIn) && isRealIsoDate(dateOut)) {
    lines.push(`${t.dates}: ${dateIn} → ${dateOut}`);
  }
  const unit = String(values.unit ?? "").trim();
  if (unit) lines.push(`${t.unit}: ${unit}`);
  const email = String(values.email ?? "").trim();
  if (email) lines.push(`${t.contact}: ${email}`);
  const note = String(values.note ?? "");
  if (note.trim()) {
    const canned = CANNED_MESSAGES.find((m) => m.pl === note.trim());
    lines.push(`${t.note}: „${canned ? canned[lang] : note}”`);
  }
  return lines;
}

// --- DOM wiring (browser only; the export seam above keeps Node import-safe) ---

if (typeof document !== "undefined") {
  const $ = (id) => document.getElementById(id);

  const formView = $("widok-formularza");
  const confirmView = $("widok-potwierdzenia");
  const previewCard = $("card-podglad");
  const tenantLine = $("tenant-line");
  const slugPicker = $("slug-picker");
  const tenantSelect = $("tenant-select");
  const form = $("form-rezerwacja");
  const fName = $("f-name");
  const fEmail = $("f-email");
  const fDateIn = $("f-date-in");
  const fDateOut = $("f-date-out");
  const fUnit = $("f-unit");
  const fNote = $("f-note");
  const fConsent = $("f-consent");
  const formErrors = $("form-errors");
  const btnSubmit = $("btn-submit");
  const chipsBox = $("msg-chips");
  const prevPl = $("prev-pl");
  const prevEn = $("prev-en");
  const prevDe = $("prev-de");
  const confirmText = $("confirm-text");
  const confirmSummary = $("confirm-summary");
  const confirmId = $("confirm-id");
  const linkCalendar = $("link-kalendarz");
  const btnNowa = $("btn-nowa");

  const todayIso = localIsoDate(new Date());
  let currentSlug = null;  // resolved, submittable campground slug (null = blocked)
  let tenantName = null;   // display name when the registry knows it

  function setErrors(messages) {
    formErrors.replaceChildren();
    if (!messages.length) { formErrors.hidden = true; return; }
    for (const m of messages) {
      const li = document.createElement("li");
      li.textContent = m;
      formErrors.append(li);
    }
    formErrors.hidden = false;
  }

  function formValues() {
    return {
      name: fName.value,
      email: fEmail.value,
      dateIn: fDateIn.value,
      dateOut: fDateOut.value,
      unit: fUnit.value,
      note: fNote.value,
      consent: fConsent.checked,
      todayIso,
    };
  }

  // --- live preview ------------------------------------------------------------

  function renderPreview() {
    const v = formValues();
    for (const [el, lang] of [[prevPl, "pl"], [prevEn, "en"], [prevDe, "de"]]) {
      el.replaceChildren();
      for (const line of composeMessageLines(v, lang)) {
        const div = document.createElement("div");
        div.className = "prev-line";
        div.textContent = line;
        el.append(div);
      }
    }
  }

  // Quick-phrase chips: each fills the note with the canned Polish text; the
  // preview then shows the EN/DE dictionary versions of the same message.
  function renderChips() {
    chipsBox.replaceChildren();
    for (const m of CANNED_MESSAGES) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "chip";
      b.textContent = m.pl;
      b.addEventListener("click", () => {
        fNote.value = m.pl;
        renderPreview();
        fNote.focus();
      });
      chipsBox.append(b);
    }
  }

  // --- slug resolution ----------------------------------------------------------

  // Slug hint from ?slug= — the public contract serves every campground from
  // this one page. Malformed values are ignored (the picker takes over).
  function slugFromUrl() {
    const raw = new URLSearchParams(window.location.search).get("slug");
    return raw && SLUG_RE.test(raw) ? raw : null;
  }

  // Public tenant list (slug + name only). null when unreachable.
  async function loadTenants() {
    try {
      const res = await fetch("/api/tenants", { headers: { Accept: "application/json" } });
      if (!res.ok) return null;
      const data = await res.json();
      return Array.isArray(data) ? data : null;
    } catch {
      return null;
    }
  }

  // Resolve the slug: URL first; a missing/unknown slug opens the picker fed by
  // the public registry. Returns true when the form may be submitted.
  async function resolveSlug() {
    const fromUrl = slugFromUrl();
    const tenants = await loadTenants();

    if (tenants) {
      tenantSelect.replaceChildren();
      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = "— wybierz kemping —";
      tenantSelect.append(placeholder);
      for (const t of tenants) {
        const opt = document.createElement("option");
        opt.value = t.slug;
        opt.textContent = t.name ? `${t.name} (${t.slug})` : t.slug;
        tenantSelect.append(opt);
      }
    }

    const match = tenants ? tenants.find((t) => t.slug === fromUrl) : undefined;
    if (fromUrl && (match || !tenants)) {
      // Known slug — or a well-formed slug while the registry is unreachable:
      // let the server decide, it owns the registry check.
      currentSlug = fromUrl;
      tenantName = match ? match.name ?? null : null;
      slugPicker.hidden = true;
      tenantLine.textContent = tenantName
        ? `Kemping: ${tenantName}`
        : `Kemping: ${currentSlug}`;
      if (!match && !tenants) {
        tenantLine.textContent =
          "Nie udało się pobrać rejestru kempingów — identyfikator zweryfikuje serwer przy wysyłce.";
      }
      btnSubmit.disabled = false;
      return true;
    }

    // No valid slug in the URL, or it is unknown to the registry: pick one.
    currentSlug = null;
    tenantName = null;
    slugPicker.hidden = false;
    btnSubmit.disabled = true;
    if (!tenants) {
      tenantLine.textContent = "Brak identyfikatora kempingu (?slug=…) i rejestr jest niedostępny.";
    } else if (!tenants.length) {
      tenantLine.textContent = "Rejestr kempingów jest pusty — rezerwacja niemożliwa.";
    } else {
      tenantLine.textContent = fromUrl
        ? `Kemping „${fromUrl}” nie figureje w rejestrze — wybierz poprawny z listy.`
        : "Adres nie zawiera identyfikatora kempingu — wybierz go z listy.";
    }
    return false;
  }

  async function onTenantPicked() {
    const slug = tenantSelect.value;
    if (!slug) return;
    window.history.replaceState(null, "", `?slug=${encodeURIComponent(slug)}`);
    await resolveSlug();
    renderPreview();
  }

  // --- submit ---------------------------------------------------------------------

  async function submitBooking(e) {
    e.preventDefault();
    setErrors([]);
    if (!currentSlug) {
      setErrors(["Brak identyfikatora kempingu — wybierz kemping z listy."]);
      return;
    }
    const v = formValues();
    const problems = validateBooking(v);
    if (problems.length) { setErrors(problems); return; }

    btnSubmit.disabled = true;
    btnSubmit.textContent = "Wysyłanie…";
    let res = null;
    let data = null;
    try {
      res = await fetch(`/api/tenant/${encodeURIComponent(currentSlug)}/bookings`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "X-Requested-With": "fetch",
        },
        credentials: "same-origin",
        body: JSON.stringify(buildBookingPayload(v)),
      });
      try { data = await res.json(); } catch { /* non-JSON body (e.g. proxy error page) */ }
    } catch {
      res = null; // network-level failure
    }
    btnSubmit.disabled = false;
    btnSubmit.textContent = "Wyślij prośbę rezerwacji";

    // Accept a 2xx carrying ok/id (shape variants tolerated: the id may ride at
    // the top level or nested under booking/arrival).
    const bookingId = data?.id ?? data?.booking?.id ?? data?.arrival?.id ?? null;
    if (res && res.ok && data && (data.ok === true || bookingId !== null)) {
      showConfirmation(bookingId, v);
      return;
    }
    const messages = errorMessages(res ? res.status : 0, data);
    if (res && res.status === 429) {
      const retryAfter = Number(res.headers.get("Retry-After"));
      if (Number.isFinite(retryAfter) && retryAfter > 0) {
        messages.push(`Ponowna próba możliwa za ${retryAfter} s.`);
      }
    }
    setErrors(messages);
  }

  // --- confirmation -----------------------------------------------------------------

  function showConfirmation(id, v) {
    formView.hidden = true;
    previewCard.hidden = true;
    confirmView.hidden = false;
    confirmText.textContent =
      "Dziękujemy! Prośba o rezerwację została przyjęta i ma status oczekujący (pending). " +
      "Gospodarz zobaczy ją w panelu recepcji i potwierdzi lub odrzuci.";
    const dateLine = isRealIsoDate(v.dateIn) && isRealIsoDate(v.dateOut)
      ? `${v.dateIn} → ${v.dateOut}`
      : "";
    confirmSummary.textContent = [String(v.name ?? "").trim(), dateLine].filter(Boolean).join(" · ");
    const idEl = confirmId.parentElement;
    if (id !== null && String(id) !== "") {
      confirmId.textContent = String(id);
      idEl.hidden = false;
    } else {
      idEl.hidden = true; // server accepted but sent no id — do not invent one
    }
    linkCalendar.href = currentSlug
      ? `/kalendarz.html?slug=${encodeURIComponent(currentSlug)}`
      : "/kalendarz.html";
  }

  function resetForm() {
    form.reset();
    setErrors([]);
    confirmView.hidden = true;
    formView.hidden = false;
    previewCard.hidden = false;
    renderPreview();
    fName.focus();
  }

  // --- bootstrap ----------------------------------------------------------------------

  fDateIn.min = todayIso;
  fDateOut.min = todayIso;
  renderChips();
  renderPreview();
  form.addEventListener("submit", submitBooking);
  tenantSelect.addEventListener("change", onTenantPicked);
  btnNowa.addEventListener("click", resetForm);
  for (const el of [fName, fEmail, fDateIn, fDateOut, fUnit, fNote]) {
    el.addEventListener("input", renderPreview);
    el.addEventListener("change", renderPreview);
  }
  await resolveSlug();
}