// --- Pagina iniziale, lanci, NOAA, ESA, esopianeti, passaggi ISS, traduzione ---

async function cached(key, minutes, work) {
  const saved = JSON.parse(localStorage.getItem(key) || "null");
  if (saved && Date.now() - saved.at < minutes * 6e4) return saved.data;
  try {
    const data = await work();
    localStorage.setItem(key, JSON.stringify({ at: Date.now(), data }));
    return data;
  } catch (e) {
    if (saved) return saved.data;
    throw e;
  }
}
const dateTime = (d) => new Date(d).toLocaleString("it-IT", { dateStyle: "medium", timeStyle: "short" });
function until(date) {
  const minutes = Math.round((new Date(date) - Date.now()) / 6e4);
  return `tra ${Math.floor(minutes / 1440)} g ${Math.floor(minutes / 60) % 24} h ${minutes % 60} min`;
}

// --- Lanci ---
async function upcomingLaunches() {
  const list = await cached("launches", 30, async () =>
    (await getJson("https://ll.thespacedevs.com/2.3.0/launches/upcoming/?limit=20")).results.map((l) => ({
      name: l.name, net: l.net, status: l.status?.name,
      provider: l.launch_service_provider?.name, place: l.pad?.location?.name,
    })));
  return list.filter((l) => new Date(l.net) > Date.now());
}
const showLaunches = () => load("launches", async (box) => {
  box.replaceChildren(...(await upcomingLaunches()).map((l) => {
    const card = el("article");
    card.append(el("strong", l.name), el("p", `${dateTime(l.net)} · ${until(l.net)}`),
      el("p", [l.provider, l.place, l.status].filter(Boolean).join(" · "), { className: "note" }));
    return card;
  }));
  return "Orari nel tuo fuso. Possono cambiare.";
});

// --- NOAA ---
async function kpIndex() {
  const rows = await getJson("https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json");
  return rows.slice(-24);
}
function bars(items, label) {
  const max = Math.max(...items.map((i) => i.value), 1);
  const chart = el("div", "", { className: "bars", role: "img" });
  chart.setAttribute("aria-label", label);
  for (const i of items) {
    const bar = el("span", "", { title: `${i.title}: ${num(i.value, 2)}` });
    bar.style.height = `${(i.value / max) * 100}%`;
    chart.append(bar);
  }
  return chart;
}
const showNoaa = () => load("noaa", async (box) => {
  const [kp, scales] = await Promise.all([kpIndex(), getJson("https://services.swpc.noaa.gov/products/noaa-scales.json")]);
  const now = scales["0"];
  box.replaceChildren(
    el("p", `Tempeste geomagnetiche G${now.G.Scale} · Blackout radio R${now.R.Scale} · Radiazione solare S${now.S.Scale} (0 = calma, 5 = estrema)`),
    el("p", `Indice Kp attuale: ${num(kp.at(-1).Kp, 2)}. Ultimi 3 giorni:`),
    bars(kp.map((r) => ({ title: `${r.time_tag} UTC`, value: r.Kp })), "Indice Kp degli ultimi tre giorni"),
    el("p", "Previsione delle aurore nell'emisfero nord:"),
    el("img", "", { src: "https://services.swpc.noaa.gov/images/animations/ovation/north/latest.jpg", alt: "Previsione delle aurore", className: "photo" }));
});

// --- ESA ---
const fromSpace = (feed) => fromFunction(feed);
const showNews = () => load("news", async (box) => {
  const items = await fromSpace("esa_news");
  box.replaceChildren(...items.map((n) => {
    const card = el("article");
    card.append(el("strong", plainText(n.title), { className: "tr" }), el("p", dateTime(n.date), { className: "note" }),
      el("p", plainText(n.summary), { className: "tr" }), link(n.link, "Leggi sul sito ESA"));
    return card;
  }));
  translate(box);
  return "Scienza spaziale, dal feed ufficiale dell'ESA.";
});
const showRisk = () => load("risk", async () => {
  const rows = await fromSpace("esa_risk");
  table("risk", [{ title: "Oggetto" }, { title: "Diametro (m)" }, { title: "Possibile impatto" },
    { title: "Probabilità" }, { title: "Scala Palermo" }], rows);
  return "I 30 oggetti più in alto nella scala di Palermo. Valori negativi indicano un rischio molto basso.";
});

// --- Esopianeti ---
let planets = [];
function drawPlanets() {
  const text = $("#planet").value.trim().toLowerCase();
  table("exo", [{ title: "Pianeta" }, { title: "Stella" }, { title: "Anno" }, { title: "Metodo" },
    { title: "Raggio (Terra = 1)", format: (v) => num(v, 2) }, { title: "Distanza (anni luce)", format: num }],
    planets.filter((p) => `${p[0]} ${p[1]}`.toLowerCase().includes(text)).slice(0, 100));
}
$("#planet").oninput = () => planets.length && drawPlanets();
const showExo = () => load("exo", async (box) => {
  const d = await fromSpace("exoplanets");
  planets = d.planets;
  box.replaceChildren(el("p", "Scoperte per anno:"),
    bars(d.years.map((y) => ({ title: y[0], value: y[1] })), "Esopianeti scoperti per anno"));
  drawPlanets();
  const total = d.years.reduce((sum, y) => sum + y[1], 0);
  return `${num(total)} esopianeti confermati. La ricerca li comprende tutti; la tabella ne mostra al massimo 100.`;
});

