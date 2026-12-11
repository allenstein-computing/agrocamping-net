// Reception panel script (multi-tenant).
// Flow: GET /api/session -> if logged in, load tenant view; otherwise show login.
// Login posts to /api/login; arrivals are managed via /api/tenant/:slug/arrivals.
// Every POST/DELETE carries X-Requested-With: fetch (server contract) and a JSON
// body. ALL user-supplied strings are rendered exclusively via textContent —
// there is no innerHTML anywhere in this file.
"use strict";

const XFWR = { "X-Requested-With": "fetch" };
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const MONTHS_PL = [
  "Styczeń", "Luty", "Marzec", "Kwiecień", "Maj", "Czerwiec",
  "Lipiec", "Sierpień", "Wrzesień", "Październik", "Listopad", "Grudzień",
];
// Monday-first week, as in Polish calendars.
const WEEKDAYS_PL = ["Pn", "Wt", "Śr", "Cz", "Pt", "So", "Nd"];

// --- DOM handles -------------------------------------------------------------

const loginView = document.getElementById("widok-logowania");
const panelView = document.getElementById("widok-panelu");
const tenantSelect = document.getElementById("login-slug");
const tenantsStatus = document.getElementById("login-tenants-status");
const loginPassword = document.getElementById("login-password");
const loginError = document.getElementById("login-error");
const tenantNameEl = document.getElementById("tenant-name");
const logoutBtn = document.getElementById("btn-logout");
const arrivalForm = document.getElementById("form-arrival");
const arrivalErrors = document.getElementById("arrival-errors");
const arrivalsBody = document.getElementById("arrivals-body");
const arrivalsStatus = document.getElementById("arrivals-status");
const calGrid = document.getElementById("cal-grid");
const calLabel = document.getElementById("cal-label");
const calPrev = document.getElementById("cal-prev");
const calNext = document.getElementById("cal-next");

// --- state --------------------------------------------------------------------

let tenants = [];          // [{slug, name}] from /api/tenants (public fields)
let currentSlug = null;    // logged-in tenant slug
let arrivals = [];         // current tenant's arrivals
let calYear = new Date().getFullYear();
let calMonth = new Date().getMonth(); // 0-based

// --- tiny fetch wrapper ---------------------------------------------------------

// JSON request helper. Always sends X-Requested-With (required on POST/DELETE,
// harmless on GET). Returns {ok, status, data} with data null when unparseable.
async function api(method, url, body) {
  const headers = { ...XFWR, Accept: "application/json" };
  const init = { method, headers, credentials: "same-origin" };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(url, init);
  } catch {
    return { ok: false, status: 0, data: null };
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* non-JSON body (e.g. proxy error page) — keep data null */
  }
  return { ok: res.ok, status: res.status, data };
}

// Collect human-readable error strings from a JSON error payload. Servers may
// answer with {errors:[...]}, {error:"..."} or {message:"..."}; fall back to a
// status-specific Polish message so the user is never left without feedback.
function errorMessages(status, data, fallback) {
  const out = [];
  if (data && Array.isArray(data.errors)) {
    for (const e of data.errors) if (typeof e === "string" && e) out.push(e);
  }
  for (const key of ["error", "message"]) {
    if (data && typeof data[key] === "string" && data[key]) out.push(data[key]);
  }
  if (out.length) return out;
  if (status === 401) return ["Nieprawidłowy login lub hasło."];
  if (status === 429) {
    return ["Zbyt wiele nieudanych prób logowania. Limit: 5 prób na 10 minut — odczekaj i spróbuj ponownie."];
  }
  if (status === 403) return ["Serwer odrzucił żądanie (brak autoryzacji lub nagłówka X-Requested-With)."];
  if (status === 413) return ["Żądanie jest za duże (limit 64 KB)."];
  if (status === 0) return ["Brak połączenia z serwerem. Sprawdź, czy serwer działa."];
  return [fallback];
}

