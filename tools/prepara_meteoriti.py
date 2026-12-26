"""Converte il dataset NASA "Meteorite Landings" (CSV o JSON) in un CSV da importare su Supabase.

Uso: python prepara_meteoriti.py Meteorite_Landings.csv > meteorites.csv
"""
import csv
import json
import sys

FIELDS = ["id", "name", "recclass", "mass", "year", "reclat", "reclong"]


def year(value):
    # Accetta "1880", "01/01/1880 12:00:00 AM" e "1880-01-01T00:00:00.000".
    value = (value or "").strip()
    if "/" in value:
        return value.split()[0].split("/")[-1]
    return value[:4]


def main(path):
    with open(path, encoding="utf-8-sig", newline="") as f:
        rows = json.load(f) if path.endswith(".json") else list(csv.DictReader(f))
    out = csv.DictWriter(sys.stdout, FIELDS, lineterminator="\n")
    out.writeheader()
    seen = set()
    for r in rows:
        if r["id"] in seen:
            continue
        seen.add(r["id"])
        out.writerow({
            "id": r["id"], "name": r["name"], "recclass": r.get("recclass"),
            "mass": r.get("mass") or r.get("mass (g)"), "year": year(r.get("year")),
            "reclat": r.get("reclat"), "reclong": r.get("reclong"),
        })


if __name__ == "__main__":
    main(sys.argv[1])
