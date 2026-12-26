// Asteroidi dei prossimi 7 giorni: la chiave NASA resta sul server, il risultato viene tenuto in cache.
import { createClient } from "npm:@supabase/supabase-js@2";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Content-Type": "application/json",
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
const day = (offset: number) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: cached } = await db.from("neo_cache").select("payload").eq("day", day(0)).maybeSingle();
  if (cached) return reply(cached.payload);

  const key = Deno.env.get("NASA_API_KEY") || "DEMO_KEY";
  const url = `https://api.nasa.gov/neo/rest/v1/feed?start_date=${day(0)}&end_date=${day(6)}&api_key=${encodeURIComponent(key)}`;
  const res = await fetch(url);
  if (!res.ok) return reply({ error: `NASA ha risposto ${res.status}` }, 502);
  const feed = await res.json();

  // Solo i campi usati dal sito: la risposta originale contiene link con la chiave.
  const rows = Object.values(feed.near_earth_objects).flat().map((n: any) => {
    const c = n.close_approach_data[0];
    return [n.name, c.close_approach_date, Math.round(n.estimated_diameter.meters.estimated_diameter_max),
      Math.round(c.miss_distance.kilometers), Math.round(c.relative_velocity.kilometers_per_hour),
      n.is_potentially_hazardous_asteroid ? "Sì" : "No"];
  }).sort((a, b) => String(a[1]).localeCompare(String(b[1])));
  await db.from("neo_cache").upsert({ day: day(0), payload: rows });
  // Limite orario della chiave usata: DEMO_KEY ne ha uno molto basso.
  const response = reply(rows);
  response.headers.set("x-nasa-limit", res.headers.get("x-ratelimit-limit") ?? "?");
  return response;
});
