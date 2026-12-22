import {
  buildBookingQuery,
  byId,
  CancelledRequest,
  clearNotice,
  clearStoredSession,
  details,
  element,
  failFormField,
  formatDate,
  getDraft,
  getFieldLabel,
  getSession,
  money,
  nightCount,
  notify,
  readSearchFromUrl,
  renderHeaderAuth,
  renderServicesEditor,
  reportError,
  request,
  roomImageForType,
  saveDraft,
  verifyStoredSession,
} from './booking-core.js';

const state = {
  search: null,
  room: null,
  services: [],
  quantities: {},
  hold: null,
  history: [],
  historyFilter: 'all',
  busy: new Set(),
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

function checkedHold(hold) {
  if (!hold) return null;
  if (
    typeof hold.id !== 'string' ||
    !/^[a-f0-9]{32}$/.test(hold.id) ||
    !Number.isFinite(Number(hold.totalPrice)) ||
    Number(hold.totalPrice) < 0
  ) {
    throw new Error('Ödeme oturumu bilgisi okunamadı. Lütfen yeniden giriş yapın.');
  }
  return hold;
}

function renderButtons() {
  const { user } = getSession();
  const isAvailable = Boolean(state.room && state.room.available !== false);
  const holdBusy = state.busy.has('hold');

  const holdBtn = byId('hold-button');
  const loginContinue = byId('login-to-continue-link');

  if (!user && state.room && isAvailable && !state.hold) {
    holdBtn.hidden = true;
    loginContinue.hidden = false;
    const nextUrl = `${window.location.pathname}${window.location.search}`;
    loginContinue.href = `./giris.html?next=${encodeURIComponent(nextUrl)}`;
  } else {
    holdBtn.hidden = false;
    loginContinue.hidden = true;
    holdBtn.disabled = !isAvailable || Boolean(state.hold) || holdBusy;
  }

  byId('submit-request-button').disabled = !state.hold || holdBusy;
  byId('abandon-button').disabled = !state.hold || holdBusy;
}

async function runAction(key, button, work) {
  if (state.busy.has(key)) return;
  state.busy.add(key);
  if (button) {
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
  }
  renderButtons();
  try {
    await work();
  } catch (error) {
    reportError(error);
  } finally {
    state.busy.delete(key);
    if (button) {
      button.disabled = false;
      button.removeAttribute('aria-busy');
    }
    renderButtons();
  }
}

function renderSelectedRoomCard() {
  const container = byId('selected-room-container');
  const badge = byId('room-availability-badge');
  const detailLink = byId('back-to-room-detail');
  container.replaceChildren();

  if (!state.room || !state.search) {
    badge.hidden = true;
    detailLink.hidden = true;
    byId('services-section').hidden = true;
    const empty = element('div', undefined, 'form-stack');
    empty.append(
      element('p', 'Henüz bir oda seçmediniz. Odalar sayfasından beğendiğiniz odayı inceleyip seçebilirsiniz.', 'muted'),
    );
    const goRooms = element('a', 'Odaları İncele', 'btn-link primary');
    goRooms.href = './';
    empty.append(goRooms);
    container.append(empty);
    return;
  }

  const room = state.room;
  const isAvailable = room.available !== false;
  const nights = nightCount(state.search);
  const query = buildBookingQuery({ roomTypeId: room.id, ...state.search });

  badge.hidden = false;
  badge.className = `status-badge ${isAvailable ? 'status-success' : 'status-error'}`;
  badge.textContent = isAvailable ? 'Rezervasyona Uygun' : 'Seçili Tarihlerde Dolu';

  detailLink.hidden = false;
  detailLink.href = `./oda.html?${query}`;
  byId('back-to-rooms').href = `./?${buildBookingQuery(state.search)}`;

  const banner = element('div', undefined, 'selected-room-banner');
  const img = document.createElement('img');
  img.src = roomImageForType(room.name);
  img.alt = `${room.name} görseli`;

  const meta = element('div', undefined, 'selected-room-meta');
  if (room.campaignBadge) {
    meta.append(element('span', room.campaignBadge, 'campaign-badge'));
  }
  meta.append(element('h3', room.name));
  const guestText = state.search.children > 0
    ? `${state.search.adults} yetişkin, ${state.search.children} çocuk`
    : `${state.search.adults} yetişkin`;
  meta.append(
    element(
      'p',
      `${formatDate(state.search.checkIn)} – ${formatDate(state.search.checkOut)} · ${nights} gece · ${guestText}`,
      'muted',
    ),
  );

  const specs = element('div', undefined, 'room-specs');
  specs.append(
    element('span', `${room.capacity} Misafir`, 'room-spec-pill'),
    element('span', `${room.bedCount} Yatak`, 'room-spec-pill'),
  );
  if (room.squareMeters != null) {
    specs.append(element('span', `${room.squareMeters} m²`, 'room-spec-pill'));
  }
  meta.append(specs);

  if (Array.isArray(room.includedServices) && room.includedServices.length) {
    const incWrap = element('div', undefined, 'included-badges');
    for (const svc of room.includedServices) {
      incWrap.append(element('span', `✓ ${svc.name} Ücretsiz`, 'included-badge'));
    }
    meta.append(incWrap);
  }

  const links = element('div', undefined, 'selected-room-links');
  const inspectAnchor = element('a', 'Oda özelliklerini gör');
  inspectAnchor.href = `./oda.html?${query}`;
  const changeAnchor = element('a', 'Farklı oda seç');
  changeAnchor.href = `./?${buildBookingQuery(state.search)}`;
  links.append(inspectAnchor, changeAnchor);
  meta.append(links);

  banner.append(img, meta);
  container.append(banner);

  byId('services-section').hidden = !isAvailable || !state.services.length;
}

function renderSelectionSummary() {
  const target = byId('selection');
  const estimateEl = byId('estimate');
  const noteEl = byId('estimate-note');
  const resetBtn = byId('reset-services-button');
  target.replaceChildren();

  if (resetBtn) resetBtn.hidden = !state.room || getSelectedExtraCount() === 0;

  if (!state.room || !state.search) {
    estimateEl.hidden = true;
    noteEl.hidden = true;
    target.append(element('p', 'Seçili oda bulunmuyor. Odalar sayfasından bir oda seçerek devam edin.', 'muted'));
    renderButtons();
    return;
  }

  const room = state.room;
  const nights = nightCount(state.search);
  const roomPrice = Number(room.roomPrice ?? room.defaultPrice);
  const includedIds = getIncludedIds();

  const rows = [
    ['Oda Türü', room.name],
    ['Giriş', formatDate(state.search.checkIn)],
    ['Çıkış', formatDate(state.search.checkOut)],
    ['Süre', `${nights} gece`],
    ['Kişi', `${state.search.adults} yetişkin, ${state.search.children} çocuk`],
    ['Oda tutarı', money.format(roomPrice)],
  ];

  let total = roomPrice;
  for (const svc of state.services) {
    if (includedIds.has(svc.id)) {
      rows.push([`${svc.name} (Dahil)`, 'Ücretsiz (0,00 ₺)']);
    } else {
      const qty = Number(state.quantities[String(svc.id)]) || 0;
      if (qty > 0) {
        const line = Number(svc.unitPrice) * qty;
        total += line;
        rows.push([`${svc.name} × ${qty}`, money.format(line)]);
      }
    }
  }

  target.append(details(rows));
  estimateEl.textContent = `Toplam ${money.format(total)}`;
  estimateEl.hidden = false;
  noteEl.hidden = false;
  renderButtons();
}

function renderServices() {
  if (!state.room) return;
  renderServicesEditor({
    container: byId('services'),
    services: state.services,
    includedIds: getIncludedIds(),
    quantities: state.quantities,
    onChange: () => {
      saveDraft({ roomTypeId: state.room.id, ...state.search, quantities: { ...state.quantities } });
      renderSelectionSummary();
    },
  });
}

function renderHold() {
  byId('hold-section').hidden = !state.hold;
  byId('hold-details').replaceChildren();
  const viewerNotice = byId('viewer-notice');
  const statusBadge = byId('hold-status-badge');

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
        rows.push([`${service.name} (Dahil)`, 'Ücretsiz (0,00 ₺)']);
      } else {
        rows.push([
          `${service.name} × ${service.quantity}`,
          money.format(Number(service.unitPrice) * Number(service.quantity)),
        ]);
      }
    }
    rows.push(['Kesin Toplam', money.format(Number(hold.totalPrice))]);
    byId('hold-details').append(details(rows));

    const viewers = Number(hold.activeViewers || 1);
    const hasExclusiveWindow = Number(hold.exclusiveRemainingSeconds || 0) > 0;
    if (viewers > 1) {
      viewerNotice.className = 'notice warning';
      viewerNotice.textContent = `Bu oda seçeneğini şu anda ${viewers} misafirimiz inceliyor — talebi ilk onaylayan misafirimize ayrılır.`;
      viewerNotice.hidden = false;
      statusBadge.className = 'status-badge status-warning';
      statusBadge.textContent = 'Ortak Havuz — Onay Bekleniyor';
    } else if (hasExclusiveWindow) {
      viewerNotice.className = 'notice info';
      viewerNotice.textContent = 'Bu oda seçeneği şu anda yalnızca sizin için ayrılmıştır — talebinizi göndererek rezervasyonunuzu tamamlayabilirsiniz.';
      viewerNotice.hidden = false;
      statusBadge.className = 'status-badge status-success';
      statusBadge.textContent = 'Size Özel Ayrıldı';
    } else {
      viewerNotice.className = 'notice info';
      viewerNotice.textContent = 'Oda seçiminiz talep gönderimi için hazır — onayladığınızda resepsiyonumuza iletilir.';
      viewerNotice.hidden = false;
      statusBadge.className = 'status-badge status-warning';
      statusBadge.textContent = 'Onay Bekleniyor';
    }
  } else {
    viewerNotice.hidden = true;
    viewerNotice.textContent = '';
  }
  renderButtons();
}

