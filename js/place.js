// --- La tua città, le nuvole previste e il calendario del cielo ---
const PLACE_KEY = "place";
const getPlace = () => JSON.parse(localStorage.getItem(PLACE_KEY) || "null");

function locate() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("Questo browser non fornisce la posizione."));
    navigator.geolocation.getCurrentPosition((p) => resolve(p.coords), () => reject(new Error("Posizione non concessa.")));
  });
}
// La città salvata; se non c'è, la posizione del dispositivo.
async function position() {
  return getPlace() ?? locate();
}

// Date e ore nel fuso della città scelta (senza città: quello del dispositivo).
const inPlace = (date, options) => new Date(date).toLocaleString("it-IT", { timeZone: getPlace()?.timezone, ...options });
const placeDateTime = (d) => inPlace(d, { dateStyle: "medium", timeStyle: "short" });
function todayAt(hour) {
  const timeZone = getPlace()?.timezone;
  const wall = (d) => new Date(d.toLocaleString("en-US", { timeZone }));
  const now = new Date();
  const target = wall(now);
  target.setHours(hour, 0, 0, 0);
  return new Date(now.getTime() + (target - wall(now)));
}

function setPlace(place) {
  if (place) localStorage.setItem(PLACE_KEY, JSON.stringify(place));
  else localStorage.removeItem(PLACE_KEY);
  drawPlace();
  $("#passes").textContent = "";
  $("#sky > .table").textContent = "";
  openTab(document.querySelector("section.active").id);
}
function drawPlace() {
  const place = getPlace();
  $("#place summary").textContent = place ? `📍 ${place.name}` : "📍 Scegli la tua città";
  $("#place-forget").hidden = !place;
}
$("#place form").onsubmit = async (event) => {
  event.preventDefault();
  const name = $("#place-name").value.trim();
  if (name.length < 2) return;
  const out = $("#place-results");
  out.textContent = "Cerco…";
  try {
    const found = (await getJson(`https://geocoding-api.open-meteo.com/v1/search?count=5&language=it&name=${encodeURIComponent(name)}`)).results ?? [];
    if (!found.length) { out.textContent = "Nessuna città trovata."; return; }
    out.replaceChildren(...found.map((c) => {
      const label = [c.name, c.admin1, c.country].filter(Boolean).join(", ");
      return el("button", label, { type: "button", onclick: () => {
        out.textContent = "";
        $("#place").open = false;
        setPlace({ name: c.name, latitude: c.latitude, longitude: c.longitude, timezone: c.timezone });
      } });
    }));
  } catch (e) {
    out.textContent = `Ricerca non riuscita. ${e.message}`;
  }
};
$("#place-here").onclick = async () => {
  const out = $("#place-results");
  out.textContent = "Cerco la tua posizione…";
  try {
    const c = await locate();
    out.textContent = "";
    $("#place").open = false;
    setPlace({ name: "La mia posizione", latitude: c.latitude, longitude: c.longitude });
  } catch (e) {
    out.textContent = e.message;
  }
};
$("#place-forget").onclick = () => setPlace(null);
drawPlace();

// --- Nuvole (Open-Meteo). Si inviano coordinate arrotondate a circa 10 km. ---
async function cloudsAt(coords, date) {
  const where = `latitude=${coords.latitude.toFixed(1)}&longitude=${coords.longitude.toFixed(1)}`;
  try {
    const h = await cached(`clouds ${where}`, 60, async () =>
      (await getJson(`https://api.open-meteo.com/v1/forecast?${where}&hourly=cloud_cover&forecast_days=4&timezone=GMT&timeformat=unixtime`)).hourly);
    const i = h.time.findIndex((t) => Math.abs(t * 1000 - date) <= 18e5);
    return i < 0 ? null : h.cloud_cover[i];
  } catch {
    return null;
  }
}
const cloudText = (cover) => cover == null ? "nuvole: previsione non disponibile"
  : `nuvole ${cover}%: ${cover <= 30 ? "si dovrebbe vedere bene" : cover <= 70 ? "forse si vede" : "difficile da vedere"}`;

// --- Calendario del cielo ---
const SHOWERS = [["Quadrantidi", 1, 3], ["Liridi", 4, 22], ["Eta Aquaridi", 5, 6], ["Perseidi", 8, 12],
  ["Orionidi", 10, 21], ["Leonidi", 11, 17], ["Geminidi", 12, 14], ["Ursidi", 12, 22]];
const ECLIPSE = { total: "totale", partial: "parziale", annular: "anulare", penumbral: "di penombra" };

