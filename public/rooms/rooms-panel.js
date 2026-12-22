/* 1. Sabitler, Durum ve DOM Referansları */
const STORAGE_KEY = 'otel_panel_token';
const ROOM_STATUSES = ['Bos', 'Dolu', 'Temizlikte', 'Tadilatta', 'Arizali'];

const STATUS_META = {
  Bos: ['Boş', 'success'],
  Dolu: ['Dolu', 'info'],
  Temizlikte: ['Temizlikte', 'warning'],
  Tadilatta: ['Tadilatta', 'warning'],
  Arizali: ['Arızalı', 'error'],
};

const currencyFmt = new Intl.NumberFormat('tr-TR', {
  style: 'currency',
  currency: 'TRY',
  minimumFractionDigits: 2,
});
const dateFmt = new Intl.DateTimeFormat('tr-TR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

const state = {
  token: sessionStorage.getItem(STORAGE_KEY) || '',
  user: null,
  sessionEpoch: 0,
  loadVersion: 0,
  rooms: [],
  roomTypes: [],
  extraServices: [],
  seasonPrices: [],
  includedByType: new Map(),
  dialogTrigger: null,
  dialogSubmitHandler: null,
};

const $ = (id) => document.getElementById(id);

const els = {
  authRequiredView: $('auth-required-view'),
  authRequiredMessage: $('auth-required-message'),
  roomsAppShell: $('rooms-app-shell'),
  sessionBadge: $('session-badge'),
  panelRoleHint: $('panel-role-hint'),
  btnRefreshAll: $('btn-refresh-all'),
  logoutBtn: $('logout-btn'),
  globalStatus: $('global-status'),
  mainContent: $('main-content'),
  kpiTotalRooms: $('kpi-total-rooms'),
  kpiEmptyRooms: $('kpi-empty-rooms'),
  kpiOccupiedRooms: $('kpi-occupied-rooms'),
  kpiCleaningRooms: $('kpi-cleaning-rooms'),
  kpiMaintenanceRooms: $('kpi-maintenance-rooms'),
  kpiActiveSeasons: $('kpi-active-seasons'),
  kpiFilterBtns: Array.from(document.querySelectorAll('.kpi-filter[data-status-filter]')),
  filterFloor: $('filter-floor'),
  filterStatus: $('filter-status'),
  filterRoomType: $('filter-room-type'),
  rackFilterSummary: $('rack-filter-summary'),
  btnClearRackFilters: $('btn-clear-rack-filters'),
  roomRackContainer: $('room-rack-container'),
  roomTypesBody: $('room-types-body'),
  seasonFilterRoomType: $('season-filter-room-type'),
  seasonFilterSummary: $('season-filter-summary'),
  btnClearSeasonFilter: $('btn-clear-season-filter'),
  btnNewSeasonPrice: $('btn-new-season-price'),
  seasonPricesBody: $('season-prices-body'),
  extraServicesBody: $('extra-services-body'),
  managerExtraFormCard: $('manager-extra-form-card'),
  createExtraForm: $('create-extra-form'),
  createExtraSubmit: $('create-extra-submit'),
  dialog: $('action-dialog'),
  dialogTitle: $('dialog-title'),
  dialogFeedback: $('dialog-feedback'),
  dialogForm: $('dialog-form'),
  dialogFields: $('dialog-fields'),
  dialogCloseBtn: $('dialog-close-btn'),
  dialogCancelBtn: $('dialog-cancel-btn'),
  dialogSubmitBtn: $('dialog-submit-btn'),
};

/* 2. Yardımcılar */
const isManager = () => state.user?.role === 'Yonetici';
const formatCurrency = (amount) => (Number.isFinite(Number(amount ?? 0)) ? currencyFmt.format(Number(amount ?? 0)) : '—');
const trimVal = (fd, key) => String(fd.get(key) || '').trim();

function formatDate(value) {
  if (!value) return '—';
  const str = String(value);
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(str);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(str);
  return Number.isNaN(d.getTime()) ? str : dateFmt.format(d);
}

function shiftIsoDate(isoDate, days) {
  const date = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(date.getTime())) return '';
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function bindSeasonDateRange(startEl, endEl) {
  if (!startEl || !endEl) return;
  const sync = () => {
    if (!startEl.value) {
      endEl.min = '';
      return;
    }
    endEl.min = startEl.value;
    if (!endEl.value || endEl.value < startEl.value) {
      const nextDay = shiftIsoDate(startEl.value, 1);
      if (nextDay) endEl.value = nextDay;
    }
  };
  startEl.addEventListener('change', sync);
  startEl.addEventListener('input', sync);
  sync();
}

function el(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== '') node.textContent = text;
  return node;
}

function createBadge(status, fallbackLabel) {
  const [label, tone] = STATUS_META[status] || [fallbackLabel || status || '—', 'info'];
  return el('span', `badge badge-${tone}`, label);
}

function cell(content, className = '') {
  const td = el('td', className);
  if (content instanceof Node) td.append(content);
  else if (Array.isArray(content)) td.append(...content);
  else td.textContent = content ?? '—';
  return td;
}

const numCell = (content) => cell(content, 'num');

function row(...cells) {
  const tr = document.createElement('tr');
  tr.append(...cells);
  return tr;
}

function actionBtn(label, variant, onClick, ariaLabel) {
  const btn = el('button', `btn btn-${variant} btn-sm`, label);
  btn.type = 'button';
  if (ariaLabel) btn.setAttribute('aria-label', ariaLabel);
  btn.addEventListener('click', () => onClick(btn));
  return btn;
}

function actionsCell(buttons) {
  const wrap = el('div', 'row-actions');
  if (buttons.length) wrap.append(...buttons);
  else wrap.textContent = '—';
  return cell(wrap);
}

function fillSelect(selectEl, items, getValue, getLabel, emptyOptionLabel = '') {
  const previous = selectEl.value;
  selectEl.textContent = '';
  if (emptyOptionLabel !== '') {
    const emptyOpt = el('option', '', emptyOptionLabel);
    emptyOpt.value = '';
    selectEl.append(emptyOpt);
  }
  for (const item of items) {
    const opt = el('option', '', getLabel(item));
    opt.value = String(getValue(item));
    selectEl.append(opt);
  }
  if (previous && Array.from(selectEl.options).some((o) => o.value === previous)) {
    selectEl.value = previous;
  }
}

function setTableState(tbody, colSpan, message) {
  tbody.textContent = '';
  const td = cell(message, 'table-state');
  td.colSpan = colSpan;
  tbody.append(row(td));
}

function updateFilterSummary(badgeEl, active, shown = 0, total = 0, unitLabel = '') {
  if (!badgeEl) return;
  if (!active) {
    badgeEl.hidden = true;
    badgeEl.textContent = '';
    return;
  }
  badgeEl.textContent = `${shown} / ${total} ${unitLabel}`;
  badgeEl.hidden = false;
}

function setBusy(targets, busy) {
  for (const target of targets) {
    if (!target) continue;
    if (busy) target.setAttribute('aria-busy', 'true');
    else target.removeAttribute('aria-busy');
  }
}

