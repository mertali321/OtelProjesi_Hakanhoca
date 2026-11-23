SET NAMES utf8mb4;

-- 1. VERİ TABANI OLUŞTURMA
CREATE DATABASE IF NOT EXISTS OtelYonetimDB CHARACTER SET utf8mb4 COLLATE utf8mb4_turkish_ci;
USE OtelYonetimDB;

-- 2. KULLANICI & PERSONEL TABLOLARI

-- Personel Tablosu
CREATE TABLE IF NOT EXISTS Personel (
    personel_id INT AUTO_INCREMENT PRIMARY KEY,
    tc_kimlik_no VARCHAR(11) UNIQUE NOT NULL,
    ad VARCHAR(50) NOT NULL,
    soyad VARCHAR(50) NOT NULL,
    departman VARCHAR(50) NOT NULL, -- Resepsiyon, Temizlik, Teknik, Muhasebe
    gorev_tanimi VARCHAR(100),       -- Şef, Resepsiyonist, Kat Hizmetlisi
    maas DECIMAL(10, 2) NOT NULL,
    telefon VARCHAR(20),
    email VARCHAR(100),
    ise_baslama_tarihi DATE NOT NULL,
    isten_ayrilma_tarihi DATE NULL,
    aktif_mi BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- Sistem Kullanıcıları (Giriş Yetkileri)
CREATE TABLE IF NOT EXISTS Kullanici (
    kullanici_id INT AUTO_INCREMENT PRIMARY KEY,
    personel_id INT UNIQUE,          -- Her kullanıcının bağlı olduğu personel
    kullanici_adi VARCHAR(50) UNIQUE NOT NULL,
    sifre_hash VARCHAR(255) NOT NULL,
    rol VARCHAR(30) DEFAULT 'Personel', -- Admin, Resepsiyonist, Mudur, Muhasebe
    son_giris_tarihi DATETIME NULL,
    aktif_mi BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (personel_id) REFERENCES Personel(personel_id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- 3. ODA & FİYATLANDIRMA TABLOLARI

-- Oda Tipleri
CREATE TABLE IF NOT EXISTS OdaTipi (
    oda_tipi_id INT AUTO_INCREMENT PRIMARY KEY,
    tip_adi VARCHAR(50) NOT NULL,    -- Standart, Deluxe, Suit, Kral Dairesi
    kapasite INT NOT NULL,           -- Kaç kişilik
    yatak_sayisi INT NOT NULL,
    aciklama TEXT,
    metrekare INT,
    varsayilan_fiyat DECIMAL(10, 2) NOT NULL
) ENGINE=InnoDB;

-- Odalar
CREATE TABLE IF NOT EXISTS Oda (
    oda_id INT AUTO_INCREMENT PRIMARY KEY,
    oda_tipi_id INT NOT NULL,
    oda_numarasi VARCHAR(10) UNIQUE NOT NULL, -- 101, 102 vb.
    kat INT NOT NULL,
    durum ENUM('Bos', 'Dolu', 'Temizlikte', 'Tadilatta', 'Arizali') DEFAULT 'Bos',
    manzara VARCHAR(50),             -- Deniz, Dağ, Şehir
    sigara_icilebilir_mi BOOLEAN DEFAULT FALSE,
    FOREIGN KEY (oda_tipi_id) REFERENCES OdaTipi(oda_tipi_id)
) ENGINE=InnoDB;

-- Sezon Fiyatları
CREATE TABLE IF NOT EXISTS SezonFiyati (
    sezon_fiyati_id INT AUTO_INCREMENT PRIMARY KEY,
    oda_tipi_id INT NOT NULL,
    sezon_adi VARCHAR(50) NOT NULL,  -- Yaz Sezonu, Yılbaşı, Düşük Sezon
    baslangic_tarihi DATE NOT NULL,
    bitis_tarihi DATE NOT NULL,
    gecelik_fiyat DECIMAL(10, 2) NOT NULL,
    para_birimi VARCHAR(10) DEFAULT 'TRY',
    FOREIGN KEY (oda_tipi_id) REFERENCES OdaTipi(oda_tipi_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 4. MİSAFİR & REZERVASYON TABLOLARI

-- Misafir Tablosu
CREATE TABLE IF NOT EXISTS Misafir (
    misafir_id INT AUTO_INCREMENT PRIMARY KEY,
    tc_kimlik_no VARCHAR(11) NULL,
    pasaport_no VARCHAR(20) NULL,
    ad VARCHAR(50) NOT NULL,
    soyad VARCHAR(50) NOT NULL,
    telefon VARCHAR(20) NOT NULL,
    email VARCHAR(100),
    dogum_tarihi DATE,
    uyruk VARCHAR(50) DEFAULT 'T.C.',
    cinsiyet ENUM('Erkek', 'Kadin', 'Belirtilmemis'),
    kara_liste_mi BOOLEAN DEFAULT FALSE,
    kara_liste_nedeni TEXT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- Rezervasyon Tablosu
CREATE TABLE IF NOT EXISTS Rezervasyon (
    rezervasyon_id INT AUTO_INCREMENT PRIMARY KEY,
    misafir_id INT NOT NULL,
    oda_tipi_id INT NOT NULL,
    rezervasyon_kodu VARCHAR(20) UNIQUE NOT NULL,
    giris_tarihi DATE NOT NULL,
    cikis_tarihi DATE NOT NULL,
    yetiskin_sayisi INT DEFAULT 1,
    cocuk_sayisi INT DEFAULT 0,
    durum ENUM('Onaylandi', 'Beklemede', 'Iptal', 'GirisYapildi', 'Tamamlandi') DEFAULT 'Onaylandi',
    toplam_tutar DECIMAL(10, 2) NOT NULL,
    on_odeme_tutari DECIMAL(10, 2) DEFAULT 0.00,
    olusturan_kullanici_id INT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (misafir_id) REFERENCES Misafir(misafir_id),
    FOREIGN KEY (oda_tipi_id) REFERENCES OdaTipi(oda_tipi_id),
    FOREIGN KEY (olusturan_kullanici_id) REFERENCES Kullanici(kullanici_id)
) ENGINE=InnoDB;

-- Fiili Konaklama (Check-in / Check-out)
CREATE TABLE IF NOT EXISTS Konaklama (
    konaklama_id INT AUTO_INCREMENT PRIMARY KEY,
    rezervasyon_id INT NULL,          -- Rezervasyonsuz kapıdan girişler için NULL olabilir
    misafir_id INT NOT NULL,
    oda_id INT NOT NULL,
    fiili_giris_zamani DATETIME NOT NULL,
    fiili_cikis_zamani DATETIME NULL,
    kapi_karti_uid VARCHAR(50) NULL,  -- Kartlı kapı sistemleri için UID
    durum ENUM('DevamEdiyor', 'Ayrildi') DEFAULT 'DevamEdiyor',
    notlar TEXT,
    FOREIGN KEY (rezervasyon_id) REFERENCES Rezervasyon(rezervasyon_id),
    FOREIGN KEY (misafir_id) REFERENCES Misafir(misafir_id),
    FOREIGN KEY (oda_id) REFERENCES Oda(oda_id)
) ENGINE=InnoDB;

-- 5. HİZMETLER & ÖDEME

-- Ek Hizmetler (Katalog)
CREATE TABLE IF NOT EXISTS EkHizmetler (
    hizmet_id INT AUTO_INCREMENT PRIMARY KEY,
    hizmet_adi VARCHAR(100) NOT NULL, -- Masaj, Oda Servisi, Mini Bar, Havalimanı Transfer
    kategori VARCHAR(50),
    birim_fiyat DECIMAL(10, 2) NOT NULL,
    kdv_orani INT DEFAULT 20,
    aciklama VARCHAR(255)
) ENGINE=InnoDB;

-- Konaklama Boyunca Alınan Hizmetler (Harçama Detayları)
CREATE TABLE IF NOT EXISTS KonaklamaHizmetleri (
    islem_id INT AUTO_INCREMENT PRIMARY KEY,
    konaklama_id INT NOT NULL,
    hizmet_id INT NOT NULL,
    adet INT DEFAULT 1,
    birim_fiyat DECIMAL(10, 2) NOT NULL,
    toplam_tutar DECIMAL(10, 2) NOT NULL,
    eklenme_zamani DATETIME DEFAULT CURRENT_TIMESTAMP,
    ekleyen_personel_id INT,
    FOREIGN KEY (konaklama_id) REFERENCES Konaklama(konaklama_id) ON DELETE CASCADE,
    FOREIGN KEY (hizmet_id) REFERENCES EkHizmetler(hizmet_id),
    FOREIGN KEY (ekleyen_personel_id) REFERENCES Personel(personel_id)
) ENGINE=InnoDB;

-- Ödeme Tablosu
CREATE TABLE IF NOT EXISTS Odeme (
    odeme_id INT AUTO_INCREMENT PRIMARY KEY,
    rezervasyon_id INT NULL,
    konaklama_id INT NULL,
    odeme_zamani DATETIME DEFAULT CURRENT_TIMESTAMP,
    tutar DECIMAL(10, 2) NOT NULL,
    odeme_yontemi ENUM('Nakit', 'KrediKarti', 'HavaleEFT', 'Doviz') NOT NULL,
    odeme_durumu ENUM('Tamamlandi', 'IadeEdildi', 'Hatali') DEFAULT 'Tamamlandi',
    dekont_veya_pos_kodu VARCHAR(100),
    tahsil_eden_kullanici_id INT,
    FOREIGN KEY (rezervasyon_id) REFERENCES Rezervasyon(rezervasyon_id),
    FOREIGN KEY (konaklama_id) REFERENCES Konaklama(konaklama_id),
    FOREIGN KEY (tahsil_eden_kullanici_id) REFERENCES Kullanici(kullanici_id)
) ENGINE=InnoDB;

-- 6. TEMİZLİK & LOG TAKİBİ

-- Temizlik Kaydı
CREATE TABLE IF NOT EXISTS TemizlikKaydi (
    temizlik_id INT AUTO_INCREMENT PRIMARY KEY,
    oda_id INT NOT NULL,
    personel_id INT NOT NULL,        -- Temizliği yapan personel
    baslangic_zamani DATETIME NOT NULL,
    bitis_zamani DATETIME NULL,
    durum ENUM('Basladi', 'Tamamlandi', 'Denetlendi') DEFAULT 'Basladi',
    temizlendimi BOOLEAN DEFAULT TRUE,
    eksik_hasar_notu TEXT NULL,
    FOREIGN KEY (oda_id) REFERENCES Oda(oda_id),
    FOREIGN KEY (personel_id) REFERENCES Personel(personel_id)
) ENGINE=InnoDB;

-- İşlem Logu (Audit Log)
CREATE TABLE IF NOT EXISTS IslemLogu (
    log_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    kullanici_id INT NULL,
    islem_turu ENUM('INSERT', 'UPDATE', 'DELETE', 'LOGIN', 'LOGOUT') NOT NULL,
    etkilenen_tablo VARCHAR(50) NOT NULL,
    kayit_id INT NULL,
    islem_zamani DATETIME DEFAULT CURRENT_TIMESTAMP,
    ip_adresi VARCHAR(45) NULL,
    yapilan_islem_detayi TEXT NOT NULL,
    FOREIGN KEY (kullanici_id) REFERENCES Kullanici(kullanici_id) ON DELETE SET NULL
) ENGINE=InnoDB;
