// ============================================================================
// Oturum / İstek Yardımcıları
// ============================================================================
const byId = (id) => document.getElementById(id);
const money = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' });
const dateFormat = new Intl.DateTimeFormat('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' });
const state = {
  token: '',
  user: null,
  session: 0,
  searchVersion: 0,
  search: null,
  rooms: [],
  selectedRoom: null,
  services: [],
  quantities: new Map(),
  hold: null,
  busy: new Set(),
  requests: new Set(),
};

class CancelledRequest extends Error {}

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function notify(message, tone = 'info') {
  const feedback = byId('feedback');
  feedback.className = `notice ${tone}`;
  feedback.textContent = message;
  feedback.hidden = false;
}

function reportError(error) {
  if (!(error instanceof CancelledRequest)) {
    notify(error.message || 'İşlem tamamlanamadı. Lütfen yeniden deneyin.', 'error');
  }
}

async function request(path, { method = 'GET', body, authenticated = true } = {}) {
  const session = state.session;
  const controller = new AbortController();
  state.requests.add(controller);
  const headers = {};
  if (authenticated && state.token) headers.Authorization = `Bearer ${state.token}`;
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
    if (session !== state.session) throw new CancelledRequest();
    if (!response.ok) {
      if (authenticated && response.status === 401) clearSession();
      const error = new Error(data?.error?.message || `İstek tamamlanamadı (${response.status}).`);
      error.status = response.status;
      error.code = data?.error?.code;
      throw error;
    }
    return data;
  } catch (error) {
    if (error.name === 'AbortError' || session !== state.session && !error.status) {
      throw new CancelledRequest();
    }
    if (error instanceof TypeError) {
      throw new Error('Sunucuya ulaşılamadı. Bağlantınızı kontrol edip işlemi yeniden deneyin.');
    }
    throw error;
  } finally {
    state.requests.delete(controller);
  }
}

async function action(key, button, work) {
  if (state.busy.has(key)) return;
  const session = state.session;
  state.busy.add(key);
  button.disabled = true;
  renderButtons();
  try {
    await work();
  } catch (error) {
    reportError(error);
  } finally {
    // Eski oturumun tamamlanan işi yeni oturumun düğmelerini değiştiremez.
    if (session === state.session) {
      state.busy.delete(key);
      button.disabled = false;
      renderButtons();
    }
  }
}

function formatDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
  if (!match) return '—';
  return dateFormat.format(new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

function details(rows) {
  const list = element('dl');
  for (const [label, value] of rows) {
    const row = element('div', undefined, 'detail-row');
    row.append(element('dt', label), element('dd', String(value)));
    list.append(row);
  }
  return list;
}

function renderButtons() {
  byId('hold-button').disabled = !state.selectedRoom || !!state.hold || state.busy.has('hold');
  const expired = !state.hold || Date.parse(state.hold.expiresAt) <= Date.now();
  byId('submit-request-button').disabled = expired || state.busy.has('hold');
  byId('abandon-button').disabled = !state.hold || state.busy.has('hold');
  byId('login-button').disabled = state.busy.has('auth');
  byId('register-button').disabled = state.busy.has('auth');
}

function renderAccount() {
  byId('account-forms').hidden = !!state.user;
  byId('logout-button').hidden = !state.user;
  byId('history-section').hidden = !state.user;
  const username = state.user?.username || state.user?.firstName || 'Müşteri';
  byId('account-status').textContent = state.user
    ? `${username} olarak giriş yaptınız.`
    : 'Rezervasyon talebi göndermek ve durumunu görmek için giriş yapın.';
}

function clearSession() {
  state.session += 1;
  for (const controller of state.requests) controller.abort();
  state.requests.clear();
  state.busy.clear();
  state.token = '';
  state.user = null;
  state.searchVersion += 1;
  state.search = null;
  state.rooms = [];
  state.selectedRoom = null;
  state.services = [];
  state.quantities.clear();
  state.hold = null;
  for (const id of ['rooms', 'services', 'history', 'receipt-details', 'hold-details']) {
    byId(id).replaceChildren();
  }
  byId('receipt-section').hidden = true;
  byId('services-section').hidden = true;
  byId('login-form').reset();
  byId('register-form').reset();
  byId('search-button').disabled = false;
  byId('refresh-history').disabled = false;
  byId('search-summary').textContent = 'Yeni arama yaparak devam edebilirsiniz.';
  for (const button of document.querySelectorAll('.showcase-cta')) {
  button.addEventListener('click', () => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    byId('search-heading').scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'center' });
    byId('check-in').focus({ preventScroll: true });
  });
}

