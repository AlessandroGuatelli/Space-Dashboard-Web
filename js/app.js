const $ = (s) => document.querySelector(s);
const status = (id, text) => { $(`#${id} > .status`).textContent = text; };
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
    if (sortable) th.tabIndex = 0;
    if (sortable) th.onkeydown = (e) => { if (e.key === "Enter") th.onclick(); };
    if (sortable) th.onclick = () => {
      rows.sort((a, b) => String(a[i] ?? "").localeCompare(String(b[i] ?? ""), "it", { numeric: true }) * (asc ? 1 : -1));
      asc = !asc;
      fill();
    };
    head.append(th);
  });
  fill();
  $(`#${id} > .table`).replaceChildren(el);
}

// --- ISS ---
let map, marker, trail, timer, follow = true;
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
    if (follow) map.panTo(pos);
    status("iss", "");
  } catch (e) {
    status("iss", `Posizione non disponibile. ${e.message}`);
  }
}
function showIss() {
  if (!map) {
    map = L.map("map").setView([0, 0], 3);
    const streets = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 18, attribution: "© OpenStreetMap contributors",
    }).addTo(map);
    L.control.layers({ Mappa: streets, Satellite: satelliteLayer() }).addTo(map);
    marker = L.marker([0, 0]);
    trail = L.polyline([], { color: "#e0383e" }).addTo(map);
    map.on("dragstart", () => { follow = false; });
  }
  follow = true;
  trail.setLatLngs([]);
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
    $("#people > .content").replaceChildren(...d.people.map(crewCard));
    status("people", `${d.people.length} persone in orbita.`);
  } catch (e) {
    status("people", `Dati non disponibili. ${e.message}`);
  }
}

// --- Asteroidi ---
async function showNeo() {
  status("neo", "Caricamento…");
  try {
    const rows = await getJson(`${CONFIG.supabaseUrl}/functions/v1/neo`, {
      headers: { apikey: CONFIG.supabaseAnonKey, Authorization: `Bearer ${CONFIG.supabaseAnonKey}` },
    });
    table("neo", [{ title: "Nome" }, { title: "Data" }, { title: "Diametro max (m)", format: num },
      { title: "Distanza (km)", format: num }, { title: "Velocità (km/h)", format: num }, { title: "Pericoloso" }], rows);
    status("neo", `${rows.length} asteroidi.`);
  } catch (e) {
    status("neo", `Dati non disponibili. ${e.message}`);
  }
}

// --- Bolidi (copia del dataset NASA su Supabase) ---
async function showFireball() {
  status("fireball", "Caricamento…");
  try {
    const d = await getJson(`${CONFIG.supabaseUrl}/rest/v1/fireballs?select=*&order=peak_time.desc.nullslast`,
      { headers: { apikey: CONFIG.supabaseKey } });
    const rows = d.map((b) => [b.peak_time?.slice(0, 10), b.latitude, b.longitude,
      b.altitude_km, b.velocity_km_s, b.energy_kt]);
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
const tabs = {
  iss: () => { showIss(); if (getPlace()) showPasses(); }, people: showPeople, neo: () => { showNeo(); showRisk(); }, fireball: showFireball, meteor: showMeteor,
  home: () => showHome(), launches: () => showLaunches(), exo: () => showExo(), news: () => showNews(),
  weather: () => { showNoaa(); showAurora(); showWeather(); },
  globe: () => showGlobe(), events: () => showEvents(), sky: () => showSky(), solar: () => drawSolar(), calendar: () => showCalendar(), starmap: () => showStarmap(), skydate: () => showSkydate(), sun: () => showSun(), citysat: () => showCitysat(), deepsky: () => showDeepsky(), diary: () => showDiary(),
  missions: () => showMissions(), alerts: () => showAlerts(), epic: () => showEpic(), apod: () => showApod(), library: () => {} };
function openTab(id) {
  clearInterval(timer);
  document.querySelectorAll("section").forEach((s) => s.classList.toggle("active", s.id === id));
  document.querySelectorAll("nav [data-tab]").forEach((b) => b.classList.toggle("active", b.dataset.tab === id));
  // Mostra le voci del gruppo che contiene la scheda aperta.
  const group = $(`nav [data-tab="${id}"]`).closest(".sub")?.dataset.of;
  document.querySelectorAll("nav.sub").forEach((n) => { n.hidden = n.dataset.of !== group; });
  document.querySelectorAll("nav [data-group]").forEach((b) => b.classList.toggle("active", b.dataset.group === group));
  tabs[id]();
}
document.querySelectorAll("nav [data-tab]").forEach((b) => { b.onclick = () => openTab(b.dataset.tab); });
document.querySelectorAll("nav [data-group]").forEach((b) => {
  b.onclick = () => openTab($(`nav[data-of="${b.dataset.group}"] [data-tab]`).dataset.tab);
});
addEventListener("DOMContentLoaded", () => openTab("home"));
getJson(`${CONFIG.supabaseUrl}/rest/v1/meteorites?select=id&limit=1`, { headers: { apikey: CONFIG.supabaseKey } })
  .then((rows) => { $('[data-tab="meteor"]').hidden = rows.length === 0; })
  .catch(() => {});
