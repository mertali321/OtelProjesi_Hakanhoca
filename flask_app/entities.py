from dataclasses import dataclass


MISAFIR = 'Misafir'
RESEPSIYON = 'Resepsiyon'
YONETICI = 'Yonetici'
PERSONEL_ROLLERI = (RESEPSIYON, YONETICI)
ROLLER = (MISAFIR, *PERSONEL_ROLLERI)


@dataclass(frozen=True)
class Kullanici:
    kullanici_id: int
    kullanici_adi: str
    rol: str
    misafir_id: int | None
    personel_id: int | None

    @classmethod
    def from_row(cls, row):
        return cls(*(row[field] for field in cls.__dataclass_fields__))


@dataclass(frozen=True)
class Kaynak:
    tablo: str
    anahtar: str
    alanlar: tuple[str, ...]
    zorunlu: tuple[str, ...] = ()
    okuma: tuple[str, ...] = PERSONEL_ROLLERI
    yazma: tuple[str, ...] = PERSONEL_ROLLERI


KAYNAKLAR = {
    'oda-tipleri': Kaynak('OdaTipi', 'oda_tipi_id', (
        'tip_adi', 'kapasite', 'yatak_sayisi', 'aciklama', 'metrekare', 'varsayilan_fiyat',
    ), ('tip_adi', 'kapasite', 'yatak_sayisi', 'varsayilan_fiyat'), ROLLER, (YONETICI,)),
    'odalar': Kaynak('Oda', 'oda_id', (
        'oda_tipi_id', 'oda_numarasi', 'kat', 'durum', 'manzara', 'sigara_icilebilir_mi',
    ), ('oda_tipi_id', 'oda_numarasi', 'kat'), PERSONEL_ROLLERI, (YONETICI,)),
    'sezon-fiyatlari': Kaynak('SezonFiyati', 'sezon_fiyati_id', (
        'oda_tipi_id', 'sezon_adi', 'baslangic_tarihi', 'bitis_tarihi', 'gecelik_fiyat', 'para_birimi',
    ), ('oda_tipi_id', 'sezon_adi', 'baslangic_tarihi', 'bitis_tarihi', 'gecelik_fiyat'),
        PERSONEL_ROLLERI, (YONETICI,)),
    'ek-hizmetler': Kaynak('EkHizmet', 'hizmet_id', (
        'hizmet_adi', 'kategori', 'birim_fiyat', 'kdv_orani', 'aciklama',
    ), ('hizmet_adi', 'birim_fiyat'), PERSONEL_ROLLERI, (YONETICI,)),
    'personel': Kaynak('Personel', 'personel_id', (
        'tc_kimlik_no', 'ad', 'soyad', 'departman', 'gorev_tanimi', 'maas', 'telefon', 'email',
        'ise_baslama_tarihi', 'isten_ayrilma_tarihi', 'aktif_mi',
    ), ('tc_kimlik_no', 'ad', 'soyad', 'departman', 'maas', 'ise_baslama_tarihi'),
        (YONETICI,), (YONETICI,)),
    'misafirler': Kaynak('Misafir', 'misafir_id', (
        'tc_kimlik_no', 'pasaport_no', 'ad', 'soyad', 'telefon', 'email', 'dogum_tarihi',
        'uyruk', 'cinsiyet', 'kara_liste_mi', 'kara_liste_nedeni',
    ), ('ad', 'soyad', 'telefon')),
    'rezervasyonlar': Kaynak('Rezervasyon', 'rezervasyon_id', (
        'misafir_id', 'oda_id', 'giris_tarihi', 'cikis_tarihi', 'yetiskin_sayisi',
        'cocuk_sayisi', 'durum',
    ), ('oda_id', 'giris_tarihi', 'cikis_tarihi'), ROLLER, ROLLER),
    'konaklamalar': Kaynak('Konaklama', 'konaklama_id', (
        'rezervasyon_id', 'misafir_id', 'oda_id', 'fiili_giris_zamani', 'kapi_karti_uid', 'notlar',
    ), okuma=ROLLER),
    'odemeler': Kaynak('Odeme', 'odeme_id', (
        'rezervasyon_id', 'konaklama_id', 'tutar', 'odeme_yontemi', 'odeme_durumu',
        'dekont_veya_pos_kodu',
    ), ('tutar', 'odeme_yontemi')),
    'konaklama-hizmetleri': Kaynak('KonaklamaHizmeti', 'islem_id', (
        'konaklama_id', 'hizmet_id', 'adet',
    ), ('konaklama_id', 'hizmet_id')),
    'temizlik-kayitlari': Kaynak('TemizlikKaydi', 'temizlik_id', (
        'oda_id', 'personel_id', 'baslangic_zamani', 'bitis_zamani', 'durum',
        'temizlendimi', 'eksik_hasar_notu',
    ), ('oda_id', 'personel_id', 'baslangic_zamani')),
    'islem-loglari': Kaynak('IslemLog', 'log_id', (), okuma=(YONETICI,), yazma=()),
}


ODEME_YONTEMLERI = ('Nakit', 'KrediKarti', 'HavaleEFT', 'Doviz')

SECENEKLER = {
    ('Oda', 'durum'): ('Bos', 'Dolu', 'Temizlikte', 'Tadilatta', 'Arizali'),
    ('Rezervasyon', 'durum'): ('Onaylandi', 'Beklemede', 'Iptal'),
    ('TemizlikKaydi', 'durum'): ('Basladi', 'Tamamlandi', 'Denetlendi'),
    ('Misafir', 'cinsiyet'): ('Erkek', 'Kadin', 'Belirtilmemis'),
    ('Odeme', 'odeme_yontemi'): ODEME_YONTEMLERI,
    ('Odeme', 'odeme_durumu'): ('Tamamlandi', 'IadeEdildi', 'Hatali'),
}
