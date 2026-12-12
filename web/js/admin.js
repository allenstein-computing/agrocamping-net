// Admin dashboard script (/admin.html).
// Token model: the admin token lives ONLY in sessionStorage of this tab (key
// below) — never in localStorage, never in a URL. It is sent as X-Admin-Token
// to the two gated endpoints (GET /api/profiles, GET /api/stats); the public
// endpoints (GET /api/tenants, GET /api/evidence) need no token. Closing the
// tab drops the token.
// Rendering rule (repo-wide): every dynamic string goes through textContent /
// createElement — no innerHTML anywhere, so submitted names can never inject.
const TOKEN_KEY = "agro-admin-token";

// Contract order of GET /api/stats keys; unknown keys are appended afterwards
// with their raw key name, so a server-side addition never disappears silently.
const STAT_LABELS = [
  ["places", "Miejsc w bazie"],
  ["tenants", "Najemców w rejestrze"],
  ["submissions", "Zgłoszeń onboardingu"],
  ["tiles_cached", "Kafelków mapy w cache"],
  ["bookings_pending_total", "Rezerwacji oczekujących"],
];

const viewLogin = document.getElementById("widok-logowania");
const viewDash = document.getElementById("widok-panelu");
const formToken = document.getElementById("form-token");
const inputToken = document.getElementById("admin-token");
const tokenError = document.getElementById("token-error");
const btnRefresh = document.getElementById("btn-refresh");
const btnLogout = document.getElementById("btn-logout");
const statsList = document.getElementById("stats-list");
const statsStatus = document.getElementById("stats-status");
const submissionsCount = document.getElementById("submissions-count");
const submissionsRows = document.getElementById("submissions-rows");
const submissionsStatus = document.getElementById("submissions-status");
const tenantsCount = document.getElementById("tenants-count");
const tenantsList = document.getElementById("tenants-list");
const tenantsStatus = document.getElementById("tenants-status");
const ceidgSummary = document.getElementById("ceidg-summary");
const staysSummary = document.getElementById("stays-summary");

// --- storage & views ---------------------------------------------------------

function getStoredToken() {
  return sessionStorage.getItem(TOKEN_KEY);
}

function forgetToken() {
  sessionStorage.removeItem(TOKEN_KEY);
}

function showDashboard() {
  viewLogin.hidden = true;
  viewDash.hidden = false;
}

function showLogin(message) {
  viewDash.hidden = true;
  viewLogin.hidden = false;
  tokenError.textContent = message ?? "";
  inputToken.value = "";
  inputToken.focus();
}

// --- fetch helper --------------------------------------------------------------

