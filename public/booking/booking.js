import {
  bindFormInvalidReset,
  buildBookingQuery,
  byId,
  clearFieldInvalid,
  clearNotice,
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
  reportError,
  request,
  roomImageForType,
  saveDraft,
  validateBookingForm,
  verifyStoredSession,
} from './booking-core.js';

const state = {
  searchVersion: 0,
  search: null,
  rooms: [],
  busy: false,
};

function readFormSearch() {
  const fd = new FormData(byId('search-form'));
  return {
    checkIn: String(fd.get('checkIn') || ''),
    checkOut: String(fd.get('checkOut') || ''),
    adults: Number(fd.get('adults')),
    children: Number(fd.get('children')),
  };
}

function syncStaleHint() {
  if (!state.search) {
    byId('search-stale-hint').hidden = true;
    return;
  }
  const cur = readFormSearch();
  const changed =
    cur.checkIn !== state.search.checkIn ||
    cur.checkOut !== state.search.checkOut ||
    cur.adults !== state.search.adults ||
    cur.children !== state.search.children;
  byId('search-stale-hint').hidden = !changed;
}

function renderRoomCards() {
  const target = byId('rooms');
  target.replaceChildren();
  const nights = nightCount(state.search);

  if (!state.rooms.length) {
    target.append(element('p', 'Gösterilecek oda türü bulunamadı.', 'muted'));
    return;
  }

  for (const room of state.rooms) {
    const isAvailable = room.available !== false;
    const totalPrice = Number(room.roomPrice ?? room.defaultPrice);
    const query = buildBookingQuery({
      roomTypeId: room.id,
      ...state.search,
    });
    const detailUrl = `./oda.html?${query}`;
    const reserveUrl = `./rezervasyon.html?${query}`;

    const card = element('article', undefined, `room-card${!isAvailable ? ' unavailable' : ''}`);

    const img = document.createElement('img');
    img.src = roomImageForType(room.name);
    img.alt = `${room.name} görseli`;
    img.className = 'room-card-img';
    img.loading = 'lazy';

    const body = element('div', undefined, 'room-card-body');
    if (room.campaignBadge) {
      body.append(element('span', room.campaignBadge, 'campaign-badge'));
    }

    const title = element('h3', undefined, 'room-card-title');
    const titleLink = element('a', room.name, 'card-link');
    titleLink.href = detailUrl;
    title.append(titleLink);
    body.append(title);

    if (room.description) {
      body.append(element('p', room.description, 'muted'));
    }

    const specs = element('div', undefined, 'room-specs');
    specs.append(
      element('span', `${room.capacity} kişiye kadar`, 'room-spec-pill'),
      element('span', `${room.bedCount} yatak`, 'room-spec-pill'),
    );
    if (room.squareMeters != null) {
      specs.append(element('span', `${room.squareMeters} m²`, 'room-spec-pill'));
    }
    body.append(specs);

    if (Array.isArray(room.includedServices) && room.includedServices.length) {
      const incWrap = element('div', undefined, 'included-badges');
      for (const svc of room.includedServices) {
        incWrap.append(element('span', `✓ ${svc.name} Ücretsiz`, 'included-badge'));
      }
      body.append(incWrap);
    }

    const footer = element('footer', undefined, 'room-card-footer');
    const priceBlock = element('div', undefined, 'price-block');
    priceBlock.append(element('span', money.format(totalPrice), 'price-main'));
    if (nights > 0 && Number.isFinite(totalPrice)) {
      priceBlock.append(
        element('span', `${nights} gece toplam · gece ${money.format(totalPrice / nights)}`, 'price-sub'),
      );
    }
    footer.append(priceBlock);

    const actions = element('div', undefined, 'room-card-actions');
    const inspectLink = element('a', 'Odayı İncele', 'btn-link secondary');
    inspectLink.href = detailUrl;
    inspectLink.setAttribute('aria-label', `${room.name} detaylarını ve özelliklerini incele`);
    actions.append(inspectLink);

    if (isAvailable) {
      const reserveLink = element('a', 'Rezervasyon', 'btn-link primary');
      reserveLink.href = reserveUrl;
      reserveLink.setAttribute('aria-label', `${room.name} için rezervasyon sayfasına geç`);
      reserveLink.addEventListener('click', () => {
        saveDraft({ roomTypeId: room.id, ...state.search });
      });
      actions.append(reserveLink);
    } else {
      actions.append(element('span', 'Seçili tarihlerde dolu', 'unavailable-badge'));
    }

    footer.append(actions);
    body.append(footer);
    card.append(img, body);
    target.append(card);
  }
}

