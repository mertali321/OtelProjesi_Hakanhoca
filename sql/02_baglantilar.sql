USE OtelYonetimDB;

-- Mevcut şemaya bir kez uygulanır.
ALTER TABLE Oda
    ADD UNIQUE INDEX uq_oda_tip (oda_id, oda_tipi_id);

ALTER TABLE Rezervasyon
    ADD COLUMN oda_id INT NULL AFTER oda_tipi_id,
    ADD INDEX idx_rezervasyon_oda_tarih (oda_id, giris_tarihi, cikis_tarihi),
    ADD CONSTRAINT fk_rezervasyon_oda
        FOREIGN KEY (oda_id, oda_tipi_id) REFERENCES Oda (oda_id, oda_tipi_id);

ALTER TABLE Kullanici
    ADD COLUMN misafir_id INT NULL AFTER personel_id,
    ADD UNIQUE INDEX uq_kullanici_misafir (misafir_id),
    ADD CONSTRAINT fk_kullanici_misafir
        FOREIGN KEY (misafir_id) REFERENCES Misafir (misafir_id) ON DELETE SET NULL;

ALTER TABLE Konaklama
    ADD COLUMN personel_id INT NULL AFTER oda_id,
    ADD CONSTRAINT fk_konaklama_personel
        FOREIGN KEY (personel_id) REFERENCES Personel (personel_id);
