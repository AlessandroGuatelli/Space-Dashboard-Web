const $ = (s) => document.querySelector(s);
const status = (id, text) => { $(`#${id} .status`).textContent = text; };
const num = (v, digits = 0) =>
  v == null || v === "" ? "N/D" : Number(v).toLocaleString("it-IT", { maximumFractionDigits: digits });

async function getJson(url, options) {
  const res = await fetch(url, options);
  if (!res.ok) throw new Error(`Errore HTTP ${res.status}`);
  return res.json();
}

// Tabella costruita con textContent: i dati esterni non vengono mai interpretati come HTML.
function table(id, columns, rows, sortable = true) {
  const el = document.createElement("table");
  const head = el.createTHead().insertRow();
  const body = el.createTBody();
  let asc = true;
  const fill = () => {
    body.textContent = "";
    for (const row of rows) {
      const tr = body.insertRow();
      columns.forEach((c, i) => { tr.insertCell().textContent = c.format ? c.format(row[i]) : row[i] ?? "N/D"; });
    }
  };
  columns.forEach((c, i) => {
    const th = document.createElement("th");
    th.textContent = c.title;
    if (sortable) th.onclick = () => {
      rows.sort((a, b) => String(a[i] ?? "").localeCompare(String(b[i] ?? ""), "it", { numeric: true }) * (asc ? 1 : -1));
      asc = !asc;
      fill();
    };
    head.append(th);
  });
  fill();
  $(`#${id} .table`).replaceChildren(el);
}

// --- ISS ---
let map, marker, trail, timer;
async function updateIss() {
  try {
    const p = await getJson("https://api.wheretheiss.at/v1/satellites/25544");
    const pos = [p.latitude, p.longitude];
    $("#lat").textContent = num(p.latitude, 3) + "°";
    $("#lon").textContent = num(p.longitude, 3) + "°";
    $("#alt").textContent = num(p.altitude) + " km";
    $("#vel").textContent = num(p.velocity) + " km/h";
    const points = trail.getLatLngs();
    // Ricomincia la scia quando la ISS attraversa l'antimeridiano.
    if (points.length && Math.abs(points.at(-1).lng - p.longitude) > 180) trail.setLatLngs([]);
    trail.addLatLng(pos);
    marker.setLatLng(pos).addTo(map);
    map.panTo(pos);
    status("iss", "");
  } catch (e) {
    status("iss", `Posizione non disponibile. ${e.message}`);
  }
}
function showIss() {
  if (!map) {
    map = L.map("map").setView([0, 0], 3);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 18, attribution: "© OpenStreetMap contributors",
    }).addTo(map);
    marker = L.marker([0, 0]);
    trail = L.polyline([], { color: "#e0383e" }).addTo(map);
  }
  map.invalidateSize();
  updateIss();
  timer = setInterval(updateIss, 5000);
}

// --- Persone ---
async function showPeople() {
  status("people", "Caricamento…");
  try {
    const d = await getJson("https://corquaid.github.io/international-space-station-APIs/JSON/people-in-space.json");
    table("people", [{ title: "Nome" }, { title: "Veicolo" }, { title: "Agenzia" }, { title: "Ruolo" }, { title: "Paese" }],
      d.people.map((p) => [p.name, p.spacecraft, p.agency, p.position, p.country]));
    status("people", `${d.people.length} persone in orbita.`);
  } catch (e) {
    status("people", `Dati non disponibili. ${e.message}`);
  }
}

// --- Asteroidi ---
async function showNeo() {
  status("neo", "Caricamento…");
  try {
    const day = (offset) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);
    const key = `neo-${day(0)}`;
    let rows = JSON.parse(localStorage.getItem(key) || "null");
    if (!rows) {
      const d = await getJson(`https://api.nasa.gov/neo/rest/v1/feed?start_date=${day(0)}&end_date=${day(6)}&api_key=${CONFIG.nasaKey}`);
      rows = Object.values(d.near_earth_objects).flat().map((n) => {
        const c = n.close_approach_data[0];
        return [n.name, c.close_approach_date, Math.round(n.estimated_diameter.meters.estimated_diameter_max),
          Math.round(c.miss_distance.kilometers), Math.round(c.relative_velocity.kilometers_per_hour),
          n.is_potentially_hazardous_asteroid ? "Sì" : "No"];
      }).sort((a, b) => a[1].localeCompare(b[1]));
      localStorage.setItem(key, JSON.stringify(rows));
    }
    table("neo", [{ title: "Nome" }, { title: "Data" }, { title: "Diametro max (m)", format: num },
      { title: "Distanza (km)", format: num }, { title: "Velocità (km/h)", format: num }, { title: "Pericoloso" }], rows);
    status("neo", `${rows.length} asteroidi.`);
  } catch (e) {
    status("neo", `Dati non disponibili (con DEMO_KEY le richieste sono limitate). ${e.message}`);
  }
}