async function withBusyControls(controls, busyTargets, fn) {
  for (const ctrl of controls) {
    if (ctrl) ctrl.disabled = true;
  }
  setBusy(busyTargets, true);
  try {
    return await fn();
  } finally {
    setBusy(busyTargets, false);
    for (const ctrl of controls) {
      if (ctrl) ctrl.disabled = false;
    }
  }
}

function showAlert(target, message, tone = 'error') {
  target.className = `alert alert-${tone}`;
  target.textContent = message;
  target.hidden = false;
}

function hideAlert(target) {
  target.hidden = true;
  target.textContent = '';
}

const showStatus = (message, tone = 'info') => showAlert(els.globalStatus, message, tone);
const clearStatus = () => hideAlert(els.globalStatus);
const handleError = (error) => { if (!error?.stale) showStatus(error.message, 'error'); };

function clearFieldInvalid(field) {
  if (!field?.removeAttribute) return;
  field.removeAttribute('aria-invalid');
  field.removeAttribute('aria-describedby');
}

function clearFormInvalid(form) {
  if (!form) return;
  for (const field of form.querySelectorAll('[aria-invalid="true"]')) {
    clearFieldInvalid(field);
  }
}

function bindFormInvalidReset(form) {
  if (!form) return;
  const reset = (event) => clearFieldInvalid(event.target);
  form.addEventListener('input', reset);
  form.addEventListener('change', reset);
}

function failFormField(form, fieldName, message) {
  const field = form?.elements?.[fieldName];
  if (field && typeof field.setAttribute === 'function') {
    field.setAttribute('aria-invalid', 'true');
    const feedbackId = form === els.dialogForm ? els.dialogFeedback?.id : els.globalStatus?.id;
    if (feedbackId) field.setAttribute('aria-describedby', feedbackId);
    if (typeof field.focus === 'function') field.focus();
  }
  throw new Error(message);
}

function parseIntField(form, fd, fieldName, label, { min, max }) {
  const raw = trimVal(fd, fieldName);
  const value = Number(raw);
  if (!raw || !Number.isInteger(value) || value < min || value > max) {
    failFormField(form, fieldName, `${label} ${min} ile ${max} arasında bir tam sayı olmalıdır.`);
  }
  return value;
}

/* 3. API İstemcisi ve Oturum */
const createStaleError = () => Object.assign(new Error('Oturum kapandı.'), { stale: true });

