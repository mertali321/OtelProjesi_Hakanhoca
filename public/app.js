/* 1. Sabitler, Durum ve DOM Referansları */
const STORAGE_KEY = 'otel_panel_token';

const currencyFmt = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', minimumFractionDigits: 2 });
const dateFmt = new Intl.DateTimeFormat('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' });
const dateTimeFmt = new Intl.DateTimeFormat('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

const STATUS_META = {
  Bos: ['Boş', 'success'], Dolu: ['Dolu', 'info'], Temizlikte: ['Temizlikte', 'warning'],
  Tadilatta: ['Tadilatta', 'warning'], Arizali: ['Arızalı', 'error'], Onaylandi: ['Onaylandı', 'success'],
  Beklemede: ['Onay bekliyor', 'warning'], Iptal: ['İptal', 'error'], GirisYapildi: ['Giriş Yapıldı', 'info'],
  Tamamlandi: ['Tamamlandı', 'success'], DevamEdiyor: ['Devam Ediyor', 'info'], Ayrildi: ['Ayrıldı', 'success'],
  IadeEdildi: ['İade Edildi', 'warning'], Iade: ['İade', 'warning'], Hatali: ['Hatalı', 'error'],
  WalkIn: ['Kapıdan Giriş', 'info'], GecikmisCikis: ['Gecikmiş Çıkış', 'error'],
};

const PAYMENT_METHODS = { Nakit: 'Nakit', KrediKarti: 'Kredi Kartı', HavaleEFT: 'Havale / EFT', Doviz: 'Döviz' };
const PAYMENT_OPTIONS = Object.entries(PAYMENT_METHODS).map(([value, label]) => ({ value, label }));

const state = {
  token: sessionStorage.getItem(STORAGE_KEY) || '',
  user: null,
  activeTab: 'overview',
  sessionEpoch: 0,
  roomTypes: [],
  rooms: [],
  guests: [],
  extraServices: [],
  dialogTrigger: null,
  dialogSubmitHandler: null,
};

const $ = (id) => document.getElementById(id);

const els = {
  loginView: $('login-view'), loginForm: $('login-form'), loginFeedback: $('login-feedback'),
  loginUsername: $('login-username'), loginPassword: $('login-password'),
  loginUsernameError: $('login-username-error'), loginPasswordError: $('login-password-error'), loginSubmit: $('login-submit'),
  appShell: $('app-shell'), navTabs: Array.from(document.querySelectorAll('.nav-tab')),
  navReports: $('nav-reports'), sessionBadge: $('session-badge'), logoutBtn: $('logout-btn'),
  globalStatus: $('global-status'), mainContent: $('main-content'),
  tabPanels: {
    overview: $('tab-overview'), rooms: $('tab-rooms'), guests: $('tab-guests'),
    reservations: $('tab-reservations'), stays: $('tab-stays'), rfid: $('tab-rfid'), reports: $('tab-reports'),
  },
  overviewDateLabel: $('overview-date-label'),
  kpiTotalRooms: $('kpi-total-rooms'), kpiEmptyRooms: $('kpi-empty-rooms'),
  kpiOccupiedRooms: $('kpi-occupied-rooms'), kpiCleaningRooms: $('kpi-cleaning-rooms'),
  kpiCheckins: $('kpi-checkins'), kpiCheckouts: $('kpi-checkouts'),
  badgeCheckinsCount: $('badge-checkins-count'), badgeCheckoutsCount: $('badge-checkouts-count'), badgeOverdueCount: $('badge-overdue-count'),
  badgeActiveHoldsCount: $('badge-active-holds-count'),
  overviewCheckinsBody: $('overview-checkins-body'), overviewCheckoutsBody: $('overview-checkouts-body'), overviewOverdueBody: $('overview-overdue-body'),
  overviewActiveHoldsBody: $('overview-active-holds-body'),
  btnRefreshOverview: $('btn-refresh-overview'), btnQuickReservation: $('btn-quick-reservation'),
  roomsBody: $('rooms-body'), roomTypesBody: $('room-types-body'), roomFilterStatus: $('room-filter-status'),
  btnRefreshRooms: $('btn-refresh-rooms'), managerRoomForms: $('manager-room-forms'),
  createRoomTypeForm: $('create-room-type-form'), createRoomForm: $('create-room-form'), roomTypeSelect: $('room-type-select'),
  guestsBody: $('guests-body'), badgeGuestsCount: $('badge-guests-count'),
  guestSearchForm: $('guest-search-form'), guestSearchInput: $('guest-search-input'), createGuestForm: $('create-guest-form'),
  reservationFilterStatus: $('reservation-filter-status'), btnRefreshReservations: $('btn-refresh-reservations'),
  availabilityForm: $('availability-form'), availCheckIn: $('avail-checkin'), availCheckOut: $('avail-checkout'),
  availRoomType: $('avail-room-type'), availabilityBody: $('availability-body'),
  createReservationForm: $('create-reservation-form'), resGuestSelect: $('res-guest-select'), resRoomSelect: $('res-room-select'),
  resCheckIn: $('res-checkin'), resCheckOut: $('res-checkout'),
  reservationsBody: $('reservations-body'), badgeReservationsCount: $('badge-reservations-count'),
  stayFilterStatus: $('stay-filter-status'), btnRefreshStays: $('btn-refresh-stays'), btnWalkInCheckIn: $('btn-walkin-checkin'),
  staysBody: $('stays-body'), badgeStaysCount: $('badge-stays-count'), paymentsBody: $('payments-body'),
  monthlyReportForm: $('monthly-report-form'), reportYear: $('report-year'), reportMonth: $('report-month'),
  repMonthStart: $('rep-month-start'), repRoomCount: $('rep-room-count'), repCapacityNights: $('rep-capacity-nights'),
  repOccupiedNights: $('rep-occupied-nights'), repOccupancyRate: $('rep-occupancy-rate'), repRevenue: $('rep-revenue'),
  auditFilterForm: $('audit-filter-form'), auditTableFilter: $('audit-table-filter'), auditActionFilter: $('audit-action-filter'),
  auditLogsBody: $('audit-logs-body'),
  dialog: $('action-dialog'), dialogTitle: $('dialog-title'), dialogFeedback: $('dialog-feedback'),
  dialogForm: $('dialog-form'), dialogFields: $('dialog-fields'),
  dialogCloseBtn: $('dialog-close-btn'), dialogCancelBtn: $('dialog-cancel-btn'), dialogSubmitBtn: $('dialog-submit-btn'),
};

/* 2. Biçimlendirme ve DOM Yardımcıları */
const formatCurrency = (amount) => (Number.isFinite(Number(amount ?? 0)) ? currencyFmt.format(Number(amount ?? 0)) : '—');
const trimVal = (fd, key) => String(fd.get(key) || '').trim();
const isManager = () => state.user?.role === 'Yonetici';

function formatDate(value) {
  if (!value) return '—';
  const str = String(value);
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(str);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(str);
  return Number.isNaN(d.getTime()) ? str : dateFmt.format(d);
}

function formatDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : dateTimeFmt.format(d);
}

function formatArrivalTime(value) {
  // API, MySQL DATETIME değerini saat dilimi dönüşümü olmadan gönderir.
  const match = typeof value === 'string'
    ? /^\d{4}-\d{2}-\d{2} (\d{2}):(\d{2}):\d{2}$/.exec(value) : null;
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) return '—';
  return `${match[1]}:${match[2]}`;
}

