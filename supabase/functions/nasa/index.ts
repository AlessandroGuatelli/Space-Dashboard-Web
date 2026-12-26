// Fonti che passano dal server: per la chiave NASA oppure perché il browser non può leggerle direttamente.
import { createClient } from "npm:@supabase/supabase-js@2";
import { encodeBase64 } from "jsr:@std/encoding@1/base64";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Content-Type": "application/json",
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
const key = () => encodeURIComponent(Deno.env.get("NASA_API_KEY") || "DEMO_KEY");

async function nasa(path: string) {
  const res = await fetch(`https://api.nasa.gov/${path}${path.includes("?") ? "&" : "?"}api_key=${key()}`);
  if (!res.ok) throw new Error(`NASA ha risposto ${res.status}`);
  return res;
}

async function get(url: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`La fonte ha risposto ${res.status}`);
  return res;
}
const tap = async (query: string) =>
  (await get(`https://exoplanetarchive.ipac.caltech.edu/TAP/sync?format=json&query=${encodeURIComponent(query)}`)).json();

const feeds: Record<string, { hours: number; load: () => Promise<unknown> }> = {
  esa_news: {
    hours: 3,
    async load() {
      const xml = await (await get("https://www.esa.int/rss/science.rss")).text();
      const tag = (item: string, name: string) =>
        (item.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`))?.[1] ?? "").replace(/<!\[CDATA\[|\]\]>/g, "").trim();
      return xml.split("<item>").slice(1, 16).map((item) => ({
        title: tag(item, "title"), link: tag(item, "link"), date: tag(item, "pubDate"),
        summary: tag(item, "description").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 400),
      }));
    },
  },
  esa_risk: {
    hours: 12,
    async load() {
      const text = await (await get("https://neo.ssa.esa.int/PSDB-portlet/download?file=esa_risk_list")).text();
      const rows = text.split("\n").map((line) => line.split("|").map((c) => c.trim()))
        .filter((c) => c.length >= 11 && /^\d{4}-\d{2}-\d{2}/.test(c[3]))
        .map((c) => [c[0], Number(c[1]), c[3].slice(0, 10), c[4], Number(c[10])]);
      if (!rows.length) throw new Error("Formato inatteso");
      return rows.sort((a, b) => (b[4] as number) - (a[4] as number)).slice(0, 30);
    },
  },
  exoplanets: {
    hours: 24,
    async load() {
      const [planets, years] = await Promise.all([
        tap("select top 1500 pl_name,hostname,disc_year,discoverymethod,pl_rade,sy_dist from pscomppars order by disc_year desc,pl_name"),
        tap("select disc_year,count(*) as n from pscomppars group by disc_year order by disc_year"),
      ]);
      return {
        planets: planets.map((p: any) => [p.pl_name, p.hostname, p.disc_year, p.discoverymethod, p.pl_rade,
          p.sy_dist == null ? null : p.sy_dist * 3.2616]),
        years: years.filter((y: any) => y.disc_year).map((y: any) => [y.disc_year, y.n]),
      };
    },
  },
  donki: {
    hours: 1,
    async load() {
      const start = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
      const list = await (await nasa(`DONKI/notifications?type=all&startDate=${start}`)).json();
      return list.map((n: any) => ({
        date: n.messageIssueTime,
        type: n.messageType,
        url: n.messageURL,
        summary: (n.messageBody.split(/##\s*Summary:/i)[1] ?? "").split("\n##")[0].trim().slice(0, 600),
      })).sort((a: any, b: any) => b.date.localeCompare(a.date));
    },
  },
  epic: {
    hours: 6,
    async load() {
      const list = await (await nasa("EPIC/api/natural")).json();
      const last = list.at(-1);
      const path = last.date.slice(0, 10).replaceAll("-", "/");
      const image = await (await nasa(`EPIC/archive/natural/${path}/jpg/${last.image}.jpg`)).arrayBuffer();
      return { date: last.date, caption: last.caption, image: `data:image/jpeg;base64,${encodeBase64(image)}` };
    },
  },
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  const name = new URL(req.url).searchParams.get("feed") ?? "";
  if (!Object.hasOwn(feeds, name)) return reply({ error: "Richiesta non valida" }, 400);
  const feed = feeds[name];
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: cached } = await db.from("nasa_cache").select("payload,fetched_at").eq("feed", name).maybeSingle();
  if (cached && Date.now() - Date.parse(cached.fetched_at) < feed.hours * 36e5) return reply(cached.payload);
  try {
    const payload = await feed.load();
    await db.from("nasa_cache").upsert({ feed: name, payload, fetched_at: new Date().toISOString() });
    return reply(payload);
  } catch (e) {
    // Se la NASA non risponde, meglio dati vecchi che nessun dato.
    console.error(name, e instanceof Error ? e.name : "errore");
    return cached ? reply(cached.payload) : reply({ error: "NASA non disponibile" }, 502);
  }
});
