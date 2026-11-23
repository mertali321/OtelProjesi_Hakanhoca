from dataclasses import asdict
from secrets import token_hex

from werkzeug.security import check_password_hash, generate_password_hash

from .entities import KAYNAKLAR, MISAFIR, ODEME_YONTEMLERI, PERSONEL_ROLLERI, ROLLER, Kullanici
from .validation import ApiError, day, fields, inputs, integer, moment, text


ACCOUNT_QUERY = """
    SELECT k.*, p.aktif_mi AS personel_aktif_mi
    FROM Kullanici AS k
    LEFT JOIN Personel AS p ON p.personel_id = k.personel_id
"""


def account(row):
    if (
        row is None
        or not row['aktif_mi']
        or row['rol'] not in ROLLER
        or (row['rol'] == MISAFIR and row['misafir_id'] is None)
        or (row['rol'] in PERSONEL_ROLLERI and not row['personel_aktif_mi'])
    ):
        raise ApiError('Geçerli bir kullanıcı ile giriş yapın.', 401)
    return Kullanici.from_row(row)


def current_account(db, key):
    return account(db.one(ACCOUNT_QUERY + ' WHERE k.kullanici_id = %s', (key,)))


def register(db, data):
    user_fields = ('kullanici_adi', 'sifre')
    guest_fields = ('ad', 'soyad', 'telefon', 'email', 'tc_kimlik_no', 'pasaport_no', 'dogum_tarihi')
    inputs(data, (*user_fields, *guest_fields), (*user_fields, 'ad', 'soyad', 'telefon'))
    username = text(data['kullanici_adi'], 'kullanici_adi', 50)
    password = text(data['sifre'], 'sifre', 128, strip=False)
    if len(password) < 8:
        raise ApiError('Şifre en az sekiz karakter olmalı.')
    guest_data = {key: data[key] for key in guest_fields if data.get(key) not in (None, '')}
    guest_data = fields(KAYNAKLAR['misafirler'], guest_data)
    password_hash = generate_password_hash(password)

    with db.transaction():
        guest_id = db.insert('Misafir', guest_data)
        user_id = db.insert('Kullanici', {
            'misafir_id': guest_id, 'kullanici_adi': username, 'sifre_hash': password_hash, 'rol': MISAFIR,
        })
        return current_account(db, user_id)


def login(db, data):
    inputs(data, ('kullanici_adi', 'sifre'), ('kullanici_adi', 'sifre'))
    username = text(data['kullanici_adi'], 'kullanici_adi', 50)
    password = text(data['sifre'], 'sifre', 128, strip=False)

    with db.transaction():
        row = db.one(ACCOUNT_QUERY + ' WHERE k.kullanici_adi = %s', (username,))
        if row is None or not check_password_hash(row['sifre_hash'], password):
            raise ApiError('Kullanıcı adı veya şifre hatalı.', 401)
        user = account(row)
        db.execute('UPDATE Kullanici SET son_giris_tarihi = CURRENT_TIMESTAMP WHERE kullanici_id = %s', (user.kullanici_id,))
        return user


def register_staff(db, username, password, role, personel_id):
    username = text(username, 'kullanici_adi', 50)
    password = text(password, 'sifre', 128, strip=False)
    if len(password) < 8:
        raise ApiError('Şifre en az sekiz karakter olmalı.')
    if role not in PERSONEL_ROLLERI:
        raise ApiError('Personel hesabı için geçersiz rol.')
    password_hash = generate_password_hash(password)
    with db.transaction():
        return db.insert('Kullanici', {
            'personel_id': personel_id, 'kullanici_adi': username, 'sifre_hash': password_hash, 'rol': role,
        })


def user_info(user):
    return asdict(user)


def date_interval(data):
    first = day(data.get('giris_tarihi'), 'giris_tarihi')
    last = day(data.get('cikis_tarihi'), 'cikis_tarihi')
    if first >= last:
        raise ApiError('Çıkış tarihi giriş tarihinden sonra olmalı.')
    return first, last


