import {
  bindFormInvalidReset,
  buildBookingQuery,
  byId,
  clearFieldInvalid,
  clearNotice,
  details,
  element,
  failFormField,
  formatDate,
  getDefaultDates,
  getDraft,
  money,
  nextIsoDate,
  nightCount,
  notify,
  readSearchFromUrl,
  renderHeaderAuth,
  renderServicesEditor,
  reportError,
  request,
  roomGalleryForType,
  roomHighlightsForType,
  saveDraft,
  validateBookingForm,
  verifyStoredSession,
} from './booking-core.js';

const state = {
  search: null,
  rooms: [],
  room: null,
  services: [],
  quantities: {},
  activeImageIndex: 0,
};

function getIncludedIds() {
  return new Set((state.room?.includedServices || []).map((s) => s.id));
}

function getSelectedExtraCount() {
  const included = getIncludedIds();
  let total = 0;
  for (const svc of state.services) {
    if (!included.has(svc.id)) {
      total += Math.max(0, Number(state.quantities[String(svc.id)]) || 0);
    }
  }
  return total;
}

function renderGallery() {
  const gallery = roomGalleryForType(state.room);
  if (state.activeImageIndex >= gallery.length) state.activeImageIndex = 0;
  const active = gallery[state.activeImageIndex];

  const mainImg = byId('gallery-main-img');
  mainImg.src = active.src;
  mainImg.alt = active.alt;
  byId('gallery-caption').textContent = active.caption;

  const thumbs = byId('gallery-thumbs');
  thumbs.replaceChildren();
  gallery.forEach((item, index) => {
    const btn = element('button', undefined, 'gallery-thumb-btn');
    btn.type = 'button';
    btn.setAttribute('aria-pressed', String(index === state.activeImageIndex));
    btn.setAttribute('aria-label', `${item.caption} fotoğrafını göster`);
    const img = document.createElement('img');
    img.src = item.src;
    img.alt = item.alt;
    img.loading = 'lazy';
    btn.append(img);
    btn.addEventListener('click', () => {
      state.activeImageIndex = index;
      renderGallery();
    });
    thumbs.append(btn);
  });
}

function renderRoomSwitcher() {
  const nav = byId('room-switcher');
  nav.replaceChildren();
  for (const room of state.rooms) {
    const link = element('a', room.name, 'room-switch-pill');
    const q = buildBookingQuery({ roomTypeId: room.id, ...state.search });
    link.href = `./oda.html?${q}`;
    if (room.id === state.room?.id) link.setAttribute('aria-current', 'page');
    nav.append(link);
  }
}

function renderPriceSummary() {
  const breakdown = byId('detail-price-breakdown');
  const totalEl = byId('detail-total');
  const pill = byId('availability-pill');
  const proceedBtn = byId('proceed-reservation-btn');
  const resetBtn = byId('reset-services-button');

  if (resetBtn) resetBtn.hidden = getSelectedExtraCount() === 0;
  breakdown.replaceChildren();

  if (!state.room) {
    totalEl.hidden = true;
    return;
  }

  const isAvailable = state.room.available !== false;
  const nights = nightCount(state.search);
  const roomPrice = Number(state.room.roomPrice ?? state.room.defaultPrice);
  const includedIds = getIncludedIds();

  pill.className = `status-badge ${isAvailable ? 'status-success' : 'status-error'}`;
  pill.textContent = isAvailable ? 'Müsait' : 'Bu Tarihlerde Dolu';

  const rows = [
    ['Tarihler', `${formatDate(state.search.checkIn)} – ${formatDate(state.search.checkOut)}`],
    ['Süre', `${nights} gece`],
    ['Misafir', `${state.search.adults} yetişkin, ${state.search.children} çocuk`],
    ['Oda tutarı', money.format(roomPrice)],
  ];

  let extraTotal = 0;
  for (const svc of state.services) {
    if (includedIds.has(svc.id)) {
      rows.push([`${svc.name} (Dahil)`, 'Ücretsiz']);
    } else {
      const qty = Number(state.quantities[String(svc.id)]) || 0;
      if (qty > 0) {
        const lineTotal = Number(svc.unitPrice) * qty;
        extraTotal += lineTotal;
        rows.push([`${svc.name} × ${qty}`, money.format(lineTotal)]);
      }
    }
  }

  breakdown.append(details(rows));
  totalEl.textContent = `Tahmini Toplam ${money.format(roomPrice + extraTotal)}`;
  totalEl.hidden = false;

  const query = buildBookingQuery({ roomTypeId: state.room.id, ...state.search });
  proceedBtn.href = `./rezervasyon.html?${query}`;
  byId('back-to-rooms').href = `./?${buildBookingQuery(state.search)}`;

  if (!isAvailable) {
    proceedBtn.classList.add('secondary');
    proceedBtn.classList.remove('primary');
    proceedBtn.textContent = 'Bu Tarihlerde Müsait Değil — Diğer Odalar';
    proceedBtn.href = `./?${buildBookingQuery(state.search)}`;
  } else {
    proceedBtn.classList.add('primary');
    proceedBtn.classList.remove('secondary');
    proceedBtn.textContent = 'Rezervasyon Sayfasına Geç';
  }
}