function reservationDetails(reservation) {
  return details([
    ['Rezervasyon kodu', reservation.code],
    ['Oda Türü', reservation.roomTypeName || '—'],
    ['Giriş', formatDate(reservation.checkIn)],
    ['Çıkış', formatDate(reservation.checkOut)],
    ['Toplam', money.format(Number(reservation.totalPrice))],
  ]);
}

function renderHistory() {
  const { user } = getSession();
  const section = byId('history-section');
  section.hidden = !user;
  if (!user) return;

  const filterBar = byId('history-filters');
  filterBar.hidden = !state.history.length;
  for (const btn of filterBar.querySelectorAll('[data-history-filter]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.historyFilter === state.historyFilter));
  }

  const target = byId('history');
  target.replaceChildren();
  if (!state.history.length) {
    target.append(element('p', 'Henüz bir rezervasyonunuz bulunmuyor.', 'muted'));
    return;
  }

  const items = state.historyFilter === 'all'
    ? state.history
    : state.history.filter((r) => r.status === state.historyFilter);

  if (!items.length) {
    const empty = element('div', undefined, 'history-empty');
    empty.append(element('p', 'Seçili durumda rezervasyonunuz bulunmuyor.', 'muted'));
    const resetBtn = element('button', 'Tüm rezervasyonları göster', 'secondary');
    resetBtn.type = 'button';
    resetBtn.addEventListener('click', () => {
      state.historyFilter = 'all';
      renderHistory();
    });
    empty.append(resetBtn);
    target.append(empty);
    return;
  }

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
    content.append(element('h3', reservation.code), reservationDetails(reservation));
    side.append(
      element('span', statusLabels[reservation.status] ?? reservation.status, `status-badge ${statusClasses[reservation.status] ?? 'status-info'}`),
    );

    if (reservation.status === 'Beklemede') {
      const cancelButton = element('button', 'Talebi iptal et', 'secondary');
      cancelButton.type = 'button';
      cancelButton.setAttribute('aria-label', `${reservation.code} rezervasyon talebini iptal et`);

      const confirmGroup = element('div', undefined, 'history-cancel-confirm');
      confirmGroup.setAttribute('role', 'group');
      confirmGroup.setAttribute('aria-label', `${reservation.code} iptal onayı`);
      confirmGroup.hidden = true;

      const confirmBtn = element('button', 'İptali onayla', 'danger-button');
      confirmBtn.type = 'button';
      const keepBtn = element('button', 'Vazgeç', 'secondary');
      keepBtn.type = 'button';

      const closeConfirm = (restoreFocus = false) => {
        confirmGroup.hidden = true;
        cancelButton.hidden = false;
        if (restoreFocus) cancelButton.focus({ preventScroll: true });
      };

      cancelButton.addEventListener('click', () => {
        cancelButton.hidden = true;
        confirmGroup.hidden = false;
        keepBtn.focus({ preventScroll: true });
      });
      keepBtn.addEventListener('click', () => closeConfirm(true));
      confirmGroup.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          closeConfirm(true);
        }
      });
      confirmBtn.addEventListener('click', () =>
        runAction(`cancel-${reservation.id}`, confirmBtn, async () => {
          keepBtn.disabled = true;
          try {
            await request(`/booking/reservations/${encodeURIComponent(reservation.id)}/cancel`, { method: 'POST' });
            await loadAuthenticatedState();
            notify('Rezervasyon talebiniz iptal edildi.', 'success');
          } finally {
            keepBtn.disabled = false;
          }
        }),
      );

      confirmGroup.append(confirmBtn, keepBtn);
      side.append(cancelButton, confirmGroup);
    }

    article.append(content, side);
    target.append(article);
  }
}

