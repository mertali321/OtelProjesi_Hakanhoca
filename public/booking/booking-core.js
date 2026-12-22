// ============================================================================
// Zeytin & Taş Butik Otel — Çok Sayfalı Rezervasyon Çekirdek Modülü
// ============================================================================

export const byId = (id) => document.getElementById(id);
export const money = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' });
export const dateFormat = new Intl.DateTimeFormat('tr-TR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

const AUTH_STORAGE_KEY = 'otel_customer_session_v1';
const DRAFT_STORAGE_KEY = 'otel_booking_draft_v1';

export class CancelledRequest extends Error {}

export const activeRequests = new Set();

export function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

// ============================================================================
// Tarih Yardımcıları (Otel Saat Dilimi: Europe/Istanbul)
// ============================================================================
export function localDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function getDefaultDates() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Istanbul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const map = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  const start = new Date(Number(map.year), Number(map.month) - 1, Number(map.day), 12);
  const checkIn = localDate(start);
  start.setDate(start.getDate() + 1);
  const checkOut = localDate(start);
  return { checkIn, checkOut };
}

export function nextIsoDate(isoDate) {
  const date = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(date.getTime())) return '';
  date.setDate(date.getDate() + 1);
  return localDate(date);
}

export function formatDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ''));
  if (!match) return '—';
  return dateFormat.format(new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

export function nightCount(search) {
  if (!search?.checkIn || !search?.checkOut) return 0;
  const start = Date.parse(`${search.checkIn}T12:00:00Z`);
  const end = Date.parse(`${search.checkOut}T12:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  return Math.round((end - start) / 86400000);
}

// ============================================================================
// Oturum & Taslak Depolama (sessionStorage)
// ============================================================================
export function getSession() {
  try {
    const raw = sessionStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return { token: '', user: null };
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.token === 'string' && parsed.token) {
      return { token: parsed.token, user: parsed.user || null };
    }
  } catch {
    // Depolama erişilemezse bellek içi boş oturumla devam et.
  }
  return { token: '', user: null };
}

export function saveSession(token, user) {
  try {
    sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ token, user }));
  } catch {
    // Sessizce geç.
  }
}

export function clearStoredSession() {
  try {
    sessionStorage.removeItem(AUTH_STORAGE_KEY);
  } catch {
    // Sessizce geç.
  }
}

export function getDraft() {
  const defaults = getDefaultDates();
  const base = {
    roomTypeId: null,
    checkIn: defaults.checkIn,
    checkOut: defaults.checkOut,
    adults: 1,
    children: 0,
    quantities: {},
  };
  try {
    const raw = sessionStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return base;
    const checkIn = /^\d{4}-\d{2}-\d{2}$/.test(parsed.checkIn || '') && parsed.checkIn >= defaults.checkIn
      ? parsed.checkIn
      : defaults.checkIn;
    const checkOut = /^\d{4}-\d{2}-\d{2}$/.test(parsed.checkOut || '') && parsed.checkOut > checkIn
      ? parsed.checkOut
      : nextIsoDate(checkIn) || defaults.checkOut;
    const adults = Number.isInteger(Number(parsed.adults)) && Number(parsed.adults) >= 1 && Number(parsed.adults) <= 20
      ? Number(parsed.adults)
      : 1;
    const children = Number.isInteger(Number(parsed.children)) && Number(parsed.children) >= 0 && Number(parsed.children) <= 20
      ? Number(parsed.children)
      : 0;
    const roomTypeId = Number.isInteger(Number(parsed.roomTypeId)) && Number(parsed.roomTypeId) > 0
      ? Number(parsed.roomTypeId)
      : null;
    const quantities = {};
    if (parsed.quantities && typeof parsed.quantities === 'object') {
      for (const [k, v] of Object.entries(parsed.quantities)) {
        const qty = Number(v);
        if (Number.isInteger(qty) && qty > 0 && qty <= 100) quantities[String(k)] = qty;
      }
    }
    return { roomTypeId, checkIn, checkOut, adults, children, quantities };
  } catch {
    return base;
  }
}

export function saveDraft(partial) {
  const current = getDraft();
  const next = { ...current, ...partial };
  try {
    sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Sessizce geç.
  }
  return next;
}

export function readSearchFromUrl(fallbackDraft = getDraft()) {
  const params = new URLSearchParams(window.location.search);
  const defaults = getDefaultDates();
  const rawCheckIn = params.get('checkIn') || fallbackDraft.checkIn || defaults.checkIn;
  const checkIn = /^\d{4}-\d{2}-\d{2}$/.test(rawCheckIn) && rawCheckIn >= defaults.checkIn
    ? rawCheckIn
    : defaults.checkIn;
  const rawCheckOut = params.get('checkOut') || fallbackDraft.checkOut || nextIsoDate(checkIn);
  const checkOut = /^\d{4}-\d{2}-\d{2}$/.test(rawCheckOut) && rawCheckOut > checkIn
    ? rawCheckOut
    : nextIsoDate(checkIn);
  const adultsRaw = Number(params.get('adults') ?? fallbackDraft.adults ?? 1);
  const childrenRaw = Number(params.get('children') ?? fallbackDraft.children ?? 0);
  const adults = Number.isInteger(adultsRaw) && adultsRaw >= 1 && adultsRaw <= 20 ? adultsRaw : 1;
  const children = Number.isInteger(childrenRaw) && childrenRaw >= 0 && childrenRaw <= 20 ? childrenRaw : 0;
  const rawId = params.get('id') || params.get('roomTypeId');
  const roomTypeId = rawId && Number.isInteger(Number(rawId)) && Number(rawId) > 0
    ? Number(rawId)
    : fallbackDraft.roomTypeId;
  return { roomTypeId, checkIn, checkOut, adults, children };
}

export function buildBookingQuery({ roomTypeId, checkIn, checkOut, adults, children }) {
  const params = new URLSearchParams();
  if (roomTypeId) params.set('id', String(roomTypeId));
  if (checkIn) params.set('checkIn', checkIn);
  if (checkOut) params.set('checkOut', checkOut);
  if (adults !== undefined) params.set('adults', String(adults));
  if (children !== undefined) params.set('children', String(children));
  return params.toString();
}

export function safeNextUrl(raw, fallback = './') {
  if (!raw || typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (trimmed.startsWith('./') || trimmed.startsWith('/booking/')) return trimmed;
  return fallback;
}

// ============================================================================
// HTTP İstek Yardımcıları
// ============================================================================
export async function request(
  path,
  { method = 'GET', body, authenticated = true, clearSessionOnUnauthorized = true } = {},
) {
  const session = getSession();
  const controller = new AbortController();
  activeRequests.add(controller);
  const headers = {};
  if (authenticated && session.token) headers.Authorization = `Bearer ${session.token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  try {
    const response = await fetch(`/api/v1${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
      cache: 'no-store',
      credentials: 'omit',
    });
    const data = response.status === 204 ? null : await response.json().catch(() => null);
    if (!response.ok) {
      if (authenticated && response.status === 401 && clearSessionOnUnauthorized) {
        clearStoredSession();
      }
      const error = new Error(data?.error?.message || `İstek tamamlanamadı (${response.status}).`);
      error.status = response.status;
      error.code = data?.error?.code;
      throw error;
    }
    return data;
  } catch (error) {
    if (error.name === 'AbortError') throw new CancelledRequest();
    if (error instanceof TypeError) {
      throw new Error('Sunucuya ulaşılamadı. Bağlantınızı kontrol edip işlemi yeniden deneyin.');
    }
    throw error;
  } finally {
    activeRequests.delete(controller);
  }
}

export async function verifyStoredSession() {
  const session = getSession();
  if (!session.token) return { token: '', user: null };
  try {
    const data = await request('/customer-auth/me', { clearSessionOnUnauthorized: true });
    if (data?.user) {
      saveSession(session.token, data.user);
      return { token: session.token, user: data.user };
    }
  } catch {
    clearStoredSession();
  }
  return { token: '', user: null };
}

// ============================================================================
// Bildirim & Form Doğrulama
// ============================================================================
export function notify(message, tone = 'info', targetId = 'feedback') {
  const feedback = byId(targetId);
  if (!feedback) return;
  const isError = tone === 'error';
  feedback.className = `notice ${tone}`;
  feedback.setAttribute('role', isError ? 'alert' : 'status');
  feedback.setAttribute('aria-live', isError ? 'assertive' : 'polite');
  feedback.textContent = message;
  feedback.hidden = false;

  if (isError || tone === 'warning') {
    const headerHeight = document.querySelector('.site-header')?.getBoundingClientRect().height || 0;
    const rect = feedback.getBoundingClientRect();
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
    if (rect.top < headerHeight || rect.bottom > viewportHeight) {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      feedback.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' });
    }
  }
}

export function clearNotice(targetId = 'feedback') {
  const feedback = byId(targetId);
  if (!feedback) return;
  feedback.hidden = true;
  feedback.textContent = '';
  feedback.className = 'notice';
  feedback.setAttribute('role', 'status');
  feedback.setAttribute('aria-live', 'polite');
}

export function reportError(error, targetId = 'feedback') {
  if (!(error instanceof CancelledRequest)) {
    notify(error.message || 'İşlem tamamlanamadı. Lütfen yeniden deneyin.', 'error', targetId);
  }
}

export function clearFieldInvalid(field) {
  if (!field || !field.removeAttribute) return;
  field.removeAttribute('aria-invalid');
  const describedBy = field.getAttribute('aria-describedby');
  if (!describedBy) return;
  const remaining = describedBy.split(/\s+/).filter((id) => id && id !== 'feedback');
  if (remaining.length) field.setAttribute('aria-describedby', remaining.join(' '));
  else field.removeAttribute('aria-describedby');
}

export function clearFormInvalid(form) {
  if (!form) return;
  for (const field of form.elements) clearFieldInvalid(field);
}

export function getFieldLabel(field) {
  const ariaLabel = field.getAttribute('aria-label');
  if (ariaLabel) return ariaLabel.trim();
  const associated = field.labels?.[0];
  if (associated) {
    const text = associated.textContent.trim();
    if (text) return text;
  }
  const label = field.closest('label');
  if (label) {
    const firstText = [...label.childNodes]
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent.trim())
      .find(Boolean);
    if (firstText) return firstText;
  }
  return field.name || 'Alan';
}

export function getFieldValidationMessage(field) {
  const label = getFieldLabel(field);
  const { validity } = field;
  if (validity.valueMissing) return `Lütfen "${label}" alanını doldurun.`;
  if (validity.typeMismatch) {
    return field.type === 'email'
      ? 'Lütfen geçerli bir e-posta adresi girin.'
      : `Lütfen geçerli bir "${label}" girin.`;
  }
  if (validity.patternMismatch) {
    return field.title ? `"${label}": ${field.title}` : `Lütfen "${label}" alanını geçerli biçimde girin.`;
  }
  if (validity.tooShort) return `Lütfen "${label}" alanına en az ${field.minLength} karakter girin.`;
  if (validity.tooLong) return `Lütfen "${label}" alanına en fazla ${field.maxLength} karakter girin.`;
  if (validity.rangeUnderflow) return `"${label}" en az ${field.min} olmalıdır.`;
  if (validity.rangeOverflow) return `"${label}" en fazla ${field.max} olmalıdır.`;
  if (validity.stepMismatch) return `"${label}" için tam sayı bir değer girin.`;
  return field.validationMessage || `Lütfen "${label}" alanını kontrol edin.`;
}

export function failFormField(field, message, targetId = 'feedback') {
  notify(message, 'error', targetId);
  if (!field) return false;
  field.setAttribute('aria-invalid', 'true');
  const existing = (field.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
  if (!existing.includes(targetId)) {
    existing.push(targetId);
    field.setAttribute('aria-describedby', existing.join(' '));
  }
  field.focus({ preventScroll: true });
  return false;
}

export function validateBookingForm(form, targetId = 'feedback') {
  clearFormInvalid(form);
  for (const field of form.elements) {
    if (typeof field.checkValidity !== 'function' || field.disabled) continue;
    if (!field.checkValidity()) {
      return failFormField(field, getFieldValidationMessage(field), targetId);
    }
  }
  return true;
}

export function bindFormInvalidReset(form) {
  if (!form) return;
  const reset = (event) => {
    const target = event.target;
    if (target && typeof target.checkValidity === 'function' && target.hasAttribute('aria-invalid')) {
      clearFieldInvalid(target);
    }
  };
  form.addEventListener('input', reset);
  form.addEventListener('change', reset);
}

// ============================================================================
// Telefon Alan Kodu & Canlı Biçimlendirme
// ============================================================================
function groupPhoneDigits(digits, pattern) {
  const parts = [];
  let index = 0;
  for (const size of pattern) {
    if (index >= digits.length) break;
    parts.push(digits.slice(index, index + size));
    index += size;
  }
  if (index < digits.length) parts.push(digits.slice(index));
  return parts.join(' ');
}

export function formatLocalPhone(raw, code = '+90') {
  const trimmed = String(raw || '').trim();
  if (!code) {
    const hasPlus = trimmed.startsWith('+');
    const digits = trimmed.replace(/\D/g, '').slice(0, hasPlus ? 15 : 16);
    if (!digits) return hasPlus ? '+' : '';
    const grouped = groupPhoneDigits(digits, [3, 3, 2, 2, 3]);
    return `${hasPlus ? '+' : ''}${grouped}`.slice(0, 20);
  }
  let digits = trimmed.replace(/\D/g, '');
  if (code === '+90') {
    if (digits.startsWith('0')) digits = digits.slice(1);
    digits = digits.slice(0, 10);
    return groupPhoneDigits(digits, [3, 3, 2, 2]);
  }
  const maxTotalDigits = Math.max(4, Math.min(13, 20 - code.length - 4));
  digits = digits.slice(0, maxTotalDigits);
  return groupPhoneDigits(digits, [3, 3, 4]).slice(0, 20 - code.length - 1).trimEnd();
}

export function composePhoneValue(code, localRaw) {
  const cleanCode = String(code || '').trim();
  const formattedLocal = formatLocalPhone(localRaw, cleanCode);
  if (!formattedLocal) return '';
  return cleanCode ? `${cleanCode} ${formattedLocal}` : formattedLocal;
}

export function bindPhoneFormatting(codeSelect, phoneInput) {
  if (!codeSelect || !phoneInput) return;
  const apply = ({ preserveCursor = false } = {}) => {
    const code = codeSelect.value;
    phoneInput.placeholder = code === '+90' ? '5XX XXX XX XX' : (code ? 'Numarayı girin' : '+Ülke kodu ve numara');
    const raw = phoneInput.value;
    const digitsBefore = preserveCursor
      ? raw.slice(0, phoneInput.selectionStart ?? raw.length).replace(/\D/g, '').length
      : null;
    const formatted = formatLocalPhone(raw, code);
    if (phoneInput.value !== formatted) phoneInput.value = formatted;
    if (preserveCursor && digitsBefore !== null && document.activeElement === phoneInput) {
      let seen = 0;
      let nextPos = formatted.length;
      for (let i = 0; i < formatted.length; i += 1) {
        if (/\d/.test(formatted[i])) seen += 1;
        if (seen >= digitsBefore) {
          nextPos = i + 1;
          break;
        }
      }
      if (digitsBefore === 0) nextPos = formatted.startsWith('+') ? 1 : 0;
      phoneInput.setSelectionRange(nextPos, nextPos);
    }
  };
  phoneInput.addEventListener('input', () => apply({ preserveCursor: true }));
  codeSelect.addEventListener('change', () => apply({ preserveCursor: false }));
  apply({ preserveCursor: false });
}

// ============================================================================
// Görseller, Oda Özellikleri & Ortak Bileşenler
// ============================================================================
export function roomImageForType(roomTypeName = '') {
  const normalized = roomTypeName.toLocaleLowerCase('tr-TR');
  if (normalized.includes('kral')) return './images/room-kral.jpg';
  if (normalized.includes('kampanya') || normalized.includes('paket')) return './images/room-kampanya.jpg';
  if (normalized.includes('suit')) return './images/room-suit.jpg';
  if (normalized.includes('deluxe')) return './images/room-deluxe.jpg';
  return './images/room-standart.jpg';
}

export function roomGalleryForType(room) {
  const primary = roomImageForType(room?.name || '');
  const gallery = [
    { src: primary, alt: `${room?.name || 'Oda'} ana görünümü`, caption: room?.name || 'Oda Görünümü' },
    { src: './images/hero-hotel.jpg', alt: 'Zeytin & Taş Butik Otel taş teras ve avlu', caption: 'Otel Avlusu & Teras' },
  ];
  const included = Array.isArray(room?.includedServices) ? room.includedServices : [];
  const seen = new Set(gallery.map((g) => g.src));
  for (const svc of included) {
    const src = serviceImageForName(svc.name, svc.category);
    if (!seen.has(src)) {
      seen.add(src);
      gallery.push({ src, alt: `${svc.name} ikramı`, caption: `${svc.name} (Dahil)` });
    }
  }
  if (gallery.length < 3) {
    const fallbackExtras = [
      { src: './images/service-breakfast.jpg', alt: 'Akdeniz serpme kahvaltı', caption: 'Ege Kahvaltı Deneyimi' },
      { src: './images/service-spa.jpg', alt: 'Taş hamam ve spa alanı', caption: 'Spa & Dinlenme Alanı' },
    ];
    for (const item of fallbackExtras) {
      if (!seen.has(item.src) && gallery.length < 4) {
        seen.add(item.src);
        gallery.push(item);
      }
    }
  }
  return gallery;
}

export function roomHighlightsForType(room) {
  const name = String(room?.name || '').toLocaleLowerCase('tr-TR');
  const highlights = [
    'Doğal Alaçatı kireçtaşı mimari ve keten tekstil',
    'Yüksek hızlı fiber Wi-Fi ve sessiz klima',
    'Özel duş, doğal zeytinyağlı banyo ürünleri',
    'Akıllı RFID kartlı oda erişimi ve emanet kasası',
  ];
  if (name.includes('kral') || name.includes('suit')) {
    highlights.unshift('Geniş panoramik teras ve ayrı oturma alanı');
  } else if (name.includes('deluxe') || name.includes('kampanya')) {
    highlights.unshift('Gün ışığı alan özel balkon ve dinlenme köşesi');
  } else {
    highlights.unshift('Zeytin bahçesine açılan sakin pencere düzeni');
  }
  return highlights;
}

export function serviceImageForName(serviceName = '', category = '') {
  const normalized = `${serviceName} ${category}`.toLocaleLowerCase('tr-TR');
  if (normalized.includes('spa') || normalized.includes('hamam')) return './images/service-spa.jpg';
  if (
    normalized.includes('otopark') ||
    normalized.includes('transfer') ||
    normalized.includes('tekne') ||
    normalized.includes('ulaşım') ||
    normalized.includes('ulasim') ||
    normalized.includes('vale')
  ) {
    return './images/service-parking.jpg';
  }
  return './images/service-breakfast.jpg';
}

export function details(rows) {
  const list = element('dl');
  for (const [label, value] of rows) {
    const row = element('div', undefined, 'detail-row');
    row.append(element('dt', label), element('dd', String(value)));
    list.append(row);
  }
  return list;
}

export function renderHeaderAuth({ onLogout } = {}) {
  const { user } = getSession();
  const loginLink = byId('header-login-link');
  const userPill = byId('header-user-pill');
  const logoutBtn = byId('header-logout-btn');
  const navReservations = byId('nav-reservation-link');

  if (loginLink) {
    loginLink.hidden = Boolean(user);
    const currentPath = `${window.location.pathname}${window.location.search}`;
    loginLink.href = `./giris.html?next=${encodeURIComponent(currentPath)}`;
  }
  if (userPill) {
    userPill.hidden = !user;
    userPill.textContent = user ? (user.firstName || user.username || 'Misafir') : '';
  }
  if (logoutBtn) {
    logoutBtn.hidden = !user;
    if (!logoutBtn.dataset.bound) {
      logoutBtn.dataset.bound = '1';
      logoutBtn.addEventListener('click', () => {
        clearStoredSession();
        renderHeaderAuth({ onLogout });
        if (typeof onLogout === 'function') onLogout();
      });
    }
  }
  if (navReservations) {
    navReservations.classList.toggle('has-session', Boolean(user));
  }
}

export function renderServicesEditor({
  container,
  services,
  includedIds,
  quantities,
  onChange,
}) {
  if (!container) return;
  container.replaceChildren();
  if (!services.length) {
    container.append(element('p', 'Şu anda listelenecek ek hizmet bulunmuyor.', 'muted'));
    return;
  }

  const sorted = [...services].sort((a, b) => {
    const aInc = includedIds.has(a.id) ? 0 : 1;
    const bInc = includedIds.has(b.id) ? 0 : 1;
    return aInc - bInc;
  });

  for (const service of sorted) {
    const isIncluded = includedIds.has(service.id);
    const row = element('div', undefined, `service-row${isIncluded ? ' included' : ''}`);

    const thumb = document.createElement('img');
    thumb.src = serviceImageForName(service.name, service.category);
    thumb.alt = `${service.name} görseli`;
    thumb.className = 'service-thumb';
    thumb.loading = 'lazy';

    const description = element('div', undefined, 'service-desc');
    if (service.category) {
      description.append(element('span', service.category, 'service-category-badge'));
    }
    description.append(element('strong', service.name));
    if (service.description) {
      description.append(element('p', service.description, 'muted'));
    }

    if (isIncluded) {
      const priceNote = element('p', undefined, 'muted');
      const strike = element('span', `Normalde ${money.format(Number(service.unitPrice))}`, 'strike-price');
      const freeText = element('span', ' · Odaya Dahil Ücretsiz (0,00 ₺)');
      priceNote.append(strike, freeText);
      description.append(priceNote);
      row.append(thumb, description, element('span', '✓ Odaya Dahil', 'included-badge'));
    } else {
      description.append(element('p', `${money.format(Number(service.unitPrice))} / adet`, 'muted'));
      const currentQty = Math.min(100, Math.max(0, Number(quantities[String(service.id)]) || 0));
      const inputId = `service-qty-${service.id}`;
      const qtyWrap = element('div', undefined, 'service-qty-wrap');
      const label = element('label', 'Adet', 'service-qty-label');
      label.htmlFor = inputId;

      const stepper = element('div', undefined, 'service-stepper');
      stepper.setAttribute('role', 'group');
      stepper.setAttribute('aria-label', `${service.name} adet seçimi`);

      const minusBtn = element('button', '−', 'stepper-btn');
      minusBtn.type = 'button';
      minusBtn.setAttribute('aria-label', `${service.name} adedini azalt`);

      const input = element('input');
      input.id = inputId;
      input.type = 'number';
      input.min = '0';
      input.max = '100';
      input.step = '1';
      input.inputMode = 'numeric';
      input.value = String(currentQty);
      input.setAttribute('aria-label', `${service.name} adedi`);

      const plusBtn = element('button', '+', 'stepper-btn');
      plusBtn.type = 'button';
      plusBtn.setAttribute('aria-label', `${service.name} adedini artır`);

      const syncButtons = (qty) => {
        minusBtn.disabled = qty <= 0;
        plusBtn.disabled = qty >= 100;
      };
      const commitQty = (qty) => {
        input.value = String(qty);
        input.setCustomValidity('');
        clearFieldInvalid(input);
        if (qty > 0) quantities[String(service.id)] = qty;
        else delete quantities[String(service.id)];
        syncButtons(qty);
        if (typeof onChange === 'function') onChange();
      };
      const stepBy = (delta) => {
        const parsed = Number(input.value);
        const base = input.value !== '' && Number.isInteger(parsed)
          ? Math.min(100, Math.max(0, parsed))
          : (Number(quantities[String(service.id)]) || 0);
        commitQty(Math.min(100, Math.max(0, base + delta)));
      };

      syncButtons(currentQty);
      minusBtn.addEventListener('click', () => stepBy(-1));
      plusBtn.addEventListener('click', () => stepBy(1));
      input.addEventListener('input', () => {
        const qty = Number(input.value);
        const valid = input.value !== '' && Number.isInteger(qty) && qty >= 0 && qty <= 100;
        input.setCustomValidity(valid ? '' : '0 ile 100 arasında tam sayı girin.');
        if (valid) {
          clearFieldInvalid(input);
          if (qty > 0) quantities[String(service.id)] = qty;
          else delete quantities[String(service.id)];
          syncButtons(qty);
          if (typeof onChange === 'function') onChange();
        }
      });

      stepper.append(minusBtn, input, plusBtn);
      qtyWrap.append(label, stepper);
      row.append(thumb, description, qtyWrap);
    }

    container.append(row);
  }
}

export function setPasswordToggleState(button, input, visible) {
  if (!button || !input) return;
  input.type = visible ? 'text' : 'password';
  button.textContent = visible ? 'Gizle' : 'Göster';
  button.setAttribute('aria-pressed', String(visible));
  button.setAttribute('aria-label', visible ? 'Parolayı gizle' : 'Parolayı göster');
}

export function bindPasswordToggles(root = document) {
  for (const button of root.querySelectorAll('[data-password-toggle]')) {
    button.addEventListener('click', () => {
      const input = byId(button.dataset.passwordToggle);
      setPasswordToggleState(button, input, input?.type === 'password');
    });
  }
}
