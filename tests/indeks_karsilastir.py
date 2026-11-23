"""Örnek MySQL şemasında aynı sorguyu indeksli ve indekssiz ölçer."""

import json
import os
from datetime import date, timedelta
from statistics import median
from time import perf_counter_ns

import mysql.connector


def olc(cursor, tablo, indeks, kosul, parametreler):
    suremiz = {"indeksli": [], "indekssiz": []}
    planlar = {}
    sorgular = {
        "indeksli": f"SELECT * FROM {tablo} FORCE INDEX ({indeks}) WHERE {kosul}",
        "indekssiz": f"SELECT * FROM {tablo} IGNORE INDEX ({indeks}) WHERE {kosul}",
    }
    for kip, sorgu in sorgular.items():
        cursor.execute(f"EXPLAIN {sorgu}", parametreler)
        plan = cursor.fetchone()
        planlar[kip] = {"erisim": plan["type"], "indeks": plan["key"], "tahmini_satir": plan["rows"]}
        for _ in range(25):
            cursor.execute(sorgu, parametreler)
            cursor.fetchall()

    for sira in range(300):
        kipler = tuple(sorgular) if sira % 2 == 0 else tuple(reversed(sorgular))
        for kip in kipler:
            baslangic = perf_counter_ns()
            cursor.execute(sorgular[kip], parametreler)
            cursor.fetchall()
            suremiz[kip].append((perf_counter_ns() - baslangic) / 1_000)

    return {
        kip: {**planlar[kip], "medyan_us": round(median(sureler), 1)}
        for kip, sureler in suremiz.items()
    }


def main():
    with mysql.connector.connect(
        host=os.getenv("MYSQL_HOST", "127.0.0.1"),
        port=int(os.getenv("MYSQL_PORT", "3306")),
        user=os.getenv("MYSQL_USER", "root"),
        password=os.getenv("MYSQL_PASSWORD", ""),
        database=os.getenv("MYSQL_DATABASE", "OtelYonetimDB"),
    ) as conn, conn.cursor(dictionary=True) as cursor:
        cursor.execute("SELECT oda_id FROM Oda WHERE oda_numarasi = '110'")
        oda = cursor.fetchone()
        if oda is None:
            raise SystemExit("Ölçüm için önce 08_ornek_veri.sql çalıştırılmalı.")
        bugun = date.today()
        olcumler = {
            "Oda numarası": olc(cursor, "Oda", "oda_numarasi", "oda_numarasi = %s", ("110",)),
            "Misafir e-postası": olc(cursor, "Misafir", "idx_misafir_email", "email = %s",
                                     ("misafir20@otel.example",)),
            "Oda ve rezervasyon tarihleri": olc(
                cursor, "Rezervasyon", "idx_rezervasyon_oda_tarih",
                "oda_id = %s AND giris_tarihi < %s AND cikis_tarihi > %s",
                (oda["oda_id"], bugun + timedelta(days=3), bugun),
            ),
        }
        print(json.dumps(olcumler, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