function todayIso(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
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

function fillSelect(selectEl, items, getValue, getLabel) {
  const previous = selectEl.value;
  selectEl.textContent = '';
  for (const item of items) {
    const opt = el('option', '', getLabel(item));
    opt.value = String(getValue(item));
    selectEl.append(opt);
  }
  if (previous) selectEl.value = previous;
}

function setTableState(tbody, colSpan, message) {
  tbody.textContent = '';
  const td = cell(message, 'table-state');
  td.colSpan = colSpan;
  tbody.append(row(td));
}

function renderTable(tbody, colSpan, items, emptyMessage, renderRow) {
  if (!items.length) return setTableState(tbody, colSpan, emptyMessage);
  tbody.textContent = '';
  for (const item of items) tbody.append(renderRow(item));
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

/* 3. API İstemcisi ve Oturum Yönetimi */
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
    if (response.status === 401 && auth) handleLogout('Oturum süreniz doldu. Lütfen tekrar giriş yapın.');
    const err = new Error(data?.error?.message || `İstek başarısız oldu (${response.status}).`);
    err.status = response.status;
    err.code = data?.error?.code;
    throw err;
  }
  return data;
}

async function runRowAction(btn, fn) {
  if (btn.disabled) return;
  const btns = btn.closest('td')?.querySelectorAll('button') || [btn];
  for (const b of btns) b.disabled = true;
  try { await fn(); } catch (error) { handleError(error); } finally {
    for (const b of btns) b.disabled = false;
  }
}

async function confirmDelete({ message, path, successMessage, reload, btn }) {
  if (!window.confirm(message)) return;
  await runRowAction(btn, async () => {
    await apiRequest(path, { method: 'DELETE' });
    showStatus(successMessage, 'success');
    await reload();
  });
}

function handleFormSubmit(form, onSubmit) {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    try { await onSubmit(new FormData(form)); } catch (error) { handleError(error); }
  });
}

function updateRoleUI() {
  els.sessionBadge.textContent = `${state.user.username} · ${isManager() ? 'Yönetici' : 'Resepsiyon'}`;
  els.navReports.hidden = !isManager();
  els.managerRoomForms.hidden = !isManager();
}