// --- Bolidi (copia del dataset NASA in data/bolidi.json) ---
async function showFireball() {
  status("fireball", "Caricamento…");
  try {
    const d = await getJson("data/bolidi.json");
    const rows = d.map((b) => [b.date_time_peak_brightness_ut?.slice(0, 10), b.latitude_deg, b.longitude_deg,
      b.altitude_km, b.velocity_km_s, b.calculated_total_impact_energy_kt])
      .sort((a, b) => String(b[0]).localeCompare(String(a[0])));
    table("fireball", [{ title: "Data" }, { title: "Latitudine" }, { title: "Longitudine" },
      { title: "Altitudine (km)" }, { title: "Velocità (km/s)" }, { title: "Energia (kt)" }], rows);
    status("fireball", `${rows.length} bolidi, dal più recente (${rows[0][0]}).`);
  } catch (e) {
    status("fireball", `Dati non disponibili. ${e.message}`);
  }
}

// --- Meteoriti (Supabase) ---
const PAGE = 50;
let page = 0, request = 0;
async function showMeteor() {
  const current = ++request;
  status("meteor", "Caricamento…");
  try {
    const q = new URLSearchParams({ select: "name,recclass,mass,year,reclat,reclong",
      order: "mass.desc.nullslast,id", limit: PAGE, offset: page * PAGE });
    const text = $("#search").value.trim();
    if (text) q.set("name", `ilike.*${text}*`);
    const res = await fetch(`${CONFIG.supabaseUrl}/rest/v1/meteorites?${q}`,
      { headers: { apikey: CONFIG.supabaseKey, Prefer: "count=exact" } });
    if (!res.ok) throw new Error(`Errore HTTP ${res.status}`);
    const data = await res.json();
    const total = Number(res.headers.get("content-range")?.split("/")[1] || 0);
    if (current !== request) return;
    table("meteor", [{ title: "Nome" }, { title: "Classe" }, { title: "Massa (g)", format: (v) => num(v, 1) },
      { title: "Anno" }, { title: "Latitudine" }, { title: "Longitudine" }],
      data.map((m) => [m.name, m.recclass, m.mass, m.year, m.reclat, m.reclong]), false);
    status("meteor", total ? `${num(total)} meteoriti, dal più pesante.` : text ? "Nessun risultato." : "Archivio ancora vuoto.");
    $("#page").textContent = `${page + 1} / ${Math.max(1, Math.ceil(total / PAGE))}`;
    $("#prev").disabled = page === 0;
    $("#next").disabled = (page + 1) * PAGE >= total;
  } catch (e) {
    if (current === request) status("meteor", `Dati non disponibili. ${e.message}`);
  }
}
$("#prev").onclick = () => { page--; showMeteor(); };
$("#next").onclick = () => { page++; showMeteor(); };
let debounce;
$("#search").oninput = () => { clearTimeout(debounce); debounce = setTimeout(() => { page = 0; showMeteor(); }, 300); };

// --- Schede ---
const tabs = { iss: showIss, people: showPeople, neo: showNeo, fireball: showFireball, meteor: showMeteor };
function openTab(id) {
  clearInterval(timer);
  document.querySelectorAll("section").forEach((s) => s.classList.toggle("active", s.id === id));
  document.querySelectorAll("nav button").forEach((b) => b.classList.toggle("active", b.dataset.tab === id));
  tabs[id]();
}
document.querySelectorAll("nav button").forEach((b) => { b.onclick = () => openTab(b.dataset.tab); });
openTab("iss");
getJson(`${CONFIG.supabaseUrl}/rest/v1/meteorites?select=id&limit=1`, { headers: { apikey: CONFIG.supabaseKey } })
  .then((rows) => { $('[data-tab="meteor"]').hidden = rows.length === 0; })
  .catch(() => {});
