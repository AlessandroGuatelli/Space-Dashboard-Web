# Space Dashboard Web

Versione web di Space Dashboard: posizione della ISS in diretta, persone nello spazio,
asteroidi in avvicinamento, bolidi e archivio dei meteoriti.

Sito statico, senza build. Per provarlo in locale: `python -m http.server`, poi apri http://localhost:8000.

## Pubblicazione

In **Settings → Pages → Build and deployment**, scegli **GitHub Actions** come sorgente.
Ogni push su `main` pubblica il sito.

## Bolidi

La tabella `fireballs` di Supabase contiene una copia del dataset NASA "Fireball and Bolide Reports"
(https://data.nasa.gov/docs/legacy/Fireball_And_Bolide_Reports/mc52-syum.json). Non si aggiorna da sola.

## Asteroidi

La funzione `neo` (in `supabase/functions`) interroga la NASA una volta al giorno e salva il risultato.
La chiave si imposta in Supabase come segreto `NASA_API_KEY`; senza, usa `DEMO_KEY`.

## Altre funzioni NASA

- Meteo spaziale (DONKI) e foto della Terra (EPIC): funzione `nasa` in `supabase/functions`.
- Foto del giorno (APOD), archivio immagini e mappa satellitare (GIBS): il browser li chiama direttamente, senza chiave.

## Altre fonti

- NOAA SWPC (Kp, aurore), lanci (The Space Devs), passaggi ISS (satellite.js): direttamente dal browser.
- Notizie e lista di rischio ESA, esopianeti: tramite la funzione `nasa`, con cache.
- La traduzione usa il traduttore integrato del browser; il pulsante compare solo dove esiste.

## Avvisi

La funzione `push` genera le proprie chiavi al primo uso (tabella `push_config`, non leggibile dal sito).
Un job `pg_cron` la richiama ogni 5 minuti:

```sql
select cron.schedule('push-tick', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://xafvueazvechpwtfewno.supabase.co/functions/v1/push',
    headers := '{"Content-Type":"application/json","Authorization":"Bearer CHIAVE_ANON"}'::jsonb,
    body := '{"action":"tick"}'::jsonb)
$$);
```

## Città, nuvole e calendario

La città scelta resta nel browser (`localStorage`). Ricerca e nuvole usano Open-Meteo, gratuito per uso non commerciale.
Il calendario è calcolato nel browser; le date delle stelle cadenti sono indicative.

## Mappa del cielo

`data/sky.json` è ricavato dal catalogo di [d3-celestial](https://github.com/ofrohn/d3-celestial) (licenza in `vendor/d3-celestial`):
stelle fino alla magnitudine 5 e linee delle costellazioni.

## Altre sezioni

Sole (NASA SDO, NOAA), città dallo spazio (NASA GIBS), aurora (NOAA OVATION), galassie (foto dalla NASA Image Library),
ritratti dell'equipaggio (Wikimedia Commons). Diario, città e scelta dei riquadri restano nel browser.

## Meteoriti

La scheda compare solo quando la tabella contiene dati.

I dati stanno nella tabella `meteorites` di Supabase (sola lettura per il sito).
Per caricarli, parti dal dataset NASA "Meteorite Landings":

1. `python tools/prepara_meteoriti.py Meteorite_Landings.csv > meteorites.csv`
2. In Supabase: **Table Editor → meteorites → Insert → Import data from CSV**.

## Licenze

Codice: Apache 2.0. Mappa: [Leaflet](vendor/leaflet/LICENSE) e © OpenStreetMap contributors.
