// --- Cielo, sistema solare, globo 3D, eventi sulla Terra, missioni, avvisi ---
const DAY = 864e5;
function position() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("Questo browser non fornisce la posizione."));
    navigator.geolocation.getCurrentPosition((p) => resolve(p.coords), () => reject(new Error("Posizione non concessa.")));
  });
}

// --- Cielo di stasera ---
const PLANETS = [["Mercury", "Mercurio"], ["Venus", "Venere"], ["Mars", "Marte"], ["Jupiter", "Giove"], ["Saturn", "Saturno"], ["Uranus", "Urano"], ["Neptune", "Nettuno"]];
const MOON = ["Luna nuova 🌑", "Luna crescente 🌒", "Primo quarto 🌓", "Gibbosa crescente 🌔", "Luna piena 🌕", "Gibbosa calante 🌖", "Ultimo quarto 🌗", "Luna calante 🌘"];
const time = (t) => (t ? t.date.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" }) : "–");
function showSky() {
  const now = new Date();
  const angle = Astronomy.MoonPhase(now);
  const lit = Astronomy.Illumination("Moon", now).phase_fraction;
  const full = Astronomy.SearchMoonPhase(180, now, 40);
  $("#moon").textContent = `${MOON[Math.round(angle / 45) % 8]} · illuminata al ${Math.round(lit * 100)}% · prossima Luna piena il ${full.date.toLocaleDateString("it-IT")}`;
}
$("#find-planets").onclick = async () => {
  status("sky", "Cerco la tua posizione…");
  try {
    const c = await position();
    const observer = new Astronomy.Observer(c.latitude, c.longitude, 0);
    const evening = new Date();
    evening.setHours(21, 0, 0, 0);
    const noon = new Date(evening);
    noon.setHours(12);
    table("sky", [{ title: "Pianeta" }, { title: "Alle 21" }, { title: "Altezza" }, { title: "Sorge" }, { title: "Tramonta" }, { title: "Magnitudine" }],
      PLANETS.map(([body, name]) => {
        const eq = Astronomy.Equator(body, evening, observer, true, true);
        const alt = Astronomy.Horizon(evening, observer, eq.ra, eq.dec, "normal").altitude;
        const seen = alt < 5 ? "Non visibile" : body === "Uranus" || body === "Neptune" ? "Serve un telescopio" : "Visibile";
        return [name, seen, `${Math.round(alt)}°`, time(Astronomy.SearchRiseSet(body, observer, 1, noon, 1)),
          time(Astronomy.SearchRiseSet(body, observer, -1, noon, 1)), num(Astronomy.Illumination(body, evening).mag, 1)];
      }));
    status("sky", "Calcolato nel tuo browser per stasera. La posizione non viene inviata.");
  } catch (e) {
    status("sky", e.message);
  }
};

// --- Sistema solare ---
function svg(tag, attrs, text) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text) node.textContent = text;
  return node;
}
function drawSolar() {
  const date = new Date(Date.now() + Number($("#solar-days").value) * DAY);
  $("#solar-date").textContent = date.toLocaleDateString("it-IT", { dateStyle: "long" });
  const root = svg("svg", { viewBox: "-300 -300 600 600", class: "solar", role: "img", "aria-label": "Posizione dei pianeti attorno al Sole" });
  root.append(svg("circle", { r: 9, fill: "#ffd54a" }));
  const bodies = [PLANETS[0], PLANETS[1], ["Earth", "Terra"], ...PLANETS.slice(2)];
  bodies.forEach(([body, name], i) => {
    const r = 34 + i * 34;
    const v = Astronomy.Ecliptic(Astronomy.HelioVector(body, date)).vec;
    const a = Math.atan2(v.y, v.x);
    const x = r * Math.cos(a), y = -r * Math.sin(a);
    root.append(svg("circle", { r, fill: "none", stroke: "#22325c" }),
      svg("circle", { cx: x, cy: y, r: body === "Earth" ? 6 : 5, fill: body === "Earth" ? "#4aa3ff" : "#cfd8ee" }),
      svg("text", { x, y: y - 9, fill: "#eef3ff", "font-size": 12, "text-anchor": "middle" }, name));
  });
  $("#solar-view").replaceChildren(root);
}
$("#solar-days").oninput = drawSolar;