async function apiRequest(path, { method = 'GET', body, auth = true } = {}) {
  const epoch = state.sessionEpoch;
  const headers = {};
  if (auth && state.token) headers.Authorization = `Bearer ${state.token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const response = await fetch(`/api/v1${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (auth && epoch !== state.sessionEpoch) throw createStaleError();
  if (response.status === 204) return null;

  let data = null;
  try { data = await response.json(); } catch { data = null; }
  if (auth && epoch !== state.sessionEpoch) throw createStaleError();

  if (!response.ok) {
    if (response.status === 401 && auth) {
      showAuthRequired('Oturum süreniz doldu veya geçersiz. Lütfen Yönetim Paneli üzerinden tekrar giriş yapın.');
    }
    const err = new Error(data?.error?.message || `İstek başarısız oldu (${response.status}).`);
    err.status = response.status;
    err.code = data?.error?.code;
    throw err;
  }
  return data;
}

function showAuthRequired(message = '') {
  state.sessionEpoch += 1;
  state.token = '';
  state.user = null;
  sessionStorage.removeItem(STORAGE_KEY);
  closeDialog();
  clearStatus();
  els.roomsAppShell.hidden = true;
  if (message) els.authRequiredMessage.textContent = message;
  els.authRequiredView.hidden = false;
}

function updateRoleUI() {
  const manager = isManager();
  els.sessionBadge.textContent = `${state.user.username} · ${manager ? 'Yönetici' : 'Resepsiyon'}`;
  els.btnNewSeasonPrice.hidden = !manager;
  els.managerExtraFormCard.hidden = !manager;
  els.panelRoleHint.textContent = manager
    ? 'Yönetici yetkisiyle oda, fiyat, sezon ve ekstra kataloglarını düzenleyebilirsiniz.'
    : 'Resepsiyon görünümü: Oda durumlarını güncelleyebilir, fiyat ve ekstra tanımlarını salt okunur inceleyebilirsiniz.';
}

async function restoreSession() {
  if (!state.token) {
    showAuthRequired();
    return;
  }
  try {
    const data = await apiRequest('/auth/me');
    state.user = data.user;
    els.authRequiredView.hidden = true;
    els.roomsAppShell.hidden = false;
    updateRoleUI();
    await loadAllData();
  } catch {
    showAuthRequired('Oturum doğrulanamadı. Lütfen Yönetim Paneli üzerinden tekrar giriş yapın.');
  }
}

/* 4. Veri Yükleme */
async function loadAllData() {
  const currentVersion = ++state.loadVersion;
  clearStatus();
  updateFilterSummary(els.rackFilterSummary, false);
  els.btnClearRackFilters.hidden = true;
  updateFilterSummary(els.seasonFilterSummary, false);
  setTableState(els.roomTypesBody, 6, 'Yükleniyor...');
  setTableState(els.seasonPricesBody, 6, 'Yükleniyor...');
  setTableState(els.extraServicesBody, 6, 'Yükleniyor...');
  els.roomRackContainer.textContent = '';
  els.roomRackContainer.append(el('p', 'table-state', 'Yükleniyor...'));

  try {
    const [roomsRes, typesRes, extrasRes, seasonsRes] = await Promise.all([
      apiRequest('/rooms'),
      apiRequest('/room-types'),
      apiRequest('/extra-services'),
      apiRequest('/season-prices'),
    ]);
    if (currentVersion !== state.loadVersion) return;

    const rooms = roomsRes.items || [];
    const roomTypes = typesRes.items || [];
    const extraServices = extrasRes.items || [];
    const seasonPrices = seasonsRes.items || [];

    const includedEntries = await Promise.all(
      roomTypes.map(async (rt) => {
        try {
          const res = await apiRequest(`/room-types/${rt.id}/included-services`);
          return [rt.id, res.items || []];
        } catch {
          return [rt.id, null];
        }
      }),
    );
    if (currentVersion !== state.loadVersion) return;

    state.rooms = rooms;
    state.roomTypes = roomTypes;
    state.extraServices = extraServices;
    state.seasonPrices = seasonPrices;
    state.includedByType = new Map(includedEntries);

    populateFilters();
    renderKpis();
    renderRoomRack();
    renderRoomTypes();
    renderSeasonPrices();
    renderExtraServices();
  } catch (error) {
    if (error?.stale || currentVersion !== state.loadVersion) return;
    handleError(error);
    els.roomRackContainer.textContent = '';
    els.roomRackContainer.append(el('p', 'table-state', 'Veriler yüklenemedi.'));
    setTableState(els.roomTypesBody, 6, 'Oda türleri yüklenemedi.');
    setTableState(els.seasonPricesBody, 6, 'Sezon fiyatları yüklenemedi.');
    setTableState(els.extraServicesBody, 6, 'Ekstralar yüklenemedi.');
  }
}

function populateFilters() {
  const floors = Array.from(new Set(state.rooms.map((r) => Number(r.floor))))
    .filter((f) => Number.isFinite(f))
    .sort((a, b) => a - b);

  fillSelect(els.filterFloor, floors, (f) => f, (f) => `${f}. Kat`, 'Tüm katlar');
  fillSelect(els.filterRoomType, state.roomTypes, (rt) => rt.id, (rt) => rt.name, 'Tüm oda türleri');
  fillSelect(els.seasonFilterRoomType, state.roomTypes, (rt) => rt.id, (rt) => rt.name, 'Tüm oda türleri');
}

function getActiveSeasonForType(roomTypeId) {
  return state.seasonPrices.find(
    (sp) => Number(sp.roomTypeId) === Number(roomTypeId) && sp.isActiveToday && (sp.currency || 'TRY') === 'TRY',
  ) || null;
}

function getRoomTypeById(roomTypeId) {
  return state.roomTypes.find((rt) => Number(rt.id) === Number(roomTypeId)) || null;
}

/* 5. KPI ve Görünümler */
function renderKpis() {
  const counts = { total: state.rooms.length, Bos: 0, Dolu: 0, Temizlikte: 0, maintenance: 0 };
  for (const r of state.rooms) {
    if (r.status === 'Bos') counts.Bos += 1;
    else if (r.status === 'Dolu') counts.Dolu += 1;
    else if (r.status === 'Temizlikte') counts.Temizlikte += 1;
    else if (r.status === 'Tadilatta' || r.status === 'Arizali') counts.maintenance += 1;
  }
  const activeSeasonsCount = state.seasonPrices.filter((sp) => sp.isActiveToday).length;

  els.kpiTotalRooms.textContent = String(counts.total);
  els.kpiEmptyRooms.textContent = String(counts.Bos);
  els.kpiOccupiedRooms.textContent = String(counts.Dolu);
  els.kpiCleaningRooms.textContent = String(counts.Temizlikte);
  els.kpiMaintenanceRooms.textContent = String(counts.maintenance);
  els.kpiActiveSeasons.textContent = String(activeSeasonsCount);
}

function syncKpiFilterState(statusFilter) {
  for (const btn of els.kpiFilterBtns) {
    btn.setAttribute('aria-pressed', btn.dataset.statusFilter === statusFilter ? 'true' : 'false');
  }
}

function resetRackFilters({ focus = false } = {}) {
  els.filterFloor.value = '';
  els.filterStatus.value = '';
  els.filterRoomType.value = '';
  renderRoomRack();
  if (focus) els.filterFloor.focus();
}

function renderRoomRack() {
  const floorFilter = els.filterFloor.value;
  const statusFilter = els.filterStatus.value;
  const typeFilter = els.filterRoomType.value;

  syncKpiFilterState(statusFilter);

  const filtered = state.rooms.filter((room) => {
    if (floorFilter !== '' && String(room.floor) !== floorFilter) return false;
    if (statusFilter === 'maintenance') {
      if (room.status !== 'Tadilatta' && room.status !== 'Arizali') return false;
    } else if (statusFilter !== '' && room.status !== statusFilter) {
      return false;
    }
    if (typeFilter !== '' && String(room.roomTypeId) !== typeFilter) return false;
    return true;
  });

  const hasActiveFilters = floorFilter !== '' || statusFilter !== '' || typeFilter !== '';
  updateFilterSummary(els.rackFilterSummary, hasActiveFilters, filtered.length, state.rooms.length, 'oda');
  els.btnClearRackFilters.hidden = !hasActiveFilters;

  els.roomRackContainer.textContent = '';
  if (!filtered.length) {
    if (!hasActiveFilters) {
      els.roomRackContainer.append(el('p', 'table-state', 'Kayıtlı oda bulunamadı.'));
      return;
    }
    const emptyWrap = el('div', 'table-state rack-empty');
    emptyWrap.append(
      el('p', '', 'Seçilen filtrelere uygun oda bulunamadı.'),
      actionBtn('Filtreleri sıfırla', 'secondary', () => resetRackFilters({ focus: true })),
    );
    els.roomRackContainer.append(emptyWrap);
    return;
  }

  const byFloor = new Map();
  for (const room of filtered) {
    const floor = Number(room.floor);
    if (!byFloor.has(floor)) byFloor.set(floor, []);
    byFloor.get(floor).push(room);
  }

  const sortedFloors = Array.from(byFloor.keys()).sort((a, b) => a - b);
  for (const floor of sortedFloors) {
    const roomsOnFloor = byFloor.get(floor).slice().sort((a, b) =>
      String(a.roomNumber).localeCompare(String(b.roomNumber), 'tr', { numeric: true }),
    );

    const group = el('section', 'floor-group');
    group.setAttribute('aria-label', `${floor}. Kat, ${roomsOnFloor.length} oda`);
    const header = el('div', 'floor-header');
    header.append(
      el('h3', 'floor-title num', `${floor}. Kat`),
      el('span', 'badge badge-neutral num', `${roomsOnFloor.length} oda`),
    );

    const grid = el('div', 'room-grid');
    for (const room of roomsOnFloor) {
      grid.append(buildRoomCard(room));
    }

    group.append(header, grid);
    els.roomRackContainer.append(group);
  }
}

function buildRoomCard(room) {
  const tone = STATUS_META[room.status]?.[1] || 'info';
  const card = el('article', `room-card tone-${tone}`);
  const roomTitleId = `room-card-title-${room.id}`;
  card.setAttribute('aria-labelledby', roomTitleId);

  const top = el('div', 'room-card-top');
  const titleWrap = el('div');
  const roomNumberEl = el('div', 'room-number num', `Oda ${room.roomNumber}`);
  roomNumberEl.id = roomTitleId;
  titleWrap.append(
    roomNumberEl,
    el('div', 'room-type-label', room.roomTypeName || 'Oda Türü'),
  );
  top.append(titleWrap, createBadge(room.status));

  const meta = el('div', 'room-meta');
  meta.append(
    el('span', '', `Manzara: ${room.view || 'Belirtilmemiş'}`),
    el('span', '', room.smokingAllowed ? 'Sigara içilebilir' : 'Sigara içilmez'),
  );

  const rt = getRoomTypeById(room.roomTypeId);
  const defaultPrice = rt ? rt.defaultPrice : 0;
  const activeSeason = getActiveSeasonForType(room.roomTypeId);

  const priceBox = el('div', 'room-price-box num');
  if (activeSeason) {
    const seasonLine = el('div', 'room-price-season', `Bugün geçerli sezon: ${formatCurrency(activeSeason.nightlyPrice)}`);
    const defaultLine = el('div', 'muted', `Varsayılan: ${formatCurrency(defaultPrice)}`);
    priceBox.append(seasonLine, defaultLine);
  } else {
    priceBox.textContent = `Varsayılan: ${formatCurrency(defaultPrice)}`;
  }

  const extrasWrap = el('div', 'room-extras');
  const included = state.includedByType.get(room.roomTypeId);
  if (included === null) {
    extrasWrap.append(el('span', 'badge badge-error', 'Ekstralar yüklenemedi'));
  } else if (Array.isArray(included) && included.length) {
    for (const svc of included) {
      extrasWrap.append(el('span', 'badge badge-success', svc.name));
    }
  } else {
    extrasWrap.append(el('span', 'badge badge-neutral', 'Dahil ekstra yok'));
  }

  const statusRow = el('div', 'room-card-status-row');
  const select = el('select', 'inline-select');
  select.setAttribute('aria-label', `Oda ${room.roomNumber} durumu`);
  fillSelect(select, ROOM_STATUSES, (st) => st, (st) => STATUS_META[st]?.[0] || st);
  select.value = room.status;

  const saveBtn = actionBtn('Kaydet', 'secondary', async (btn) => {
    if (btn.disabled) return;
    if (select.value === room.status) {
      showStatus(`Oda ${room.roomNumber} durumu zaten "${STATUS_META[room.status]?.[0] || room.status}".`, 'info');
      return;
    }
    await withBusyControls([btn, select], [btn], async () => {
      try {
        await apiRequest(`/rooms/${room.id}/status`, { method: 'PATCH', body: { status: select.value } });
        showStatus(`Oda ${room.roomNumber} durumu güncellendi.`, 'success');
        await loadAllData();
      } catch (error) {
        select.value = room.status;
        handleError(error);
      }
    });
  }, `Oda ${room.roomNumber} durumunu kaydet`);

  statusRow.append(select, saveBtn);
  card.append(top, meta, priceBox, extrasWrap, statusRow);

  if (isManager()) {
    const managerActions = el('div', 'room-card-manager-actions');
    managerActions.append(
      actionBtn('Odayı Düzenle', 'secondary', (btn) => openEditRoomDialog(room, btn), `Oda ${room.roomNumber} kaydını düzenle`),
      actionBtn(
        'Fiyat & Tür Düzenle',
        'secondary',
        (btn) => {
          const targetType = getRoomTypeById(room.roomTypeId);
          if (targetType) openEditRoomTypeDialog(targetType, btn);
        },
        `${room.roomTypeName} fiyat ve tür bilgilerini düzenle`,
      ),
      actionBtn(
        'Dahil Ekstraları Seç',
        'secondary',
        (btn) => {
          const targetType = getRoomTypeById(room.roomTypeId);
          if (targetType) openIncludedServicesDialog(targetType, btn);
        },
        `${room.roomTypeName} dahil ekstralarını seç`,
      ),
    );
    card.append(managerActions);
  }

  return card;
}

function renderRoomTypes() {
  if (!state.roomTypes.length) {
    setTableState(els.roomTypesBody, 6, 'Henüz oda türü kaydı yok.');
    return;
  }
  els.roomTypesBody.textContent = '';

  for (const rt of state.roomTypes) {
    const activeSeason = getActiveSeasonForType(rt.id);
    const included = state.includedByType.get(rt.id);

    const seasonCellContent = [];
    if (activeSeason) {
      seasonCellContent.push(
        el('span', 'num', `${formatCurrency(activeSeason.nightlyPrice)} `),
        el('span', 'badge badge-success', `Bugün geçerli (${activeSeason.seasonName})`),
      );
    } else {
      seasonCellContent.push(el('span', 'muted', 'Yok (Varsayılan geçerli)'));
    }

    const extrasCellWrap = el('div', 'room-extras');
    if (included === null) {
      extrasCellWrap.append(el('span', 'badge badge-error', 'Ekstralar yüklenemedi'));
    } else if (Array.isArray(included) && included.length) {
      for (const svc of included) extrasCellWrap.append(el('span', 'badge badge-success', svc.name));
    } else {
      extrasCellWrap.append(el('span', 'muted', '—'));
    }

    const buttons = isManager() ? [
      actionBtn(
        'Fiyat & Tür Düzenle',
        'secondary',
        (btn) => openEditRoomTypeDialog(rt, btn),
        `${rt.name} fiyat ve tür bilgilerini düzenle`,
      ),
      actionBtn(
        'Dahil Ekstraları Seç',
        'secondary',
        (btn) => openIncludedServicesDialog(rt, btn),
        `${rt.name} dahil ekstralarını seç`,
      ),
    ] : [];

    const specs = `${rt.capacity} kişi / ${rt.bedCount} yatak / ${rt.squareMeters ? `${rt.squareMeters} m²` : '—'}`;
    els.roomTypesBody.append(
      row(
        cell(rt.name),
        numCell(specs),
        numCell(formatCurrency(rt.defaultPrice)),
        cell(seasonCellContent),
        cell(extrasCellWrap),
        actionsCell(buttons),
      ),
    );
  }
}

function resetSeasonFilter({ focus = false } = {}) {
  els.seasonFilterRoomType.value = '';
  renderSeasonPrices();
  if (focus) els.seasonFilterRoomType.focus();
}

function renderSeasonPrices() {
  const filterTypeId = els.seasonFilterRoomType.value;
  const items = filterTypeId
    ? state.seasonPrices.filter((sp) => String(sp.roomTypeId) === filterTypeId)
    : state.seasonPrices;

  updateFilterSummary(els.seasonFilterSummary, Boolean(filterTypeId), items.length, state.seasonPrices.length, 'sezon');
  els.btnClearSeasonFilter.hidden = !filterTypeId;

  if (!items.length) {
    if (!filterTypeId) {
      setTableState(els.seasonPricesBody, 6, 'Sezon fiyatı kaydı bulunamadı.');
      return;
    }
    const emptyWrap = el('div', 'rack-empty');
    emptyWrap.append(
      el('p', '', 'Seçilen oda türü için sezon fiyatı kaydı bulunamadı.'),
      actionBtn('Tüm oda türlerini göster', 'secondary', () => resetSeasonFilter({ focus: true })),
    );
    setTableState(els.seasonPricesBody, 6, emptyWrap);
    return;
  }
  els.seasonPricesBody.textContent = '';

  for (const sp of items) {
    const statusBadge = sp.isActiveToday
      ? el('span', 'badge badge-success', 'Bugün geçerli')
      : el('span', 'badge badge-neutral', 'Planlı / Geçmiş');

    const seasonLabel = sp.roomTypeName ? `${sp.roomTypeName} — ${sp.seasonName}` : sp.seasonName;
    const buttons = isManager() ? [
      actionBtn(
        'Düzenle',
        'secondary',
        (btn) => openSeasonPriceDialog(sp, btn),
        `${seasonLabel} sezon fiyatını düzenle`,
      ),
      actionBtn(
        'Sil',
        'danger',
        (btn) => confirmDelete({
          title: 'Sezon Fiyatını Sil',
          message: `"${sp.seasonName}" sezon fiyatını silmek istediğinize emin misiniz?`,
          path: `/season-prices/${sp.id}`,
          successMessage: `"${sp.seasonName}" sezon fiyatı silindi.`,
          btn,
        }),
        `${seasonLabel} sezon fiyatını sil`,
      ),
    ] : [];

    els.seasonPricesBody.append(
      row(
        cell(sp.roomTypeName),
        cell(sp.seasonName),
        numCell(`${formatDate(sp.startDate)} – ${formatDate(sp.endDate)}`),
        numCell(formatCurrency(sp.nightlyPrice)),
        cell(statusBadge),
        actionsCell(buttons),
      ),
    );
  }
}

function renderExtraServices() {
  if (!state.extraServices.length) {
    setTableState(els.extraServicesBody, 6, 'Ekstra hizmet kaydı bulunamadı.');
    return;
  }
  els.extraServicesBody.textContent = '';

  for (const svc of state.extraServices) {
    const buttons = isManager() ? [
      actionBtn(
        'Düzenle',
        'secondary',
        (btn) => openEditExtraServiceDialog(svc, btn),
        `${svc.name} ekstra hizmetini düzenle`,
      ),
      actionBtn(
        'Sil',
        'danger',
        (btn) => confirmDelete({
          title: 'Ekstra Hizmeti Sil',
          message: `"${svc.name}" ekstra hizmetini silmek istediğinize emin misiniz?`,
          path: `/extra-services/${svc.id}`,
          successMessage: `"${svc.name}" ekstra hizmeti silindi.`,
          btn,
        }),
        `${svc.name} ekstra hizmetini sil`,
      ),
    ] : [];

    els.extraServicesBody.append(
      row(
        cell(svc.name),
        cell(svc.category || '—'),
        numCell(formatCurrency(svc.unitPrice)),
        numCell(`%${Number(svc.vatRate ?? 0).toLocaleString('tr-TR', { maximumFractionDigits: 2 })}`),
        cell(svc.description || '—'),
        actionsCell(buttons),
      ),
    );
  }
}

function confirmDelete({ title = 'Silme Onayı', message, path, successMessage, btn }) {
  if (btn.disabled) return;
  openDialog({
    title,
    submitLabel: 'Sil',
    submitVariant: 'danger',
    notice: message,
    noticeTone: 'error',
    fields: [],
    trigger: btn,
    async onSubmit() {
      await apiRequest(path, { method: 'DELETE' });
      showStatus(successMessage, 'success');
      await loadAllData();
    },
  });
}

/* 6. Modal (Diyalog) Yardımcıları ve Yönetim Formları */
function buildCheckboxGroup(name, labelText, options, emptyText) {
  const fieldset = el('fieldset', 'checkbox-fieldset');
  fieldset.append(el('legend', '', labelText));

  if (!options.length) {
    fieldset.append(el('p', 'muted', emptyText || 'Seçenek bulunamadı.'));
    return fieldset;
  }

  const list = el('div', 'checkbox-list');
  for (const opt of options) {
    const itemLabel = el('label', 'checkbox-item');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.name = name;
    cb.value = String(opt.value);
    cb.checked = Boolean(opt.checked);
    itemLabel.append(cb, el('span', '', opt.label));
    list.append(itemLabel);
  }
  fieldset.append(list);
  return fieldset;
}

function openDialog({
  title,
  submitLabel = 'Onayla',
  submitVariant = 'primary',
  notice = '',
  noticeTone = 'info',
  fields = [],
  onSubmit,
  trigger,
}) {
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  state.dialogTrigger = trigger || (active && !els.dialog.contains(active) ? active : null);
  state.dialogSubmitHandler = onSubmit;
  els.dialog.removeAttribute('aria-describedby');
  els.dialogTitle.textContent = title;
  els.dialogSubmitBtn.textContent = submitLabel;
  els.dialogSubmitBtn.className = `btn btn-${submitVariant}`;
  els.dialogSubmitBtn.hidden = false;
  els.dialogCancelBtn.textContent = 'Vazgeç';
  hideAlert(els.dialogFeedback);
  els.dialogFields.textContent = '';

  if (notice) {
    const noticeEl = el('div', `alert alert-${noticeTone}`, notice);
    if (!fields.length) {
      noticeEl.id = 'dialog-confirm-notice';
      els.dialog.setAttribute('aria-describedby', noticeEl.id);
    }
    els.dialogFields.append(noticeEl);
  }

  for (const field of fields) {
    if (field.type === 'checkbox') {
      const wrapper = el('div', 'field checkbox-field');
      const control = document.createElement('input');
      control.type = 'checkbox';
      control.id = field.id;
      control.name = field.name;
      control.checked = Boolean(field.checked);
      const label = el('label', '', field.label);
      label.htmlFor = field.id;
      wrapper.append(control, label);
      els.dialogFields.append(wrapper);
      continue;
    }

    if (field.type === 'checkboxGroup') {
      els.dialogFields.append(buildCheckboxGroup(field.name, field.label, field.options, field.emptyText));
      continue;
    }

    const wrapper = el('div', 'field');
    const label = el('label', '', field.label);
    label.htmlFor = field.id;

    let control;
    if (field.type === 'select') {
      control = document.createElement('select');
      for (const opt of field.options) {
        const optionEl = el('option', '', opt.label);
        optionEl.value = String(opt.value);
        if (field.value !== undefined && String(field.value) === String(opt.value)) optionEl.selected = true;
        control.append(optionEl);
      }
    } else if (field.type === 'textarea') {
      control = document.createElement('textarea');
      control.rows = field.rows || 3;
      if (field.value !== undefined) control.value = String(field.value);
      if (field.maxlength) control.maxLength = Number(field.maxlength);
      if (field.placeholder) control.placeholder = field.placeholder;
    } else {
      control = document.createElement('input');
      control.type = field.type || 'text';
      for (const attr of ['value', 'min', 'max', 'step', 'placeholder']) {
        if (field[attr] !== undefined && field[attr] !== '') control[attr] = String(field[attr]);
      }
      if (field.maxlength) control.maxLength = Number(field.maxlength);
    }

    control.id = field.id;
    control.name = field.name;
    if (field.required) control.required = true;
    wrapper.append(label, control);
    els.dialogFields.append(wrapper);
  }

  els.dialog.showModal();
  const firstControl = els.dialogFields.querySelector('input, select, textarea');
  if (firstControl) firstControl.focus();
  else els.dialogCancelBtn.focus();
}

function closeDialog() {
  if (els.dialog.open) els.dialog.close();
  els.dialog.removeAttribute('aria-describedby');
  setBusy([els.dialogForm, els.dialogSubmitBtn], false);
  els.dialogSubmitBtn.disabled = false;
  els.dialogSubmitBtn.className = 'btn btn-primary';
  els.dialogSubmitBtn.hidden = false;
  els.dialogCancelBtn.textContent = 'Vazgeç';
  state.dialogSubmitHandler = null;
  const trigger = state.dialogTrigger;
  state.dialogTrigger = null;
  if (trigger && trigger.isConnected && typeof trigger.focus === 'function') {
    trigger.focus();
  } else {
    els.mainContent?.focus?.({ preventScroll: true });
  }
}

function pickChangedFields(initial, next) {
  const diff = {};
  for (const [key, val] of Object.entries(next)) {
    if (initial[key] !== val) diff[key] = val;
  }
  return diff;
}

function parseExtraPayload(fd, form) {
  const name = trimVal(fd, 'name');
  const category = trimVal(fd, 'category');
  const unitPriceRaw = trimVal(fd, 'unitPrice');
  const vatRateRaw = trimVal(fd, 'vatRate');
  const description = trimVal(fd, 'description');

  if (!name || name.length > 100) {
    failFormField(form, 'name', 'Hizmet adı 1 ile 100 karakter arasında olmalıdır.');
  }
  if (!category || category.length > 50) {
    failFormField(form, 'category', 'Kategori 1 ile 50 karakter arasında olmalıdır.');
  }
  if (unitPriceRaw === '' || !Number.isFinite(Number(unitPriceRaw)) || Number(unitPriceRaw) < 0) {
    failFormField(form, 'unitPrice', 'Birim fiyat zorunludur ve 0 veya daha büyük olmalıdır.');
  }
  if (vatRateRaw === '' || !Number.isFinite(Number(vatRateRaw)) || Number(vatRateRaw) < 0 || Number(vatRateRaw) > 100) {
    failFormField(form, 'vatRate', 'KDV oranı 0 ile 100 arasında olmalıdır.');
  }
  if (description.length > 255) {
    failFormField(form, 'description', 'Açıklama en fazla 255 karakter olabilir.');
  }

  return {
    name,
    category,
    unitPrice: Number(unitPriceRaw),
    vatRate: Number(vatRateRaw),
    description: description || null,
  };
}

function parseSeasonPricePayload(fd, form = els.dialogForm) {
  const roomTypeId = Number(fd.get('roomTypeId'));
  const seasonName = trimVal(fd, 'seasonName');
  const startDate = trimVal(fd, 'startDate');
  const endDate = trimVal(fd, 'endDate');
  const nightlyPriceRaw = trimVal(fd, 'nightlyPrice');
  const nightlyPrice = Number(nightlyPriceRaw);

  if (!Number.isInteger(roomTypeId) || roomTypeId <= 0) {
    failFormField(form, 'roomTypeId', 'Geçerli bir oda türü seçiniz.');
  }
  if (!seasonName || seasonName.length > 100) {
    failFormField(form, 'seasonName', 'Sezon adı 1 ile 100 karakter arasında olmalıdır.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
    failFormField(form, 'startDate', 'Başlangıç tarihi geçerli olmalıdır.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
    failFormField(form, 'endDate', 'Bitiş tarihi geçerli olmalıdır.');
  }
  if (endDate < startDate) {
    failFormField(form, 'endDate', 'Bitiş tarihi başlangıç tarihinden önce olamaz.');
  }
  if (nightlyPriceRaw === '' || !Number.isFinite(nightlyPrice) || nightlyPrice <= 0) {
    failFormField(form, 'nightlyPrice', 'Gecelik fiyat 0’dan büyük olmalıdır.');
  }

  return {
    roomTypeId,
    seasonName,
    startDate,
    endDate,
    nightlyPrice,
  };
}

function parseRoomEditPayload(fd, form = els.dialogForm) {
  const roomTypeId = Number(fd.get('roomTypeId'));
  if (!Number.isInteger(roomTypeId) || roomTypeId <= 0) {
    failFormField(form, 'roomTypeId', 'Geçerli bir oda türü seçiniz.');
  }

  const roomNumber = trimVal(fd, 'roomNumber');
  if (!roomNumber || roomNumber.length > 10) {
    failFormField(form, 'roomNumber', 'Oda numarası 1 ile 10 karakter arasında olmalıdır.');
  }

  const floor = parseIntField(form, fd, 'floor', 'Kat', { min: -5, max: 200 });

  const status = String(fd.get('status') || '');
  if (!ROOM_STATUSES.includes(status)) {
    failFormField(form, 'status', 'Geçerli bir oda durumu seçiniz.');
  }

  const view = trimVal(fd, 'view');
  if (view.length > 50) {
    failFormField(form, 'view', 'Manzara alanı en fazla 50 karakter olabilir.');
  }

  return {
    roomTypeId,
    roomNumber,
    floor,
    status,
    view: view || null,
    smokingAllowed: $('dlg-room-smoking')?.checked || false,
  };
}

function openEditRoomDialog(room, trigger) {
  const initial = {
    roomTypeId: Number(room.roomTypeId),
    roomNumber: String(room.roomNumber || ''),
    floor: Number(room.floor),
    status: String(room.status || 'Bos'),
    view: room.view ? String(room.view) : null,
    smokingAllowed: Boolean(room.smokingAllowed),
  };

  openDialog({
    title: `Oda Düzenle — Oda ${room.roomNumber}`,
    submitLabel: 'Kaydet',
    trigger,
    fields: [
      { id: 'dlg-room-number', name: 'roomNumber', label: 'Oda numarası', type: 'text', value: room.roomNumber, maxlength: 10, required: true },
      {
        id: 'dlg-room-type', name: 'roomTypeId', label: 'Oda türü', type: 'select', required: true,
        value: room.roomTypeId,
        options: state.roomTypes.map((rt) => ({ value: rt.id, label: `${rt.name} (${formatCurrency(rt.defaultPrice)})` })),
      },
      { id: 'dlg-room-floor', name: 'floor', label: 'Kat', type: 'number', min: -5, max: 200, value: room.floor, required: true },
      { id: 'dlg-room-view', name: 'view', label: 'Manzara (isteğe bağlı)', type: 'text', value: room.view || '', maxlength: 50, placeholder: 'Deniz, Şehir' },
      {
        id: 'dlg-room-status', name: 'status', label: 'Durum', type: 'select', required: true,
        value: room.status,
        options: ROOM_STATUSES.map((st) => ({ value: st, label: STATUS_META[st]?.[0] || st })),
      },
      { id: 'dlg-room-smoking', name: 'smokingAllowed', label: 'Sigara içilebilir', type: 'checkbox', checked: Boolean(room.smokingAllowed) },
    ],
    async onSubmit(fd) {
      const next = parseRoomEditPayload(fd, els.dialogForm);
      const diff = pickChangedFields(initial, next);
      if (!Object.keys(diff).length) {
        showStatus('Oda bilgilerinde değişiklik yapılmadı.', 'info');
        return;
      }
      await apiRequest(`/rooms/${room.id}`, { method: 'PATCH', body: diff });
      showStatus(`Oda ${next.roomNumber} bilgileri güncellendi.`, 'success');
      await loadAllData();
    },
  });
}

function roomTypeFields(rt) {
  return [
    { id: 'dlg-rt-name', name: 'name', label: 'Tür adı', type: 'text', value: rt.name, maxlength: 50, required: true },
    { id: 'dlg-rt-price', name: 'defaultPrice', label: 'Varsayılan gecelik fiyat (TRY)', type: 'number', min: 1, step: '0.01', value: rt.defaultPrice, required: true },
    { id: 'dlg-rt-capacity', name: 'capacity', label: 'Kapasite (kişi)', type: 'number', min: 1, max: 20, value: rt.capacity, required: true },
    { id: 'dlg-rt-beds', name: 'bedCount', label: 'Yatak sayısı', type: 'number', min: 1, max: 20, value: rt.bedCount, required: true },
    { id: 'dlg-rt-sqm', name: 'squareMeters', label: 'Metrekare (isteğe bağlı)', type: 'number', min: 1, max: 1000, value: rt.squareMeters ?? '' },
    { id: 'dlg-rt-desc', name: 'description', label: 'Açıklama (isteğe bağlı)', type: 'textarea', value: rt.description || '', maxlength: 1000 },
  ];
}

function buildRoomTypePayload(fd, form = els.dialogForm) {
  const name = trimVal(fd, 'name');
  if (!name || name.length > 50) {
    failFormField(form, 'name', 'Oda türü adı 1 ile 50 karakter arasında olmalıdır.');
  }

  const defaultPriceRaw = trimVal(fd, 'defaultPrice');
  const defaultPrice = Number(defaultPriceRaw);
  if (!defaultPriceRaw || !Number.isFinite(defaultPrice) || defaultPrice <= 0 || defaultPrice > 99999999.99) {
    failFormField(form, 'defaultPrice', 'Varsayılan gecelik fiyat 0’dan büyük geçerli bir sayı olmalıdır.');
  }

  const capacity = parseIntField(form, fd, 'capacity', 'Kapasite', { min: 1, max: 20 });
  const bedCount = parseIntField(form, fd, 'bedCount', 'Yatak sayısı', { min: 1, max: 20 });

  const sqmRaw = trimVal(fd, 'squareMeters');
  const squareMeters = sqmRaw ? parseIntField(form, fd, 'squareMeters', 'Metrekare', { min: 1, max: 1000 }) : null;

  const descRaw = trimVal(fd, 'description');
  if (descRaw.length > 1000) {
    failFormField(form, 'description', 'Açıklama en fazla 1000 karakter olabilir.');
  }

  return {
    name,
    defaultPrice,
    capacity,
    bedCount,
    squareMeters,
    description: descRaw || null,
  };
}

function openEditRoomTypeDialog(rt, trigger) {
  const initial = {
    name: String(rt.name || ''),
    defaultPrice: Number(rt.defaultPrice),
    capacity: Number(rt.capacity),
    bedCount: Number(rt.bedCount),
    squareMeters: rt.squareMeters !== null && rt.squareMeters !== undefined ? Number(rt.squareMeters) : null,
    description: rt.description ? String(rt.description) : null,
  };

  openDialog({
    title: `Oda Türü & Fiyat Düzenle — ${rt.name}`,
    submitLabel: 'Kaydet',
    notice: `Bu değişiklik ${rt.name} tipindeki tüm odaları etkiler.`,
    trigger,
    fields: roomTypeFields(rt),
    async onSubmit(fd) {
      const next = buildRoomTypePayload(fd, els.dialogForm);
      const diff = pickChangedFields(initial, next);
      if (!Object.keys(diff).length) {
        showStatus('Oda türü bilgilerinde değişiklik yapılmadı.', 'info');
        return;
      }
      await apiRequest(`/room-types/${rt.id}`, { method: 'PATCH', body: diff });
      showStatus(`"${next.name}" oda türü güncellendi.`, 'success');
      await loadAllData();
    },
  });
}

async function openIncludedServicesDialog(rt, trigger) {
  let currentItems = state.includedByType.get(rt.id);
  if (!Array.isArray(currentItems)) {
    let loaded = false;
    await withBusyControls([trigger], [trigger], async () => {
      try {
        const res = await apiRequest(`/room-types/${rt.id}/included-services`);
        currentItems = res.items || [];
        state.includedByType.set(rt.id, currentItems);
        loaded = true;
      } catch (error) {
        showStatus(
          `${rt.name} için mevcut dahil ekstralar yüklenemedi (${error.message}). Veri kaybını önlemek için düzenleme kapatıldı.`,
          'error',
        );
      }
    });
    if (!loaded) return;
  }

  const selectedIds = new Set(currentItems.map((s) => Number(s.id)));
  openDialog({
    title: `Dahil Ekstralar — ${rt.name}`,
    submitLabel: 'Ekstraları kaydet',
    notice: `Bu değişiklik ${rt.name} tipindeki tüm odaları etkiler.`,
    trigger,
    fields: [
      {
        name: 'serviceIds',
        label: 'Oda fiyatına dahil ücretsiz ekstralar',
        type: 'checkboxGroup',
        emptyText: 'Tanımlı ekstra hizmet bulunamadı.',
        options: state.extraServices.map((svc) => ({
          value: svc.id,
          label: `${svc.name} (${svc.category || 'Genel'} · ${formatCurrency(svc.unitPrice)})`,
          checked: selectedIds.has(Number(svc.id)),
        })),
      },
    ],
    async onSubmit(fd) {
      const serviceIds = Array.from(
        new Set(fd.getAll('serviceIds').map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0)),
      );
      const unchanged =
        serviceIds.length === selectedIds.size && serviceIds.every((id) => selectedIds.has(id));
      if (unchanged) {
        showStatus(`"${rt.name}" dahil ekstralarında değişiklik yapılmadı.`, 'info');
        return;
      }
      await apiRequest(`/room-types/${rt.id}/included-services`, { method: 'PUT', body: { serviceIds } });
      showStatus(`"${rt.name}" için dahil ekstralar güncellendi.`, 'success');
      await loadAllData();
    },
  });
}

function openSeasonPriceDialog(existing, trigger) {
  const isEdit = Boolean(existing);
  const defaultTypeId = existing ? existing.roomTypeId : (els.seasonFilterRoomType.value || state.roomTypes[0]?.id || '');
  const initial = isEdit
    ? {
        roomTypeId: Number(existing.roomTypeId),
        seasonName: String(existing.seasonName || '').trim(),
        startDate: existing.startDate ? String(existing.startDate).slice(0, 10) : '',
        endDate: existing.endDate ? String(existing.endDate).slice(0, 10) : '',
        nightlyPrice: Number(existing.nightlyPrice),
      }
    : null;

  openDialog({
    title: isEdit ? `Sezon Fiyatı Düzenle — ${existing.seasonName}` : 'Yeni Sezon Fiyatı Ekle',
    submitLabel: isEdit ? 'Güncelle' : 'Ekle',
    trigger,
    fields: [
      {
        id: 'dlg-sp-type', name: 'roomTypeId', label: 'Oda türü', type: 'select', required: true,
        value: defaultTypeId,
        options: state.roomTypes.map((rt) => ({ value: rt.id, label: rt.name })),
      },
      { id: 'dlg-sp-name', name: 'seasonName', label: 'Sezon adı', type: 'text', value: existing?.seasonName || '', maxlength: 100, placeholder: 'Örn. Yaz Yüksek Sezon', required: true },
      { id: 'dlg-sp-start', name: 'startDate', label: 'Başlangıç tarihi', type: 'date', value: existing?.startDate ? String(existing.startDate).slice(0, 10) : '', required: true },
      { id: 'dlg-sp-end', name: 'endDate', label: 'Bitiş tarihi', type: 'date', value: existing?.endDate ? String(existing.endDate).slice(0, 10) : '', required: true },
      { id: 'dlg-sp-price', name: 'nightlyPrice', label: 'Gecelik fiyat (TRY)', type: 'number', min: 1, step: '0.01', value: existing?.nightlyPrice ?? '', required: true },
    ],
    async onSubmit(fd) {
      const payload = parseSeasonPricePayload(fd);
      if (isEdit) {
        const diff = pickChangedFields(initial, payload);
        if (!Object.keys(diff).length) {
          showStatus('Sezon fiyatı bilgilerinde değişiklik yapılmadı.', 'info');
          return;
        }
        await apiRequest(`/season-prices/${existing.id}`, { method: 'PATCH', body: diff });
        showStatus(`"${payload.seasonName}" sezon fiyatı güncellendi.`, 'success');
      } else {
        await apiRequest('/season-prices', { method: 'POST', body: payload });
        showStatus(`"${payload.seasonName}" sezon fiyatı eklendi.`, 'success');
      }
      await loadAllData();
    },
  });
  bindSeasonDateRange($('dlg-sp-start'), $('dlg-sp-end'));
}

function openEditExtraServiceDialog(svc, trigger) {
  const initial = {
    name: String(svc.name || '').trim(),
    category: String(svc.category || '').trim(),
    unitPrice: Number(svc.unitPrice),
    vatRate: Number(svc.vatRate ?? 20),
    description: String(svc.description || '').trim() || null,
  };

  openDialog({
    title: `Ekstra Düzenle — ${svc.name}`,
    submitLabel: 'Kaydet',
    trigger,
    fields: [
      { id: 'dlg-ext-name', name: 'name', label: 'Hizmet adı', type: 'text', value: svc.name ?? '', maxlength: 100, required: true },
      { id: 'dlg-ext-cat', name: 'category', label: 'Kategori', type: 'text', value: svc.category ?? '', maxlength: 50, required: true },
      { id: 'dlg-ext-price', name: 'unitPrice', label: 'Birim fiyat (TRY)', type: 'number', min: 0, step: '0.01', value: svc.unitPrice ?? '', required: true },
      { id: 'dlg-ext-vat', name: 'vatRate', label: 'KDV oranı (%)', type: 'number', min: 0, max: 100, step: '1', value: svc.vatRate ?? 20, required: true },
      { id: 'dlg-ext-desc', name: 'description', label: 'Açıklama (isteğe bağlı)', type: 'textarea', value: svc.description ?? '', maxlength: 255 },
    ],
    async onSubmit(fd) {
      const payload = parseExtraPayload(fd, els.dialogForm);
      const diff = pickChangedFields(initial, payload);
      if (!Object.keys(diff).length) {
        showStatus('Ekstra hizmet bilgilerinde değişiklik yapılmadı.', 'info');
        return;
      }
      await apiRequest(`/extra-services/${svc.id}`, { method: 'PATCH', body: diff });
      showStatus(`"${payload.name}" ekstra hizmeti güncellendi.`, 'success');
      await loadAllData();
    },
  });
}

/* 7. Olay Bağlantıları */
els.btnRefreshAll.addEventListener('click', () => withBusyControls([els.btnRefreshAll], [els.btnRefreshAll], loadAllData));
els.logoutBtn.addEventListener('click', () => showAuthRequired('Oturum kapatıldı. Devam etmek için Yönetim Paneli üzerinden giriş yapın.'));

for (const kpiBtn of els.kpiFilterBtns) {
  kpiBtn.addEventListener('click', () => {
    const target = kpiBtn.dataset.statusFilter || '';
    els.filterStatus.value = els.filterStatus.value === target ? '' : target;
    renderRoomRack();
  });
}

els.filterFloor.addEventListener('change', renderRoomRack);
els.filterStatus.addEventListener('change', renderRoomRack);
els.filterRoomType.addEventListener('change', renderRoomRack);
els.btnClearRackFilters.addEventListener('click', () => resetRackFilters({ focus: true }));
els.seasonFilterRoomType.addEventListener('change', renderSeasonPrices);
els.btnClearSeasonFilter.addEventListener('click', () => resetSeasonFilter({ focus: true }));

els.btnNewSeasonPrice.addEventListener('click', () => {
  if (!state.roomTypes.length) return showStatus('Önce en az bir oda türü tanımlanmalıdır.', 'error');
  openSeasonPriceDialog(null, els.btnNewSeasonPrice);
});

bindFormInvalidReset(els.createExtraForm);
bindFormInvalidReset(els.dialogForm);

els.createExtraForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (els.createExtraSubmit.disabled) return;
  clearFormInvalid(els.createExtraForm);
  let payload;
  try {
    payload = parseExtraPayload(new FormData(els.createExtraForm), els.createExtraForm);
  } catch (error) {
    showStatus(error.message, 'error');
    return;
  }

  await withBusyControls([els.createExtraSubmit], [els.createExtraForm, els.createExtraSubmit], async () => {
    try {
      await apiRequest('/extra-services', { method: 'POST', body: payload });
      els.createExtraForm.reset();
      clearFormInvalid(els.createExtraForm);
      $('extra-vat-rate').value = '20';
      showStatus(`"${payload.name}" ekstra hizmeti eklendi.`, 'success');
      await loadAllData();
    } catch (error) {
      handleError(error);
    }
  });
});

els.dialogCloseBtn.addEventListener('click', closeDialog);
els.dialogCancelBtn.addEventListener('click', closeDialog);
els.dialog.addEventListener('cancel', (e) => { e.preventDefault(); closeDialog(); });
els.dialog.addEventListener('click', (event) => {
  if (event.target !== els.dialog || event.detail === 0) return;
  const rect = els.dialog.getBoundingClientRect();
  const clickedInside =
    event.clientX >= rect.left &&
    event.clientX <= rect.right &&
    event.clientY >= rect.top &&
    event.clientY <= rect.bottom;
  if (!clickedInside) closeDialog();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && els.dialog.open) {
    e.preventDefault();
    closeDialog();
  }
});

els.dialogForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!state.dialogSubmitHandler || els.dialogSubmitBtn.disabled) return;
  hideAlert(els.dialogFeedback);
  clearFormInvalid(els.dialogForm);
  await withBusyControls([els.dialogSubmitBtn], [els.dialogForm, els.dialogSubmitBtn], async () => {
    try {
      await state.dialogSubmitHandler(new FormData(els.dialogForm));
      closeDialog();
    } catch (error) {
      if (!error?.stale) showAlert(els.dialogFeedback, error.message, 'error');
    }
  });
});

restoreSession();