async function refreshHold() {
  if (!getSession().token) {
    state.hold = null;
    renderHold();
    return;
  }
  const data = await request('/booking/holds/current');
  state.hold = checkedHold(data?.hold);
  renderHold();
}

async function loadHistory() {
  if (!getSession().token) {
    state.history = [];
    renderHistory();
    return;
  }
  const data = await request('/booking/reservations');
  state.history = data?.items || [];
  renderHistory();
}

async function loadAuthenticatedState() {
  await Promise.all([refreshHold(), loadHistory()]);
}

async function sendHeartbeat() {
  const hold = state.hold;
  if (!hold || !getSession().token || state.busy.has('hold')) return;
  try {
    const data = await request(`/booking/holds/${encodeURIComponent(hold.id)}/heartbeat`, {
      method: 'POST',
      clearSessionOnUnauthorized: false,
    });
    if (state.hold !== hold || state.busy.has('hold')) return;
    if (data?.hold?.id === hold.id) {
      state.hold = checkedHold(data.hold);
      renderHold();
    }
  } catch (error) {
    if (error instanceof CancelledRequest || state.hold !== hold) return;
    if (error.status === 401) {
      clearStoredSession();
      renderHeaderAuth();
      state.hold = null;
      renderHold();
      renderHistory();
      return;
    }
    if ([404, 409, 410].includes(error.status)) {
      state.hold = null;
      renderHold();
      notify('Seçtiğiniz oda oturumu sona erdi veya başka bir misafir tarafından rezerve edildi.', 'warning');
    }
  }
}