// --- Globo 3D ---
let globe, orbitAt = 0, centered = false;
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = el("script", "", { src, onload: resolve, onerror: () => { s.remove(); reject(new Error("Libreria non caricata.")); } });
    document.head.append(s);
  });
}
function sunPoint(date) {
  const observer = new Astronomy.Observer(0, 0, 0);
  const eq = Astronomy.Equator("Sun", date, observer, true, true);
  const lng = ((((eq.ra - Astronomy.SiderealTime(date)) * 15 + 180) % 360) + 360) % 360 - 180;
  return { lat: eq.dec, lng };
}
async function updateGlobe() {
  try {
    const p = await getJson("https://api.wheretheiss.at/v1/satellites/25544");
    globe.pointsData([{ lat: p.latitude, lng: p.longitude, altitude: p.altitude / 6371 }]);
    if (!centered) { globe.pointOfView({ lat: p.latitude, lng: p.longitude }); centered = true; }
    if (Date.now() - orbitAt > 5 * 6e4) {
      const tle = await getJson("https://api.wheretheiss.at/v1/satellites/25544/tles");
      const rec = satellite.twoline2satrec(tle.line1, tle.line2);
      const path = [];
      for (let m = 0; m <= 93; m++) {
        const date = new Date(Date.now() + m * 6e4);
        const pv = satellite.propagate(rec, date);
        const g = satellite.eciToGeodetic(pv.position, satellite.gstime(date));
        path.push([satellite.degreesLat(g.latitude), satellite.degreesLong(g.longitude), g.height / 6371]);
      }
      globe.pathsData([path]);
      orbitAt = Date.now();
    }
    const sun = sunPoint(new Date());
    const light = globe.lights()[1];
    const c = globe.getCoords(sun.lat, sun.lng, 3);
    light.position.set(c.x, c.y, c.z);
    status("globe", "In rosso l'orbita dei prossimi 93 minuti. La parte in ombra è dove ora è notte.");
  } catch (e) {
    status("globe", `Posizione non disponibile. ${e.message}`);
  }
}
async function showGlobe() {
  try {
    if (!globe) {
      status("globe", "Carico il globo…");
      if (!window.Globe) await loadScript("vendor/globe/globe.gl.min.js");
      const box = $("#globe-view");
      globe = new Globe(box)
        .width(box.clientWidth).height(box.clientHeight).backgroundColor("#02040a")
        .globeImageUrl("https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=BlueMarble_ShadedRelief_Bathymetry&SRS=EPSG:4326&BBOX=-180,-90,180,90&WIDTH=2048&HEIGHT=1024&FORMAT=image/jpeg")
        .pointAltitude("altitude").pointRadius(1.2).pointColor(() => "#ffd54a")
        .pathPointLat((p) => p[0]).pathPointLng((p) => p[1]).pathPointAlt((p) => p[2]).pathColor(() => "#e0383e").pathTransitionDuration(0);
      const [ambient, direct] = globe.lights();
      ambient.intensity *= 0.25;
      direct.intensity *= 3;
    }
    await updateGlobe();
    clearInterval(timer);
    if ($("#globe").classList.contains("active")) timer = setInterval(updateGlobe, 5000);
  } catch (e) {
    status("globe", `Il globo non è disponibile su questo dispositivo. ${e.message}`);
  }
}

