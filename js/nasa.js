// --- Funzioni basate sulle API NASA ---
const fromFunction = (feed) => getJson(`${CONFIG.supabaseUrl}/functions/v1/nasa?feed=${feed}`, {
  headers: { apikey: CONFIG.supabaseAnonKey, Authorization: `Bearer ${CONFIG.supabaseAnonKey}` },
});

// Testo semplice da un frammento HTML esterno: DOMParser non esegue script.
const plainText = (html) => new DOMParser().parseFromString(html ?? "", "text/html").body.textContent.trim();

function el(tag, text, attrs = {}) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  Object.assign(node, attrs);
  return node;
}
const link = (href, text) => el("a", text, { href: /^https:\/\//.test(href) ? href : "#", target: "_blank", rel: "noopener" });

async function load(id, work) {
  status(id, "Caricamento…");
  try {
    status(id, (await work($(`#${id} > .content`))) ?? "");
  } catch (e) {
    status(id, `Dati non disponibili. ${e.message}`);
  }
}

const showApod = () => load("apod", async (box) => {
  const [a] = await getJson("https://science.nasa.gov/wp-json/wp/v2/apod-basic?per_page=1");
  const media = a.media_type === "image"
    ? el("img", "", { src: a.hdurl, alt: a.alt || a.title, className: "photo" })
    : link(a.url, "Guarda il contenuto di oggi");
  box.replaceChildren(el("h3", a.title), el("p", a.date), media,
    el("p", plainText(a.explanation).replace(/^Explanation:\s*/, ""), { className: "tr" }),
    el("p", `Crediti: ${plainText(a.credit || a.copyright) || "NASA"}`, { className: "note" }),
    link(a.permalink, "Pagina originale"));
  translate(box);
});

const showEpic = () => load("epic", async (box) => {
  const e = await fromFunction("epic");
  box.replaceChildren(el("img", "", { src: e.image, alt: "La Terra vista dal satellite DSCOVR", className: "photo" }),
    el("p", `Scattata il ${e.date} UTC`), el("p", e.caption, { className: "note" }));
});

const showWeather = () => load("weather", async (box) => {
  const list = await fromFunction("donki");
  box.replaceChildren(...list.map((n) => {
    const card = el("article");
    card.append(el("strong", `${n.type} · ${n.date.replace("T", " ").replace("Z", " UTC")}`),
      el("p", n.summary || "Nessun riassunto.", { className: "tr" }), link(n.url, "Dettagli"));
    return card;
  }));
  translate(box);
  return `${list.length} avvisi negli ultimi 30 giorni (testi originali in inglese).`;
});

let searchRequest = 0;
async function searchLibrary(query) {
  const current = ++searchRequest;
  status("library", "Caricamento…");
  try {
    const q = new URLSearchParams({ q: query, media_type: "image", page_size: 24 });
    const items = (await getJson(`https://images-api.nasa.gov/search?${q}`)).collection.items;
    if (current !== searchRequest) return;
    $("#library .content").replaceChildren(...items.filter((i) => i.links?.[0]).map((i) => {
      const d = i.data[0];
      const card = link(`https://images.nasa.gov/details/${encodeURIComponent(d.nasa_id)}`);
      card.append(el("img", "", { src: i.links[0].href, alt: d.title, loading: "lazy" }), el("span", d.title));
      return card;
    }));
    status("library", items.length ? "" : "Nessun risultato.");
  } catch (e) {
    if (current === searchRequest) status("library", `Ricerca non riuscita. ${e.message}`);
  }
}
$("#library form").onsubmit = (e) => {
  e.preventDefault();
  const text = $("#query").value.trim();
  if (text) searchLibrary(text);
};

// Livello satellitare per la mappa della ISS.
const satelliteLayer = () => L.tileLayer(
  "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg",
  { maxNativeZoom: 8, maxZoom: 18, attribution: "NASA GIBS" });