async function loadRoomAndServices(search, roomTypeId) {
  try {
    const [roomsData, servicesData] = await Promise.all([
      roomTypeId
        ? request(`/booking/room-types?${new URLSearchParams(search)}`, { authenticated: false })
        : Promise.resolve({ items: [] }),
      request('/booking/services', { authenticated: false }),
    ]);

    state.search = search;
    state.services = servicesData?.items || [];
    state.room = roomTypeId
      ? (roomsData?.items || []).find((r) => r.id === Number(roomTypeId)) || null
      : null;

    if (state.room) {
      saveDraft({ roomTypeId: state.room.id, ...search, quantities: { ...state.quantities } });
    }
    renderSelectedRoomCard();
    renderServices();
    renderSelectionSummary();
  } catch (error) {
    reportError(error);
  }
}

function bindActions() {
  byId('hold-button').addEventListener('click', () => {
    if (!state.room || !state.search || state.hold) return;
    if (!getSession().user) {
      const nextUrl = `${window.location.pathname}${window.location.search}`;
      window.location.href = `./giris.html?next=${encodeURIComponent(nextUrl)}`;
      return;
    }
    for (const input of byId('services').querySelectorAll('input')) {
      if (!input.checkValidity()) {
        failFormField(input, `${getFieldLabel(input)} için 0 ile 100 arasında tam sayı girin.`);
        return;
      }
    }
    const includedIds = getIncludedIds();
    const payload = {
      roomTypeId: state.room.id,
      ...state.search,
      services: Object.entries(state.quantities)
        .filter(([id, qty]) => Number(qty) > 0 && !includedIds.has(Number(id)))
        .map(([id, qty]) => ({ serviceId: Number(id), quantity: Number(qty) })),
    };
    clearNotice();
    runAction('hold', byId('hold-button'), async () => {
      try {
        const data = await request('/booking/holds', { method: 'POST', body: payload });
        state.hold = checkedHold(data.hold);
        byId('receipt-section').hidden = true;
        renderHold();
        notify('Talep özetini kontrol edip rezervasyon talebinizi gönderebilirsiniz.', 'success');
        byId('hold-heading').focus();
      } catch (error) {
        if (error.status === 409) {
          await refreshHold();
          await loadRoomAndServices(state.search, state.room?.id);
        }
        throw error;
      }
    });
  });

  byId('submit-request-button').addEventListener('click', () => {
    if (!state.hold) return;
    const holdId = state.hold.id;
    runAction('hold', byId('submit-request-button'), async () => {
      try {
        const data = await request(`/booking/holds/${encodeURIComponent(holdId)}/confirm`, { method: 'POST' });
        state.hold = null;
        state.quantities = {};
        saveDraft({ quantities: {} });
        renderServices();
        renderSelectionSummary();
        renderHold();
        byId('receipt-details').replaceChildren(reservationDetails(data.reservation));
        byId('receipt-section').hidden = false;
        byId('receipt-heading').focus();
        notify('Rezervasyon talebiniz alındı. Personel onayı bekliyor.', 'success');
        await loadHistory();
      } catch (error) {
        if ([404, 409, 410].includes(error.status)) {
          state.hold = null;
          renderHold();
        }
        throw error;
      }
    });
  });

  byId('abandon-button').addEventListener('click', () => {
    if (!state.hold) return;
    const holdId = state.hold.id;
    runAction('hold', byId('abandon-button'), async () => {
      try {
        await request(`/booking/holds/${encodeURIComponent(holdId)}`, { method: 'DELETE' });
      } catch (error) {
        if (![404, 409, 410].includes(error.status)) throw error;
      }
      state.hold = null;
      renderHold();
      notify('Seçim kilidi bırakıldı. Dilediğiniz gibi ek hizmetleri düzenleyebilirsiniz.', 'info');
    });
  });

  byId('reset-services-button').addEventListener('click', () => {
    state.quantities = {};
    saveDraft({ quantities: {} });
    renderServices();
    renderSelectionSummary();
    byId('services-heading').focus({ preventScroll: true });
  });

  byId('refresh-history').addEventListener('click', () =>
    runAction('history', byId('refresh-history'), loadHistory),
  );

  for (const btn of byId('history-filters').querySelectorAll('[data-history-filter]')) {
    btn.addEventListener('click', () => {
      state.historyFilter = btn.dataset.historyFilter || 'all';
      renderHistory();
    });
  }
}

async function init() {
  const draft = getDraft();
  const initial = readSearchFromUrl(draft);
  state.quantities = { ...(draft.quantities || {}) };

  const handleLogout = () => {
    state.hold = null;
    state.history = [];
    renderHold();
    renderHistory();
    renderButtons();
    notify('Çıkış yaptınız.', 'info');
  };

  renderHeaderAuth({ onLogout: handleLogout });
  bindActions();

  await verifyStoredSession();
  renderHeaderAuth({ onLogout: handleLogout });

  await Promise.all([
    loadRoomAndServices(
      {
        checkIn: initial.checkIn,
        checkOut: initial.checkOut,
        adults: initial.adults,
        children: initial.children,
      },
      initial.roomTypeId,
    ),
    loadAuthenticatedState().catch(reportError),
  ]);

  setInterval(sendHeartbeat, 20000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && state.hold) sendHeartbeat();
  });
}

init();
