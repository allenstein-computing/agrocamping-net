// Hub page statistics: live counts from the public API (GET /api/places, GET /api/tenants).
// All values are rendered exclusively via textContent — never innerHTML.
const statsEl = document.getElementById("stats");

const fmt = (n) => new Intl.NumberFormat("pl-PL").format(n);

async function loadStats() {
  try {
    const [placesRes, tenantsRes] = await Promise.all([
      fetch("/api/places"),
      fetch("/api/tenants"),
    ]);
    if (!placesRes.ok || !tenantsRes.ok) throw new Error("api error");
    const placesData = await placesRes.json();
    const tenantsData = await tenantsRes.json();
    const places = Array.isArray(placesData) ? placesData : placesData.places;
    const tenants = Array.isArray(tenantsData) ? tenantsData : tenantsData.tenants;
    statsEl.textContent =
      `Miejsc w bazie: ${fmt(Array.isArray(places) ? places.length : 0)}` +
      ` · Paneli najemców: ${fmt(Array.isArray(tenants) ? tenants.length : 0)}`;
  } catch {
    statsEl.textContent = "Statystyki niedostępne — serwer API nie odpowiada.";
  }
}

loadStats();
