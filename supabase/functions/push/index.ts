// Notifiche: iscrizione dei dispositivi e invio periodico degli avvisi.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3";

const SITE = "https://alessandroguatelli.github.io/Space-Dashboard-Web/";
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Content-Type": "application/json",
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });

// Si inviano richieste solo ai servizi di notifica dei browser, mai a indirizzi arbitrari.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/, /^web\.push\.apple\.com$/];
function validEndpoint(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 1000) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && PUSH_HOSTS.some((h) => h.test(url.hostname));
  } catch {
    return false;
  }
}

async function vapid(db: any) {
  const read = async () => (await db.from("push_config").select("vapid").eq("id", 1).maybeSingle()).data?.vapid;
  const saved = await read();
  if (saved) return saved;
  await db.from("push_config").upsert({ id: 1, vapid: webpush.generateVAPIDKeys() }, { onConflict: "id", ignoreDuplicates: true });
  return await read();
}

async function alerts(db: any) {
  const out: { topic: string; id: string; title: string; body: string }[] = [];
  const now = Date.now();
  try {
    const { data } = await db.from("nasa_cache").select("payload,fetched_at").eq("feed", "launches").maybeSingle();
    let launches = data?.payload;
    if (!data || now - Date.parse(data.fetched_at) > 15 * 6e4) {
      const res = await fetch("https://ll.thespacedevs.com/2.3.0/launches/upcoming/?limit=10");
      if (res.ok) {
        launches = (await res.json()).results.map((l: any) => ({ id: l.id, name: l.name, net: l.net }));
        await db.from("nasa_cache").upsert({ feed: "launches", payload: launches, fetched_at: new Date().toISOString() });
      }
    }
    for (const l of launches ?? []) {
      const minutes = (Date.parse(l.net) - now) / 6e4;
      if (minutes > 0 && minutes <= 60) {
        out.push({ topic: "launches", id: `launch-${l.id}`, title: "Lancio in arrivo", body: `${l.name}: tra ${Math.round(minutes)} minuti.` });
      }
    }
  } catch { console.error("lanci non disponibili"); }
  try {
    const rows = await (await fetch("https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json")).json();
    const last = rows.at(-1);
    if (last.Kp >= 5) {
      out.push({ topic: "aurora", id: `aurora-${last.time_tag.slice(0, 10)}`, title: "Possibili aurore",
        body: `Tempesta geomagnetica in corso (Kp ${last.Kp}).` });
    }
  } catch { console.error("indice Kp non disponibile"); }
  return out;
}

async function tick(db: any) {
  const keys = await vapid(db);
  const common = await alerts(db);
  const { data: subs } = await db.from("push_subs").select("*").limit(1000);
  let sent = 0, removed = 0;
  for (const sub of subs ?? []) {
    const passes = (sub.passes as number[])
      .filter((start) => start > Date.now() && start - Date.now() <= 15 * 6e4)
      .map((start) => ({ topic: "iss", id: `iss-${start}`, title: "La ISS sta per passare",
        body: `Visibile tra ${Math.max(1, Math.round((start - Date.now()) / 6e4))} minuti. Guarda il cielo!` }));
    const done: string[] = sub.sent;
    for (const a of [...common, ...passes].filter((a) => sub.topics.includes(a.topic) && !done.includes(a.id))) {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify({ title: a.title, body: a.body }),
          { TTL: 900, vapidDetails: { subject: SITE, publicKey: keys.publicKey, privateKey: keys.privateKey } });
        done.push(a.id);
        sent++;
      } catch (e: any) {
        // 404 e 410: il dispositivo non è più iscritto.
        if (e?.statusCode === 404 || e?.statusCode === 410) {
          await db.from("push_subs").delete().eq("endpoint", sub.endpoint);
          removed++;
          break;
        }
        console.error("invio non riuscito", e?.statusCode ?? "");
      }
    }
    await db.from("push_subs").update({ sent: done.slice(-60) }).eq("endpoint", sub.endpoint);
  }
  return { dispositivi: subs?.length ?? 0, inviati: sent, rimossi: removed };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  if (req.method === "GET") return reply({ publicKey: (await vapid(db)).publicKey });
  const body = await req.json().catch(() => null);

  if (body?.action === "tick") return reply(await tick(db));
  if (body?.action === "unsubscribe" && validEndpoint(body.endpoint)) {
    await db.from("push_subs").delete().eq("endpoint", body.endpoint);
    return reply({ ok: true });
  }
  if (body?.action === "subscribe") {
    const { endpoint, keys } = body.subscription ?? {};
    const short = (v: unknown) => typeof v === "string" && v.length > 0 && v.length < 200;
    if (!validEndpoint(endpoint) || !short(keys?.p256dh) || !short(keys?.auth)) return reply({ error: "Iscrizione non valida" }, 400);
    const { count } = await db.from("push_subs").select("*", { count: "exact", head: true });
    if ((count ?? 0) >= 1000) return reply({ error: "Troppi dispositivi iscritti" }, 429);
    const topics = ["iss", "launches", "aurora"].filter((t) => body.topics?.includes?.(t));
    const passes = Array.isArray(body.passes) ? body.passes.filter(Number.isFinite).slice(0, 40) : [];
    const { error } = await db.from("push_subs").upsert({ endpoint, p256dh: keys.p256dh, auth: keys.auth, topics, passes,
      updated_at: new Date().toISOString() });
    return error ? reply({ error: "Salvataggio non riuscito" }, 500) : reply({ ok: true });
  }
  return reply({ error: "Richiesta non valida" }, 400);
});
