// --- Sole, città dallo spazio, aurora, galassie, diario, equipaggio, home su misura ---

// --- Il Sole oggi ---
const SUN_IMAGES = [["HMIIC", "Superficie: le macchie scure sono le macchie solari"],
  ["0193", "Corona, a circa un milione di gradi (ultravioletto)"], ["0304", "Protuberanze e strati bassi (ultravioletto)"]];
const showSun = () => load("sun", async (box) => {
  const stamp = Math.floor(Date.now() / 9e5); // nuova immagine al massimo ogni 15 minuti
  box.replaceChildren(...SUN_IMAGES.map(([code, text]) => {
    const card = el("article");
    card.append(el("img", "", { src: `https://sdo.gsfc.nasa.gov/assets/img/latest/latest_1024_${code}.jpg?${stamp}`, alt: text, className: "photo" }), el("p", text));
    return card;
  }));
  try {
    const rows = await getJson("https://services.swpc.noaa.gov/json/solar_regions.json");
    const last = rows.reduce((max, r) => (r.observed_date > max ? r.observed_date : max), "");
    const active = rows.filter((r) => r.observed_date === last && r.number_spots > 0);
    return `${active.length} gruppi di macchie, ${active.reduce((n, r) => n + r.number_spots, 0)} macchie (NOAA, ${new Date(last).toLocaleDateString("it-IT")}). Immagini: NASA SDO. Non guardare mai il Sole a occhio nudo.`;
  } catch {
    return "Immagini: NASA SDO. Non guardare mai il Sole a occhio nudo.";
  }
});

// --- La tua città dallo spazio (NASA GIBS) ---
const isoDay = (ago) => new Date(Date.now() - ago * DAY).toISOString().slice(0, 10);
function satelliteUrl(place, half, day) {
  const wide = half * 1.5;
  const box = [place.longitude - wide, place.latitude - half, place.longitude + wide, place.latitude + half].map((v) => v.toFixed(3));
  return `https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=VIIRS_NOAA20_CorrectedReflectance_TrueColor&SRS=EPSG:4326&BBOX=${box}&WIDTH=900&HEIGHT=600&FORMAT=image/jpeg&TIME=${day}`;
}
async function showCitysat() {
  for (const [id, ago] of [["#sat-before", 30], ["#sat-after", 1]]) {
    const input = $(id);
    input.max = isoDay(1);
    if (!input.value) input.value = isoDay(ago);
  }
  try {
    const place = getPlace() ?? await locate();
    const half = Number($("#sat-zoom").value);
    $("#sat-img-before").src = satelliteUrl(place, half, $("#sat-before").value);
    $("#sat-img-after").src = satelliteUrl(place, half, $("#sat-after").value);
    $("#compare").hidden = false;
    status("citysat", `${getPlace()?.name ?? "La tua posizione"}: a sinistra del cursore il primo giorno, a destra il secondo. Il punto al centro sei tu; il bianco sono nuvole (o neve).`);
  } catch (e) {
    status("citysat", `Scegli la tua città in alto. ${e.message}`);
  }
}
for (const id of ["#sat-before", "#sat-after", "#sat-zoom"]) $(id).onchange = showCitysat;
$("#sat-slider").oninput = (e) => $("#compare").style.setProperty("--split", `${e.target.value}%`);

// --- Aurora da te (modello NOAA OVATION) ---
async function showAurora() {
  const out = $("#aurora");
  const place = getPlace();
  if (!place) { out.textContent = "Scegli la tua città in alto per sapere se l'aurora è visibile da te."; return; }
  out.textContent = "Calcolo…";
  try {
    const d = await getJson("https://services.swpc.noaa.gov/json/ovation_aurora_latest.json");
    const lon = (Math.round(place.longitude) + 360) % 360, lat = Math.round(place.latitude);
    const north = place.latitude >= 0 ? 1 : -1;
    let overhead = 0, horizon = 0;
    for (const [x, y, value] of d.coordinates) {
      if (Math.min(Math.abs(x - lon), 360 - Math.abs(x - lon)) > 2) continue;
      if (y === lat) overhead = Math.max(overhead, value);
      // Un'aurora fino a circa 8° più vicino al polo può vedersi bassa sull'orizzonte.
      if ((y - lat) * north > 0 && (y - lat) * north <= 8) horizon = Math.max(horizon, value);
    }
    const verdict = overhead >= 30 ? "Buone possibilità, se il cielo è buio e sereno."
      : overhead >= 10 || horizon >= 30 ? "Possibile, bassa sull'orizzonte verso il polo."
        : "Molto improbabile in questo momento.";
    out.textContent = `Aurora a ${place.name}: ${verdict} (probabilità sopra di te ${overhead}%, verso il polo ${horizon}%)`;
  } catch (e) {
    out.textContent = `Previsione non disponibile. ${e.message}`;
  }
}

