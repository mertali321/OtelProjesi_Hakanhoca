import { createAppError } from '../utils/errors.js';

function invalid(message) {
  throw createAppError('VALIDATION_ERROR', message, 400);
}

export function validateBookingDates(input) {
  for (const field of ['checkIn', 'checkOut']) {
    const value = input[field];
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) invalid('Tarih YYYY-MM-DD biçiminde olmalıdır.');
    const date = new Date(`${value}T00:00:00Z`);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) invalid('Geçerli takvim tarihi girin.');
  }
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  if (input.checkIn < today || input.checkIn >= input.checkOut) invalid('Giriş bugünden önce olamaz ve çıkış girişten sonra olmalıdır.');
  const nights = (Date.parse(input.checkOut) - Date.parse(input.checkIn)) / 86400000;
  if (nights > 365) invalid('En fazla 365 gece seçilebilir.');
  return { checkIn: input.checkIn, checkOut: input.checkOut };
}

function integer(value, fallback, min, max) {
  if (value !== undefined && typeof value !== 'number'
    && (typeof value !== 'string' || !/^\d+$/.test(value))) invalid('Geçerli bir tam sayı girin.');
  const parsed = value === undefined ? fallback : Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) invalid('Geçerli kişi veya oda bilgisi girin.');
  return parsed;
}

export function validateBookingInput(input, { hold = false } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) invalid('Geçerli bir JSON nesnesi gönderin.');
  const allowed = new Set(hold
    ? ['roomId', 'roomTypeId', 'checkIn', 'checkOut', 'adults', 'children', 'services']
    : ['roomTypeId', 'checkIn', 'checkOut', 'adults', 'children']);
  if (Object.keys(input).some((key) => !allowed.has(key))) invalid('Desteklenmeyen alan gönderildi.');
  if (hold && ['adults', 'children'].some((key) => input[key] !== undefined && typeof input[key] !== 'number')) invalid('Kişi sayıları sayı olmalıdır.');
  const data = {
    ...validateBookingDates(input),
    adults: integer(input.adults, 1, 1, 20),
    children: integer(input.children, 0, 0, 20),
  };
  if (!hold) {
    data.roomTypeId = input.roomTypeId === undefined ? null : integer(input.roomTypeId, null, 1, 2147483647);
    return data;
  }
  if (input.roomId !== undefined && typeof input.roomId !== 'number') invalid('roomId pozitif bir sayı olmalıdır.');
  if (input.roomTypeId !== undefined && typeof input.roomTypeId !== 'number') invalid('roomTypeId pozitif bir sayı olmalıdır.');
  data.roomId = input.roomId === undefined ? null : integer(input.roomId, null, 1, 2147483647);
  data.roomTypeId = input.roomTypeId === undefined ? null : integer(input.roomTypeId, null, 1, 2147483647);
  if (data.roomId === null && data.roomTypeId === null) invalid('roomId veya roomTypeId belirtilmelidir.');
  const services = input.services ?? [];
  if (!Array.isArray(services) || services.length > 30) invalid('En fazla 30 ek hizmet seçilebilir.');
  const ids = new Set();
  data.services = services.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)
      || Object.keys(item).some((key) => !['serviceId', 'quantity'].includes(key))
      || typeof item.serviceId !== 'number' || typeof item.quantity !== 'number') invalid('Ek hizmet bilgileri geçersiz.');
    const serviceId = integer(item.serviceId, null, 1, 2147483647);
    const quantity = integer(item.quantity, null, 1, 100);
    if (ids.has(serviceId)) invalid('Aynı ek hizmet bir kez gönderilmelidir.');
    ids.add(serviceId);
    return { serviceId, quantity };
  }).sort((a, b) => a.serviceId - b.serviceId);
  return data;
}

export function validateRoomTypesQuery(query) {
  if (!query || typeof query !== 'object' || Array.isArray(query)) invalid('Geçerli bir sorgu gönderin.');
  if (query.checkIn !== undefined || query.checkOut !== undefined) {
    return validateBookingInput(query);
  }
  const allowed = new Set(['roomTypeId', 'adults', 'children']);
  if (Object.keys(query).some((key) => !allowed.has(key))) invalid('Desteklenmeyen alan gönderildi.');
  return {
    roomTypeId: query.roomTypeId === undefined ? null : integer(query.roomTypeId, null, 1, 2147483647),
    checkIn: null,
    checkOut: null,
    adults: integer(query.adults, 1, 1, 20),
    children: integer(query.children, 0, 0, 20),
  };
}

export function validateHoldId(id) {
  if (typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id)) invalid('Rezervasyon tutma kimliği geçersiz.');
  return id;
}

export function validateReservationId(id) {
  if (id === undefined) invalid('Rezervasyon kimliği geçersiz.');
  return integer(id, null, 1, 2147483647);
}

// DECIMAL değerlerini sent olarak toplamak kayan nokta yuvarlama kaybını önler.
export function moneyToCents(value) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(value));
  if (!match) throw createAppError('INVALID_PRICE', 'Fiyat bilgisi geçersiz.', 409);
  const cents = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  if (!Number.isSafeInteger(cents) || cents < 0 || cents > 9999999999) throw createAppError('INVALID_PRICE', 'Fiyat izin verilen aralığın dışında.', 409);
  return cents;
}

export function createBookingService(model) {
  return {
    roomTypes: (query) => model.roomTypes(validateRoomTypesQuery(query)),
    availability: (query) => model.availability(validateBookingInput(query)),
    services: () => model.services(),
    createHold: (customer, body) => model.createHold(customer, validateBookingInput(body, { hold: true })),
    currentHold: (customer) => model.currentHold(customer),
    heartbeat: (customer, id) => model.heartbeat(customer, validateHoldId(id)),
    releaseHold: (customer, id) => model.releaseHold(customer, validateHoldId(id)),
    submitRequest: (customer, id) => model.submitRequest(customer, validateHoldId(id)),
    reservations: (customer) => model.reservations(customer),
    cancelReservation: (customer, id) => model.cancelReservation(customer, validateReservationId(id)),
  };
}