function renderRoomDetails() {
  const room = state.room;
  if (!room) return;

  document.title = `${room.name} — Zeytin & Taş Butik Otel`;
  byId('room-title').textContent = room.name;
  byId('room-description').textContent = room.description || 'Doğal taş mimari ve sakin Akdeniz konforu.';

  const campaignWrap = byId('room-campaign-wrap');
  campaignWrap.replaceChildren();
  if (room.campaignBadge) {
    campaignWrap.append(element('span', room.campaignBadge, 'campaign-badge'));
  }

  const specsBar = byId('room-specs-bar');
  specsBar.replaceChildren();
  const tiles = [
    ['Kapasite', `${room.capacity} Misafir`],
    ['Yatak Düzeni', `${room.bedCount} Yatak`],
    ['Oda Alanı', room.squareMeters != null ? `${room.squareMeters} m²` : 'Butik Plan'],
  ];
  for (const [label, value] of tiles) {
    const tile = element('div', undefined, 'spec-tile');
    tile.append(element('span', label, 'spec-tile-label'), element('strong', value, 'spec-tile-value'));
    specsBar.append(tile);
  }

  const includedWrap = byId('room-included-wrap');
  const includedBadges = byId('room-included-badges');
  includedBadges.replaceChildren();
  if (Array.isArray(room.includedServices) && room.includedServices.length) {
    includedWrap.hidden = false;
    for (const svc of room.includedServices) {
      includedBadges.append(element('span', `✓ ${svc.name} Ücretsiz`, 'included-badge'));
    }
  } else {
    includedWrap.hidden = true;
  }

  const highlightsEl = byId('room-highlights');
  highlightsEl.replaceChildren();
  for (const item of roomHighlightsForType(room)) {
    highlightsEl.append(element('li', item));
  }

  renderGallery();
  renderRoomSwitcher();
  renderServicesEditor({
    container: byId('room-services-list'),
    services: state.services,
    includedIds: getIncludedIds(),
    quantities: state.quantities,
    onChange: () => {
      saveDraft({ roomTypeId: room.id, ...state.search, quantities: { ...state.quantities } });
      renderPriceSummary();
    },
  });
  renderPriceSummary();
}

async function loadRoomPage(search, requestedRoomTypeId) {
  byId('update-dates-btn').disabled = true;
  try {
    const [roomsData, servicesData] = await Promise.all([
      request(`/booking/room-types?${new URLSearchParams(search)}`, { authenticated: false }),
      state.services.length
        ? Promise.resolve({ items: state.services })
        : request('/booking/services', { authenticated: false }),
    ]);

    state.search = search;
    state.rooms = roomsData?.items || [];
    state.services = servicesData?.items || [];

    const matched = state.rooms.find((r) => r.id === Number(requestedRoomTypeId)) || state.rooms[0] || null;
    if (!matched) {
      notify('Aranan oda türü bulunamadı.', 'error');
      return;
    }

    state.room = matched;
    saveDraft({ roomTypeId: matched.id, ...search, quantities: { ...state.quantities } });
    const nextQuery = buildBookingQuery({ roomTypeId: matched.id, ...search });
    window.history.replaceState(null, '', `./oda.html?${nextQuery}`);
    renderRoomDetails();
  } catch (error) {
    reportError(error);
  } finally {
    byId('update-dates-btn').disabled = false;
  }
}

function init() {
  const draft = getDraft();
  const initial = readSearchFromUrl(draft);
  state.quantities = { ...(draft.quantities || {}) };

  const defaults = getDefaultDates();
  const checkInEl = byId('detail-check-in');
  const checkOutEl = byId('detail-check-out');
  checkInEl.min = defaults.checkIn;
  checkInEl.value = initial.checkIn;
  checkOutEl.min = nextIsoDate(initial.checkIn) || defaults.checkOut;
  checkOutEl.value = initial.checkOut;
  byId('detail-adults').value = String(initial.adults);
  byId('detail-children').value = String(initial.children);

  const syncMin = () => {
    const nextDay = nextIsoDate(checkInEl.value);
    if (!nextDay) return;
    checkOutEl.min = nextDay;
    if (!checkOutEl.value || checkOutEl.value <= checkInEl.value) checkOutEl.value = nextDay;
    clearFieldInvalid(checkOutEl);
  };
  checkInEl.addEventListener('change', syncMin);
  checkInEl.addEventListener('input', syncMin);

  const dateForm = byId('detail-date-form');
  bindFormInvalidReset(dateForm);
  dateForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!validateBookingForm(dateForm)) return;
    const fd = new FormData(dateForm);
    const nextSearch = {
      checkIn: String(fd.get('checkIn') || ''),
      checkOut: String(fd.get('checkOut') || ''),
      adults: Number(fd.get('adults')),
      children: Number(fd.get('children')),
    };
    if (nextSearch.checkOut <= nextSearch.checkIn) {
      failFormField(checkOutEl, 'Çıkış tarihi giriş tarihinden sonra olmalıdır.');
      return;
    }
    clearNotice();
    loadRoomPage(nextSearch, state.room?.id || initial.roomTypeId);
  });

  byId('reset-services-button').addEventListener('click', () => {
    state.quantities = {};
    saveDraft({ quantities: {} });
    renderRoomDetails();
  });

  byId('proceed-reservation-btn').addEventListener('click', () => {
    if (state.room && state.search) {
      saveDraft({ roomTypeId: state.room.id, ...state.search, quantities: { ...state.quantities } });
    }
  });

  renderHeaderAuth({ onLogout: () => notify('Çıkış yaptınız.', 'info') });
  verifyStoredSession().then(() => renderHeaderAuth({ onLogout: () => notify('Çıkış yaptınız.', 'info') }));
  loadRoomPage(
    {
      checkIn: initial.checkIn,
      checkOut: initial.checkOut,
      adults: initial.adults,
      children: initial.children,
    },
    initial.roomTypeId,
  );
}

init();