renderAccount();
  renderSelection();
  renderHold();
}

function setAuthMode(register) {
  byId('login-form').hidden = register;
  byId('register-form').hidden = !register;
  byId('show-login').setAttribute('aria-pressed', String(!register));
  byId('show-register').setAttribute('aria-pressed', String(register));
}

// ============================================================================
// Arama & Oda Seçimi
// ============================================================================
function roomImageForType(roomTypeName = '') {
  const normalized = roomTypeName.toLocaleLowerCase('tr-TR');
  if (normalized.includes('suit')) return './images/room-suit.jpg';
  if (normalized.includes('deluxe')) return './images/room-deluxe.jpg';
  if (normalized.includes('standart')) return './images/room-standart.jpg';
  return './images/room-standart.jpg';
}

function serviceImageForName(serviceName = '') {
  const normalized = serviceName.toLocaleLowerCase('tr-TR');
  if (normalized.includes('spa')) return './images/service-spa.jpg';
  if (normalized.includes('otopark')) return './images/service-parking.jpg';
  if (normalized.includes('kahvalt')) return './images/service-breakfast.jpg';
  return './images/service-breakfast.jpg';
}

function nightCount(search) {
  if (!search?.checkIn || !search?.checkOut) return 0;
  const start = Date.parse(`${search.checkIn}T12:00:00Z`);
  const end = Date.parse(`${search.checkOut}T12:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  return Math.round((end - start) / 86400000);
}

function renderSelection() {
  const target = byId('selection');
  target.replaceChildren();
  byId('estimate').hidden = !state.selectedRoom;
  byId('estimate-note').hidden = !state.selectedRoom;
  if (!state.selectedRoom || !state.search) {
    target.append(element('p', 'Devam etmek için müsait bir oda seçin.', 'muted'));
    renderButtons();
    return;
  }
  const room = state.selectedRoom;
  target.append(details([
    ['Oda', `${room.roomNumber} / ${room.roomTypeName}`],
    ['Giriş', formatDate(state.search.checkIn)],
    ['Çıkış', formatDate(state.search.checkOut)],
    ['Kişi', `${state.search.adults} yetişkin, ${state.search.children} çocuk`],
    ['Oda tutarı', money.format(Number(room.roomPrice))],
  ]));
  let estimate = Number(room.roomPrice);
  for (const service of state.services) {
    estimate += Number(service.unitPrice) * (state.quantities.get(service.id) || 0);
  }
  byId('estimate').textContent = `Tahmini toplam ${money.format(estimate)}`;
  renderButtons();
}

function renderRooms() {
  const target = byId('rooms');
  target.replaceChildren();
  const nights = nightCount(state.search);
  for (const room of state.rooms) {
    const selected = room.roomId === state.selectedRoom?.roomId;
    const row = element('article', undefined, `room-option${selected ? ' selected' : ''}`);
    const thumb = document.createElement('img');
    thumb.src = roomImageForType(room.roomTypeName);
    thumb.alt = `${room.roomTypeName} görseli`;
    thumb.className = 'room-thumb';
    thumb.loading = 'lazy';

    const description = element('div', undefined, 'room-info');
    const totalPrice = Number(room.roomPrice);
    const badges = element('div', undefined, 'room-badges');
    badges.append(element('span', `${room.capacity} kişiye kadar`, 'room-badge'));
    if (nights > 0 && Number.isFinite(totalPrice)) {
      badges.append(element('span', `Gece ${money.format(totalPrice / nights)}`, 'room-badge'));
    }
    badges.append(element('span', `Toplam ${money.format(totalPrice)}`, 'room-badge room-badge-price'));

    description.append(
      element('h3', room.roomTypeName),
      element('p', `Oda ${room.roomNumber}`),
      badges,
    );
    const actions = element('div', undefined, 'room-action');
    const button = element('button', selected ? 'Seçildi' : 'Bu odayı seç', 'secondary');
    button.type = 'button';
    button.setAttribute('aria-pressed', String(selected));
    button.setAttribute('aria-label', `Oda ${room.roomNumber}, ${room.roomTypeName} seç`);
    button.addEventListener('click', () => {
      state.selectedRoom = room;
      renderRooms();
      renderSelection();
      byId('services-section').hidden = !state.services.length;
    });
    actions.append(element('span', money.format(totalPrice), 'price'), button);
    row.append(thumb, description, actions);
    target.append(row);
  }
}

function renderServices() {
  const target = byId('services');
  target.replaceChildren();
  for (const service of state.services) {
    const row = element('div', undefined, 'service-row');
    const thumb = document.createElement('img');
    thumb.src = serviceImageForName(service.name);
    thumb.alt = `${service.name} görseli`;
    thumb.className = 'service-thumb';
    thumb.loading = 'lazy';

    const description = element('div');
    description.append(element('strong', service.name), element('p', `${money.format(Number(service.unitPrice))} / adet`, 'muted'));
    const label = element('label', 'Adet');
    const input = element('input');
    input.type = 'number';
    input.min = '0';
    input.max = '100';
    input.step = '1';
    input.value = String(state.quantities.get(service.id) || 0);
    input.setAttribute('aria-label', `${service.name} adedi`);
    input.addEventListener('input', () => {
      const quantity = Number(input.value);
      const valid = input.value !== '' && Number.isInteger(quantity) && quantity >= 0 && quantity <= 100;
      input.setCustomValidity(valid ? '' : '0 ile 100 arasında bir tam sayı girin.');
      if (valid) {
        state.quantities.set(service.id, quantity);
        renderSelection();
      }
    });
    label.append(input);
    row.append(thumb, description, label);
    target.append(row);
  }
}

async function loadServices() {
  const data = await request('/booking/services', { authenticated: false });
  state.services = data?.items || [];
  renderServices();
  byId('services-section').hidden = !state.selectedRoom || !state.services.length;
}

// ============================================================================
// 5 Dakikalık Oda Kilidi & Geri Sayım
// ============================================================================
function checkedHold(hold) {
  if (!hold) return null;
  if (typeof hold.id !== 'string' || !/^[a-f0-9]{32}$/.test(hold.id)
      || !Number.isFinite(Date.parse(hold.expiresAt))
      || !Number.isFinite(Number(hold.totalPrice)) || Number(hold.totalPrice) < 0) {
    throw new Error('Oda ayırma bilgisi okunamadı. Güncel durum için tekrar giriş yapın.');
  }
  return hold;
}

function renderHold() {
  byId('hold-section').hidden = !state.hold;
  byId('hold-details').replaceChildren();
  if (state.hold) {
    const hold = state.hold;
    const rows = [
      ['Oda', `#${hold.roomId}`],
      ['Giriş', formatDate(hold.checkIn)],
      ['Çıkış', formatDate(hold.checkOut)],
      ['Oda tutarı', money.format(Number(hold.roomPrice))],
    ];
    for (const service of hold.services || []) {
      rows.push([`${service.name} × ${service.quantity}`, money.format(Number(service.unitPrice) * Number(service.quantity))]);
    }
    rows.push(['Toplam', money.format(Number(hold.totalPrice))]);
    byId('hold-details').append(details(rows));
    byId('hold-deadline').textContent = `Son gönderim saati ${new Date(hold.expiresAt).toLocaleTimeString('tr-TR')}`;
  }
  updateCountdown();
  renderButtons();
}