async function performSearch(search, { focusSummary = false } = {}) {
  const version = ++state.searchVersion;
  state.busy = true;
  byId('search-button').disabled = true;
  byId('refresh-search-button').disabled = true;
  byId('search-summary').textContent = 'Uygun oda seçenekleri aranıyor…';
  try {
    const data = await request(`/booking/room-types?${new URLSearchParams(search)}`, {
      authenticated: false,
    });
    if (version !== state.searchVersion) return;
    state.search = search;
    state.rooms = data?.items || [];
    saveDraft(search);
    syncStaleHint();

    const nights = nightCount(search);
    const guestLabel = search.children > 0
      ? `${search.adults} yetişkin, ${search.children} çocuk`
      : `${search.adults} yetişkin`;
    const rangeLabel = `${formatDate(search.checkIn)} – ${formatDate(search.checkOut)} (${nights} gece, ${guestLabel})`;
    const hasAvailable = state.rooms.some((r) => r.available !== false);
    byId('search-summary').textContent = hasAvailable
      ? `${rangeLabel} için odalarımız aşağıda listelenmiştir. Özellikler, fotoğraflar ve ek hizmetler için bir odaya tıklayın.`
      : `${rangeLabel} tarihlerinde rezervasyon için uygun oda kalmamıştır.`;

    renderRoomCards();
    if (focusSummary) byId('search-summary').focus({ preventScroll: true });
  } catch (error) {
    reportError(error);
  } finally {
    state.busy = false;
    byId('search-button').disabled = false;
    byId('refresh-search-button').disabled = false;
  }
}

function submitSearch({ focusSummary = false } = {}) {
  if (state.busy) return;
  const form = byId('search-form');
  if (!validateBookingForm(form)) return;
  const search = readFormSearch();
  if (search.checkOut <= search.checkIn) {
    failFormField(byId('check-out'), 'Çıkış tarihi giriş tarihinden sonra olmalıdır.');
    return;
  }
  clearNotice();
  performSearch(search, { focusSummary });
}

function initDatesAndForm() {
  const defaults = getDefaultDates();
  const initial = readSearchFromUrl(getDraft());
  const checkInEl = byId('check-in');
  const checkOutEl = byId('check-out');
  checkInEl.min = defaults.checkIn;
  checkInEl.value = initial.checkIn;
  checkOutEl.min = nextIsoDate(initial.checkIn) || defaults.checkOut;
  checkOutEl.value = initial.checkOut;
  byId('adults-input').value = String(initial.adults);
  byId('children-input').value = String(initial.children);

  const syncCheckOutMin = () => {
    const nextDay = nextIsoDate(checkInEl.value);
    if (!nextDay) return;
    checkOutEl.min = nextDay;
    if (!checkOutEl.value || checkOutEl.value <= checkInEl.value) {
      checkOutEl.value = nextDay;
    }
    clearFieldInvalid(checkOutEl);
    syncStaleHint();
  };

  checkInEl.addEventListener('change', syncCheckOutMin);
  checkInEl.addEventListener('input', syncCheckOutMin);
  byId('search-form').addEventListener('input', syncStaleHint);
  bindFormInvalidReset(byId('search-form'));
  byId('search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    submitSearch();
  });
  byId('refresh-search-button').addEventListener('click', () => submitSearch({ focusSummary: true }));
  return {
    checkIn: initial.checkIn,
    checkOut: initial.checkOut,
    adults: initial.adults,
    children: initial.children,
  };
}

const initialSearch = initDatesAndForm();
renderHeaderAuth({
  onLogout: () => notify('Çıkış yaptınız.', 'info'),
});
verifyStoredSession().then(() => renderHeaderAuth({ onLogout: () => notify('Çıkış yaptınız.', 'info') }));
performSearch(initialSearch);
