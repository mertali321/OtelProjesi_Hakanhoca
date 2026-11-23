"""Yalnızca örnek veriyle açılmış ayrı bir MySQL veritabanında çalıştırın."""

import argparse
import os
from datetime import date, datetime, time, timedelta
from uuid import uuid4

import mysql.connector


def must_fail(cursor, sql, values, error):
    try:
        cursor.execute(sql, values)
        while cursor.nextset():
            if cursor.with_rows:
                cursor.fetchall()
    except mysql.connector.Error as exc:
        if exc.errno == error:
            return
        raise
    raise AssertionError(f"Beklenen MySQL hatası gelmedi ({error}).")


def one(cursor, sql, values=()):
    cursor.execute(sql, values)
    return cursor.fetchone()


def checkout(cursor, stay, user):
    cursor.execute("CALL sp_check_out(%s, 'Nakit', %s, NULL, NULL)", (stay, user))
    result = cursor.fetchone()
    while cursor.nextset():
        if cursor.with_rows:
            cursor.fetchall()
    return result


def verify(conn):
    yesterday = date.today() - timedelta(days=1)
    today = date.today()
    room = guest = booking = stay = None
    with conn.cursor(dictionary=True) as cursor:
        other_room = one(cursor, "SELECT oda_id FROM Oda WHERE oda_numarasi = '118'")["oda_id"]
        room = one(cursor, "SELECT oda_id FROM Oda WHERE oda_numarasi = '119' AND durum = 'Bos'")["oda_id"]
        guest = one(cursor, "SELECT misafir_id FROM Misafir WHERE email = 'misafir1@otel.example'")["misafir_id"]
        receptionist = one(cursor, "SELECT kullanici_id, personel_id FROM Kullanici WHERE kullanici_adi = 'resepsiyon'")
        user = receptionist["kullanici_id"]
        person = receptionist["personel_id"]
        insert_reservation = """
            INSERT INTO Rezervasyon (misafir_id, oda_id, rezervasyon_kodu, giris_tarihi, cikis_tarihi,
                                     toplam_tutar, olusturan_kullanici_id)
            VALUES (%s, %s, %s, %s, %s, 2400, %s)
        """
        code = f"TEST-{uuid4().hex[:10]}"

        try:
            must_fail(cursor, insert_reservation, (guest, None, code + "A", yesterday, today, user), 1644)
            print("PASS | Oda atanmamış rezervasyon reddedildi.")
            cursor.execute(insert_reservation, (guest, room, code, yesterday, today, user))
            booking = cursor.lastrowid
            must_fail(cursor, insert_reservation, (guest, room, code + "B", yesterday, today, user), 1644)
            print("PASS | Aynı oda ve tarih aralığı reddedildi.")

            insert_stay = """
                INSERT INTO Konaklama (rezervasyon_id, misafir_id, oda_id, personel_id, fiili_giris_zamani)
                VALUES (%s, %s, %s, %s, %s)
            """
            start = datetime.combine(yesterday, time(14))
            must_fail(cursor, insert_stay, (booking, guest, other_room, person, start), 1644)
            cursor.execute(insert_stay, (booking, guest, room, person, start))
            stay = cursor.lastrowid
            cursor.execute("UPDATE Rezervasyon SET durum = 'GirisYapildi' WHERE rezervasyon_id = %s", (booking,))
            assert one(cursor, "SELECT durum FROM Oda WHERE oda_id = %s", (room,))["durum"] == "Dolu"
            conn.commit()
            print("PASS | Hatalı oda reddedildi. Check-in sonrası oda Dolu.")

            must_fail(cursor, "CALL sp_check_out(%s, 'Nakit', %s, NULL, NULL)", (stay, -1), 1452)
            assert one(cursor, "SELECT durum FROM Oda WHERE oda_id = %s", (room,))["durum"] == "Dolu"
            assert one(cursor, "SELECT fiili_cikis_zamani FROM Konaklama WHERE konaklama_id = %s",
                       (stay,))["fiili_cikis_zamani"] is None
            assert one(cursor, "SELECT durum FROM Rezervasyon WHERE rezervasyon_id = %s", (booking,))["durum"] == "GirisYapildi"
            assert one(cursor, "SELECT COUNT(*) AS n FROM Odeme WHERE konaklama_id = %s", (stay,))["n"] == 0
            print("PASS | Ödeme FK hatası: konaklama, rezervasyon ve oda geri alındı.")

            paid = checkout(cursor, stay, user)
            assert paid["odeme_id"] is not None and paid["bakiye"] > 0
            assert one(cursor, "SELECT durum FROM Oda WHERE oda_id = %s", (room,))["durum"] == "Temizlikte"
            assert one(cursor, "SELECT durum FROM Konaklama WHERE konaklama_id = %s", (stay,))["durum"] == "Ayrildi"
            assert one(cursor, "SELECT durum FROM Rezervasyon WHERE rezervasyon_id = %s", (booking,))["durum"] == "Tamamlandi"
            assert one(cursor, """
                SELECT COUNT(*) AS n FROM IslemLog
                WHERE etkilenen_tablo = 'Odeme' AND kayit_id = %s AND islem_turu = 'INSERT'
            """, (paid["odeme_id"],))["n"] == 1
            print("PASS | Geçerli ödeme kaydedildi. Oda Temizlikte ve ödeme IslemLog'da.")
        finally:
            conn.rollback()
            if stay is not None:
                cursor.execute("UPDATE Konaklama SET fiili_cikis_zamani = COALESCE(fiili_cikis_zamani, NOW()) WHERE konaklama_id = %s", (stay,))
                cursor.execute("SELECT odeme_id FROM Odeme WHERE konaklama_id = %s", (stay,))
                payment_ids = cursor.fetchall()
                cursor.execute("DELETE FROM Odeme WHERE konaklama_id = %s", (stay,))
                for payment in payment_ids:
                    cursor.execute("DELETE FROM IslemLog WHERE etkilenen_tablo = 'Odeme' AND kayit_id = %s", (payment["odeme_id"],))
                cursor.execute("DELETE FROM Konaklama WHERE konaklama_id = %s", (stay,))
                cursor.execute("UPDATE Oda SET durum = 'Bos' WHERE oda_id = %s", (room,))
            if booking is not None:
                cursor.execute("DELETE FROM Rezervasyon WHERE rezervasyon_id = %s", (booking,))
                cursor.execute("DELETE FROM IslemLog WHERE etkilenen_tablo = 'Rezervasyon' AND kayit_id = %s", (booking,))
            conn.commit()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--test-veritabani", action="store_true", required=True)
    parser.parse_args()
    with mysql.connector.connect(
        host=os.getenv("MYSQL_HOST", "127.0.0.1"),
        port=int(os.getenv("MYSQL_PORT", "3306")),
        user=os.getenv("MYSQL_USER", "root"),
        password=os.getenv("MYSQL_PASSWORD", ""),
        database=os.getenv("MYSQL_DATABASE", "OtelYonetimDB"),
    ) as conn:
        verify(conn)


if __name__ == "__main__":
    main()