function updateCountdown() {
  if (!state.hold) return;
  const seconds = Math.max(0, Math.ceil((Date.parse(state.hold.expiresAt) - Date.now()) / 1000));
  byId('countdown').textContent = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  byId('countdown').classList.toggle('expiring', seconds <= 60);
  if (seconds === 0) {
    // Tarayıcı sayacı gösterir. Son gönderim saatini MySQL denetler.
    state.hold = null;
    state.selectedRoom = null;
    byId('hold-section').hidden = true;
    byId('hold-details').replaceChildren();
    renderRooms();
    renderSelection();
    notify('Oda ayırma süresi doldu. Güncel müsaitliği arayıp yeniden oda seçin.', 'warning');
  }
}

async function refreshHold() {
  const data = await request('/booking/holds/current');
  state.hold = checkedHold(data?.hold);
  renderHold();
}

// ============================================================================
// Geçmiş
// ============================================================================
function reservationDetails(reservation) {
  return details([
    ['Rezervasyon kodu', reservation.code],
    ['Oda', `#${reservation.roomId}`],
    ['Giriş', formatDate(reservation.checkIn)],
    ['Çıkış', formatDate(reservation.checkOut)],
    ['Toplam', money.format(Number(reservation.totalPrice))],
  ]);
}

async function loadHistory() {
  const data = await request('/booking/reservations');
  const target = byId('history');
  target.replaceChildren();
  const items = data?.items || [];
  if (!items.length) target.append(element('p', 'Henüz bir rezervasyonunuz bulunmuyor.', 'muted'));
  const statusLabels = { Onaylandi: 'Onaylandı', Beklemede: 'Resepsiyon onayı bekliyor', Iptal: 'İptal edildi', GirisYapildi: 'Giriş yapıldı', Tamamlandi: 'Tamamlandı' };
  for (const reservation of items) {
    const article = element('article', undefined, 'history-item');
    const content = element('div');
    content.append(element('h3', reservation.code), reservationDetails(reservation));
    article.append(content, element('p', statusLabels[reservation.status] ?? reservation.status, 'muted'));
    target.append(article);
  }
}