function switchTab(tabName) {
  if (tabName === 'reports' && !isManager()) return;
  state.activeTab = tabName;
  clearStatus();

  for (const button of els.navTabs) {
    const active = button.dataset.tab === tabName;
    button.classList.toggle('is-active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  for (const [key, panel] of Object.entries(els.tabPanels)) panel.hidden = key !== tabName;

  if (tabName !== 'rfid') window.OtelRfidPanel?.deactivate?.();

  const loaders = {
    overview: loadOverview,
    rooms: loadRoomsAndTypes,
    guests: () => loadGuests(els.guestSearchInput.value.trim()),
    reservations: loadReservationsTab,
    stays: loadStaysTab,
    rfid: () => window.OtelRfidPanel?.activate?.({ apiRequest, showStatus, handleError, isManager, openDialog }),
    reports: loadReportsTab,
  };
  loaders[tabName]?.();
}

function showLoginView(message = '') {
  els.appShell.hidden = true;
  els.loginView.hidden = false;
  if (message) showAlert(els.loginFeedback, message, 'info');
  else hideAlert(els.loginFeedback);
  els.loginUsername.focus();
}

function showAppView() {
  els.loginView.hidden = true;
  els.appShell.hidden = false;
  updateRoleUI();
  switchTab('overview');
}

function handleLogout(reason = '') {
  state.sessionEpoch += 1;
  state.token = '';
  state.user = null;
  state.roomTypes = [];
  state.rooms = [];
  state.guests = [];
  state.extraServices = [];
  sessionStorage.removeItem(STORAGE_KEY);

  document.querySelectorAll('tbody').forEach((tb) => { tb.textContent = ''; });
  document.querySelectorAll('.kpi-value').forEach((kpi) => { kpi.textContent = '—'; });
  document.querySelectorAll('.card-header .badge').forEach((b) => { b.textContent = '0'; });
  clearStatus();
  window.OtelRfidPanel?.deactivate?.({ clear: true });
  closeDialog();
  showLoginView(reason);
}

async function restoreSession() {
  if (!state.token) return showLoginView();
  try {
    const data = await apiRequest('/auth/me');
    state.user = data.user;
    showAppView();
  } catch {
    handleLogout();
  }
}

/* 4. Modal (Diyalog) Yardımcıları */
function openDialog({ title, submitLabel = 'Onayla', notice = '', fields, onSubmit, trigger }) {
  state.dialogTrigger = trigger || document.activeElement;
  state.dialogSubmitHandler = onSubmit;
  els.dialogTitle.textContent = title;
  els.dialogSubmitBtn.textContent = submitLabel;
  els.dialogSubmitBtn.hidden = false;
  els.dialogCancelBtn.textContent = 'Vazgeç';
  hideAlert(els.dialogFeedback);
  els.dialogFields.textContent = '';

  if (notice) {
    const noticeBox = el('div', 'alert alert-info', notice);
    els.dialogFields.append(noticeBox);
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
      const wrapper = el('fieldset', 'field');
      wrapper.style.border = '0';
      wrapper.style.padding = '0';
      wrapper.style.margin = '0';
      const legend = el('legend', '', field.label);
      legend.style.fontSize = '0.875rem';
      legend.style.fontWeight = '550';
      legend.style.marginBottom = '6px';
      wrapper.append(legend);

      if (!field.options.length) {
        wrapper.append(el('p', 'muted', field.emptyText || 'Seçenek bulunamadı.'));
      } else {
        const list = el('div', 'form-stack');
        list.style.gap = '8px';
        for (const opt of field.options) {
          const itemLabel = el('label', 'checkbox-field');
          itemLabel.style.paddingTop = '0';
          const cb = document.createElement('input');
          cb.type = 'checkbox';
          cb.name = field.name;
          cb.value = String(opt.value);
          cb.checked = Boolean(opt.checked);
          const span = el('span', '', opt.label);
          itemLabel.append(cb, span);
          list.append(itemLabel);
        }
        wrapper.append(list);
      }
      els.dialogFields.append(wrapper);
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
    }

    control.id = field.id;
    control.name = field.name;
    if (field.required) control.required = true;
    wrapper.append(label, control);
    els.dialogFields.append(wrapper);
  }

  els.dialog.showModal();
  els.dialogFields.querySelector('input, select, textarea')?.focus();
}

function openInfoDialog({ title, contentNode, trigger }) {
  state.dialogTrigger = trigger || document.activeElement;
  state.dialogSubmitHandler = null;
  els.dialogTitle.textContent = title;
  els.dialogSubmitBtn.hidden = true;
  els.dialogCancelBtn.textContent = 'Kapat';
  hideAlert(els.dialogFeedback);
  els.dialogFields.textContent = '';
  els.dialogFields.append(contentNode);
  els.dialog.showModal();
  els.dialogCancelBtn.focus();
}

function closeDialog() {
  if (els.dialog.open) els.dialog.close();
  els.dialogSubmitBtn.hidden = false;
  els.dialogCancelBtn.textContent = 'Vazgeç';
  state.dialogSubmitHandler = null;
  state.dialogTrigger?.focus?.();
  state.dialogTrigger = null;
}

/* 5. Genel Bakış Sekmesi */
async function loadOverview() {
  els.overviewDateLabel.textContent = `Tarih: ${formatDate(todayIso())} — Bugünkü giriş, çıkış ve oda durumu özeti`;
  setTableState(els.overviewCheckinsBody, 7, 'Yükleniyor...');
  setTableState(els.overviewCheckoutsBody, 5, 'Yükleniyor...');
  setTableState(els.overviewOverdueBody, 6, 'Yükleniyor...');
  const activeHoldsLoading = loadOverviewActiveHolds();

  try {
    const [roomStatus, movements, arrivalsRes] = await Promise.all([
      apiRequest('/reports/room-status'),
      apiRequest('/reports/daily-movements'),
      apiRequest('/reports/today-arrivals'),
    ]);
    const arrivals = arrivalsRes.items || [];
    const s = roomStatus.summary || {};
    els.kpiTotalRooms.textContent = String(s.total ?? 0);
    els.kpiEmptyRooms.textContent = String(s.Bos ?? 0);
    els.kpiOccupiedRooms.textContent = String(s.Dolu ?? 0);
    els.kpiCleaningRooms.textContent = String(s.Temizlikte ?? 0);
    els.kpiCheckins.textContent = els.badgeCheckinsCount.textContent = String(arrivals.length);
    els.kpiCheckouts.textContent = els.badgeCheckoutsCount.textContent = String(movements.checkOuts.length);
    els.badgeOverdueCount.textContent = String(movements.overdueOrWalkIn.length);

    renderTodayArrivals(arrivals);

    renderTable(els.overviewCheckoutsBody, 5, movements.checkOuts, 'Bugün için planlanan çıkış bulunmuyor.', (item) => {
      const name = `${item.firstName} ${item.lastName}`;
      return row(
        numCell(item.roomNumber || '—'), cell(name), numCell(`#${item.stayId}`), numCell(formatDate(item.plannedDate)),
        cell(actionBtn('Check-out', 'secondary', (btn) => openCheckOutDialog(item.stayId, name, btn))),
      );
    });

    renderTable(els.overviewOverdueBody, 6, movements.overdueOrWalkIn, 'Gecikmiş çıkış veya rezervasyonsuz aktif konaklama yok.', (item) => {
      const name = `${item.firstName} ${item.lastName}`;
      return row(
        numCell(item.roomNumber || '—'), cell(name), cell(createBadge(item.category)),
        numCell(formatDateTime(item.actualCheckIn)), numCell(formatDate(item.plannedCheckOut)),
        cell(actionBtn('Check-out', 'secondary', (btn) => openCheckOutDialog(item.stayId, name, btn))),
      );
    });
  } catch (error) {
    if (error?.stale) return;
    showStatus(error.message, 'error');
    setTableState(els.overviewCheckinsBody, 7, 'Veriler yüklenemedi.');
    setTableState(els.overviewCheckoutsBody, 5, 'Veriler yüklenemedi.');
    setTableState(els.overviewOverdueBody, 6, 'Veriler yüklenemedi.');
  }
  await activeHoldsLoading;
}

function renderTodayArrivals(items) {
  renderTable(els.overviewCheckinsBody, 7, items, 'Bugün için geliş kaydı bulunmuyor.', (item) => {
    const canCheckIn = item.status === 'Onaylandi' && item.reservationId != null && item.roomId != null
      && item.stayId == null && !item.actualArrivalTime;
    const arrivalDate = item.actualArrivalTime?.slice(0, 10) || item.plannedArrivalDate;
    const buttons = canCheckIn ? [actionBtn(
      'Check-in', 'primary', (btn) => triggerReservationCheckIn(item.reservationId, btn),
      `${item.guestFullName}, ${item.reservationCode || 'rezervasyon'} için check-in`,
    )] : [];
    return row(
      cell(item.guestFullName || '—'), numCell(item.roomNumber || '—'),
      numCell(item.reservationCode || '—'), numCell(formatDate(arrivalDate)),
      numCell(formatArrivalTime(item.actualArrivalTime)), cell(createBadge(item.status)), actionsCell(buttons),
    );
  });
}

async function loadOverviewActiveHolds() {
  setTableState(els.overviewActiveHoldsBody, 7, 'Yükleniyor...');
  try {
    const data = await apiRequest('/reports/active-holds');
    const items = data.items || [];
    els.badgeActiveHoldsCount.textContent = String(items.length);
    renderTable(els.overviewActiveHoldsBody, 7, items, 'Şu anda ödeme adımında bekleyen seçilmiş oda bulunmuyor.', (hold) => {
      const mins = Math.max(1, Math.ceil(Number(hold.remainingExclusiveSeconds || 0) / 60));
      const lockBadge = hold.lockStatus === 'Kademeli_OrtakHavuz'
        ? el('span', 'badge badge-info', 'Kademeli Ortak Havuz (Ödeme Bekliyor)')
        : el('span', 'badge badge-warning', `Seçildi — Ödeme Bekliyor (${mins} dk koruma)`);
      const quotaText = `${Number(hold.activeViewers || 1)} bakan / en fazla ${Number(hold.allowedViewers || 1)} kişi`;
      return row(
        numCell(hold.roomNumber || '—'), cell(hold.roomTypeName || '—'),
        cell(`${hold.firstName} ${hold.lastName}`),
        numCell(`${formatDate(hold.checkIn)} – ${formatDate(hold.checkOut)}`),
        numCell(formatCurrency(hold.totalPrice)), cell(lockBadge), numCell(quotaText),
      );
    });
  } catch (error) {
    if (error?.stale) return;
    els.badgeActiveHoldsCount.textContent = '—';
    setTableState(els.overviewActiveHoldsBody, 7, 'Ödeme bekleyen odalar yüklenemedi. Yenile ile tekrar deneyebilirsiniz.');
  }
}

/* 6. Odalar ve Oda Türleri Sekmesi */
async function loadRoomsAndTypes() {
  setTableState(els.roomsBody, 6, 'Yükleniyor...');
  setTableState(els.roomTypesBody, 7, 'Yükleniyor...');
  const query = els.roomFilterStatus.value ? `?status=${encodeURIComponent(els.roomFilterStatus.value)}` : '';

  try {
    const [roomsRes, typesRes] = await Promise.all([apiRequest(`/rooms${query}`), apiRequest('/room-types')]);
    state.rooms = roomsRes.items || [];
    state.roomTypes = typesRes.items || [];
    renderRooms(state.rooms);
    renderRoomTypes(state.roomTypes);
    populateRoomTypeSelects();
  } catch (error) {
    if (error?.stale) return;
    showStatus(error.message, 'error');
    setTableState(els.roomsBody, 6, 'Odalar yüklenemedi.');
    setTableState(els.roomTypesBody, 7, 'Oda türleri yüklenemedi.');
  }
}

function populateRoomTypeSelects() {
  for (const select of [els.roomTypeSelect, els.availRoomType]) {
    fillSelect(select, state.roomTypes, (rt) => rt.id, (rt) => `${rt.name} (${formatCurrency(rt.defaultPrice)})`);
  }
}

function renderRooms(items) {
  const statuses = ['Bos', 'Dolu', 'Temizlikte', 'Tadilatta', 'Arizali'];
  renderTable(els.roomsBody, 6, items, 'Seçilen kritere uygun oda bulunamadı.', (room) => {
    const select = el('select', 'inline-select');
    select.setAttribute('aria-label', `Oda ${room.roomNumber} durumu`);
    fillSelect(select, statuses, (st) => st, (st) => STATUS_META[st]?.[0] || st);
    select.value = room.status;

    const controls = [
      select,
      actionBtn('Kaydet', 'secondary', (btn) => runRowAction(btn, async () => {
        await apiRequest(`/rooms/${room.id}/status`, { method: 'PATCH', body: { status: select.value } });
        showStatus(`Oda ${room.roomNumber} durumu güncellendi.`, 'success');
        await loadRoomsAndTypes();
      })),
    ];
    if (isManager()) {
      controls.push(actionBtn('Düzenle', 'secondary', (btn) => openEditRoomDialog(room, btn), `Oda ${room.roomNumber} kaydını düzenle`));
      controls.push(actionBtn('Sil', 'danger', (btn) => confirmDelete({
        message: `Oda ${room.roomNumber} kaydını silmek istediğinize emin misiniz?`,
        path: `/rooms/${room.id}`,
        successMessage: `Oda ${room.roomNumber} silindi.`,
        reload: loadRoomsAndTypes,
        btn,
      }), `Oda ${room.roomNumber} kaydını sil`));
    }

    return row(
      numCell(room.roomNumber), numCell(String(room.floor)), cell(room.roomTypeName),
      cell(room.view || '—'), cell(createBadge(room.status)), actionsCell(controls),
    );
  });
}

function renderRoomTypes(items) {
  renderTable(els.roomTypesBody, 7, items, 'Henüz oda türü kaydı yok.', (rt) => {
    const buttons = isManager() ? [
      actionBtn('Düzenle / Fiyat', 'secondary', (btn) => openEditRoomTypeDialog(rt, btn), `${rt.name} oda türünü düzenle`),
      actionBtn('Dahil Ekstralar', 'secondary', (btn) => openIncludedServicesDialog(rt, btn), `${rt.name} dahil ekstralarını seç`),
      actionBtn('Sil', 'danger', (btn) => confirmDelete({
        message: `"${rt.name}" oda türünü silmek istediğinize emin misiniz?`,
        path: `/room-types/${rt.id}`,
        successMessage: `"${rt.name}" oda türü silindi.`,
        reload: loadRoomsAndTypes,
        btn,
      }), `${rt.name} oda türünü sil`),
    ] : [];

    return row(
      cell(rt.name), numCell(`${rt.capacity} kişi`), numCell(String(rt.bedCount)),
      numCell(rt.squareMeters ? `${rt.squareMeters} m²` : '—'), numCell(formatCurrency(rt.defaultPrice)),
      cell(rt.description || '—'), actionsCell(buttons),
    );
  });
}

function pickChangedFields(initial, next) {
  const diff = {};
  for (const [key, val] of Object.entries(next)) {
    if (initial[key] !== val) diff[key] = val;
  }
  return diff;
}

function openEditRoomDialog(room, trigger) {
  const statuses = ['Bos', 'Dolu', 'Temizlikte', 'Tadilatta', 'Arizali'];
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
      { id: 'dlg-room-number', name: 'roomNumber', label: 'Oda numarası', type: 'text', value: room.roomNumber, required: true },
      {
        id: 'dlg-room-type', name: 'roomTypeId', label: 'Oda türü', type: 'select', required: true,
        value: room.roomTypeId,
        options: state.roomTypes.map((rt) => ({ value: rt.id, label: `${rt.name} (${formatCurrency(rt.defaultPrice)})` })),
      },
      { id: 'dlg-room-floor', name: 'floor', label: 'Kat', type: 'number', min: -5, max: 200, value: room.floor, required: true },
      { id: 'dlg-room-view', name: 'view', label: 'Manzara (isteğe bağlı)', type: 'text', value: room.view || '', placeholder: 'Deniz, Şehir' },
      {
        id: 'dlg-room-status', name: 'status', label: 'Durum', type: 'select', required: true,
        value: room.status,
        options: statuses.map((st) => ({ value: st, label: STATUS_META[st]?.[0] || st })),
      },
      { id: 'dlg-room-smoking', name: 'smokingAllowed', label: 'Sigara içilebilir', type: 'checkbox', checked: Boolean(room.smokingAllowed) },
    ],
    async onSubmit(fd) {
      const next = {
        roomTypeId: Number(fd.get('roomTypeId')),
        roomNumber: trimVal(fd, 'roomNumber'),
        floor: Number(fd.get('floor')),
        status: String(fd.get('status')),
        view: trimVal(fd, 'view') || null,
        smokingAllowed: $('dlg-room-smoking')?.checked || false,
      };
      const diff = pickChangedFields(initial, next);
      if (!Object.keys(diff).length) {
        showStatus('Oda bilgilerinde değişiklik yapılmadı.', 'info');
        return;
      }
      await apiRequest(`/rooms/${room.id}`, { method: 'PATCH', body: diff });
      showStatus(`Oda ${next.roomNumber} bilgileri güncellendi.`, 'success');
      await loadRoomsAndTypes();
    },
  });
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
    fields: [
      { id: 'dlg-rt-name', name: 'name', label: 'Tür adı', type: 'text', value: rt.name, required: true },
      { id: 'dlg-rt-price', name: 'defaultPrice', label: 'Varsayılan gecelik fiyat (TRY)', type: 'number', min: 1, step: '0.01', value: rt.defaultPrice, required: true },
      { id: 'dlg-rt-capacity', name: 'capacity', label: 'Kapasite (kişi)', type: 'number', min: 1, max: 20, value: rt.capacity, required: true },
      { id: 'dlg-rt-beds', name: 'bedCount', label: 'Yatak sayısı', type: 'number', min: 1, max: 20, value: rt.bedCount, required: true },
      { id: 'dlg-rt-sqm', name: 'squareMeters', label: 'Metrekare (isteğe bağlı)', type: 'number', min: 1, max: 1000, value: rt.squareMeters ?? '' },
      { id: 'dlg-rt-desc', name: 'description', label: 'Açıklama (isteğe bağlı)', type: 'textarea', value: rt.description || '', maxlength: 1000 },
    ],
    async onSubmit(fd) {
      const sqmRaw = trimVal(fd, 'squareMeters');
      const descRaw = trimVal(fd, 'description');
      const next = {
        name: trimVal(fd, 'name'),
        defaultPrice: Number(fd.get('defaultPrice')),
        capacity: Number(fd.get('capacity')),
        bedCount: Number(fd.get('bedCount')),
        squareMeters: sqmRaw ? Number(sqmRaw) : null,
        description: descRaw || null,
      };
      const diff = pickChangedFields(initial, next);
      if (!Object.keys(diff).length) {
        showStatus('Oda türü bilgilerinde değişiklik yapılmadı.', 'info');
        return;
      }
      await apiRequest(`/room-types/${rt.id}`, { method: 'PATCH', body: diff });
      showStatus(`"${next.name}" oda türü güncellendi.`, 'success');
      await loadRoomsAndTypes();
    },
  });
}