async function fetchJson(url, token) {
  const headers = { Accept: "application/json" };
  if (token) headers["X-Admin-Token"] = token;
  const res = await fetch(url, { headers });
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status}`);
    err.status = res.status;
    try {
      const body = await res.json();
      if (body && typeof body.error === "string") err.detail = body.error;
    } catch {
      // Body was not JSON; the status code alone drives the message.
    }
    throw err;
  }
  return res.json();
}

// Gated-endpoint failure handling shared by the token-backed cards: 401/503 mean
// the token is wrong or the server has none configured — drop it and ask again
// instead of showing an endless stream of errored cards. Anything else is a
// transient problem reported on the card itself.
function handleGateError(err, statusEl, fallbackMsg) {
  if (err.status === 401) {
    forgetToken();
    showLogin("nieprawidłowy token administratora — wpisz go ponownie.");
    return;
  }
  if (err.status === 503) {
    forgetToken();
    showLogin(err.detail || "serwer nie ma skonfigurowanego tokena administratora (AGRO_ADMIN_TOKEN).");
    return;
  }
  statusEl.textContent = fallbackMsg;
}

// --- formatting helpers ----------------------------------------------------------

function fmtNumber(value) {
  return typeof value === "number" && Number.isFinite(value)
    ? value.toLocaleString("pl-PL")
    : value == null ? "—" : String(value);
}

function fmtDateTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return typeof iso === "string" && iso !== "" ? iso : "—";
  return d.toLocaleString("pl-PL", { dateStyle: "medium", timeStyle: "short" });
}

// Latest ISO-style string among values, or null (ISO dates sort lexicographically).
function latestIso(values) {
  let best = null;
  for (const v of values) {
    if (typeof v === "string" && v !== "" && (best === null || v > best)) best = v;
  }
  return best;
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

// --- card renderers ----------------------------------------------------------------

function renderStats(payload) {
  statsList.replaceChildren();
  if (!isPlainObject(payload)) {
    statsStatus.textContent = "Serwer zwrócił nieoczekiwany kształt danych statystyk.";
    return;
  }
  const known = new Set();
  const rowsOut = [];
  for (const [key, label] of STAT_LABELS) {
    if (key in payload) {
      known.add(key);
      rowsOut.push([label, payload[key]]);
    }
  }
  for (const key of Object.keys(payload)) {
    if (!known.has(key)) rowsOut.push([key, payload[key]]);
  }
  for (const [label, value] of rowsOut) {
    const dt = document.createElement("dt");
    dt.textContent = label;
    const dd = document.createElement("dd");
    dd.textContent = fmtNumber(value);
    statsList.append(dt, dd);
  }
  statsStatus.textContent = rowsOut.length === 0 ? "Brak statystyk do pokazania." : "";
}

function renderSubmissions(payload) {
  const items = Array.isArray(payload) ? payload.filter(isPlainObject) : [];
  submissionsCount.textContent = `Zgłoszeń: ${items.length}`;
  submissionsRows.replaceChildren();
  if (items.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 3;
    td.textContent = "Brak zgłoszeń — pierwszy formularz z /onboarding.html trafi tu po wysłaniu.";
    tr.appendChild(td);
    submissionsRows.appendChild(tr);
    submissionsStatus.textContent = "";
    return;
  }
  for (const item of items) {
    const tr = document.createElement("tr");
    const tdId = document.createElement("td");
    tdId.className = "num";
    tdId.textContent = typeof item.id === "string" ? item.id : "—";
    const tdName = document.createElement("td");
    tdName.textContent = typeof item.name === "string" && item.name !== "" ? item.name : "—";
    const tdDate = document.createElement("td");
    tdDate.className = "num";
    tdDate.textContent = fmtDateTime(item.date);
    tr.append(tdId, tdName, tdDate);
    submissionsRows.appendChild(tr);
  }
  submissionsStatus.textContent = "";
}

function renderTenants(payload) {
  const tenants = Array.isArray(payload) ? payload.filter(isPlainObject) : [];
  tenantsCount.textContent = `Najemców w rejestrze: ${tenants.length}`;
  tenantsList.replaceChildren();
  for (const tenant of tenants) {
    const li = document.createElement("li");
    const name = document.createElement("strong");
    name.textContent = typeof tenant.name === "string" && tenant.name !== "" ? tenant.name : "bez nazwy";
    li.appendChild(name);
    if (typeof tenant.slug === "string" && tenant.slug !== "") {
      li.appendChild(document.createTextNode(" · "));
      const code = document.createElement("code");
      code.textContent = tenant.slug;
      li.appendChild(code);
      li.appendChild(document.createTextNode(" "));
      const link = document.createElement("a");
      link.href = `/panel/${encodeURIComponent(tenant.slug)}/`;
      link.textContent = "panel recepcji";
      li.appendChild(link);
    }
    tenantsList.appendChild(li);
  }
  tenantsStatus.textContent = tenants.length === 0
    ? "Rejestr jest pusty — najemców tworzy node tools/provision-tenants.mjs."
    : "";
}

function renderEvidence(payload) {
  const ceidg = Array.isArray(payload?.ceidg) ? payload.ceidg.filter(isPlainObject) : null;
  const stays = Array.isArray(payload?.stays) ? payload.stays.filter(isPlainObject) : null;

  if (ceidg === null) {
    ceidgSummary.textContent =
      "Brak pliku verification-ceidg.json — uruchom node tools/verify-ceidg.mjs (wyniki ZADAJĄ hit = podpowiedź, nie potwierdzenie).";
  } else {
    const hits = ceidg.filter((e) => e.hit === true).length;
    const lastQuery = latestIso(ceidg.map((e) => e.query_date));
    ceidgSummary.textContent =
      `Sprawdzonych nazw: ${ceidg.length} · trafień (podpowiedź): ${hits}` +
      (lastQuery ? ` · ostatnie zapytanie: ${lastQuery}` : "");
  }

  if (stays === null) {
    staysSummary.textContent =
      "Brak pliku verification-stays.json — uruchom node tools/verify-stays.mjs --in=<csv z eksportu recepcji>.";
  } else {
    const total = stays.reduce(
      (sum, e) => sum + (typeof e.stays_count === "number" && Number.isFinite(e.stays_count) ? e.stays_count : 0),
      0);
    const last = latestIso(stays.map((e) => e.last_iso));
    staysSummary.textContent =
      `Slugów z przyjazdami: ${stays.length} · przyjazdów łącznie: ${total}` +
      (last ? ` · ostatni przyjazd: ${last}` : "");
  }
}

// --- loading ----------------------------------------------------------------------------

// All four cards load independently (allSettled): one failing endpoint must not
// blank the others. The two gated cards drop the token on 401/503 via
// handleGateError, which flips the page back to the login view.
async function loadAll(token) {
  statsStatus.textContent = "Wczytywanie…";
  submissionsStatus.textContent = "Wczytywanie…";
  tenantsStatus.textContent = "Wczytywanie…";
  ceidgSummary.textContent = "Wczytywanie…";
  staysSummary.textContent = "Wczytywanie…";

  await Promise.allSettled([
    fetchJson("/api/stats", token)
      .then(renderStats)
      .catch((err) => handleGateError(err, statsStatus, "Nie udało się pobrać statystyk serwera.")),
    fetchJson("/api/profiles", token)
      .then(renderSubmissions)
      .catch((err) => handleGateError(err, submissionsStatus, "Nie udało się pobrać zgłoszeń.")),
    fetchJson("/api/tenants")
      .then(renderTenants)
      .catch(() => { tenantsStatus.textContent = "Nie udało się pobrać rejestru najemców."; }),
    fetchJson("/api/evidence")
      .then(renderEvidence)
      .catch(() => {
        ceidgSummary.textContent = "Nie udało się pobrać liczników dowodów.";
        staysSummary.textContent = "";
      }),
  ]);
}

// --- events & init ------------------------------------------------------------------------

formToken.addEventListener("submit", (event) => {
  event.preventDefault();
  const token = inputToken.value.trim();
  if (token === "") {
    tokenError.textContent = "Wpisz token administratora.";
    return;
  }
  tokenError.textContent = "";
  sessionStorage.setItem(TOKEN_KEY, token);
  inputToken.value = "";
  showDashboard();
  loadAll(token);
});

btnRefresh.addEventListener("click", () => {
  const token = getStoredToken();
  if (token) loadAll(token);
});

btnLogout.addEventListener("click", () => {
  forgetToken();
  showLogin("");
});

const storedToken = getStoredToken();
if (storedToken) {
  showDashboard();
  loadAll(storedToken);
}