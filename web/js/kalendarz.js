// Public calendar page script (slice 9).
// Month view per ?slug=, fed by GET /api/tenant/<slug>/calendar?month=YYYY-MM:
// {month:"YYYY-MM", occupied:[ISO...], pending_count:number}. The page shows
// only occupied dates and the pending-submissions counter — zero guest data
// (no names, contacts or notes; the endpoint never carries them). Includes
// month navigation, a colour legend and a tenant picker when ?slug= is absent.
// Pure date/grid helpers are exported and the DOM wiring is guarded below, so
// the logic can be smoked in node without a DOM. Every dynamic string goes
// through textContent (XSS-safe by construction); no innerHTML anywhere.

const SLUG_RE = /^[a-z0-9-]{1,64}$/; // same shape the server validates
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const MONTHS_PL = [
  "styczeń", "luty", "marzec", "kwiecień", "maj", "czerwiec",
  "lipiec", "sierpień", "wrzesień", "październik", "listopad", "grudzień",
];
const DOW_PL = ["Pon", "Wt", "Śr", "Czw", "Pt", "Sob", "Niedz"]; // week starts Monday

// --- pure helpers (smoke-testable without a DOM) -----------------------------

export function dayKey(year, month, day) {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function monthKeyOf(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function monthLabel(key) {
  const [year, month] = key.split("-").map(Number);
  return `${MONTHS_PL[month - 1]} ${year}`;
}

export function shiftMonth(key, delta) {
  const [year, month] = key.split("-").map(Number);
  const total = year * 12 + (month - 1) + delta;
  const y = Math.floor(total / 12);
  const m = total - y * 12; // 0-based month index within year y
  return `${y}-${String(m + 1).padStart(2, "0")}`;
}

// Monday-first month grid: cells are null (padding) or {day, date:"YYYY-MM-DD"}.
export function buildMonthGrid(key) {
  const [year, month] = key.split("-").map(Number);
  const firstDow = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells = [];
  for (let i = 0; i < firstDow; i++) cells.push(null);
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({ day, date: dayKey(year, month, day) });
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export function occupiedSet(list) {
  return new Set(Array.isArray(list) ? list : []);
}

// --- DOM wiring (browser only) ------------------------------------------------

function init() {
  const els = {
    picker: document.getElementById("picker"),
    tenantList: document.getElementById("tenant-list"),
    pickerStatus: document.getElementById("picker-status"),
    view: document.getElementById("view"),
    tenantName: document.getElementById("tenant-name"),
    prev: document.getElementById("prev"),
    next: document.getElementById("next"),
    monthLabelEl: document.getElementById("month-label"),
    calendar: document.getElementById("calendar"),
    summary: document.getElementById("summary"),
    errorSection: document.getElementById("error-section"),
    error: document.getElementById("error"),
  };

  const params = new URLSearchParams(location.search);
  const slugParam = params.get("slug");
  const mParam = params.get("m");
  let currentMonth = MONTH_RE.test(mParam ?? "") ? mParam : monthKeyOf(new Date());
  let requestId = 0; // guards against stale responses when navigating fast

  function show(section) {
    els.picker.hidden = true;
    els.view.hidden = true;
    els.errorSection.hidden = true;
    section.hidden = false;
  }

  function showError(message) {
    els.error.textContent = message;
    show(els.errorSection);
  }

  async function loadJson(url) {
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  // Tenant display name; the registry is best-effort (the page works without it).
  async function tenantName(slug) {
    try {
      const json = await loadJson("/api/tenants");
      const tenants = Array.isArray(json) ? json : json?.tenants ?? [];
      const hit = tenants.find((t) => t && t.slug === slug);
      return hit && typeof hit.name === "string" && hit.name !== "" ? hit.name : null;
    } catch {
      return null;
    }
  }

  // Wire format per the fleet contract: GET /api/tenant/<slug>/calendar?month=YYYY-MM.
  function calendarUrl(slug, month) {
    return `/api/tenant/${encodeURIComponent(slug)}/calendar?month=${month}`;
  }

  function renderCalendar(data, slug) {
    const occupied = occupiedSet(data.occupied);
    const now = new Date();
    const todayKey = dayKey(now.getFullYear(), now.getMonth() + 1, now.getDate());
    els.calendar.replaceChildren();

    for (const dow of DOW_PL) {
      const head = document.createElement("div");
      head.className = "dow";
      head.textContent = dow;
      els.calendar.appendChild(head);
    }

    let marked = 0;
    for (const cell of buildMonthGrid(currentMonth)) {
      const el = document.createElement("div");
      el.className = "day";
      if (cell === null) {
        el.classList.add("blank");
      } else {
        const isOccupied = occupied.has(cell.date);
        if (isOccupied) {
          el.classList.add("occupied");
          marked++;
        }
        if (cell.date === todayKey) el.classList.add("today");
        el.textContent = String(cell.day);
        el.setAttribute("aria-label", `${cell.date}${isOccupied ? " — dzień zajęty" : ""}`);
      }
      els.calendar.appendChild(el);
    }

    els.monthLabelEl.textContent = monthLabel(currentMonth);
    els.summary.textContent =
      `Zajęte dni: ${marked} · Zgłoszenia oczekujące: ${data.pending_count} · ` +
      "widok publiczny — bez danych gościa";
    history.replaceState(null, "", `${location.pathname}?slug=${encodeURIComponent(slug)}&m=${currentMonth}`);
  }

  async function loadMonth(slug) {
    const my = ++requestId;
    els.monthLabelEl.textContent = "…";
    try {
      const res = await fetch(calendarUrl(slug, currentMonth), {
        headers: { Accept: "application/json" },
      });
      if (my !== requestId) return; // a newer navigation already took over
      if (res.status === 404) {
        showError(`Nie znaleziono obozu „${slug}”. Sprawdź parametr ?slug= w adresie.`);
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (!data || typeof data !== "object" || !Array.isArray(data.occupied) ||
          typeof data.pending_count !== "number") {
        throw new Error("nieoczekiwany kształt odpowiedzi");
      }
      els.tenantName.textContent = (await tenantName(slug)) ?? slug;
      show(els.view);
      renderCalendar(data, slug);
    } catch (err) {
      if (my !== requestId) return;
      showError(`Nie udało się pobrać kalendarza (${err.message}). Spróbuj ponownie później.`);
    }
  }

  async function initPicker() {
    show(els.picker);
    els.pickerStatus.textContent = "Ładuję listę obozów…";
    try {
      const json = await loadJson("/api/tenants");
      const tenants = (Array.isArray(json) ? json : json?.tenants ?? [])
        .filter((t) => t && typeof t.slug === "string")
        .sort((a, b) =>
          String(a.name ?? a.slug).localeCompare(String(b.name ?? b.slug), "pl"));
      els.tenantList.replaceChildren();
      if (tenants.length === 0) {
        els.pickerStatus.textContent =
          "Brak zarejestrowanych obozów — kalendarz pojawi się po pierwszej rejestracji.";
        return;
      }
      for (const t of tenants) {
        const li = document.createElement("li");
        const a = document.createElement("a");
        a.href = `/kalendarz.html?slug=${encodeURIComponent(t.slug)}`;
        a.textContent = typeof t.name === "string" && t.name !== "" ? t.name : t.slug;
        li.appendChild(a);
        els.tenantList.appendChild(li);
      }
      els.pickerStatus.textContent = "";
    } catch {
      els.pickerStatus.textContent = "Nie udało się pobrać listy obozów. Odśwież stronę.";
    }
  }

  els.prev.addEventListener("click", () => {
    if (!slugParam || !SLUG_RE.test(slugParam)) return;
    currentMonth = shiftMonth(currentMonth, -1);
    loadMonth(slugParam);
  });
  els.next.addEventListener("click", () => {
    if (!slugParam || !SLUG_RE.test(slugParam)) return;
    currentMonth = shiftMonth(currentMonth, 1);
    loadMonth(slugParam);
  });

  if (!slugParam) {
    initPicker();
  } else if (!SLUG_RE.test(slugParam)) {
    showError("Nieprawidłowy slug w adresie (dozwolone: małe litery, cyfry i myślniki, maks. 64 znaki).");
  } else {
    loadMonth(slugParam);
  }
}

if (typeof document !== "undefined") init();