// --- Galassie e nebulose ---
const DEEP = [
  ["M31", "Galassia di Andromeda", 10.68, 41.27, "binocolo", "Andromeda galaxy M31"],
  ["M42", "Nebulosa di Orione", 83.82, -5.39, "occhio nudo", "Orion nebula"],
  ["M45", "Pleiadi", 56.75, 24.12, "occhio nudo", "Pleiades"],
  ["M13", "Ammasso di Ercole", 250.42, 36.46, "binocolo", "Messier 13"],
  ["M8", "Nebulosa Laguna", 270.92, -24.38, "binocolo", "Lagoon nebula"],
  ["M57", "Nebulosa Anello", 283.4, 33.03, "telescopio", "Ring nebula M57"],
  ["M27", "Nebulosa Manubrio", 299.9, 22.72, "binocolo", "Dumbbell nebula"],
  ["M1", "Nebulosa del Granchio", 83.63, 22.02, "telescopio", "Crab nebula"],
  ["M16", "Nebulosa Aquila", 274.7, -13.81, "telescopio", "Eagle nebula pillars"],
  ["M51", "Galassia Vortice", 202.47, 47.2, "telescopio", "Whirlpool galaxy M51"],
  ["M81", "Galassia di Bode", 148.89, 69.07, "binocolo", "M81 galaxy"],
  ["M104", "Galassia Sombrero", 190.0, -11.62, "telescopio", "Sombrero galaxy"],
];
function whereNow(ra, dec, place) {
  const h = Astronomy.Horizon(new Date(), new Astronomy.Observer(place.latitude, place.longitude, 0), ra / 15, dec, "normal");
  return h.altitude < 5 ? "Ora non è visibile da te." : `Ora: ${["N", "NE", "E", "SE", "S", "SO", "O", "NO"][Math.round(h.azimuth / 45) % 8]}, ${Math.round(h.altitude)}° sopra l'orizzonte.`;
}
function showDeepsky() {
  const place = getPlace();
  $("#deepsky .content").replaceChildren(...DEEP.map(([code, name, ra, dec, tool, query]) => {
    const card = el("article");
    card.append(el("strong", `${name} (${code})`), el("p", `Si vede con: ${tool}. ${place ? whereNow(ra, dec, place) : "Scegli la città per sapere dove guardare."}`));
    cached(`deep2 ${code}`, 10080, async () => {
      const items = (await getJson(`https://images-api.nasa.gov/search?media_type=image&q=${encodeURIComponent(query)}`)).collection.items;
      return items.find((i) => i.links?.[0]?.href)?.links[0].href ?? null;
    }).then((src) => {
      if (src?.startsWith("https://images-assets.nasa.gov/")) card.append(el("img", "", { src, alt: name, loading: "lazy", className: "photo" }));
    }).catch(() => {});
    return card;
  }));
}

// --- Diario delle osservazioni (resta nel browser) ---
const DIARY = "diary";
const diaryEntries = () => JSON.parse(localStorage.getItem(DIARY) || "[]");
function showDiary() {
  if (!$("#diary-day").value) $("#diary-day").value = new Date().toLocaleDateString("sv");
  const entries = diaryEntries();
  status("diary", entries.length ? `${entries.length} osservazioni.` : "Ancora nessuna osservazione.");
  $("#diary .content").replaceChildren(...entries.map((e) => {
    const card = el("article");
    card.append(el("strong", e.what), el("p", [new Date(e.day).toLocaleDateString("it-IT", { dateStyle: "long" }), e.place].filter(Boolean).join(" · ")),
      el("p", e.notes), el("button", "Elimina", { type: "button", onclick: () => {
        if (!confirm(`Eliminare "${e.what}"?`)) return;
        localStorage.setItem(DIARY, JSON.stringify(diaryEntries().filter((x) => x.id !== e.id)));
        showDiary();
      } }));
    return card;
  }));
}
$("#diary-form").onsubmit = (event) => {
  event.preventDefault();
  const entry = { id: Date.now(), day: $("#diary-day").value, what: $("#diary-what").value.trim(), notes: $("#diary-notes").value.trim(), place: getPlace()?.name };
  if (!entry.what) return;
  localStorage.setItem(DIARY, JSON.stringify([entry, ...diaryEntries()].sort((a, b) => b.day.localeCompare(a.day))));
  $("#diary-what").value = $("#diary-notes").value = "";
  showDiary();
};

// --- Equipaggio ---
function crewCard(p) {
  const card = el("article");
  if (p.image?.startsWith("https://upload.wikimedia.org/")) {
    // Miniatura di Wikimedia; se non esiste, si prova l'originale.
    const thumb = p.image.replace(/\/commons\/(\w\/\w\w)\/([^/]+)$/, "/commons/thumb/$1/$2/330px-$2");
    const img = el("img", "", { src: thumb, alt: p.name, loading: "lazy", className: "portrait" });
    img.onerror = () => { img.onerror = () => img.remove(); img.src = p.image; };
    card.append(img, link(`https://commons.wikimedia.org/wiki/File:${p.image.split("/").pop()}`, "Autore e licenza della foto"));
  }
  card.append(el("strong", p.name), el("p", `${p.position} · ${p.agency} · ${p.spacecraft}`));
  if (p.launched) card.append(el("p", `In orbita da ${Math.floor((Date.now() / 1000 - p.launched) / 86400)} giorni.`));
  if (p.url) card.append(link(p.url, "Biografia (Wikipedia, in inglese)"));
  return card;
}

// --- Home su misura ---
const HIDDEN = "home-hidden";
const hiddenCards = () => JSON.parse(localStorage.getItem(HIDDEN) || "[]");
for (const input of document.querySelectorAll("#home-choose input")) {
  input.checked = !hiddenCards().includes(input.value);
  input.onchange = () => {
    localStorage.setItem(HIDDEN, JSON.stringify([...document.querySelectorAll("#home-choose input:not(:checked)")].map((i) => i.value)));
    showHome();
  };
}