// List items from a <ul> container, all through textContent.
function setErrorList(container, messages) {
  while (container.firstChild) container.removeChild(container.firstChild);
  for (const msg of messages) {
    const li = document.createElement("li");
    li.textContent = msg;
    container.appendChild(li);
  }
  container.hidden = messages.length === 0;
}

// --- tenants list (public: slug + name only) -----------------------------------

async function loadTenants() {
  const r = await api("GET", "/api/tenants");
  if (!r.ok) {
    tenantsStatus.textContent = "Nie udało się pobrać listy kempingów. Spróbuj odświeżyć stronę.";
    return;
  }
  const list = Array.isArray(r.data) ? r.data
    : Array.isArray(r.data?.tenants) ? r.data.tenants : [];
  tenants = list.filter((t) => t && typeof t.slug === "string");
  while (tenantSelect.firstChild) tenantSelect.removeChild(tenantSelect.firstChild);
  if (tenants.length === 0) {
    tenantsStatus.textContent = "Brak zarejestrowanych kempingów w rejestrze.";
    return;
  }
  tenantsStatus.textContent = "";
  for (const t of tenants) {
    const opt = document.createElement("option");
    opt.value = t.slug;
    opt.textContent = t.name || t.slug;
    tenantSelect.appendChild(opt);
  }
}

function tenantName(slug) {
  const t = tenants.find((x) => x.slug === slug);
  return (t && t.name) || slug;
}

// --- session bootstrap -----------------------------------------------------------