async function authenticate(form, registration) {
  const body = Object.fromEntries(new FormData(form));
  for (const key of Object.keys(body)) if (key !== 'password') body[key] = body[key].trim();
  const data = await request(registration ? '/customer-auth/register' : '/customer-auth/login', {
    method: 'POST', body, authenticated: false,
  });
  form.reset();
  // Müşteri tokenı bu sayfanın belleğinde tutulur.
  state.token = data.token;
  state.user = data.user;
  for (const button of document.querySelectorAll('.showcase-cta')) {
  button.addEventListener('click', () => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    byId('search-heading').scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'center' });
    byId('check-in').focus({ preventScroll: true });
  });
}

renderAccount();
  notify('Giriş yapıldı. Seçiminizle devam edebilirsiniz.', 'success');
  await Promise.all([refreshHold(), loadHistory()]);
}

function invalidateSearch() {
  state.searchVersion += 1;
  state.rooms = [];
  state.search = null;
  state.selectedRoom = null;
  byId('rooms').replaceChildren();
  byId('services-section').hidden = true;
  byId('search-summary').textContent = 'Tarih ve kişi seçiminizle yeniden arama yapın.';
  renderSelection();
}

byId('search-form').addEventListener('input', invalidateSearch);
byId('search-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const formData = new FormData(form);
  const search = {
    checkIn: formData.get('checkIn'), checkOut: formData.get('checkOut'),
    adults: Number(formData.get('adults')), children: Number(formData.get('children')),
  };
  if (search.checkOut <= search.checkIn) {
    notify('Çıkış tarihi giriş tarihinden sonra olmalıdır.', 'error');
    byId('check-out').focus();
    return;
  }
  invalidateSearch();
  const searchVersion = state.searchVersion;
  action('search', byId('search-button'), async () => {
    byId('search-summary').textContent = 'Müsait odalar aranıyor…';
    const data = await request(`/booking/availability?${new URLSearchParams(search)}`, { authenticated: false });
    if (searchVersion !== state.searchVersion) return;
    state.search = search;
    state.rooms = data?.items || [];
    byId('search-summary').textContent = state.rooms.length
      ? `${state.rooms.length} müsait oda bulundu. Fiyatlar seçtiğiniz konaklamanın oda toplamıdır.`
      : 'Bu tarih ve kişi sayısına uygun oda bulunamadı. Tarihlerinizi değiştirebilirsiniz.';
    renderRooms();
    if (!state.services.length) await loadServices();
  });
});