function skyEvents(start, place) {
  const end = new Date(+start + 365 * DAY);
  const events = [];
  const add = (date, title, detail = "") => { if (date > start && date < end) events.push({ date, title, detail }); };
  const observer = place && new Astronomy.Observer(place.latitude, place.longitude, 0);

  for (let q = Astronomy.SearchMoonQuarter(start); q.time.date < end; q = Astronomy.NextMoonQuarter(q)) {
    if (q.quarter === 2) add(q.time.date, "Luna piena");
    if (q.quarter === 0) add(q.time.date, "Luna nuova", "Notti buie, ideali per guardare le stelle.");
  }
  for (let e = Astronomy.SearchLunarEclipse(start); e.peak.date < end; e = Astronomy.NextLunarEclipse(e.peak)) {
    let detail = "";
    if (observer) {
      const eq = Astronomy.Equator("Moon", e.peak, observer, true, true);
      detail = Astronomy.Horizon(e.peak, observer, eq.ra, eq.dec, "normal").altitude > 0
        ? "La Luna è sopra l'orizzonte al massimo." : "Al massimo la Luna è sotto l'orizzonte da te.";
    }
    add(e.peak.date, `Eclissi di Luna ${ECLIPSE[e.kind]}`, detail);
  }
  for (let e = Astronomy.SearchGlobalSolarEclipse(start); e.peak.date < end; e = Astronomy.NextGlobalSolarEclipse(e.peak)) {
    let detail = "Scegli la tua città per sapere se la vedrai.";
    if (observer) {
      const here = Astronomy.SearchLocalSolarEclipse(new Date(+e.peak.date - DAY), observer);
      detail = Math.abs(here.peak.time.date - e.peak.date) < DAY && here.peak.altitude > 0
        ? `Da te è ${ECLIPSE[here.kind]}: coperto il ${Math.round(here.obscuration * 100)}% del Sole. Mai guardarlo senza filtri adatti.`
        : "Non visibile dalla tua città.";
    }
    add(e.peak.date, `Eclissi di Sole ${ECLIPSE[e.kind]}`, detail);
  }
  for (const year of [start.getFullYear(), start.getFullYear() + 1]) {
    for (const [name, month, day] of SHOWERS) {
      const date = new Date(Date.UTC(year, month - 1, day, 22));
      const lit = Math.round(Astronomy.Illumination("Moon", date).phase_fraction * 100);
      add(date, `Stelle cadenti: ${name}`, `Massimo in questi giorni (data indicativa). Luna illuminata al ${lit}%.`);
    }
    const s = Astronomy.Seasons(year);
    add(s.mar_equinox.date, "Equinozio di marzo");
    add(s.jun_solstice.date, "Solstizio di giugno");
    add(s.sep_equinox.date, "Equinozio di settembre");
    add(s.dec_solstice.date, "Solstizio di dicembre");
  }
  for (const [body, name] of PLANETS.slice(2, 5)) {
    add(Astronomy.SearchRelativeLongitude(body, 0, start).date, `${name} in opposizione`, "Visibile tutta la notte, al suo meglio.");
  }
  // Congiunzioni: minimi giornalieri della distanza apparente, lontano dal Sole.
  const bodies = [["Moon", "Luna"], ...PLANETS.slice(0, 5)];
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const apart = (t) => Astronomy.AngleBetween(Astronomy.GeoVector(bodies[i][0], t, true), Astronomy.GeoVector(bodies[j][0], t, true));
      let a = apart(start), b = apart(new Date(+start + DAY));
      for (let d = 2; d <= 366; d++) {
        const c = apart(new Date(+start + d * DAY));
        // La Luna si muove di circa 13° al giorno: attorno al minimo si ricontrolla ora per ora.
        if (b < a && b <= c && b < (i === 0 ? 12 : 3)) {
          let when = new Date(+start + (d - 1) * DAY), best = b;
          for (let h = -24; h <= 24; h++) {
            const t = new Date(+start + (d - 1) * DAY + h * 36e5);
            const value = apart(t);
            if (value < best) { best = value; when = t; }
          }
          // Per la Luna si tengono solo i passaggi molto stretti, per non riempire il calendario.
          if (best < (i === 0 ? 2 : 3) && Astronomy.AngleFromSun(bodies[j][0], when) > 15) {
            add(when, `${bodies[i][1]} vicino a ${bodies[j][1]}`, `Distanza apparente circa ${num(best, 1)}°.`);
          }
        }
        a = b;
        b = c;
      }
    }
  }
  return events.sort((x, y) => x.date - y.date);
}
function showCalendar() {
  $("#calendar .content").replaceChildren(el("p", "Calcolo il calendario…"));
  setTimeout(drawCalendar, 50);
}
function drawCalendar() {
  $("#calendar .content").replaceChildren(...skyEvents(new Date(), getPlace()).map((e) => {
    const card = el("article");
    card.append(el("strong", e.title), el("p", inPlace(e.date, { dateStyle: "full" })), el("p", e.detail, { className: "note" }));
    return card;
  }));
}