// Tenant slug hint for /panel/<slug>/ routes (or ?slug= deep links). Returns
// null when the URL carries no hint.
function slugFromUrl() {
  const m = location.pathname.match(/^\/panel\/([^/]+)\//);
  if (m) return decodeURIComponent(m[1]);
  const q = new URLSearchParams(location.search).get("slug");
  return q && q.trim() ? q.trim() : null;
}

// Pre-select the tenant named in the URL. Known slug -> set select + focus the
// password field; unknown slug -> keep the plain select and say so. Never
// trusts the URL for anything but select pre-filling (text via textContent).
function prefillTenant() {
  const wanted = slugFromUrl();
  if (!wanted || tenants.length === 0) return;
  if (tenants.some((t) => t.slug === wanted)) {
    tenantSelect.value = wanted;
    loginPassword.focus();
    return;
  }
  tenantsStatus.textContent = "Nieznany panel, wybierz kemping z listy.";
}

async function bootstrap() {
  await loadTenants();
  const r = await api("GET", "/api/session");
  if (r.ok && r.data) {
    const slug = r.data.slug ?? r.data.session?.slug ?? r.data.tenant?.slug ?? null;
    if (typeof slug === "string" && slug) {
      await enterPanel(slug);
      return;
    }
  }
  showLogin();
  prefillTenant();
}

function showLogin() {
  currentSlug = null;
  arrivals = [];
  panelView.hidden = true;
  loginView.hidden = false;
  loginPassword.value = "";
  loginError.textContent = "";
}

// --- panel view -------------------------------------------------------------------

async function enterPanel(slug) {
  currentSlug = slug;
  tenantNameEl.textContent = tenantName(slug);
  loginView.hidden = true;
  panelView.hidden = false;
  loginError.textContent = "";
  await refreshTenant();
}

// Load the tenant state and re-render table + calendar from it.
async function refreshTenant() {
  if (!currentSlug) return;
  arrivalsStatus.textContent = "Wczytywanie…";
  const r = await api("GET", `/api/tenant/${encodeURIComponent(currentSlug)}`);
  if (!r.ok) {
    if (r.status === 401) {
      showLogin();
      loginError.textContent = "Sesja wygasła. Zaloguj się ponownie.";
      return;
    }
    arrivalsStatus.textContent = "Nie udało się pobrać danych najemcy.";
    return;
  }
  const t = r.data?.tenant ?? r.data ?? {};
  arrivals = Array.isArray(t.arrivals) ? t.arrivals : [];
  renderArrivals();
  renderCalendar();
  arrivalsStatus.textContent = arrivals.length
    ? `Liczba przyjazdów w rejestrze: ${arrivals.length}.`
    : "Brak przyjazdów w rejestrze — dodaj pierwszy przy użyciu formularza.";
}

// --- arrivals table ------------------------------------------------------------------

function renderArrivals() {
  while (arrivalsBody.firstChild) arrivalsBody.removeChild(arrivalsBody.firstChild);
  if (arrivals.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 6;
    td.textContent = "Brak przyjazdów.";
    tr.appendChild(td);
    arrivalsBody.appendChild(tr);
    return;
  }
  // Newest first for the receptionist; stable sort keeps equal dates in order.
  const sorted = [...arrivals].sort((a, b) =>
    String(b.date_in ?? "").localeCompare(String(a.date_in ?? "")));
  for (const a of sorted) {
    const tr = document.createElement("tr");

    const tdIn = document.createElement("td");
    tdIn.textContent = a.date_in ?? "—";
    tr.appendChild(tdIn);

    const tdOut = document.createElement("td");
    tdOut.textContent = a.date_out ?? "—";
    tr.appendChild(tdOut);

    const tdUnit = document.createElement("td");
    tdUnit.textContent = a.unit ?? "—";
    tr.appendChild(tdUnit);

    const tdGuest = document.createElement("td");
    tdGuest.textContent = a.guest_name || "—";
    tr.appendChild(tdGuest);

    const tdNote = document.createElement("td");
    tdNote.textContent = a.note || "—";
    tr.appendChild(tdNote);

    const tdAct = document.createElement("td");
    const del = document.createElement("button");
    del.type = "button";
    del.className = "btn-del";
    del.textContent = "Usuń";
    del.addEventListener("click", () => removeArrival(a));
    tdAct.appendChild(del);
    tr.appendChild(tdAct);

    arrivalsBody.appendChild(tr);
  }
}

async function removeArrival(a) {
  const label = `${a.date_in ?? "?"} – ${a.date_out ?? "?"} (${a.unit ?? "?"})`;
  if (!window.confirm(`Usunąć przyjazd ${label}?`)) return;
  const r = await api("DELETE",
    `/api/tenant/${encodeURIComponent(currentSlug)}/arrivals/${encodeURIComponent(a.id)}`);
  if (r.ok) {
    await refreshTenant();
    return;
  }
  arrivalsStatus.textContent = "Nie udało się usunąć przyjazdu: " +
    errorMessages(r.status, r.data, `serwer zwrócił ${r.status}`).join(" ");
}

// --- arrival form ---------------------------------------------------------------------

function fieldValues() {
  return {
    date_in: document.getElementById("f-date-in").value,
    date_out: document.getElementById("f-date-out").value,
    unit: document.getElementById("f-unit").value.trim(),
    guest_name: document.getElementById("f-guest").value.trim(),
    note: document.getElementById("f-note").value.trim(),
  };
}

// Client-side mirror of the contract limits; server-side checks stay authoritative.
function validateArrival(v) {
  const errors = [];
  if (!v.date_in || !ISO_DATE.test(v.date_in)) errors.push("Podaj poprawną datę przyjazdu.");
  if (!v.date_out || !ISO_DATE.test(v.date_out)) errors.push("Podaj poprawną datę wyjazdu.");
  if (v.date_in && v.date_out && ISO_DATE.test(v.date_in) && ISO_DATE.test(v.date_out)
      && v.date_out <= v.date_in) {
    errors.push("Data wyjazdu musi być późniejsza niż data przyjazdu (min. 1 noc).");
  }
  if (!v.unit) errors.push("Jednostka jest wymagana.");
  else if (v.unit.length > 40) errors.push("Jednostka: maksymalnie 40 znaków.");
  if (v.guest_name.length > 80) errors.push("Gość: maksymalnie 80 znaków.");
  if (v.note.length > 200) errors.push("Uwagi: maksymalnie 200 znaków.");
  return errors;
}

async function submitArrival(e) {
  e.preventDefault();
  const v = fieldValues();
  const clientErrors = validateArrival(v);
  if (clientErrors.length) {
    setErrorList(arrivalErrors, clientErrors);
    return;
  }
  setErrorList(arrivalErrors, []);
  const payload = {
    date_in: v.date_in,
    date_out: v.date_out,
    unit: v.unit,
    guest_name: v.guest_name || null,
    note: v.note,
  };
  const r = await api("POST", `/api/tenant/${encodeURIComponent(currentSlug)}/arrivals`, payload);
  if (r.ok) {
    arrivalForm.reset();
    await refreshTenant();
    return;
  }
  // 400 payloads list the rejected fields; show them beside the form.
  setErrorList(arrivalErrors,
    errorMessages(r.status, r.data, `Serwer odrzucił dane (HTTP ${r.status}).`));
}

// --- occupancy calendar ---------------------------------------------------------------

// Nights covered by an arrival: [date_in, date_out) — the night of check-out
// is free. Returns ISO date strings of covered nights.
function coveredNights(a) {
  const nights = [];
  if (!a || !ISO_DATE.test(a.date_in) || !ISO_DATE.test(a.date_out)) return nights;
  let d = Date.parse(a.date_in + "T00:00:00Z");
  const end = Date.parse(a.date_out + "T00:00:00Z");
  if (Number.isNaN(d) || Number.isNaN(end) || end <= d) return nights;
  for (; d < end; d += DAY_MS) nights.push(new Date(d).toISOString().slice(0, 10));
  return nights;
}

function occupiedNightsSet() {
  const set = new Set();
  for (const a of arrivals) for (const n of coveredNights(a)) set.add(n);
  return set;
}

function renderCalendar() {
  while (calGrid.firstChild) calGrid.removeChild(calGrid.firstChild);

  for (const dow of WEEKDAYS_PL) {
    const h = document.createElement("div");
    h.className = "cal-dow";
    h.textContent = dow;
    calGrid.appendChild(h);
  }

  const first = new Date(Date.UTC(calYear, calMonth, 1));
  // Monday-first offset: JS Sunday=0 -> Monday=0.
  const offset = (first.getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(calYear, calMonth + 1, 0)).getUTCDate();
  const occupied = occupiedNightsSet();
  const todayIso = new Date().toISOString().slice(0, 10);

  for (let i = 0; i < offset; i++) {
    const blank = document.createElement("div");
    blank.className = "cal-day blank";
    calGrid.appendChild(blank);
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const iso = `${calYear}-${String(calMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const cell = document.createElement("div");
    cell.className = "cal-day";
    cell.textContent = String(day);
    if (occupied.has(iso)) cell.classList.add("occupied");
    if (iso === todayIso) cell.classList.add("today");
    calGrid.appendChild(cell);
  }

  calLabel.textContent = `${MONTHS_PL[calMonth]} ${calYear}`;
}

calPrev.addEventListener("click", () => {
  calMonth -= 1;
  if (calMonth < 0) { calMonth = 11; calYear -= 1; }
  renderCalendar();
});
calNext.addEventListener("click", () => {
  calMonth += 1;
  if (calMonth > 11) { calMonth = 0; calYear += 1; }
  renderCalendar();
});

// --- login / logout ---------------------------------------------------------------------

async function submitLogin(e) {
  e.preventDefault();
  loginError.textContent = "";
  const slug = tenantSelect.value;
  const password = loginPassword.value;
  if (!slug) {
    loginError.textContent = "Wybierz kemping z listy.";
    return;
  }
  if (!password) {
    loginError.textContent = "Podaj hasło.";
    return;
  }
  const r = await api("POST", "/api/login", { slug, password });
  if (r.ok) {
    loginPassword.value = "";
    await enterPanel(slug);
    return;
  }
  loginError.textContent = errorMessages(r.status, r.data,
    `Logowanie nie powiodło się (HTTP ${r.status}).`).join(" ");
}

async function logout() {
  await api("POST", "/api/logout", {});
  showLogin();
}

document.getElementById("form-login").addEventListener("submit", submitLogin);
arrivalForm.addEventListener("submit", submitArrival);
logoutBtn.addEventListener("click", logout);

bootstrap();