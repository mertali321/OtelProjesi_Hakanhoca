/**
 * Rezervasyon, RezervasyonTutma, Konaklama, KonaklamaHizmeti ve Odeme varlık tanımları.
 */

export const RESERVATION_TABLE = 'Rezervasyon';
export const BOOKING_HOLD_TABLE = 'RezervasyonTutma';
export const STAY_TABLE = 'Konaklama';
export const STAY_SERVICE_TABLE = 'KonaklamaHizmeti';
export const PAYMENT_TABLE = 'Odeme';
export const AUDIT_LOG_TABLE = 'IslemLog';

export const RESERVATION_STATUSES = ['Beklemede', 'Onaylandi', 'Iptal', 'GirisYapildi', 'Tamamlandi'];
export const STAY_STATUSES = ['DevamEdiyor', 'Ayrildi'];
export const PAYMENT_METHODS = ['Nakit', 'KrediKarti', 'HavaleEFT', 'Doviz'];