async function openIncludedServicesDialog(rt, trigger) {
  trigger.disabled = true;
  try {
    const [servicesRes, includedRes] = await Promise.all([
      apiRequest('/extra-services'),
      apiRequest(`/room-types/${rt.id}/included-services`),
    ]);
    const allServices = servicesRes.items || [];
    const selectedIds = new Set((includedRes.serviceIds || []).map(Number));

    openDialog({
      title: `Dahil Ekstralar — ${rt.name}`,
      submitLabel: 'Ekstraları kaydet',
      notice: `Bu değişiklik ${rt.name} tipindeki tüm odaları etkiler. Seçilen ekstralar konaklamaya ücretsiz dahil gösterilir.`,
      trigger,
      fields: [
        {
          name: 'serviceIds',
          label: 'Oda fiyatına dahil ücretsiz ekstralar',
          type: 'checkboxGroup',
          emptyText: 'Tanımlı ekstra hizmet bulunamadı.',
          options: allServices.map((svc) => ({
            value: svc.id,
            label: `${svc.name} (${svc.category} · ${formatCurrency(svc.unitPrice)})`,
            checked: selectedIds.has(Number(svc.id)),
          })),
        },
      ],
      async onSubmit(fd) {
        const serviceIds = fd.getAll('serviceIds').map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0);
        await apiRequest(`/room-types/${rt.id}/included-services`, {
          method: 'PUT',
          body: { serviceIds },
        });
        showStatus(`"${rt.name}" için dahil ekstralar güncellendi.`, 'success');
        await loadRoomsAndTypes();
      },
    });
  } catch (error) {
    handleError(error);
  } finally {
    trigger.disabled = false;
  }
}