class OtelService:
    def __init__(self, db, user):
        self.db = db
        self.user = user

    def resource(self, name, write=False):
        resource = KAYNAKLAR.get(name)
        if resource is None:
            raise ApiError('Kaynak bulunamadı.', 404)
        if self.user.rol not in (resource.yazma if write else resource.okuma):
            raise ApiError('Bu işlem için yetkiniz yok.', 403)
        return resource

    def find(self, resource, key, lock=False):
        row = self.db.get(resource, key, lock=lock)
        if row is None or (
            self.user.rol == MISAFIR and resource.tablo in ('Rezervasyon', 'Konaklama')
            and row['misafir_id'] != self.user.misafir_id
        ):
            raise ApiError('Kayıt bulunamadı.', 404)
        return row

    def visible(self, resource, row):
        if resource.tablo == 'Konaklama' and self.user.rol == MISAFIR:
            return {key: value for key, value in row.items() if key not in (
                'kapi_karti_uid', 'notlar', 'personel_id', 'aktif_oda_id',
            )}
        return row

    def list(self, name):
        resource = self.resource(name)
        owner = self.user.misafir_id if self.user.rol == MISAFIR and name in ('konaklamalar', 'rezervasyonlar') else None
        return [self.visible(resource, row) for row in self.db.list(resource, owner)]

    def get(self, name, key):
        resource = self.resource(name)
        return self.visible(resource, self.find(resource, key))

    def create(self, name, data):
        resource = self.resource(name, write=True)
        if name == 'konaklamalar':
            return self.check_in(data)

        with self.db.transaction():
            if name == 'rezervasyonlar':
                values = self.reservation_values(resource, data)
            else:
                values = fields(resource, data, resource.zorunlu)
                self.check_resource_dates(name, values)
                if name == 'odemeler':
                    self.check_payment(values)
                    values['tahsil_eden_kullanici_id'] = self.user.kullanici_id
                if name == 'konaklama-hizmetleri':
                    self.charge_service(values)
                    values['ekleyen_personel_id'] = self.user.personel_id

            key = self.db.insert(resource.tablo, values)
            return self.visible(resource, self.find(resource, key))

    def update(self, name, key, data):
        resource = self.resource(name, write=True)
        if not data:
            raise ApiError('Güncellenecek alan girin.')

        with self.db.transaction():
            previous = self.find(resource, key, lock=True)
            if name == 'rezervasyonlar':
                values = self.reservation_values(resource, data, previous)
            else:
                if name == 'konaklamalar':
                    inputs(data, ('notlar', 'kapi_karti_uid'))
                values = fields(resource, data)
                combined = previous | values
                self.check_resource_dates(name, combined)
                if name == 'odemeler':
                    self.check_payment(combined)
                if name == 'konaklama-hizmetleri':
                    self.charge_service(values, previous)

            self.db.update(resource, key, values)
            return self.visible(resource, self.find(resource, key))

    def delete(self, name, key):
        resource = self.resource(name, write=True)
        if self.user.rol == MISAFIR:
            raise ApiError('Rezervasyonunuzu iptal edebilirsiniz.', 403)
        with self.db.transaction():
            previous = self.find(resource, key, lock=True)
            if name == 'konaklama-hizmetleri':
                self.active_stay(previous['konaklama_id'])
            self.db.delete(resource, key)

    @staticmethod
    def check_resource_dates(name, values):
        date_fields = {
            'sezon-fiyatlari': ('baslangic_tarihi', 'bitis_tarihi'),
            'personel': ('ise_baslama_tarihi', 'isten_ayrilma_tarihi'),
            'temizlik-kayitlari': ('baslangic_zamani', 'bitis_zamani'),
        }
        if name in date_fields:
            first_key, last_key = date_fields[name]
            first = values.get(first_key)
            last = values.get(last_key)
            if first is not None and last is not None and last < first:
                raise ApiError(f'{last_key}, {first_key} öncesinde olamaz.')

    def reservation_values(self, resource, data, previous=None):
        if previous is not None and previous['durum'] in ('GirisYapildi', 'Tamamlandi'):
            raise ApiError('Konaklaması başlayan veya tamamlanan rezervasyon değiştirilemez.', 409)
        if self.user.rol == MISAFIR and previous is not None:
            if data != {'durum': 'Iptal'}:
                raise ApiError('Rezervasyonunuzu yalnızca iptal edebilirsiniz.', 403)
            return data

        data = dict(data)
        type_id = data.pop('oda_tipi_id', None)
        if not data:
            raise ApiError('Rezervasyon bilgilerini girin.')
        if previous is None and self.user.rol == MISAFIR:
            if 'misafir_id' in data or 'durum' in data:
                raise ApiError('Misafir ve rezervasyon durumu oturumdan belirlenir.', 403)
            data['misafir_id'] = self.user.misafir_id
        required = (*resource.zorunlu, 'misafir_id') if previous is None else ()
        values = fields(resource, data, required)
        combined = (previous or {}) | values
        price_fields = {'oda_id', 'giris_tarihi', 'cikis_tarihi'}
        guest_count_fields = {'yetiskin_sayisi', 'cocuk_sayisi'}
        if previous is None or values.keys() & (price_fields | guest_count_fields):
            if combined['giris_tarihi'] >= combined['cikis_tarihi']:
                raise ApiError('Çıkış tarihi giriş tarihinden sonra olmalı.')
            room = self.db.get(KAYNAKLAR['odalar'], combined['oda_id'], lock=True)
            if room is None:
                raise ApiError('Oda bulunamadı.', 404)
            if type_id is not None and integer(type_id, 'oda_tipi_id') != room['oda_tipi_id']:
                raise ApiError('Oda, seçilen oda tipine ait değil.')
            room_type = self.db.get(KAYNAKLAR['oda-tipleri'], room['oda_tipi_id'])
            guest_count = (combined.get('yetiskin_sayisi') or 1) + (combined.get('cocuk_sayisi') or 0)
            if guest_count > room_type['kapasite']:
                raise ApiError('Kişi sayısı oda kapasitesini aşıyor.')
            if previous is None or values.keys() & price_fields:
                values['toplam_tutar'] = self.reservation_total(room, combined, previous is None)
        if previous is None or 'misafir_id' in values:
            guest = self.db.get(KAYNAKLAR['misafirler'], combined['misafir_id'])
            if guest is None:
                raise ApiError('Misafir bulunamadı.', 404)
            if guest['kara_liste_mi']:
                raise ApiError('Bu misafir için rezervasyon açılamıyor.', 409)
        if previous is None:
            values['rezervasyon_kodu'] = token_hex(8).upper()
            values['olusturan_kullanici_id'] = self.user.kullanici_id
        return values

    def reservation_total(self, room, values, new):
        dates = (values['giris_tarihi'], values['cikis_tarihi'])
        if values.get('durum') != 'Iptal':
            if room['durum'] in ('Tadilatta', 'Arizali'):
                raise ApiError('Oda hizmet dışı.', 409)
            if new:
                rooms = self.db.call('sp_musait_odalar', *dates, room['oda_tipi_id'])
                opening = next((row for row in rooms if row['oda_id'] == room['oda_id']), None)
                if opening is None:
                    raise ApiError('Oda bu tarihlerde müsait değil.', 409)
                return opening['toplam_tutar']
        total = self.db.one('SELECT fn_oda_tutari(%s, %s, %s) AS toplam_tutar', (room['oda_tipi_id'], *dates))
        return total['toplam_tutar']

    def check_payment(self, values):
        reservation = values.get('rezervasyon_id')
        stay = values.get('konaklama_id')
        if reservation is None and stay is None:
            raise ApiError('Ödeme için rezervasyon veya konaklama seçin.')
        if not values.get('tutar') or values['tutar'] <= 0:
            raise ApiError('Ödeme tutarı pozitif olmalı.')
        if stay is not None:
            row = self.find(KAYNAKLAR['konaklamalar'], stay, lock=True)
            if reservation is not None and row['rezervasyon_id'] != reservation:
                raise ApiError('Ödemenin rezervasyonu ve konaklaması uyuşmuyor.')
        elif reservation is not None:
            self.find(KAYNAKLAR['rezervasyonlar'], reservation, lock=True)

    def active_stay(self, key):
        row = self.find(KAYNAKLAR['konaklamalar'], key, lock=True)
        if row['durum'] != 'DevamEdiyor' or row['fiili_cikis_zamani'] is not None:
            raise ApiError('Yalnızca aktif konaklamaya hizmet eklenebilir veya değiştirilebilir.', 409)
        return row

    def charge_service(self, values, previous=None):
        combined = (previous or {}) | values
        if previous is not None and previous['konaklama_id'] != combined['konaklama_id']:
            raise ApiError('Hizmetin bağlı olduğu konaklama değiştirilemez.')
        self.active_stay(combined['konaklama_id'])
        if previous is None or combined['hizmet_id'] != previous['hizmet_id']:
            catalog = self.find(KAYNAKLAR['ek-hizmetler'], combined['hizmet_id'])
            values['birim_fiyat'] = catalog['birim_fiyat']

    def check_in(self, data):
        resource = self.resource('konaklamalar', write=True)
        values = fields(resource, data)
        reservation_id = values.get('rezervasyon_id')
        if reservation_id is not None:
            inputs(values, ('rezervasyon_id', 'fiili_giris_zamani', 'kapi_karti_uid', 'notlar'))
        else:
            inputs(values, resource.alanlar, ('misafir_id', 'oda_id'))

        with self.db.transaction():
            if reservation_id is not None:
                reservation = self.find(KAYNAKLAR['rezervasyonlar'], reservation_id, lock=True)
                if reservation['durum'] != 'Onaylandi':
                    raise ApiError('Check-in için onaylı rezervasyon gerekli.', 409)
                values['misafir_id'] = reservation['misafir_id']
                values['oda_id'] = reservation['oda_id']

            if values.get('fiili_giris_zamani') is None:
                values['fiili_giris_zamani'] = self.db.one('SELECT CURRENT_TIMESTAMP AS simdi')['simdi']
            values['personel_id'] = self.user.personel_id
            key = self.db.insert(resource.tablo, values)
            if reservation_id is not None:
                self.db.update(KAYNAKLAR['rezervasyonlar'], reservation_id, {'durum': 'GirisYapildi'})
            return self.find(resource, key)

    def available_rooms(self, query):
        start, end = date_interval(query)
        room_type = integer(query.get('oda_tipi_id'), 'oda_tipi_id')
        return self.db.call('sp_musait_odalar', start, end, room_type)

    def arrivals(self):
        self.resource('konaklamalar', write=True)
        return self.db.query('SELECT * FROM vw_gunluk_giris_cikis ORDER BY planlanan_tarih, oda_numarasi')

    def room_statuses(self):
        self.resource('odalar')
        return self.db.query('SELECT * FROM vw_oda_durumu ORDER BY oda_numarasi')

    def total(self, key):
        self.find(self.resource('konaklamalar'), key)
        records = self.db.call('sp_konaklama_tutari', key)
        return records[0]

    def report(self, query):
        self.resource('personel')
        year = integer(query.get('yil'), 'yil', 1000, 9998)
        month = integer(query.get('ay'), 'ay', 1, 12)
        records = self.db.call('sp_aylik_rapor', year, month)
        return records[0]

    def check_out(self, key, data):
        self.resource('konaklamalar', write=True)
        inputs(data, ('odeme_yontemi', 'fiili_cikis_zamani', 'dekont_veya_pos_kodu'), ('odeme_yontemi',))
        method = data['odeme_yontemi']
        if method not in ODEME_YONTEMLERI:
            raise ApiError('Geçerli bir ödeme yöntemi seçin.')
        exit_time = data.get('fiili_cikis_zamani')
        if exit_time is not None:
            exit_time = moment(exit_time, 'fiili_cikis_zamani')
        reference = data.get('dekont_veya_pos_kodu')
        if reference is not None:
            reference = text(reference, 'dekont_veya_pos_kodu', 100)
        records = self.db.call('sp_check_out', key, method, self.user.kullanici_id, exit_time, reference)
        return records[0]