// --- Eventi naturali (NASA EONET) e terremoti (USGS) ---
let eventsMap, quakeLayer, natureLayer;
const EVENT_NAMES = { wildfires: "Incendio", severeStorms: "Tempesta", volcanoes: "Vulcano", seaLakeIce: "Ghiaccio marino", floods: "Alluvione" };
function popup(title, detail, url) {
  const box = el("div");
  box.append(el("strong", title), el("p", detail), link(url, "Dettagli"));
  return box;
}
async function showEvents() {
  if (!eventsMap) {
    eventsMap = L.map("events-map").setView([20, 0], 2);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "© OpenStreetMap contributors" }).addTo(eventsMap);
    quakeLayer = L.layerGroup().addTo(eventsMap);
    natureLayer = L.layerGroup().addTo(eventsMap);
    L.control.layers(null, { "Terremoti (rosso)": quakeLayer, "Eventi naturali (arancio)": natureLayer }).addTo(eventsMap);
  }
  eventsMap.invalidateSize();
  status("events", "Caricamento…");
  const [quakes, nature] = await Promise.allSettled([
    getJson("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson"),
    getJson("https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=300"),
  ]);
  const parts = [];
  if (quakes.status === "fulfilled") {
    quakeLayer.clearLayers();
    for (const q of quakes.value.features) {
      const [lng, lat] = q.geometry.coordinates;
      L.circleMarker([lat, lng], { radius: (q.properties.mag - 3) * 3, color: "#e0383e" })
        .bindPopup(popup(`Magnitudo ${num(q.properties.mag, 1)}`, `${q.properties.place} · ${dateTime(q.properties.time)}`, q.properties.url))
        .addTo(quakeLayer);
    }
    parts.push(`${quakes.value.features.length} terremoti di magnitudo 4,5 o più in 7 giorni`);
  } else parts.push("terremoti non disponibili");
  if (nature.status === "fulfilled") {
    natureLayer.clearLayers();
    let count = 0;
    for (const e of nature.value.events) {
      const g = e.geometry.at(-1);
      if (g?.type !== "Point") continue;
      count++;
      L.circleMarker([g.coordinates[1], g.coordinates[0]], { radius: 5, color: "#ff9f1a" })
        .bindPopup(popup(e.title, `${EVENT_NAMES[e.categories[0]?.id] ?? e.categories[0]?.title ?? "Evento"} · ${dateTime(g.date)}`, e.sources[0]?.url ?? e.link))
        .addTo(natureLayer);
    }
    parts.push(`${count} eventi naturali aperti${nature.value.events.length === 300 ? " (i 300 più recenti)" : ""}`);
  } else parts.push("eventi naturali non disponibili");
  status("events", `${parts.join(" · ")}. Tocca un punto per i dettagli.`);
}

// --- Missioni ---
const MISSIONS = [
  ["Voyager 2", "1977-08-20", "L'unica sonda ad aver visitato Urano e Nettuno.", "https://science.nasa.gov/mission/voyager/", "Voyager"],
  ["Voyager 1", "1977-09-05", "L'oggetto costruito dall'uomo più lontano dalla Terra.", "https://science.nasa.gov/mission/voyager/", "Voyager 1"],
  ["Hubble", "1990-04-24", "Telescopio spaziale in orbita attorno alla Terra.", "https://science.nasa.gov/mission/hubble/", "Hubble"],
  ["Juno", "2011-08-05", "Studio di Giove.", "https://science.nasa.gov/mission/juno/", "Juno Jupiter"],
  ["Parker Solar Probe", "2018-08-12", "La sonda che si avvicina di più al Sole.", "https://science.nasa.gov/mission/parker-solar-probe/", "Parker Solar Probe"],
  ["BepiColombo", "2018-10-20", "Missione europea e giapponese verso Mercurio.", "https://www.esa.int/Science_Exploration/Space_Science/BepiColombo", "BepiColombo"],
  ["James Webb", "2021-12-25", "Telescopio a infrarossi per l'universo lontano.", "https://science.nasa.gov/mission/webb/", "James Webb"],
  ["JUICE", "2023-04-14", "Missione europea verso le lune ghiacciate di Giove.", "https://www.esa.int/Science_Exploration/Space_Science/Juice", "JUICE"],
  ["Psyche", "2023-10-13", "Viaggio verso un asteroide ricco di metalli.", "https://science.nasa.gov/mission/psyche/", "Psyche spacecraft"],
  ["Europa Clipper", "2024-10-14", "Studio di Europa, luna di Giove.", "https://science.nasa.gov/mission/europa-clipper/", "Europa Clipper"],
];
function showMissions() {
  $("#missions .content").replaceChildren(...MISSIONS.map(([name, launch, text, url, query]) => {
    const card = el("article");
    const photos = el("button", "Foto", { type: "button", onclick: () => { openTab("library"); $("#query").value = query; searchLibrary(query); } });
    card.append(el("strong", name),
      el("p", `${text}\nLancio: ${new Date(launch).toLocaleDateString("it-IT", { dateStyle: "long" })}, ${num(Math.floor((Date.now() - new Date(launch)) / DAY))} giorni fa.`),
      link(url, "Stato della missione"), document.createTextNode(" "), photos);
    return card;
  }));
}