/* 7. Misafirler Sekmesi */
async function loadGuests(search = '') {
  setTableState(els.guestsBody, 7, 'Yükleniyor...');
  const query = search ? `?search=${encodeURIComponent(search)}&limit=100` : '?limit=100';
  try {
    const data = await apiRequest(`/guests${query}`);
    state.guests = data.items || [];
    els.badgeGuestsCount.textContent = String(state.guests.length);
    renderGuests(state.guests);
  } catch (error) {
    if (error?.stale) return;
    showStatus(error.message, 'error');
    setTableState(els.guestsBody, 7, 'Misafir listesi yüklenemedi.');
  }
}

function renderGuests(items) {
  renderTable(els.guestsBody, 7, items, 'Arama kriterine uygun misafir bulunamadı.', (guest) => {
    const fullName = `${guest.firstName} ${guest.lastName}`;
    const buttons = [actionBtn('Düzenle / Kara Liste', 'secondary', (btn) => openEditGuestDialog(guest, btn))];
    if (isManager()) {
      buttons.push(actionBtn('Sil', 'danger', (btn) => confirmDelete({
        message: `${fullName} (#${guest.id}) kaydını silmek istediğinize emin misiniz?`,
        path: `/guests/${guest.id}`,
        successMessage: `Misafir #${guest.id} silindi.`,
        reload: () => loadGuests(els.guestSearchInput.value.trim()),
        btn,
      }), `${fullName} kaydını sil`));
    }

    return row(
      numCell(`#${guest.id}`), cell(fullName), numCell(guest.phone), cell(guest.email || '—'),
      cell(guest.nationality || 'T.C.'),
      cell(guest.blacklisted ? createBadge('Arizali', 'Kara Liste') : createBadge('Onaylandi', 'Aktif')),
      actionsCell(buttons),
    );
  });
}

function openEditGuestDialog(guest, trigger) {
  openDialog({
    title: `Misafir Düzenle — ${guest.firstName} ${guest.lastName} (#${guest.id})`,
    submitLabel: 'Kaydet',
    trigger,
    fields: [
      { id: 'dlg-guest-phone', name: 'phone', label: 'Telefon', type: 'tel', required: true, value: guest.phone || '' },
      { id: 'dlg-guest-email', name: 'email', label: 'E-posta (isteğe bağlı)', type: 'email', value: guest.email || '' },
      {
        id: 'dlg-guest-bl', name: 'blacklisted', label: 'Kara liste durumu', type: 'select',
        value: String(Boolean(guest.blacklisted)),
        options: [{ value: 'false', label: 'Aktif (Kara listede değil)' }, { value: 'true', label: 'Kara Liste' }],
      },
      {
        id: 'dlg-guest-bl-reason', name: 'blacklistReason', label: 'Kara liste nedeni (isteğe bağlı)',
        type: 'text', value: guest.blacklistReason || '', placeholder: 'Kara listeye alınma gerekçesi',
      },
    ],
    async onSubmit(fd) {
      const blacklisted = fd.get('blacklisted') === 'true';
      await apiRequest(`/guests/${guest.id}`, {
        method: 'PATCH',
        body: {
          phone: trimVal(fd, 'phone'),
          email: trimVal(fd, 'email') || null,
          blacklisted,
          blacklistReason: blacklisted ? (trimVal(fd, 'blacklistReason') || null) : null,
        },
      });
      showStatus(`${guest.firstName} ${guest.lastName} bilgileri güncellendi.`, 'success');
      await loadGuests(els.guestSearchInput.value.trim());
    },
  });
}

/* 8. Rezervasyonlar Sekmesi */
async function loadReservationsTab() {
  if (!els.availCheckIn.value) {
    els.availCheckIn.value = els.resCheckIn.value = todayIso(0);
    els.availCheckOut.value = els.resCheckOut.value = todayIso(2);
  }
  setTableState(els.reservationsBody, 8, 'Yükleniyor...');
  const query = els.reservationFilterStatus.value ? `?status=${encodeURIComponent(els.reservationFilterStatus.value)}` : '';

  try {
    const [resData, typesRes, roomsRes, guestsRes] = await Promise.all([
      apiRequest(`/reservations${query}`),
      apiRequest('/room-types'),
      apiRequest('/rooms'),
      apiRequest('/guests?limit=100'),
    ]);
    state.roomTypes = typesRes.items || [];
    state.rooms = roomsRes.items || [];
    state.guests = guestsRes.items || [];
    populateRoomTypeSelects();
    fillSelect(els.resGuestSelect, state.guests, (g) => g.id, (g) => `${g.firstName} ${g.lastName} (${g.phone})`);
    fillSelect(els.resRoomSelect, state.rooms, (r) => r.id, (r) => `Oda ${r.roomNumber} · ${r.roomTypeName}`);

    const items = resData.items || [];
    els.badgeReservationsCount.textContent = String(items.length);
    renderReservations(items);
  } catch (error) {
    if (error?.stale) return;
    showStatus(error.message, 'error');
    setTableState(els.reservationsBody, 8, 'Rezervasyonlar yüklenemedi.');
  }
}

function renderReservations(items) {
  renderTable(els.reservationsBody, 8, items, 'Kayıtlı rezervasyon bulunamadı.', (res) => {
    const code = res.reservationCode || `#${res.id}`;
    const guestLabel = res.guestName || `${res.guestFirstName || ''} ${res.guestLastName || ''}`.trim() || `#${res.guestId}`;
    const buttons = [];
    if (res.status === 'Beklemede') {
      buttons.push(actionBtn('Onayla', 'primary', (btn) => approveReservation(res.id, btn), `${code} rezervasyonunu onayla`));
    }
    if (res.status === 'Onaylandi') {
      buttons.push(actionBtn('Check-in', 'primary', (btn) => triggerReservationCheckIn(res.id, btn)));
    }
    if (res.status === 'Onaylandi' || res.status === 'Beklemede') {
      buttons.push(actionBtn('İptal', 'danger', (btn) => cancelReservation(res.id, btn)));
    }

    return row(
      numCell(code), cell(guestLabel), numCell(res.roomNumber || (res.roomId ? `#${res.roomId}` : '—')),
      numCell(formatDate(res.checkIn)), numCell(formatDate(res.checkOut)),
      numCell(formatCurrency(res.totalAmount ?? res.totalPrice)), cell(createBadge(res.status)), actionsCell(buttons),
    );
  });
}

