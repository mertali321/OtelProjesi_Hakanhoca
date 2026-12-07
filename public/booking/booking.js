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
  showcaseRooms: [],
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

async function request(path, { method = 'GET', body, authenticated = true, clearSessionOnUnauthorized = true } = {}) {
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
      if (authenticated && response.status === 401 && clearSessionOnUnauthorized) clearSession();
      const error = new Error(data?.error?.message || `İstek tamamlanamadı (${response.status}).`);
      error.status = response.status;
      error.code = data?.error?.code;
      throw error;
    }
    return data;
  } catch (error) {
    if (error.name === 'AbortError' || (session !== state.session && !error.status)) {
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
  if (button) button.disabled = true;
  renderButtons();
  try {
    await work();
  } catch (error) {
    reportError(error);
  } finally {
    // Eski oturumun tamamlanan işi yeni oturumun düğmelerini değiştiremez.
    if (session === state.session) {
      state.busy.delete(key);
      if (button) button.disabled = false;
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
  byId('submit-request-button').disabled = !state.hold || Date.parse(state.hold.expiresAt) <= Date.now() || state.busy.has('hold');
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
    : 'Rezervasyon işlemini tamamlamak ve rezervasyonlarınızı görmek için giriş yapın.';
}

function releaseHoldOnLeave() {
  if (state.hold && state.token) {
    fetch(`/api/v1/booking/holds/${encodeURIComponent(state.hold.id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${state.token}` },
      keepalive: true,
    }).catch(() => {});
  }
}

function clearSession() {
  state.session += 1;
  for (const controller of state.requests) controller.abort();
  state.requests.clear();
  state.busy.clear();
  state.token = '';
  state.user = null;
  state.selectedRoom = null;
  state.quantities.clear();
  state.hold = null;
  for (const id of ['history', 'receipt-details', 'hold-details']) {
    byId(id).replaceChildren();
  }
  byId('receipt-section').hidden = true;
  byId('services-section').hidden = true;
  byId('login-form').reset();
  byId('register-form').reset();
  byId('search-button').disabled = false;
  byId('refresh-history').disabled = false;

  renderAccount();
  renderRooms();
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
// Görsel Eşleştirme & Vitrin
// ============================================================================
function roomImageForType(roomTypeName = '') {
  const normalized = roomTypeName.toLocaleLowerCase('tr-TR');
  if (normalized.includes('kral')) return './images/room-kral.jpg';
  if (normalized.includes('kampanya') || normalized.includes('paket')) return './images/room-kampanya.jpg';
  if (normalized.includes('suit')) return './images/room-suit.jpg';
  if (normalized.includes('deluxe')) return './images/room-deluxe.jpg';
  return './images/room-standart.jpg';
}

function serviceImageForName(serviceName = '', category = '') {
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

function scrollToSearch() {
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  byId('search-heading').scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'center' });
  byId('check-in').focus({ preventScroll: true });
}

function renderShowcaseRooms() {
  const target = byId('showcase-rooms');
  target.replaceChildren();
  if (!state.showcaseRooms.length) {
    target.append(element('p', 'Oda koleksiyonu şu anda yüklenemedi.', 'muted'));
    return;
  }

  for (const room of state.showcaseRooms) {
    const card = element('article', undefined, 'showcase-card');

    const media = element('div', undefined, 'showcase-media');
    const img = document.createElement('img');
    img.src = roomImageForType(room.name);
    img.alt = `${room.name} görseli`;
    img.loading = 'lazy';
    media.append(img);

    const body = element('div', undefined, 'showcase-body');
    if (room.campaignBadge) {
      body.append(element('span', room.campaignBadge, 'campaign-badge'));
    }

    const titleRow = element('div', undefined, 'showcase-title-row');
    const priceTag = element('span', `${money.format(Number(room.defaultPrice))} `, 'price-tag');
    priceTag.append(element('small', '/ gece'));
    titleRow.append(element('h3', room.name), priceTag);
    body.append(titleRow);

    if (room.description) {
      body.append(element('p', room.description, 'muted'));
    }

    const specs = element('ul', undefined, 'spec-pills');
    specs.setAttribute('aria-label', `${room.name} özellikleri`);
    if (room.squareMeters != null) {
      specs.append(element('li', `${room.squareMeters} m²`));
    }
    specs.append(
      element('li', `${room.capacity} Misafir`),
      element('li', `${room.bedCount} Yatak`),
    );
    body.append(specs);

    if (Array.isArray(room.includedServices) && room.includedServices.length) {
      const includedWrap = element('div', undefined, 'included-badges');
      for (const svc of room.includedServices) {
        includedWrap.append(element('span', `✓ ${svc.name} Ücretsiz`, 'included-badge'));
      }
      body.append(includedWrap);
    }

    const cta = element('button', 'Müsaitliği kontrol et', 'secondary showcase-cta');
    cta.type = 'button';
    cta.addEventListener('click', scrollToSearch);
    body.append(cta);

    card.append(media, body);
    target.append(card);
  }
}

function renderShowcaseServices() {
  const target = byId('showcase-services');
  target.replaceChildren();
  if (!state.services.length) {
    target.append(element('p', 'Hizmetler şu anda yüklenemedi.', 'muted'));
    return;
  }

  for (const service of state.services) {
    const card = element('article', undefined, 'showcase-card');

    const media = element('div', undefined, 'showcase-media');
    const img = document.createElement('img');
    img.src = serviceImageForName(service.name, service.category);
    img.alt = `${service.name} görseli`;
    img.loading = 'lazy';
    media.append(img);

    const body = element('div', undefined, 'showcase-body');
    if (service.category) {
      body.append(element('span', service.category, 'service-category-badge'));
    }
    body.append(element('h3', service.name));
    if (service.description) {
      body.append(element('p', service.description, 'muted'));
    }

    const footer = element('div', undefined, 'showcase-service-footer');
    footer.append(
      element('span', 'Birim Ücret', 'muted'),
      element('span', money.format(Number(service.unitPrice)), 'price-tag'),
    );
    body.append(footer);

    card.append(media, body);
    target.append(card);
  }
}

// ============================================================================
// Arama & Oda Türü Seçimi
// ============================================================================
function nightCount(search) {
  if (!search?.checkIn || !search?.checkOut) return 0;
  const start = Date.parse(`${search.checkIn}T12:00:00Z`);
  const end = Date.parse(`${search.checkOut}T12:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  return Math.round((end - start) / 86400000);
}

function getIncludedServiceIds(room = state.selectedRoom) {
  return new Set((room?.includedServices || []).map((s) => s.id));
}

function renderSelection() {
  const target = byId('selection');
  target.replaceChildren();
  byId('estimate').hidden = !state.selectedRoom;
  byId('estimate-note').hidden = !state.selectedRoom;
  if (!state.selectedRoom || !state.search) {
    target.append(element('p', 'Devam etmek için uygun bir oda türü seçin.', 'muted'));
    renderButtons();
    return;
  }
  const room = state.selectedRoom;
  const rows = [
    ['Oda Türü', room.name],
    ['Giriş', formatDate(state.search.checkIn)],
    ['Çıkış', formatDate(state.search.checkOut)],
    ['Kişi', `${state.search.adults} yetişkin, ${state.search.children} çocuk`],
    ['Oda tutarı', money.format(Number(room.roomPrice))],
  ];
  for (const inc of room.includedServices || []) {
    rows.push([`${inc.name} (Dahil)`, 'Ücretsiz (0,00 ₺)']);
  }
  target.append(details(rows));

  const includedIds = getIncludedServiceIds(room);
  let estimate = Number(room.roomPrice);
  for (const service of state.services) {
    if (!includedIds.has(service.id)) {
      estimate += Number(service.unitPrice) * (state.quantities.get(service.id) || 0);
    }
  }
  byId('estimate').textContent = `Tahmini toplam ${money.format(estimate)}`;
  renderButtons();
}

function renderRooms() {
  const target = byId('rooms');
  target.replaceChildren();
  const nights = nightCount(state.search);

  for (const room of state.rooms) {
    const isAvailable = room.available !== false;
    const selected = isAvailable && room.id === state.selectedRoom?.id;
    const row = element(
      'article',
      undefined,
      `room-option${selected ? ' selected' : ''}${!isAvailable ? ' unavailable' : ''}`,
    );

    const thumb = document.createElement('img');
    thumb.src = roomImageForType(room.name);
    thumb.alt = `${room.name} görseli`;
    thumb.className = 'room-thumb';
    thumb.loading = 'lazy';

    const description = element('div', undefined, 'room-info');
    if (room.campaignBadge) {
      description.append(element('span', room.campaignBadge, 'campaign-badge'));
    }
    description.append(element('h3', room.name));
    if (room.description) {
      description.append(element('p', room.description, 'muted'));
    }

    const totalPrice = Number(room.roomPrice ?? room.defaultPrice);
    const badges = element('div', undefined, 'room-badges');
    badges.append(
      element('span', `${room.capacity} kişiye kadar`, 'room-badge'),
      element('span', `${room.bedCount} yatak`, 'room-badge'),
    );
    if (room.squareMeters != null) {
      badges.append(element('span', `${room.squareMeters} m²`, 'room-badge'));
    }
    if (nights > 0 && Number.isFinite(totalPrice)) {
      badges.append(element('span', `Gece ${money.format(totalPrice / nights)}`, 'room-badge'));
    }
    badges.append(element('span', `Toplam ${money.format(totalPrice)}`, 'room-badge room-badge-price'));
    description.append(badges);

    if (Array.isArray(room.includedServices) && room.includedServices.length) {
      const includedWrap = element('div', undefined, 'included-badges');
      for (const svc of room.includedServices) {
        includedWrap.append(element('span', `✓ ${svc.name} Ücretsiz`, 'included-badge'));
      }
      description.append(includedWrap);
    }

    const actions = element('div', undefined, 'room-action');
    actions.append(element('span', money.format(totalPrice), 'price'));

    if (isAvailable) {
      const button = element('button', selected ? 'Seçildi' : 'Bu Oda Türünü Seç', 'secondary');
      button.type = 'button';
      button.setAttribute('aria-pressed', String(selected));
      button.setAttribute('aria-label', `${room.name} seç`);
      button.addEventListener('click', () => {
        state.selectedRoom = room;
        renderRooms();
        renderServices();
        renderSelection();
        byId('services-section').hidden = !state.services.length;
      });
      actions.append(button);
    } else {
      actions.append(element('span', 'Bu tarihlerde rezervasyon için uygun oda kalmamıştır', 'unavailable-badge'));
    }

    row.append(thumb, description, actions);
    target.append(row);
  }
}

function renderServices() {
  const target = byId('services');
  target.replaceChildren();
  const includedIds = getIncludedServiceIds();

  const sortedServices = [...state.services].sort((a, b) => {
    const aInc = includedIds.has(a.id) ? 0 : 1;
    const bInc = includedIds.has(b.id) ? 0 : 1;
    return aInc - bInc;
  });

  for (const service of sortedServices) {
    const isIncluded = includedIds.has(service.id);
    const row = element('div', undefined, `service-row${isIncluded ? ' included' : ''}`);

    const thumb = document.createElement('img');
    thumb.src = serviceImageForName(service.name, service.category);
    thumb.alt = `${service.name} görseli`;
    thumb.className = 'service-thumb';
    thumb.loading = 'lazy';

    const description = element('div');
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
      const freeText = element('span', '· Paketinizde Ücretsiz (0,00 ₺)');
      priceNote.append(strike, freeText);
      description.append(priceNote);

      const badge = element('span', 'Odaya Dahil — Ücretsiz (0,00 ₺)', 'included-badge');
      row.append(thumb, description, badge);
    } else {
      description.append(element('p', `${money.format(Number(service.unitPrice))} / adet`, 'muted'));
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
    }

    target.append(row);
  }
}

async function loadShowcaseAndServices() {
  const [roomTypesData, servicesData] = await Promise.all([
    request('/booking/room-types', { authenticated: false }),
    request('/booking/services', { authenticated: false }),
  ]);
  state.showcaseRooms = roomTypesData?.items || [];
  state.services = servicesData?.items || [];
  renderShowcaseRooms();
  renderShowcaseServices();
  renderServices();
  byId('services-section').hidden = !state.selectedRoom || !state.services.length;
}

// ============================================================================
// Rezervasyon talebi, mutlak süre ve bağlantı kontrolü
// ============================================================================
function checkedHold(hold) {
  if (!hold) return null;
  if (
    typeof hold.id !== 'string' ||
    !/^[a-f0-9]{32}$/.test(hold.id) ||
    !Number.isFinite(Number(hold.totalPrice)) ||
    Number(hold.totalPrice) < 0 ||
    !Number.isFinite(Date.parse(hold.expiresAt))
  ) {
    throw new Error('Rezervasyon seçimi okunamadı. Güncel durum için tekrar giriş yapın.');
  }
  return hold;
}

function renderHold() {
  byId('hold-section').hidden = !state.hold;
  byId('hold-details').replaceChildren();
  if (state.hold) {
    const hold = state.hold;
    const rows = [
      ['Oda Türü', hold.roomTypeName || '—'],
      ['Giriş', formatDate(hold.checkIn)],
      ['Çıkış', formatDate(hold.checkOut)],
      ['Oda tutarı', money.format(Number(hold.roomPrice))],
    ];
    for (const service of hold.services || []) {
      if (service.complimentary) {
        rows.push([`${service.name} (Odaya Dahil)`, 'Ücretsiz (0,00 ₺)']);
      } else {
        rows.push([
          `${service.name} × ${service.quantity}`,
          money.format(Number(service.unitPrice) * Number(service.quantity)),
        ]);
      }
    }
    rows.push(['Toplam', money.format(Number(hold.totalPrice))]);
    byId('hold-details').append(details(rows));
  }
  renderButtons();
  updateHoldCountdown();
}

function updateHoldCountdown() {
  if (!state.hold) return;
  // Sayaç her seferinde sunucunun sabit bitiş zamanından hesaplanır. Sekme bekleyince uzamaz.
  const seconds = Math.max(0, Math.ceil((Date.parse(state.hold.expiresAt) - Date.now()) / 1000));
  const countdown = byId('hold-countdown');
  countdown.textContent = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  countdown.classList.toggle('expiring', seconds <= 60);
  if (seconds > 0) return;

  state.hold = null;
  state.selectedRoom = null;
  renderHold();
  renderSelection();
  notify('Seçiminiz için ayrılan 5 dakika doldu. Uygun odaları yeniden arayabilirsiniz.', 'warning');
  if (state.search) performSearch(state.search).catch(reportError);
}

async function refreshHold() {
  const data = await request('/booking/holds/current');
  state.hold = checkedHold(data?.hold);
  renderHold();
}

async function sendHeartbeat() {
  const hold = state.hold;
  const session = state.session;
  if (!hold || !state.token || state.busy.has('hold') || Date.parse(hold.expiresAt) <= Date.now()) return;
  try {
    const data = await request(`/booking/holds/${encodeURIComponent(hold.id)}/heartbeat`, {
      method: 'POST', clearSessionOnUnauthorized: false,
    });
    // Onay, iptal, süre dolumu veya yeni seçim sonrası eski yanıt ekranı değiştiremez.
    if (session !== state.session || state.hold !== hold || state.busy.has('hold')) return;
    if (data?.hold?.id === hold.id) {
      state.hold = checkedHold(data.hold);
      renderHold();
    }
  } catch (error) {
    if (error instanceof CancelledRequest || session !== state.session || state.hold !== hold || state.busy.has('hold')) return;
    if (error.status === 401) {
      clearSession();
      reportError(error);
      return;
    }
    if ([404, 409, 410].includes(error.status)) {
      state.hold = null;
      state.selectedRoom = null;
      renderHold();
      renderSelection();
      notify(
        error.status === 410
          ? 'Seçiminizin süresi doldu. Lütfen uygun oda türlerinden yeniden seçim yapın.'
          : 'Seçtiğiniz oda artık uygun değil. Lütfen oda türlerinden yeniden seçim yapın.',
        'warning',
      );
      if (state.search) {
        performSearch(state.search).catch(() => {});
      }
    }
  }
}

// ============================================================================
// Geçmiş
// ============================================================================
function reservationDetails(reservation) {
  return details([
    ['Rezervasyon kodu', reservation.code],
    ['Oda Türü', reservation.roomTypeName || '—'],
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
  const statusLabels = {
    Onaylandi: 'Onaylandı',
    Beklemede: 'Personel onayı bekliyor',
    Iptal: 'İptal edildi',
    GirisYapildi: 'Giriş yapıldı',
    Tamamlandi: 'Tamamlandı',
  };
  const statusClasses = {
    Onaylandi: 'status-success',
    Tamamlandi: 'status-success',
    Beklemede: 'status-warning',
    Iptal: 'status-error',
    GirisYapildi: 'status-info',
  };
  for (const reservation of items) {
    const article = element('article', undefined, 'history-item');
    const content = element('div');
    const side = element('div', undefined, 'history-side');
    const statusClass = statusClasses[reservation.status] ?? 'status-info';
    content.append(element('h3', reservation.code), reservationDetails(reservation));
    side.append(element('span', statusLabels[reservation.status] ?? reservation.status, `status-badge ${statusClass}`));
    if (reservation.status === 'Beklemede') {
      const cancelButton = element('button', 'Talebi iptal et', 'secondary');
      cancelButton.type = 'button';
      cancelButton.addEventListener('click', () =>
        action(`history-cancel-${reservation.id}`, cancelButton, async () => {
          await request(`/booking/reservations/${encodeURIComponent(reservation.id)}/cancel`, { method: 'POST' });
          await loadHistory();
          if (state.search) await performSearch(state.search);
          notify('Rezervasyon talebiniz iptal edildi.', 'success');
        }),
      );
      side.append(cancelButton);
    }
    article.append(content, side);
    target.append(article);
  }
}

async function authenticate(form, registration) {
  const body = Object.fromEntries(new FormData(form));
  for (const key of Object.keys(body)) if (key !== 'password') body[key] = body[key].trim();
  const data = await request(registration ? '/customer-auth/register' : '/customer-auth/login', {
    method: 'POST',
    body,
    authenticated: false,
  });
  form.reset();
  // Müşteri tokenı bu sayfanın belleğinde tutulur.
  state.token = data.token;
  state.user = data.user;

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

async function performSearch(search) {
  invalidateSearch();
  const searchVersion = state.searchVersion;
  byId('search-summary').textContent = 'Uygun oda seçenekleri aranıyor…';
  const data = await request(`/booking/room-types?${new URLSearchParams(search)}`, { authenticated: false });
  if (searchVersion !== state.searchVersion) return;
  state.search = search;
  state.rooms = data?.items || [];
  const hasAvailable = state.rooms.some((r) => r.available !== false);
  byId('search-summary').textContent = hasAvailable
    ? 'Seçtiğiniz tarihler için oda seçeneklerimiz aşağıda listelenmiştir.'
    : 'Bu tarihlerde rezervasyon için uygun oda kalmamıştır.';
  renderRooms();
  if (!state.services.length) await loadShowcaseAndServices();
}

byId('search-form').addEventListener('input', invalidateSearch);
byId('search-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const formData = new FormData(form);
  const search = {
    checkIn: formData.get('checkIn'),
    checkOut: formData.get('checkOut'),
    adults: Number(formData.get('adults')),
    children: Number(formData.get('children')),
  };
  if (search.checkOut <= search.checkIn) {
    notify('Çıkış tarihi giriş tarihinden sonra olmalıdır.', 'error');
    byId('check-out').focus();
    return;
  }
  action('search', byId('search-button'), () => performSearch(search));
});

byId('hold-button').addEventListener('click', () => {
  if (!state.selectedRoom || !state.search || state.hold) return;
  if (!state.user) {
    notify('Rezervasyon talebi göndermek için müşteri hesabınızla giriş yapın.');
    setAuthMode(false);
    byId('account-heading').scrollIntoView({ block: 'center' });
    byId('login-form').querySelector('input').focus();
    return;
  }
  for (const input of byId('services').querySelectorAll('input')) if (!input.reportValidity()) return;
  const includedIds = getIncludedServiceIds();
  const payload = {
    roomTypeId: state.selectedRoom.id,
    ...state.search,
    services: [...state.quantities]
      .filter(([serviceId, quantity]) => quantity > 0 && !includedIds.has(serviceId))
      .map(([serviceId, quantity]) => ({ serviceId, quantity })),
  };
  action('hold', byId('hold-button'), async () => {
    try {
      const data = await request('/booking/holds', { method: 'POST', body: payload });
      state.hold = checkedHold(data.hold);
      byId('receipt-section').hidden = true;
      byId('receipt-details').replaceChildren();
      renderHold();
      if (!state.hold) return;
      notify('Talep özetini kontrol edip rezervasyon talebinizi gönderebilirsiniz.', 'success');
      byId('hold-heading').focus();
    } catch (error) {
      if (error.status === 409) {
        await refreshHold();
        state.selectedRoom = null;
        if (state.search) await performSearch(state.search);
        renderSelection();
      }
      throw error;
    }
  });
});

// ============================================================================
// Talep gönderme ve seçimi bırakma
// ============================================================================
byId('submit-request-button').addEventListener('click', () => {
  updateHoldCountdown();
  if (!state.hold) return;
  const holdId = state.hold.id;
  action('hold', byId('submit-request-button'), async () => {
    try {
      const data = await request(`/booking/holds/${encodeURIComponent(holdId)}/confirm`, { method: 'POST' });
      state.hold = null;
      state.quantities.clear();
      const prevSearch = state.search;
      invalidateSearch();
      renderServices();
      renderHold();
      byId('receipt-details').replaceChildren(reservationDetails(data.reservation));
      byId('receipt-section').hidden = false;
      byId('receipt-heading').focus();
      notify('Rezervasyon talebiniz alındı. Personel onayı bekliyor.', 'success');
      await loadHistory();
      if (prevSearch) await performSearch(prevSearch);
    } catch (error) {
      if (error.status === 409 || error.status === 410 || error.status === 404) {
        state.hold = null;
        renderHold();
        if (state.search) await performSearch(state.search);
      }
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
    renderSelection();
    renderHold();
    if (state.search) await performSearch(state.search);
    notify('Seçiminiz iptal edildi. Dilediğiniz oda türünü yeniden seçebilirsiniz.');
  });
});

for (const [id, registration] of [
  ['login-form', false],
  ['register-form', true],
]) {
  byId(id).addEventListener('submit', (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (form.reportValidity()) action('auth', form.querySelector('button'), () => authenticate(form, registration));
  });
}
byId('show-login').addEventListener('click', () => setAuthMode(false));
byId('show-register').addEventListener('click', () => setAuthMode(true));
byId('logout-button').addEventListener('click', () => {
  releaseHoldOnLeave();
  clearSession();
  notify('Çıkış yaptınız.');
});
byId('refresh-history').addEventListener('click', () => action('history', byId('refresh-history'), loadHistory));

function localDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
const hotelDateParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Istanbul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).formatToParts(new Date());
const hotelDate = Object.fromEntries(hotelDateParts.map(({ type, value }) => [type, value]));
const today = new Date(Number(hotelDate.year), Number(hotelDate.month) - 1, Number(hotelDate.day), 12);
const defaultCheckIn = localDate(today);
byId('check-in').min = defaultCheckIn;
byId('check-in').value = defaultCheckIn;
today.setDate(today.getDate() + 1);
const defaultCheckOut = localDate(today);
byId('check-out').min = defaultCheckOut;
byId('check-out').value = defaultCheckOut;

byId('check-in').addEventListener('change', () => {
  const nextDate = new Date(`${byId('check-in').value}T12:00:00`);
  if (Number.isNaN(nextDate.getTime())) return;
  nextDate.setDate(nextDate.getDate() + 1);
  byId('check-out').min = localDate(nextDate);
  if (byId('check-out').value <= byId('check-in').value) byId('check-out').value = localDate(nextDate);
});

renderAccount();
renderSelection();
setInterval(updateHoldCountdown, 1000);
setInterval(sendHeartbeat, 20000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    updateHoldCountdown();
    if (state.hold) sendHeartbeat();
  }
});
window.addEventListener('pagehide', () => {
  releaseHoldOnLeave();
  clearSession();
});

// İlk açılışta vitrini ve varsayılan tarihlerle oda seçeneklerini yükle
Promise.all([
  loadShowcaseAndServices().catch(reportError),
  performSearch({ checkIn: defaultCheckIn, checkOut: defaultCheckOut, adults: 1, children: 0 }).catch(reportError),
]);
