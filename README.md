# Space Dashboard Web

Versione web di Space Dashboard: posizione della ISS in diretta, persone nello spazio,
asteroidi in avvicinamento e archivio dei meteoriti.

Sito statico, senza build. Per provarlo in locale: `python -m http.server`, poi apri http://localhost:8000.

## Pubblicazione

In **Settings → Pages → Build and deployment**, scegli **GitHub Actions** come sorgente.
Ogni push su `main` pubblica il sito.

## Meteoriti

I dati stanno nella tabella `meteorites` di Supabase (sola lettura per il sito).
Per caricarli, parti dal dataset NASA "Meteorite Landings":

1. `python tools/prepara_meteoriti.py Meteorite_Landings.csv > meteorites.csv`
2. In Supabase: **Table Editor → meteorites → Insert → Import data from CSV**.

## Licenze

Codice: Apache 2.0. Mappa: [Leaflet](vendor/leaflet/LICENSE) e © OpenStreetMap contributors.
