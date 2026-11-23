from datetime import date, datetime
from decimal import Decimal, InvalidOperation

from .entities import SECENEKLER


class ApiError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def integer(value, label, minimum=1, maximum=2_147_483_647):
    if isinstance(value, bool) or not isinstance(value, (int, str)):
        raise ApiError(f'{label} tam sayı olmalı.')
    try:
        value = int(value)
    except ValueError as exc:
        raise ApiError(f'{label} tam sayı olmalı.') from exc
    if not minimum <= value <= maximum:
        raise ApiError(f'{label} {minimum} ile {maximum} arasında olmalı.')
    return value


def money(value, label):
    if isinstance(value, bool) or not isinstance(value, (int, float, str, Decimal)):
        raise ApiError(f'{label} geçerli bir tutar olmalı.')
    try:
        amount = Decimal(str(value))
    except InvalidOperation as exc:
        raise ApiError(f'{label} geçerli bir tutar olmalı.') from exc
    if not amount.is_finite() or not 0 <= amount <= Decimal('99999999.99'):
        raise ApiError(f'{label} 0 ile 99999999.99 arasında olmalı.')
    rounded = amount.quantize(Decimal('0.01'))
    if rounded != amount:
        raise ApiError(f'{label} en fazla iki ondalık basamak içerebilir.')
    return rounded


def day(value, label):
    try:
        return date.fromisoformat(value)
    except (ValueError, TypeError) as exc:
        raise ApiError(f'{label} için YYYY-AA-GG biçimini kullanın.') from exc


def moment(value, label):
    try:
        result = datetime.fromisoformat(value)
    except (ValueError, TypeError) as exc:
        raise ApiError(f'{label} için tarih ve saat girin.') from exc
    if result.tzinfo is not None or len(value) <= 10:
        raise ApiError(f'{label} saat dilimi olmadan yerel tarih ve saat içermeli.')
    return result


def text(value, label, maximum=None, *, strip=True):
    if not isinstance(value, str):
        raise ApiError(f'{label} metin olmalı.')
    if strip:
        value = value.strip()
    if not value or maximum is not None and len(value) > maximum:
        raise ApiError(f'{label} boş veya çok uzun.')
    return value


def inputs(data, allowed, required=()):
    extras = data.keys() - set(allowed)
    if extras:
        raise ApiError(f'Geçersiz alan: {", ".join(sorted(extras))}.')
    missing = [field for field in required if data.get(field) in (None, '')]
    if missing:
        raise ApiError(f'Zorunlu alan: {", ".join(missing)}.')


MINIMUM = {
    'kat': -2_147_483_648, 'cocuk_sayisi': 0, 'kdv_orani': 0,
}

NUMERIC_FIELDS = {
    'kat', 'kapasite', 'yatak_sayisi', 'metrekare', 'kdv_orani', 'adet',
    'yetiskin_sayisi', 'cocuk_sayisi',
}

MONEY_FIELDS = {'maas', 'varsayilan_fiyat', 'gecelik_fiyat', 'birim_fiyat', 'tutar'}

BOOLEAN_FIELDS = {'aktif_mi', 'sigara_icilebilir_mi', 'temizlendimi', 'kara_liste_mi'}


def fields(resource, data, required=()):
    inputs(data, resource.alanlar, required)
    result = {}
    for key, value in data.items():
        options = SECENEKLER.get((resource.tablo, key))
        if value is None:
            if key in resource.zorunlu:
                raise ApiError(f'{key} boş bırakılamaz.')
        elif options:
            if value not in options:
                raise ApiError(f'{key} için geçerli bir değer seçin.')
        elif key in BOOLEAN_FIELDS:
            if not isinstance(value, (bool, int)) or value not in (0, 1):
                raise ApiError(f'{key} doğru veya yanlış olmalı.')
            value = bool(value)
        elif key in NUMERIC_FIELDS or key.endswith('_id'):
            value = integer(value, key, MINIMUM.get(key, 1), 100 if key == 'kdv_orani' else 2_147_483_647)
        elif key in MONEY_FIELDS:
            value = money(value, key)
        elif key.endswith('_tarihi'):
            value = day(value, key)
        elif key.endswith('_zamani'):
            value = moment(value, key)
        else:
            value = text(value, key)
        result[key] = value
    return result