function triggerReservationCheckIn(reservationId, button) {
  return runRowAction(button, async () => {
    await apiRequest('/stays/check-in', { method: 'POST', body: { reservationId: Number(reservationId) } });
    showStatus(`Rezervasyon #${reservationId} için check-in tamamlandı.`, 'success');
    if (state.activeTab === 'overview') await loadOverview();
    else if (state.activeTab === 'reservations') await loadReservationsTab();
  });
}

function cancelReservation(reservationId, button) {
  return runRowAction(button, async () => {
    await apiRequest(`/reservations/${reservationId}/cancel`, { method: 'POST' });
    showStatus(`Rezervasyon #${reservationId} iptal edildi.`, 'success');
    await loadReservationsTab();
  });
}

function approveReservation(reservationId, button) {
  return runRowAction(button, async () => {
    button.textContent = 'Onaylanıyor…';
    try {
      await apiRequest(`/reservations/${encodeURIComponent(reservationId)}/approve`, { method: 'POST' });
      showStatus(`Rezervasyon #${reservationId} onaylandı.`, 'success');
      await loadReservationsTab();
    } catch (error) {
      if (error.status === 409) await loadReservationsTab();
      throw error;
    } finally {
      button.textContent = 'Onayla';
    }
  });
}

/* 9. Konaklama ve Ödeme Sekmesi */
async function loadStaysTab() {
  setTableState(els.staysBody, 7, 'Yükleniyor...');
  setTableState(els.paymentsBody, 7, 'Yükleniyor...');
  const query = els.stayFilterStatus.value ? `?status=${encodeURIComponent(els.stayFilterStatus.value)}` : '';

  try {
    const [staysRes, paymentsRes, servicesRes] = await Promise.all([
      apiRequest(`/stays${query}`),
      apiRequest('/payments?limit=25'),
      apiRequest('/stays/extra-services'),
    ]);
    state.extraServices = servicesRes.items || [];
    const stays = staysRes.items || [];
    els.badgeStaysCount.textContent = String(stays.length);
    renderStays(stays);
    renderPayments(paymentsRes.items || []);
  } catch (error) {
    if (error?.stale) return;
    showStatus(error.message, 'error');
    setTableState(els.staysBody, 7, 'Konaklamalar yüklenemedi.');
    setTableState(els.paymentsBody, 7, 'Ödemeler yüklenemedi.');
  }
}

function renderStays(items) {
  renderTable(els.staysBody, 7, items, 'Seçilen kritere uygun konaklama bulunamadı.', (stay) => {
    const guestLabel = stay.guestName || `${stay.guestFirstName || ''} ${stay.guestLastName || ''}`.trim() || `#${stay.guestId}`;
    const buttons = [actionBtn('Detay / Adisyon', 'secondary', (btn) => openStayDetailDialog(stay.id, guestLabel, btn))];
    if (stay.status === 'DevamEdiyor') {
      buttons.push(
        actionBtn('Ek Hizmet Ekle', 'secondary', (btn) => openAddServiceDialog(stay.id, guestLabel, btn)),
        actionBtn('Ödeme Al', 'secondary', (btn) => openPaymentDialog(stay.id, stay.reservationId, guestLabel, btn)),
        actionBtn('Check-out', 'primary', (btn) => openCheckOutDialog(stay.id, guestLabel, btn)),
      );
    }

    return row(
      numCell(`#${stay.id}`), numCell(stay.roomNumber || `#${stay.roomId}`), cell(guestLabel),
      numCell(formatDateTime(stay.checkInTime ?? stay.actualCheckIn)),
      numCell(formatDateTime(stay.checkOutTime ?? stay.actualCheckOut)),
      cell(createBadge(stay.status)), actionsCell(buttons),
    );
  });
}

function renderPayments(items) {
  renderTable(els.paymentsBody, 7, items, 'Henüz ödeme kaydı bulunmuyor.', (p) => row(
    numCell(`#${p.id}`), numCell(p.stayId ? `#${p.stayId}` : '—'), numCell(p.reservationId ? `#${p.reservationId}` : '—'),
    numCell(formatCurrency(p.amount)), cell(PAYMENT_METHODS[p.paymentMethod] || p.paymentMethod),
    cell(createBadge(p.status)), numCell(formatDateTime(p.paidAt || p.paymentTime)),
  ));
}

async function openWalkInDialog(trigger) {
  trigger.disabled = true;
  try {
    if (!state.guests.length || !state.rooms.some((r) => r.status === 'Bos')) {
      const [gRes, rRes] = await Promise.all([
        state.guests.length ? Promise.resolve(null) : apiRequest('/guests?limit=100'),
        apiRequest('/rooms'),
      ]);
      if (gRes) state.guests = gRes.items || [];
      state.rooms = rRes.items || [];
    }

    const emptyRooms = state.rooms.filter((r) => r.status === 'Bos');
    if (!state.guests.length) return showStatus('Kapıdan check-in için önce bir misafir kaydı oluşturun.', 'error');
    if (!emptyRooms.length) return showStatus('Kapıdan check-in için şu anda boş oda bulunmuyor.', 'error');

    openDialog({
      title: 'Kapıdan (Walk-in) Check-in',
      submitLabel: 'Giriş yap',
      trigger,
      fields: [
        {
          id: 'dlg-walkin-guest', name: 'guestId', label: 'Misafir', type: 'select', required: true,
          options: state.guests.map((g) => ({ value: g.id, label: `${g.firstName} ${g.lastName} (${g.phone})` })),
        },
        {
          id: 'dlg-walkin-room', name: 'roomId', label: 'Boş oda', type: 'select', required: true,
          options: emptyRooms.map((r) => ({ value: r.id, label: `Oda ${r.roomNumber} · ${r.roomTypeName}` })),
        },
        { id: 'dlg-walkin-card', name: 'keyCardUid', label: 'Kapı kartı UID (isteğe bağlı)', type: 'text', placeholder: 'CARD-101' },
        { id: 'dlg-walkin-notes', name: 'notes', label: 'Notlar (isteğe bağlı)', type: 'text', placeholder: 'Erken giriş, ek yastık vb.' },
      ],
      async onSubmit(fd) {
        const payload = { guestId: Number(fd.get('guestId')), roomId: Number(fd.get('roomId')) };
        if (trimVal(fd, 'keyCardUid')) payload.keyCardUid = trimVal(fd, 'keyCardUid');
        if (trimVal(fd, 'notes')) payload.notes = trimVal(fd, 'notes');
        await apiRequest('/stays/check-in', { method: 'POST', body: payload });
        state.rooms = [];
        showStatus('Kapıdan check-in tamamlandı.', 'success');
        await loadStaysTab();
      },
    });
  } catch (error) {
    handleError(error);
  } finally {
    trigger.disabled = false;
  }
}