byId('hold-button').addEventListener('click', () => {
  if (!state.selectedRoom || !state.search || state.hold) return;
  if (!state.user) {
    notify('Odayı ayırmak için müşteri hesabınızla giriş yapın.');
    byId('account-heading').scrollIntoView({ block: 'center' });
    byId('login-form').querySelector('input').focus();
    return;
  }
  for (const input of byId('services').querySelectorAll('input')) if (!input.reportValidity()) return;
  const payload = {
    roomId: state.selectedRoom.roomId, ...state.search,
    services: [...state.quantities].filter(([, quantity]) => quantity > 0).map(([serviceId, quantity]) => ({ serviceId, quantity })),
  };
  action('hold', byId('hold-button'), async () => {
    try {
      const data = await request('/booking/holds', { method: 'POST', body: payload });
      state.hold = checkedHold(data.hold);
      byId('receipt-section').hidden = true;
      byId('receipt-details').replaceChildren();
      renderHold();
      notify('Tutarı kontrol edin ve süre dolmadan talebinizi gönderin.', 'success');
      byId('hold-heading').focus();
    } catch (error) {
      if (error.status === 409) {
        await refreshHold();
        state.selectedRoom = null;
        state.rooms = [];
        renderRooms();
        renderSelection();
        byId('search-summary').textContent = 'Müsaitlik değişti. Güncel durum için yeniden arama yapın.';
      }
      throw error;
    }
  });
});

// ============================================================================
// Talebi Gönderme
// ============================================================================
byId('submit-request-button').addEventListener('click', () => {
  updateCountdown();
  if (!state.hold) return;
  const holdId = state.hold.id;
  action('hold', byId('submit-request-button'), async () => {
    try {
      // Aynı oda tutma kodu tekrar gönderilirse sunucu ilk talebi döndürür.
      const data = await request(`/booking/holds/${encodeURIComponent(holdId)}/confirm`, { method: 'POST' });
      state.hold = null;
      state.quantities.clear();
      invalidateSearch();
      renderServices();
      renderHold();
      byId('receipt-details').replaceChildren(reservationDetails(data.reservation));
      byId('receipt-section').hidden = false;
      byId('receipt-heading').focus();
      notify('Talebiniz alındı. Güncel durum Rezervasyonlarım bölümünde yer alıyor.', 'success');
      await loadHistory();
    } catch (error) {
      if (error.status === 409 || error.status === 410 || error.status === 404) await refreshHold();
      throw error;
    }
  });
});

byId('abandon-button').addEventListener('click', () => {
  if (!state.hold) return;
  const holdId = state.hold.id;
  action('hold', byId('abandon-button'), async () => {
    try {
      await request(`/booking/holds/${encodeURIComponent(holdId)}`, { method: 'DELETE' });
    } catch (error) {
      if (![404, 409, 410].includes(error.status)) throw error;
    }
    state.hold = null;
    state.selectedRoom = null;
    state.rooms = [];
    renderRooms();
    renderSelection();
    renderHold();
    notify('Oda ayırma işlemi sona erdi. Yeniden arama yapabilirsiniz.');
  });
});

for (const [id, registration] of [['login-form', false], ['register-form', true]]) {
  byId(id).addEventListener('submit', (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (form.reportValidity()) action('auth', form.querySelector('button'), () => authenticate(form, registration));
  });
}
byId('show-login').addEventListener('click', () => setAuthMode(false));
byId('show-register').addEventListener('click', () => setAuthMode(true));
byId('logout-button').addEventListener('click', () => {
  clearSession();
  notify('Çıkış yaptınız. Geçici oda ayırma sunucudaki süresi dolunca sona erer.');
});
byId('refresh-history').addEventListener('click', () => action('history', byId('refresh-history'), loadHistory));

function localDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
const hotelDateParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit',
}).formatToParts(new Date());
const hotelDate = Object.fromEntries(hotelDateParts.map(({ type, value }) => [type, value]));
const today = new Date(Number(hotelDate.year), Number(hotelDate.month) - 1, Number(hotelDate.day), 12);
byId('check-in').min = localDate(today);
byId('check-in').value = localDate(today);
today.setDate(today.getDate() + 1);
byId('check-out').min = localDate(today);
byId('check-out').value = localDate(today);
byId('check-in').addEventListener('change', () => {
  const nextDate = new Date(`${byId('check-in').value}T12:00:00`);
  if (Number.isNaN(nextDate.getTime())) return;
  nextDate.setDate(nextDate.getDate() + 1);
  byId('check-out').min = localDate(nextDate);
  if (byId('check-out').value <= byId('check-in').value) byId('check-out').value = localDate(nextDate);
});
for (const button of document.querySelectorAll('.showcase-cta')) {
  button.addEventListener('click', () => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    byId('search-heading').scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'center' });
    byId('check-in').focus({ preventScroll: true });
  });
}

renderAccount();
renderSelection();
setInterval(updateCountdown, 1000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) updateCountdown();
});
window.addEventListener('pagehide', clearSession);