// --- Passaggi della ISS ---
// Direzione del Sole in coordinate inerziali (formula approssimata, errore di circa 0,01°).
function sunVector(date) {
  const rad = Math.PI / 180;
  const n = date / 864e5 + 2440587.5 - 2451545;
  const g = (357.529 + 0.98560028 * n) * rad;
  const lambda = (280.459 + 0.98564736 * n + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const eps = 23.439 * rad;
  return [Math.cos(lambda), Math.cos(eps) * Math.sin(lambda), Math.sin(eps) * Math.sin(lambda)];
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function findPasses(tle, observer, start) {
  const rec = satellite.twoline2satrec(tle.line1, tle.line2);
  const passes = [];
  let pass = null;
  for (let t = start; t < start + 3 * 864e5; t += 20000) {
    const date = new Date(t);
    const pv = satellite.propagate(rec, date);
    if (!pv.position) continue;
    const gmst = satellite.gstime(date);
    const look = satellite.ecfToLookAngles(observer, satellite.eciToEcf(pv.position, gmst));
    const elevation = satellite.radiansToDegrees(look.elevation);
    if (elevation > 10) {
      const sun = sunVector(t);
      const sat = [pv.position.x, pv.position.y, pv.position.z];
      const o = satellite.ecfToEci(satellite.geodeticToEcf(observer), gmst);
      const up = [o.x, o.y, o.z];
      const dark = dot(up, sun) / Math.hypot(...up) < Math.sin(-6 * Math.PI / 180);
      const along = dot(sat, sun);
      const lit = along > 0 || Math.sqrt(dot(sat, sat) - along * along) > 6378;
      pass ??= { start: t, max: 0, azimuth: look.azimuth, visible: false };
      pass.end = t;
      pass.max = Math.max(pass.max, elevation);
      pass.visible ||= dark && lit;
    } else if (pass) {
      passes.push(pass);
      pass = null;
    }
  }
  return passes;
}
const compass = (azimuth) => ["N", "NE", "E", "SE", "S", "SO", "O", "NO"][Math.round(satellite.radiansToDegrees(azimuth) / 45) % 8];

async function showPasses() {
  const out = $("#passes");
  out.textContent = "Calcolo i passaggi…";
  try {
    const coords = await position();
    const tle = await getJson("https://api.wheretheiss.at/v1/satellites/25544/tles");
    const observer = { latitude: satellite.degreesToRadians(coords.latitude),
      longitude: satellite.degreesToRadians(coords.longitude), height: 0 };
    const passes = findPasses(tle, observer, Date.now()).filter((p) => p.visible);
    const lines = await Promise.all(passes.map(async (p) =>
      el("p", `${placeDateTime(p.start)} · circa ${Math.max(1, Math.round((p.end - p.start) / 6e4))} min · appare a ${compass(p.azimuth)} · altezza massima ${Math.round(p.max)}° · ${cloudText(await cloudsAt(coords, p.start))}`)));
    out.replaceChildren(el("p", passes.length ? "Passaggi visibili a occhio nudo nei prossimi 3 giorni:" : "Nessun passaggio visibile nei prossimi 3 giorni."), ...lines);
  } catch (e) {
    out.textContent = `Calcolo non riuscito. ${e.message}`;
  }
}
$("#find-passes").onclick = showPasses;

// --- Traduzione (traduttore integrato nel browser, dove c'è) ---
let translator = null;
async function translate(box) {
  if (!translator) return;
  for (const node of box.querySelectorAll(".tr:not([data-done])")) {
    node.dataset.done = "1";
    node.textContent = await translator.translate(node.textContent);
  }
}
if ("Translator" in self) {
  const button = $("#translate");
  button.hidden = false;
  button.onclick = async () => {
    button.disabled = true;
    try {
      translator = await Translator.create({ sourceLanguage: "en", targetLanguage: "it" });
      button.textContent = "Traduzione attiva";
      translate(document.body);
    } catch {
      button.textContent = "Traduzione non disponibile";
    }
  };
}

// --- Pagina iniziale ---
function showHome() {
  const box = $("#home .content");
  const hidden = hiddenCards();
  const card = (title, tab, work) => {
    if (hidden.includes(tab)) return "";
    const c = el("button", "", { className: "card", type: "button", onclick: () => openTab(tab) });
    const value = el("strong", "…");
    c.append(el("span", title), value);
    work().then((text) => { value.textContent = text; }).catch(() => { value.textContent = "Non disponibile"; });
    return c;
  };
  const place = getPlace();
  box.replaceChildren(
    ...(place ? [card(`Stasera a ${place.name}`, "sky", async () => {
      const text = cloudText(await cloudsAt(place, +todayAt(21)));
      return text[0].toUpperCase() + text.slice(1);
    })] : []),
    card("La ISS adesso", "iss", async () => {
      const p = await getJson("https://api.wheretheiss.at/v1/satellites/25544");
      return `${num(p.latitude, 1)}°, ${num(p.longitude, 1)}°`;
    }),
    card("Persone nello spazio", "people", async () =>
      (await getJson("https://corquaid.github.io/international-space-station-APIs/JSON/people-in-space.json")).people.length),
    card("Asteroide più vicino (7 giorni)", "neo", async () => {
      const rows = await getJson(`${CONFIG.supabaseUrl}/functions/v1/neo`, {
        headers: { apikey: CONFIG.supabaseAnonKey, Authorization: `Bearer ${CONFIG.supabaseAnonKey}` } });
      const near = rows.reduce((a, b) => (b[3] < a[3] ? b : a));
      return `${near[0]} a ${num(near[3])} km`;
    }),
    card("Prossimo lancio", "launches", async () => {
      const [l] = await upcomingLaunches();
      return `${l.name}, ${until(l.net)}`;
    }),
    card("Indice geomagnetico Kp", "weather", async () => num((await kpIndex()).at(-1).Kp, 2)),
    card("Foto del giorno", "apod", async () =>
      (await getJson("https://science.nasa.gov/wp-json/wp/v2/apod-basic?per_page=1"))[0].title));
}

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