async function openStayDetailDialog(stayId, guestLabel, trigger) {
  trigger.disabled = true;
  try {
    const { summary = {}, services = [], payments = [] } = await apiRequest(`/stays/${stayId}`);
    const container = el('div', 'folio-stack');
    const grid = el('div', 'folio-summary');

    for (const [labelText, valueText] of [
      ['Gece Sayısı', `${summary.nights ?? 0} gece`],
      ['Oda Tutarı', formatCurrency(summary.roomTotal)],
      ['Ek Hizmet Toplamı', formatCurrency(summary.serviceTotal)],
      ['Genel Toplam', formatCurrency(summary.grandTotal)],
    ]) {
      const stat = el('div', 'folio-stat');
      stat.append(el('span', 'folio-stat-label', labelText), el('strong', 'folio-stat-value num', valueText));
      grid.append(stat);
    }
    container.append(grid);

    const buildSection = (heading, items, emptyMsg, renderItem) => {
      const section = el('div', 'folio-section');
      section.append(el('h3', '', heading));
      if (!items.length) {
        section.append(el('p', 'muted', emptyMsg));
        return section;
      }
      const ul = el('ul', 'folio-list');
      for (const item of items) ul.append(renderItem(item));
      section.append(ul);
      return section;
    };

    container.append(
      buildSection('Ek Hizmet Kalemleri', services, 'Ek hizmet kaydı bulunmuyor.', (s) => {
        const li = document.createElement('li');
        li.append(el('span', '', `${s.serviceName} × ${s.quantity}`), el('strong', 'num', formatCurrency(s.totalAmount)));
        return li;
      }),
      buildSection('Ödemeler', payments, 'Ödeme kaydı bulunmuyor.', (p) => {
        const li = document.createElement('li');
        const right = el('span', 'row-actions num');
        right.append(createBadge(p.status), el('strong', '', formatCurrency(p.amount)));
        li.append(el('span', '', `${PAYMENT_METHODS[p.paymentMethod] || p.paymentMethod} · ${formatDateTime(p.paymentTime)}`), right);
        return li;
      }),
    );

    openInfoDialog({ title: `Adisyon Özeti — Konaklama #${stayId} (${guestLabel})`, contentNode: container, trigger });
  } catch (error) {
    handleError(error);
  } finally {
    trigger.disabled = false;
  }
}

function openAddServiceDialog(stayId, guestLabel, trigger) {
  if (!state.extraServices.length) return showStatus('Ek hizmet kataloğu yüklenemedi veya boş.', 'error');
  openDialog({
    title: `Ek Hizmet Ekle — Konaklama #${stayId} (${guestLabel})`,
    submitLabel: 'Hizmeti ekle',
    trigger,
    fields: [
      {
        id: 'dlg-service-id', name: 'serviceId', label: 'Hizmet', type: 'select', required: true,
        options: state.extraServices.map((s) => ({ value: s.id, label: `${s.name} — ${formatCurrency(s.unitPrice)}` })),
      },
      { id: 'dlg-service-qty', name: 'quantity', label: 'Adet', type: 'number', min: 1, max: 100, value: 1, required: true },
    ],
    async onSubmit(fd) {
      await apiRequest(`/stays/${stayId}/services`, {
        method: 'POST',
        body: { serviceId: Number(fd.get('serviceId')), quantity: Number(fd.get('quantity')) },
      });
      showStatus(`Konaklama #${stayId} için ek hizmet kaydedildi.`, 'success');
      await loadStaysTab();
    },
  });
}

function openPaymentDialog(stayId, reservationId, guestLabel, trigger) {
  openDialog({
    title: `Ödeme Al — Konaklama #${stayId} (${guestLabel})`,
    submitLabel: 'Ödemeyi kaydet',
    trigger,
    fields: [
      { id: 'dlg-pay-amount', name: 'amount', label: 'Tutar (TRY)', type: 'number', min: 0.01, step: '0.01', required: true, placeholder: '1500.00' },
      { id: 'dlg-pay-method', name: 'paymentMethod', label: 'Ödeme yöntemi', type: 'select', required: true, options: PAYMENT_OPTIONS },
      { id: 'dlg-pay-receipt', name: 'receiptCode', label: 'Dekont veya POS kodu (isteğe bağlı)', type: 'text', placeholder: 'POS-2026-001' },
    ],
    async onSubmit(fd) {
      const payload = { stayId: Number(stayId), amount: Number(fd.get('amount')), paymentMethod: String(fd.get('paymentMethod')) };
      if (reservationId) payload.reservationId = Number(reservationId);
      if (trimVal(fd, 'receiptCode')) payload.receiptCode = trimVal(fd, 'receiptCode');
      await apiRequest('/payments', { method: 'POST', body: payload });
      showStatus(`Konaklama #${stayId} için ödeme alındı.`, 'success');
      await loadStaysTab();
    },
  });
}

function openCheckOutDialog(stayId, guestLabel, trigger) {
  openDialog({
    title: `Check-out — Konaklama #${stayId} (${guestLabel})`,
    submitLabel: 'Check-out tamamla',
    trigger,
    fields: [
      { id: 'dlg-co-method', name: 'paymentMethod', label: 'Bakiye ödeme yöntemi', type: 'select', required: true, options: PAYMENT_OPTIONS },
      { id: 'dlg-co-receipt', name: 'receiptCode', label: 'Dekont veya POS kodu (isteğe bağlı)', type: 'text', placeholder: 'POS-CHK-001' },
    ],
    async onSubmit(fd) {
      const payload = { paymentMethod: String(fd.get('paymentMethod')) };
      if (trimVal(fd, 'receiptCode')) payload.receiptCode = trimVal(fd, 'receiptCode');
      const data = await apiRequest(`/stays/${stayId}/check-out`, { method: 'POST', body: payload });
      const co = data?.checkout;
      showStatus(
        co
          ? `Check-out tamamlandı. Toplam: ${formatCurrency(co.totalAmount)}, tahsil edilen bakiye: ${formatCurrency(co.balancePaid)}.`
          : `Konaklama #${stayId} için check-out tamamlandı.`,
        'success',
      );
      if (state.activeTab === 'overview') await loadOverview();
      else if (state.activeTab === 'stays') await loadStaysTab();
    },
  });
}

/* 10. Raporlar ve İşlem Geçmişi (Yönetici) */
async function loadReportsTab() {
  if (!els.reportYear.value) {
    const now = new Date();
    els.reportYear.value = String(now.getFullYear());
    els.reportMonth.value = String(now.getMonth() + 1);
  }
  await Promise.all([loadMonthlyReport(), loadAuditLogs()]);
}

async function loadMonthlyReport() {
  try {
    const { report: r } = await apiRequest(
      `/reports/monthly?year=${encodeURIComponent(els.reportYear.value)}&month=${encodeURIComponent(els.reportMonth.value)}`,
    );
    els.repMonthStart.textContent = formatDate(r.monthStart);
    els.repRoomCount.textContent = String(r.roomCount);
    els.repCapacityNights.textContent = String(r.capacityNights);
    els.repOccupiedNights.textContent = String(r.occupiedNights);
    els.repOccupancyRate.textContent = `%${Number(r.occupancyRate).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    els.repRevenue.textContent = formatCurrency(r.revenue);
  } catch (error) {
    handleError(error);
  }
}

async function loadAuditLogs() {
  setTableState(els.auditLogsBody, 7, 'Yükleniyor...');
  const params = new URLSearchParams({ limit: '50' });
  if (els.auditTableFilter.value) params.set('table', els.auditTableFilter.value);
  if (els.auditActionFilter.value) params.set('action', els.auditActionFilter.value);

  try {
    const data = await apiRequest(`/reports/audit-logs?${params.toString()}`);
    renderTable(els.auditLogsBody, 7, data.items || [], 'Filtreye uygun işlem kaydı bulunamadı.', (log) => {
      const tone = log.action === 'DELETE' ? 'error' : (log.action === 'UPDATE' ? 'warning' : 'success');
      const detailText = typeof log.details === 'string' ? log.details : JSON.stringify(log.details);
      const detailEl = el('div', 'audit-detail', detailText);
      detailEl.title = detailText;

      return row(
        numCell(`#${log.id}`), numCell(formatDateTime(log.createdAt)),
        cell(log.username || (log.userId ? `#${log.userId}` : 'Sistem')), cell(log.tableName),
        cell(el('span', `badge badge-${tone}`, log.action)),
        numCell(log.recordId != null ? `#${log.recordId}` : '—'), cell(detailEl),
      );
    });
  } catch (error) {
    if (error?.stale) return;
    showStatus(error.message, 'error');
    setTableState(els.auditLogsBody, 7, 'İşlem geçmişi yüklenemedi.');
  }
}