// --- Avvisi ---
const pushUrl = () => `${CONFIG.supabaseUrl}/functions/v1/push`;
const pushHeaders = () => ({ apikey: CONFIG.supabaseAnonKey, Authorization: `Bearer ${CONFIG.supabaseAnonKey}`, "Content-Type": "application/json" });
const sendPush = (body) => getJson(pushUrl(), { method: "POST", headers: pushHeaders(), body: JSON.stringify(body) });
const supportsPush = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const fromBase64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function showAlerts() {
  if (!supportsPush()) {
    $("#alerts-form").hidden = true;
    status("alerts", "Questo browser non supporta le notifiche. Su iPhone, aggiungi prima il sito alla schermata Home.");
    return;
  }
  const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
  status("alerts", sub ? "Avvisi attivi su questo dispositivo." : "Avvisi non attivi.");
}
$("#alerts-form").onsubmit = async (event) => {
  event.preventDefault();
  const topics = [...event.target.querySelectorAll("input:checked")].map((i) => i.value);
  if (!topics.length) return status("alerts", "Scegli almeno un tipo di avviso.");
  try {
    if ((await Notification.requestPermission()) !== "granted") return status("alerts", "Permesso per le notifiche non concesso.");
    let passes = [];
    if (topics.includes("iss")) {
      status("alerts", "Calcolo i passaggi della ISS…");
      const c = await position();
      const tle = await getJson("https://api.wheretheiss.at/v1/satellites/25544/tles");
      const observer = { latitude: satellite.degreesToRadians(c.latitude), longitude: satellite.degreesToRadians(c.longitude), height: 0 };
      passes = findPasses(tle, observer, Date.now()).filter((p) => p.visible).map((p) => p.start);
    }
    const registration = await navigator.serviceWorker.ready;
    const { publicKey } = await getJson(pushUrl(), { headers: pushHeaders() });
    const sub = (await registration.pushManager.getSubscription())
      ?? (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromBase64(publicKey) }));
    await sendPush({ action: "subscribe", subscription: sub.toJSON(), topics, passes });
    status("alerts", topics.includes("iss")
      ? `Avvisi attivi. Passaggi ISS programmati: ${passes.length}, per i prossimi 3 giorni. Riapri questa pagina per rinnovarli.`
      : "Avvisi attivi.");
  } catch (e) {
    status("alerts", `Attivazione non riuscita. ${e.message}`);
  }
};
$("#alerts-off").onclick = async () => {
  try {
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (sub) {
      await sendPush({ action: "unsubscribe", endpoint: sub.endpoint });
      await sub.unsubscribe();
    }
    status("alerts", "Avvisi disattivati.");
  } catch (e) {
    status("alerts", `Non riuscito. ${e.message}`);
  }
};
