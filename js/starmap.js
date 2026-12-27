// --- Mappa del cielo, cielo in una data, modalità notte ---
const RAD = Math.PI / 180;
let catalogue = null;
const skyCatalogue = () => (catalogue ??= getJson("data/sky.json").catch((e) => { catalogue = null; throw e; }));

// Ora "da orologio" di un giorno nel fuso della città scelta.
function zonedDate(day, hour) {
  const timeZone = getPlace()?.timezone;
  const guess = new Date(`${day}T${hour}:00Z`);
  if (!timeZone) return new Date(`${day}T${hour}:00`);
  const offset = new Date(guess.toLocaleString("en-US", { timeZone })) - new Date(guess.toLocaleString("en-US", { timeZone: "UTC" }));
  return new Date(guess - offset);
}

// Disegna il cielo visto guardando in alto: zenit al centro, orizzonte sul bordo.
// "heading" è la direzione verso cui si guarda (0 = nord) e finisce in basso.
function drawSky(ctx, data, { cx, cy, radius, date, coords, heading = 180 }) {
  const lat = coords.latitude * RAD;
  const lst = (Astronomy.SiderealTime(date) * 15 + coords.longitude) * RAD;
  const toScreen = (az, alt) => {
    const r = radius * (90 - alt) / 90;
    const a = (az - heading + 180) * RAD;
    return [cx - r * Math.sin(a), cy - r * Math.cos(a)];
  };
  const project = (raDeg, decDeg) => {
    const h = lst - raDeg * RAD, dec = decDeg * RAD;
    const alt = Math.asin(Math.sin(dec) * Math.sin(lat) + Math.cos(dec) * Math.cos(lat) * Math.cos(h));
    const az = Math.atan2(-Math.cos(dec) * Math.sin(h), Math.sin(dec) * Math.cos(lat) - Math.cos(dec) * Math.cos(h) * Math.sin(lat));
    return alt < 0 ? null : toScreen(az / RAD, alt / RAD);
  };
  const unit = radius / 340;
  const dot = ([x, y], r, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.fill(); };
  const label = (text, [x, y], color, size = 11) => {
    ctx.fillStyle = color;
    ctx.font = `${size * unit}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(text, x, y);
  };
  dot([cx, cy], radius, "#050b1c");
  ctx.strokeStyle = "#2b3f75";
  ctx.lineWidth = unit;
  for (const line of data.lines) {
    for (let i = 1; i < line.length; i++) {
      const a = project(...line[i - 1]), b = project(...line[i]);
      if (a && b) { ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); }
    }
  }
  for (const [ra, dec, mag] of data.stars) {
    const p = project(ra, dec);
    if (p) dot(p, Math.max(0.6, (5.5 - mag) * 0.55) * unit, "#e8eeff");
  }
  for (const [ra, dec, name] of data.cons) {
    const p = project(ra, dec);
    if (p) label(name, p, "#6f86c4");
  }
  for (const [ra, dec, name] of data.named) {
    const p = project(ra, dec);
    if (p) label(name, [p[0], p[1] - 6 * unit], "#cfd8ee", 10);
  }
  for (const [code, , ra, dec] of DEEP) {
    const p = project(ra, dec);
    if (!p) continue;
    ctx.strokeStyle = "#7fe0c3";
    ctx.beginPath(); ctx.arc(p[0], p[1], 3.5 * unit, 0, 2 * Math.PI); ctx.stroke();
    label(code, [p[0], p[1] + 12 * unit], "#7fe0c3", 9);
  }
  const observer = new Astronomy.Observer(coords.latitude, coords.longitude, 0);
  const visible = [];
  for (const [body, name] of [["Moon", "Luna"], ...PLANETS.slice(0, 5)]) {
    const eq = Astronomy.Equator(body, date, observer, false, true);
    const p = project(eq.ra * 15, eq.dec);
    if (!p) continue;
    visible.push(name);
    dot(p, (body === "Moon" ? 8 : 4) * unit, body === "Moon" ? "#f4f1d8" : "#ffb347");
    label(name, [p[0], p[1] - 11 * unit], "#ffd54a", 12);
  }
  ["N", "E", "S", "O"].forEach((name, i) => {
    const [x, y] = toScreen(i * 90, -7);
    label(name, [x, y + 5 * unit], "#ffffff", 16);
  });
  const sun = Astronomy.Equator("Sun", date, observer, true, true);
  const daylight = Astronomy.Horizon(date, observer, sun.ra, sun.dec, "normal").altitude > -6;
  return { visible, daylight };
}

// --- Mappa del cielo ---
let heading = 180, compassOn = false, lastDraw = 0;
async function showStarmap() {
  const canvas = $("#star-canvas");
  try {
    status("starmap", "Carico le stelle…");
    const [data, coords] = await Promise.all([skyCatalogue(), position()]);
    const date = new Date(Date.now() + Number($("#star-hours").value) * 36e5);
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const { daylight } = drawSky(ctx, data, { cx: 400, cy: 400, radius: 360, date, coords, heading });
    status("starmap", `${placeDateTime(date)}${getPlace() ? ` · ${getPlace().name}` : ""}.${daylight ? " C'è ancora luce: le stelle non si vedono." : ""} La direzione in basso è quella verso cui guardi.`);
  } catch (e) {
    status("starmap", `Mappa non disponibile. ${e.message}`);
  }
}
$("#star-hours").oninput = showStarmap;
$("#star-facing").onchange = (e) => { stopCompass(); heading = Number(e.target.value); showStarmap(); };

function onOrientation(event) {
  const value = event.webkitCompassHeading ?? (event.absolute && event.alpha != null ? 360 - event.alpha : null);
  if (value == null || !$("#starmap").classList.contains("active") || Date.now() - lastDraw < 300) return;
  lastDraw = Date.now();
  heading = value;
  showStarmap();
}
function stopCompass() {
  compassOn = false;
  removeEventListener("deviceorientationabsolute", onOrientation);
  removeEventListener("deviceorientation", onOrientation);
  $("#star-compass").textContent = "Segui la bussola";
}
$("#star-compass").onclick = async () => {
  if (compassOn) return stopCompass();
  try {
    if (typeof DeviceOrientationEvent === "undefined") throw new Error("Questo dispositivo non ha la bussola.");
    if (DeviceOrientationEvent.requestPermission && (await DeviceOrientationEvent.requestPermission()) !== "granted") {
      throw new Error("Permesso per la bussola non concesso.");
    }
    compassOn = true;
    addEventListener("deviceorientationabsolute", onOrientation);
    addEventListener("deviceorientation", onOrientation);
    $("#star-compass").textContent = "Ferma la bussola";
    status("starmap", "Tieni il telefono in piano. Se la mappa non ruota, scegli la direzione a mano.");
  } catch (e) {
    status("starmap", e.message);
  }
};

// --- Il cielo in una data ---
function showSkydate() {
  const input = $("#sky-day");
  if (!input.value) input.value = new Date().toLocaleDateString("sv");
}
$("#sky-form").onsubmit = async (event) => {
  event.preventDefault();
  const day = $("#sky-day").value, hour = $("#sky-hour").value;
  if (!day || !hour) return;
  try {
    status("skydate", "Disegno il cielo…");
    const [data, coords] = await Promise.all([skyCatalogue(), position()]);
    const date = zonedDate(day, hour);
    const canvas = $("#date-canvas");
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#02040a";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const text = (value, y, size, color = "#eef3ff") => {
      ctx.fillStyle = color;
      ctx.font = `${size}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText(value, 540, y, 1020);
    };
    const title = $("#sky-title").value.trim() || "Il cielo di quel giorno";
    text(title, 90, 56);
    const city = getPlace() && getPlace().name !== "La mia posizione" ? ` · ${getPlace().name}` : "";
    text(`${inPlace(date, { dateStyle: "long" })}, ore ${hour}${city}`, 150, 34, "#a9bbe0");
    const { visible } = drawSky(ctx, data, { cx: 540, cy: 680, radius: 460, date, coords });
    const lit = Math.round(Astronomy.Illumination("Moon", date).phase_fraction * 100);
    text(`${MOON[Math.round(Astronomy.MoonPhase(date) / 45) % 8]} · illuminata al ${lit}%`, 1230, 36);
    text(visible.length ? `Sopra l'orizzonte: ${visible.join(", ")}` : "Nessun pianeta sopra l'orizzonte", 1290, 30, "#ffd54a");
    canvas.hidden = false;
    $("#sky-save").hidden = false;
    status("skydate", "Ecco il cielo. Puoi salvare l'immagine.");
  } catch (e) {
    status("skydate", `Non riuscito. ${e.message}`);
  }
};
$("#sky-save").onclick = () => {
  $("#date-canvas").toBlob(async (blob) => {
    const file = new File([blob], `cielo-${$("#sky-day").value}.png`, { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === "AbortError") return; }
    }
    const a = el("a", "", { href: URL.createObjectURL(file), download: file.name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
};

// --- Modalità notte ---
function setNight(on) {
  document.documentElement.classList.toggle("night", on);
  $("#night").textContent = on ? "Modalità giorno" : "Modalità notte";
  $("#night").setAttribute("aria-pressed", on);
  localStorage.setItem("night", on ? "1" : "");
}
$("#night").onclick = () => setNight(!document.documentElement.classList.contains("night"));
setNight(!!localStorage.getItem("night"));