/* 11. Olay Bağlantıları ve Başlatma */
els.loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  hideAlert(els.loginFeedback);
  els.loginUsernameError.textContent = '';
  els.loginPasswordError.textContent = '';

  const username = els.loginUsername.value.trim();
  const password = els.loginPassword.value;
  if (!username) els.loginUsernameError.textContent = 'Kullanıcı adı zorunludur.';
  if (!password) els.loginPasswordError.textContent = 'Parola zorunludur.';
  if (!username || !password) return;

  els.loginSubmit.disabled = true;
  try {
    const data = await apiRequest('/auth/login', { method: 'POST', auth: false, body: { username, password } });
    state.token = data.token;
    state.user = data.user;
    sessionStorage.setItem(STORAGE_KEY, data.token);
    els.loginForm.reset();
    showAppView();
  } catch (error) {
    showAlert(els.loginFeedback, error.message, 'error');
  } finally {
    els.loginSubmit.disabled = false;
  }
});

els.logoutBtn.addEventListener('click', () => handleLogout('Oturum kapatıldı.'));
for (const tabBtn of els.navTabs) tabBtn.addEventListener('click', () => switchTab(tabBtn.dataset.tab));

els.btnRefreshOverview.addEventListener('click', loadOverview);
els.btnQuickReservation.addEventListener('click', () => switchTab('reservations'));
els.roomFilterStatus.addEventListener('change', loadRoomsAndTypes);
els.btnRefreshRooms.addEventListener('click', loadRoomsAndTypes);
els.reservationFilterStatus.addEventListener('change', loadReservationsTab);
els.btnRefreshReservations.addEventListener('click', loadReservationsTab);
els.stayFilterStatus.addEventListener('change', loadStaysTab);
els.btnRefreshStays.addEventListener('click', loadStaysTab);
els.btnWalkInCheckIn.addEventListener('click', () => openWalkInDialog(els.btnWalkInCheckIn));

handleFormSubmit(els.createRoomTypeForm, async (fd) => {
  const payload = {
    name: trimVal(fd, 'name'), capacity: Number(fd.get('capacity')),
    bedCount: Number(fd.get('bedCount')), defaultPrice: Number(fd.get('defaultPrice')),
  };
  if (trimVal(fd, 'squareMeters')) payload.squareMeters = Number(trimVal(fd, 'squareMeters'));
  if (trimVal(fd, 'description')) payload.description = trimVal(fd, 'description');
  await apiRequest('/room-types', { method: 'POST', body: payload });
  els.createRoomTypeForm.reset();
  showStatus('Yeni oda türü eklendi.', 'success');
  await loadRoomsAndTypes();
});

handleFormSubmit(els.createRoomForm, async (fd) => {
  const payload = {
    roomTypeId: Number(fd.get('roomTypeId')), roomNumber: trimVal(fd, 'roomNumber'),
    floor: Number(fd.get('floor')), status: String(fd.get('status') || 'Bos'),
    smokingAllowed: $('room-smoking').checked,
  };
  if (trimVal(fd, 'view')) payload.view = trimVal(fd, 'view');
  await apiRequest('/rooms', { method: 'POST', body: payload });
  els.createRoomForm.reset();
  showStatus('Yeni oda eklendi.', 'success');
  await loadRoomsAndTypes();
});

els.guestSearchForm.addEventListener('submit', (e) => { e.preventDefault(); loadGuests(els.guestSearchInput.value.trim()); });

handleFormSubmit(els.createGuestForm, async (fd) => {
  const payload = { firstName: trimVal(fd, 'firstName'), lastName: trimVal(fd, 'lastName'), phone: trimVal(fd, 'phone') };
  for (const key of ['email', 'nationalId', 'nationality']) if (trimVal(fd, key)) payload[key] = trimVal(fd, key);
  await apiRequest('/guests', { method: 'POST', body: payload });
  els.createGuestForm.reset();
  $('guest-nationality').value = 'T.C.';
  showStatus('Yeni misafir kaydı oluşturuldu.', 'success');
  await loadGuests(els.guestSearchInput.value.trim());
});

els.availabilityForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const checkIn = els.availCheckIn.value;
  const checkOut = els.availCheckOut.value;
  const roomTypeId = els.availRoomType.value;
  setTableState(els.availabilityBody, 4, 'Sorgulanıyor...');

  try {
    const data = await apiRequest(
      `/reservations/availability?checkIn=${encodeURIComponent(checkIn)}&checkOut=${encodeURIComponent(checkOut)}&roomTypeId=${encodeURIComponent(roomTypeId)}`,
    );
    renderTable(els.availabilityBody, 4, data.items || [], 'Bu tarihlerde müsait oda bulunamadı.', (room) => row(
      numCell(room.roomNumber), numCell(String(room.floor)), numCell(formatCurrency(room.totalPrice)),
      cell(actionBtn('Formda seç', 'secondary', () => {
        els.resRoomSelect.value = String(room.id);
        els.resCheckIn.value = checkIn;
        els.resCheckOut.value = checkOut;
        els.resGuestSelect.focus();
      })),
    ));
  } catch (error) {
    if (error?.stale) return;
    showStatus(error.message, 'error');
    setTableState(els.availabilityBody, 4, 'Müsaitlik sorgulanamadı.');
  }
});

handleFormSubmit(els.createReservationForm, async (fd) => {
  const data = await apiRequest('/reservations', {
    method: 'POST',
    body: {
      guestId: Number(fd.get('guestId')), roomId: Number(fd.get('roomId')),
      checkIn: String(fd.get('checkIn')), checkOut: String(fd.get('checkOut')),
      adults: Number(fd.get('adults') || 1), children: Number(fd.get('children') || 0),
      prepaymentAmount: Number(fd.get('prepaymentAmount') || 0), status: String(fd.get('status') || 'Onaylandi'),
    },
  });
  showStatus(`Rezervasyon oluşturuldu (${data?.reservation?.reservationCode || '#' + data?.reservation?.id}).`, 'success');
  await loadReservationsTab();
});

els.monthlyReportForm.addEventListener('submit', (e) => { e.preventDefault(); loadMonthlyReport(); });
els.auditFilterForm.addEventListener('submit', (e) => { e.preventDefault(); loadAuditLogs(); });

els.dialogCloseBtn.addEventListener('click', closeDialog);
els.dialogCancelBtn.addEventListener('click', closeDialog);
els.dialog.addEventListener('cancel', (e) => { e.preventDefault(); closeDialog(); });

els.dialogForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!state.dialogSubmitHandler) return;
  hideAlert(els.dialogFeedback);
  els.dialogSubmitBtn.disabled = true;
  try {
    await state.dialogSubmitHandler(new FormData(els.dialogForm));
    closeDialog();
  } catch (error) {
    if (!error?.stale) showAlert(els.dialogFeedback, error.message, 'error');
  } finally {
    els.dialogSubmitBtn.disabled = false;
  }
});

restoreSession();
