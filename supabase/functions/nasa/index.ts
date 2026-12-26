// Meteo spaziale (DONKI) e foto della Terra (EPIC): la chiave NASA resta sul server.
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

const feeds: Record<string, { hours: number; load: () => Promise<unknown> }> = {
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
