const STORAGE_KEY = 'otel_panel_token';

const currencyFormatter = new Intl.NumberFormat('tr-TR', {
  style: 'currency',
  currency: 'TRY',
  minimumFractionDigits: 2,
});

const dateFormatter = new Intl.DateTimeFormat('tr-TR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

const dateTimeFormatter = new Intl.DateTimeFormat('tr-TR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

const STATUS_META = {
  Bos: { label: 'Boş', tone: 'success' },
  Dolu: { label: 'Dolu', tone: 'info' },
  Temizlikte: { label: 'Temizlikte', tone: 'warning' },
  Tadilatta: { label: 'Tadilatta', tone: 'warning' },
  Arizali: { label: 'Arızalı', tone: 'error' },
  Onaylandi: { label: 'Onaylandı', tone: 'success' },
  Beklemede: { label: 'Onay bekliyor', tone: 'warning' },
  Iptal: { label: 'İptal', tone: 'error' },
  GirisYapildi: { label: 'Giriş Yapıldı', tone: 'info' },
  Tamamlandi: { label: 'Tamamlandı', tone: 'success' },
  DevamEdiyor: { label: 'Devam Ediyor', tone: 'info' },
  Ayrildi: { label: 'Ayrıldı', tone: 'success' },
  IadeEdildi: { label: 'İade Edildi', tone: 'warning' },
  Iade: { label: 'İade', tone: 'warning' },
  Hatali: { label: 'Hatalı', tone: 'error' },
  WalkIn: { label: 'Kapıdan Giriş', tone: 'info' },
  GecikmisCikis: { label: 'Gecikmiş Çıkış', tone: 'error' },
};

const PAYMENT_METHOD_LABELS = {
  Nakit: 'Nakit',
  KrediKarti: 'Kredi Kartı',
  HavaleEFT: 'Havale / EFT',
  Doviz: 'Döviz',
};

const state = {
  token: sessionStorage.getItem(STORAGE_KEY) || '',
  user: null,
  activeTab: 'overview',
  roomTypes: [],
  rooms: [],
  guests: [],
  extraServices: [],
  dialogTrigger: null,
  dialogSubmitHandler: null,
};

const els = {
  loginView: document.getElementById('login-view'),
  loginForm: document.getElementById('login-form'),
  loginFeedback: document.getElementById('login-feedback'),
  loginUsername: document.getElementById('login-username'),
  loginPassword: document.getElementById('login-password'),
  loginUsernameError: document.getElementById('login-username-error'),
  loginPasswordError: document.getElementById('login-password-error'),
  loginSubmit: document.getElementById('login-submit'),

  appShell: document.getElementById('app-shell'),
  navTabs: Array.from(document.querySelectorAll('.nav-tab')),
  navReports: document.getElementById('nav-reports'),
  sessionBadge: document.getElementById('session-badge'),
  logoutBtn: document.getElementById('logout-btn'),
  globalStatus: document.getElementById('global-status'),
  mainContent: document.getElementById('main-content'),

  tabPanels: {
    overview: document.getElementById('tab-overview'),
    rooms: document.getElementById('tab-rooms'),
    guests: document.getElementById('tab-guests'),
    reservations: document.getElementById('tab-reservations'),
    stays: document.getElementById('tab-stays'),
    reports: document.getElementById('tab-reports'),
  },

  overviewDateLabel: document.getElementById('overview-date-label'),
  kpiTotalRooms: document.getElementById('kpi-total-rooms'),
  kpiEmptyRooms: document.getElementById('kpi-empty-rooms'),
  kpiOccupiedRooms: document.getElementById('kpi-occupied-rooms'),
  kpiCleaningRooms: document.getElementById('kpi-cleaning-rooms'),
  kpiCheckins: document.getElementById('kpi-checkins'),
  kpiCheckouts: document.getElementById('kpi-checkouts'),
  badgeCheckinsCount: document.getElementById('badge-checkins-count'),
  badgeCheckoutsCount: document.getElementById('badge-checkouts-count'),
  badgeOverdueCount: document.getElementById('badge-overdue-count'),
  overviewCheckinsBody: document.getElementById('overview-checkins-body'),
  overviewCheckoutsBody: document.getElementById('overview-checkouts-body'),
  overviewOverdueBody: document.getElementById('overview-overdue-body'),
  btnRefreshOverview: document.getElementById('btn-refresh-overview'),
  btnQuickReservation: document.getElementById('btn-quick-reservation'),

  roomsBody: document.getElementById('rooms-body'),
  roomTypesBody: document.getElementById('room-types-body'),
  roomFilterStatus: document.getElementById('room-filter-status'),
  btnRefreshRooms: document.getElementById('btn-refresh-rooms'),
  managerRoomForms: document.getElementById('manager-room-forms'),
  createRoomTypeForm: document.getElementById('create-room-type-form'),
  createRoomForm: document.getElementById('create-room-form'),
  roomTypeSelect: document.getElementById('room-type-select'),

  guestsBody: document.getElementById('guests-body'),
  badgeGuestsCount: document.getElementById('badge-guests-count'),
  guestSearchForm: document.getElementById('guest-search-form'),
  guestSearchInput: document.getElementById('guest-search-input'),
  createGuestForm: document.getElementById('create-guest-form'),

  reservationFilterStatus: document.getElementById('reservation-filter-status'),
  btnRefreshReservations: document.getElementById('btn-refresh-reservations'),
  availabilityForm: document.getElementById('availability-form'),
  availCheckIn: document.getElementById('avail-checkin'),
  availCheckOut: document.getElementById('avail-checkout'),
  availRoomType: document.getElementById('avail-room-type'),
  availabilityBody: document.getElementById('availability-body'),
  createReservationForm: document.getElementById('create-reservation-form'),
  resGuestSelect: document.getElementById('res-guest-select'),
  resRoomSelect: document.getElementById('res-room-select'),
  resCheckIn: document.getElementById('res-checkin'),
  resCheckOut: document.getElementById('res-checkout'),
  reservationsBody: document.getElementById('reservations-body'),
  badgeReservationsCount: document.getElementById('badge-reservations-count'),

  stayFilterStatus: document.getElementById('stay-filter-status'),
  btnRefreshStays: document.getElementById('btn-refresh-stays'),
  staysBody: document.getElementById('stays-body'),
  badgeStaysCount: document.getElementById('badge-stays-count'),
  paymentsBody: document.getElementById('payments-body'),

  monthlyReportForm: document.getElementById('monthly-report-form'),
  reportYear: document.getElementById('report-year'),
  reportMonth: document.getElementById('report-month'),
  repMonthStart: document.getElementById('rep-month-start'),
  repRoomCount: document.getElementById('rep-room-count'),
  repCapacityNights: document.getElementById('rep-capacity-nights'),
  repOccupiedNights: document.getElementById('rep-occupied-nights'),
  repOccupancyRate: document.getElementById('rep-occupancy-rate'),
  repRevenue: document.getElementById('rep-revenue'),
  auditFilterForm: document.getElementById('audit-filter-form'),
  auditTableFilter: document.getElementById('audit-table-filter'),
  auditActionFilter: document.getElementById('audit-action-filter'),
  auditLogsBody: document.getElementById('audit-logs-body'),

  dialog: document.getElementById('action-dialog'),
  dialogTitle: document.getElementById('dialog-title'),
  dialogFeedback: document.getElementById('dialog-feedback'),
  dialogForm: document.getElementById('dialog-form'),
  dialogFields: document.getElementById('dialog-fields'),
  dialogCloseBtn: document.getElementById('dialog-close-btn'),
  dialogCancelBtn: document.getElementById('dialog-cancel-btn'),
  dialogSubmitBtn: document.getElementById('dialog-submit-btn'),
};

function formatCurrency(amount) {
  const num = Number(amount ?? 0);
  return Number.isFinite(num) ? currencyFormatter.format(num) : '—';
}

function formatDate(value) {
  if (!value) {
    return '—';
  }
  const str = String(value);
  const datePart = /^(\d{4})-(\d{2})-(\d{2})/.exec(str);
  const parsed = datePart
    ? new Date(Number(datePart[1]), Number(datePart[2]) - 1, Number(datePart[3]))
    : new Date(str);
  return Number.isNaN(parsed.getTime()) ? str : dateFormatter.format(parsed);
}

function formatDateTime(value) {
  if (!value) {
    return '—';
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? String(value) : dateTimeFormatter.format(parsed);
}

function todayIso(offsetDays = 0) {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function createBadge(status, fallbackLabel) {
  const meta = STATUS_META[status] || { label: fallbackLabel || status || '—', tone: 'info' };
  const span = document.createElement('span');
  span.className = `badge badge-${meta.tone}`;
  span.textContent = meta.label;
  return span;
}

function setTableState(tbody, colSpan, message) {
  tbody.textContent = '';
  const tr = document.createElement('tr');
  const td = document.createElement('td');
  td.colSpan = colSpan;
  td.className = 'table-state';
  td.textContent = message;
  tr.append(td);
  tbody.append(tr);
}

function showStatus(message, tone = 'info') {
  els.globalStatus.className = `alert alert-${tone}`;
  els.globalStatus.textContent = message;
  els.globalStatus.hidden = false;
}

function clearStatus() {
  els.globalStatus.hidden = true;
  els.globalStatus.textContent = '';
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

async function apiRequest(path, { method = 'GET', body, auth = true } = {}) {
  const headers = {};
  if (auth && state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(`/api/v1${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (response.status === 204) {
    return null;
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    if (response.status === 401 && auth) {
      handleLogout('Oturum süreniz doldu. Lütfen tekrar giriş yapın.');
    }
    const message = data?.error?.message || `İstek başarısız oldu (${response.status}).`;
    const err = new Error(message);
    err.status = response.status;
    err.code = data?.error?.code;
    throw err;
  }

  return data;
}

function isManager() {
  return state.user?.role === 'Yonetici';
}

function updateRoleUI() {
  const roleLabel = isManager() ? 'Yönetici' : 'Resepsiyon';
  els.sessionBadge.textContent = `${state.user.username} · ${roleLabel}`;
  els.navReports.hidden = !isManager();
  els.managerRoomForms.hidden = !isManager();
}

function switchTab(tabName) {
  if (tabName === 'reports' && !isManager()) {
    return;
  }
  state.activeTab = tabName;
  clearStatus();

  for (const button of els.navTabs) {
    const active = button.dataset.tab === tabName;
    button.classList.toggle('is-active', active);
    if (active) {
      button.setAttribute('aria-current', 'page');
    } else {
      button.removeAttribute('aria-current');
    }
  }

  for (const [key, panel] of Object.entries(els.tabPanels)) {
    panel.hidden = key !== tabName;
  }

  if (tabName === 'overview') {
    loadOverview();
  } else if (tabName === 'rooms') {
    loadRoomsAndTypes();
  } else if (tabName === 'guests') {
    loadGuests(els.guestSearchInput.value.trim());
  } else if (tabName === 'reservations') {
    loadReservationsTab();
  } else if (tabName === 'stays') {
    loadStaysTab();
  } else if (tabName === 'reports') {
    loadReportsTab();
  }
}

function openDialog({ title, submitLabel = 'Onayla', fields, onSubmit, trigger }) {
  state.dialogTrigger = trigger || document.activeElement;
  state.dialogSubmitHandler = onSubmit;
  els.dialogTitle.textContent = title;
  els.dialogSubmitBtn.textContent = submitLabel;
  hideAlert(els.dialogFeedback);
  els.dialogFields.textContent = '';

  for (const field of fields) {
    const wrapper = document.createElement('div');
    wrapper.className = 'field';

    const label = document.createElement('label');
    label.htmlFor = field.id;
    label.textContent = field.label;
    wrapper.append(label);

    let control;
    if (field.type === 'select') {
      control = document.createElement('select');
      for (const opt of field.options) {
        const optionEl = document.createElement('option');
        optionEl.value = String(opt.value);
        optionEl.textContent = opt.label;
        if (field.value !== undefined && String(field.value) === String(opt.value)) {
          optionEl.selected = true;
        }
        control.append(optionEl);
      }
    } else {
      control = document.createElement('input');
      control.type = field.type || 'text';
      if (field.value !== undefined) control.value = String(field.value);
      if (field.min !== undefined) control.min = String(field.min);
      if (field.max !== undefined) control.max = String(field.max);
      if (field.step !== undefined) control.step = String(field.step);
      if (field.placeholder) control.placeholder = field.placeholder;
    }

    control.id = field.id;
    control.name = field.name;
    if (field.required) {
      control.required = true;
    }

    wrapper.append(control);
    els.dialogFields.append(wrapper);
  }

  els.dialog.showModal();
  const firstInput = els.dialogFields.querySelector('input, select');
  if (firstInput) {
    firstInput.focus();
  }
}

function closeDialog() {
  if (els.dialog.open) {
    els.dialog.close();
  }
  state.dialogSubmitHandler = null;
  if (state.dialogTrigger && typeof state.dialogTrigger.focus === 'function') {
    state.dialogTrigger.focus();
  }
  state.dialogTrigger = null;
}

/* --- Overview --- */
async function loadOverview() {
  els.overviewDateLabel.textContent = `Tarih: ${formatDate(todayIso())} — Bugünkü giriş, çıkış ve oda durumu özeti`;
  setTableState(els.overviewCheckinsBody, 5, 'Yükleniyor...');
  setTableState(els.overviewCheckoutsBody, 5, 'Yükleniyor...');
  setTableState(els.overviewOverdueBody, 6, 'Yükleniyor...');

  try {
    const [roomStatus, movements] = await Promise.all([
      apiRequest('/reports/room-status'),
      apiRequest('/reports/daily-movements'),
    ]);

    const summary = roomStatus.summary || {};
    els.kpiTotalRooms.textContent = String(summary.total ?? 0);
    els.kpiEmptyRooms.textContent = String(summary.Bos ?? 0);
    els.kpiOccupiedRooms.textContent = String(summary.Dolu ?? 0);
    els.kpiCleaningRooms.textContent = String(summary.Temizlikte ?? 0);
    els.kpiCheckins.textContent = String(movements.checkIns.length);
    els.kpiCheckouts.textContent = String(movements.checkOuts.length);

    els.badgeCheckinsCount.textContent = String(movements.checkIns.length);
    els.badgeCheckoutsCount.textContent = String(movements.checkOuts.length);
    els.badgeOverdueCount.textContent = String(movements.overdueOrWalkIn.length);

    renderOverviewCheckIns(movements.checkIns);
    renderOverviewCheckOuts(movements.checkOuts);
    renderOverviewOverdue(movements.overdueOrWalkIn);
  } catch (error) {
    showStatus(error.message, 'error');
    setTableState(els.overviewCheckinsBody, 5, 'Veriler yüklenemedi.');
    setTableState(els.overviewCheckoutsBody, 5, 'Veriler yüklenemedi.');
    setTableState(els.overviewOverdueBody, 6, 'Veriler yüklenemedi.');
  }
}

function renderOverviewCheckIns(items) {
  if (!items.length) {
    setTableState(els.overviewCheckinsBody, 5, 'Bugün için bekleyen giriş bulunmuyor.');
    return;
  }
  els.overviewCheckinsBody.textContent = '';
  for (const item of items) {
    const tr = document.createElement('tr');

    const tdRoom = document.createElement('td');
    tdRoom.className = 'num';
    tdRoom.textContent = item.roomNumber || '—';

    const tdGuest = document.createElement('td');
    tdGuest.textContent = `${item.firstName} ${item.lastName}`;

    const tdRes = document.createElement('td');
    tdRes.className = 'num';
    tdRes.textContent = `#${item.reservationId}`;

    const tdDate = document.createElement('td');
    tdDate.className = 'num';
    tdDate.textContent = formatDate(item.plannedDate);

    const tdAction = document.createElement('td');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-primary btn-sm';
    btn.textContent = 'Check-in';
    btn.addEventListener('click', () => triggerReservationCheckIn(item.reservationId, btn));
    tdAction.append(btn);

    tr.append(tdRoom, tdGuest, tdRes, tdDate, tdAction);
    els.overviewCheckinsBody.append(tr);
  }
}

function renderOverviewCheckOuts(items) {
  if (!items.length) {
    setTableState(els.overviewCheckoutsBody, 5, 'Bugün için planlanan çıkış bulunmuyor.');
    return;
  }
  els.overviewCheckoutsBody.textContent = '';
  for (const item of items) {
    const tr = document.createElement('tr');

    const tdRoom = document.createElement('td');
    tdRoom.className = 'num';
    tdRoom.textContent = item.roomNumber || '—';

    const tdGuest = document.createElement('td');
    tdGuest.textContent = `${item.firstName} ${item.lastName}`;

    const tdStay = document.createElement('td');
    tdStay.className = 'num';
    tdStay.textContent = `#${item.stayId}`;

    const tdDate = document.createElement('td');
    tdDate.className = 'num';
    tdDate.textContent = formatDate(item.plannedDate);

    const tdAction = document.createElement('td');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-secondary btn-sm';
    btn.textContent = 'Check-out';
    btn.addEventListener('click', () => openCheckOutDialog(item.stayId, `${item.firstName} ${item.lastName}`, btn));
    tdAction.append(btn);

    tr.append(tdRoom, tdGuest, tdStay, tdDate, tdAction);
    els.overviewCheckoutsBody.append(tr);
  }
}

function renderOverviewOverdue(items) {
  if (!items.length) {
    setTableState(els.overviewOverdueBody, 6, 'Gecikmiş çıkış veya rezervasyonsuz aktif konaklama yok.');
    return;
  }
  els.overviewOverdueBody.textContent = '';
  for (const item of items) {
    const tr = document.createElement('tr');

    const tdRoom = document.createElement('td');
    tdRoom.className = 'num';
    tdRoom.textContent = item.roomNumber || '—';

    const tdGuest = document.createElement('td');
    tdGuest.textContent = `${item.firstName} ${item.lastName}`;

    const tdCat = document.createElement('td');
    tdCat.append(createBadge(item.category));

    const tdIn = document.createElement('td');
    tdIn.className = 'num';
    tdIn.textContent = formatDateTime(item.actualCheckIn);

    const tdOut = document.createElement('td');
    tdOut.className = 'num';
    tdOut.textContent = formatDate(item.plannedCheckOut);

    const tdAction = document.createElement('td');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-secondary btn-sm';
    btn.textContent = 'Check-out';
    btn.addEventListener('click', () => openCheckOutDialog(item.stayId, `${item.firstName} ${item.lastName}`, btn));
    tdAction.append(btn);

    tr.append(tdRoom, tdGuest, tdCat, tdIn, tdOut, tdAction);
    els.overviewOverdueBody.append(tr);
  }
}

/* --- Rooms & Room Types --- */
async function loadRoomsAndTypes() {
  setTableState(els.roomsBody, 6, 'Yükleniyor...');
  setTableState(els.roomTypesBody, 6, 'Yükleniyor...');
  const statusFilter = els.roomFilterStatus.value;
  const query = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';

  try {
    const [roomsRes, typesRes] = await Promise.all([
      apiRequest(`/rooms${query}`),
      apiRequest('/room-types'),
    ]);

    state.rooms = roomsRes.items || [];
    state.roomTypes = typesRes.items || [];
    renderRooms(state.rooms);
    renderRoomTypes(state.roomTypes);
    populateRoomTypeSelects();
  } catch (error) {
    showStatus(error.message, 'error');
    setTableState(els.roomsBody, 6, 'Odalar yüklenemedi.');
    setTableState(els.roomTypesBody, 6, 'Oda türleri yüklenemedi.');
  }
}

function populateRoomTypeSelects() {
  const selects = [els.roomTypeSelect, els.availRoomType];
  for (const select of selects) {
    const current = select.value;
    select.textContent = '';
    for (const rt of state.roomTypes) {
      const option = document.createElement('option');
      option.value = String(rt.id);
      option.textContent = `${rt.name} (${formatCurrency(rt.defaultPrice)})`;
      select.append(option);
    }
    if (current) {
      select.value = current;
    }
  }
}

function renderRooms(items) {
  if (!items.length) {
    setTableState(els.roomsBody, 6, 'Seçilen kritere uygun oda bulunamadı.');
    return;
  }
  els.roomsBody.textContent = '';
  const statuses = ['Bos', 'Dolu', 'Temizlikte', 'Tadilatta', 'Arizali'];

  for (const room of items) {
    const tr = document.createElement('tr');

    const tdNum = document.createElement('td');
    tdNum.className = 'num';
    tdNum.textContent = room.roomNumber;

    const tdFloor = document.createElement('td');
    tdFloor.className = 'num';
    tdFloor.textContent = String(room.floor);

    const tdType = document.createElement('td');
    tdType.textContent = room.roomTypeName;

    const tdView = document.createElement('td');
    tdView.textContent = room.view || '—';

    const tdStatus = document.createElement('td');
    tdStatus.append(createBadge(room.status));

    const tdUpdate = document.createElement('td');
    const wrap = document.createElement('div');
    wrap.className = 'row-actions';

    const select = document.createElement('select');
    select.className = 'inline-select';
    select.setAttribute('aria-label', `Oda ${room.roomNumber} durumu`);
    for (const st of statuses) {
      const opt = document.createElement('option');
      opt.value = st;
      opt.textContent = STATUS_META[st]?.label || st;
      if (st === room.status) opt.selected = true;
      select.append(opt);
    }

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-secondary btn-sm';
    btn.textContent = 'Kaydet';
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        await apiRequest(`/rooms/${room.id}/status`, {
          method: 'PATCH',
          body: { status: select.value },
        });
        showStatus(`Oda ${room.roomNumber} durumu güncellendi.`, 'success');
        await loadRoomsAndTypes();
      } catch (error) {
        showStatus(error.message, 'error');
      } finally {
        btn.disabled = false;
      }
    });

    wrap.append(select, btn);
    tdUpdate.append(wrap);

    tr.append(tdNum, tdFloor, tdType, tdView, tdStatus, tdUpdate);
    els.roomsBody.append(tr);
  }
}

function renderRoomTypes(items) {
  if (!items.length) {
    setTableState(els.roomTypesBody, 6, 'Henüz oda türü kaydı yok.');
    return;
  }
  els.roomTypesBody.textContent = '';
  for (const rt of items) {
    const tr = document.createElement('tr');

    const tdName = document.createElement('td');
    tdName.textContent = rt.name;

    const tdCap = document.createElement('td');
    tdCap.className = 'num';
    tdCap.textContent = `${rt.capacity} kişi`;

    const tdBed = document.createElement('td');
    tdBed.className = 'num';
    tdBed.textContent = String(rt.bedCount);

    const tdSqm = document.createElement('td');
    tdSqm.className = 'num';
    tdSqm.textContent = rt.squareMeters ? `${rt.squareMeters} m²` : '—';

    const tdPrice = document.createElement('td');
    tdPrice.className = 'num';
    tdPrice.textContent = formatCurrency(rt.defaultPrice);

    const tdDesc = document.createElement('td');
    tdDesc.textContent = rt.description || '—';

    tr.append(tdName, tdCap, tdBed, tdSqm, tdPrice, tdDesc);
    els.roomTypesBody.append(tr);
  }
}

/* --- Guests --- */
async function loadGuests(search = '') {
  setTableState(els.guestsBody, 6, 'Yükleniyor...');
  const query = search ? `?search=${encodeURIComponent(search)}` : '';
  try {
    const data = await apiRequest(`/guests${query}`);
    state.guests = data.items || [];
    els.badgeGuestsCount.textContent = String(state.guests.length);
    renderGuests(state.guests);
  } catch (error) {
    showStatus(error.message, 'error');
    setTableState(els.guestsBody, 6, 'Misafir listesi yüklenemedi.');
  }
}

function renderGuests(items) {
  if (!items.length) {
    setTableState(els.guestsBody, 6, 'Arama kriterine uygun misafir bulunamadı.');
    return;
  }
  els.guestsBody.textContent = '';
  for (const guest of items) {
    const tr = document.createElement('tr');

    const tdId = document.createElement('td');
    tdId.className = 'num';
    tdId.textContent = `#${guest.id}`;

    const tdName = document.createElement('td');
    tdName.textContent = `${guest.firstName} ${guest.lastName}`;

    const tdPhone = document.createElement('td');
    tdPhone.className = 'num';
    tdPhone.textContent = guest.phone;

    const tdEmail = document.createElement('td');
    tdEmail.textContent = guest.email || '—';

    const tdNat = document.createElement('td');
    tdNat.textContent = guest.nationality || 'T.C.';

    const tdStatus = document.createElement('td');
    tdStatus.append(
      guest.blacklisted
        ? createBadge('Arizali', 'Kara Liste')
        : createBadge('Onaylandi', 'Aktif'),
    );

    tr.append(tdId, tdName, tdPhone, tdEmail, tdNat, tdStatus);
    els.guestsBody.append(tr);
  }
}

/* --- Reservations --- */
async function loadReservationsTab() {
  if (!els.availCheckIn.value) {
    els.availCheckIn.value = todayIso(0);
    els.availCheckOut.value = todayIso(2);
    els.resCheckIn.value = todayIso(0);
    els.resCheckOut.value = todayIso(2);
  }

  setTableState(els.reservationsBody, 8, 'Yükleniyor...');
  const statusFilter = els.reservationFilterStatus.value;
  const query = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';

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
    populateReservationSelects();

    const items = resData.items || [];
    els.badgeReservationsCount.textContent = String(items.length);
    renderReservations(items);
  } catch (error) {
    showStatus(error.message, 'error');
    setTableState(els.reservationsBody, 8, 'Rezervasyonlar yüklenemedi.');
  }
}

function populateReservationSelects() {
  const prevGuest = els.resGuestSelect.value;
  els.resGuestSelect.textContent = '';
  for (const guest of state.guests) {
    const opt = document.createElement('option');
    opt.value = String(guest.id);
    opt.textContent = `${guest.firstName} ${guest.lastName} (${guest.phone})`;
    els.resGuestSelect.append(opt);
  }
  if (prevGuest) els.resGuestSelect.value = prevGuest;

  const prevRoom = els.resRoomSelect.value;
  els.resRoomSelect.textContent = '';
  for (const room of state.rooms) {
    const opt = document.createElement('option');
    opt.value = String(room.id);
    opt.textContent = `Oda ${room.roomNumber} · ${room.roomTypeName}`;
    els.resRoomSelect.append(opt);
  }
  if (prevRoom) els.resRoomSelect.value = prevRoom;
}

function renderReservations(items) {
  if (!items.length) {
    setTableState(els.reservationsBody, 8, 'Kayıtlı rezervasyon bulunamadı.');
    return;
  }
  els.reservationsBody.textContent = '';

  for (const res of items) {
    const tr = document.createElement('tr');

    const tdCode = document.createElement('td');
    tdCode.className = 'num';
    tdCode.textContent = res.reservationCode || `#${res.id}`;

    const tdGuest = document.createElement('td');
    tdGuest.textContent = res.guestName || `${res.guestFirstName || ''} ${res.guestLastName || ''}`.trim() || `#${res.guestId}`;

    const tdRoom = document.createElement('td');
    tdRoom.className = 'num';
    tdRoom.textContent = res.roomNumber || (res.roomId ? `#${res.roomId}` : '—');

    const tdIn = document.createElement('td');
    tdIn.className = 'num';
    tdIn.textContent = formatDate(res.checkIn);

    const tdOut = document.createElement('td');
    tdOut.className = 'num';
    tdOut.textContent = formatDate(res.checkOut);

    const tdTotal = document.createElement('td');
    tdTotal.className = 'num';
    tdTotal.textContent = formatCurrency(res.totalAmount ?? res.totalPrice);

    const tdStatus = document.createElement('td');
    tdStatus.append(createBadge(res.status));

    const tdActions = document.createElement('td');
    const actions = document.createElement('div');
    actions.className = 'row-actions';

    if (res.status === 'Beklemede') {
      const approveBtn = document.createElement('button');
      approveBtn.type = 'button';
      approveBtn.className = 'btn btn-primary btn-sm';
      approveBtn.textContent = 'Onayla';
      approveBtn.setAttribute('aria-label', `${res.reservationCode || '#' + res.id} rezervasyonunu onayla`);
      approveBtn.addEventListener('click', () => approveReservation(res.id, approveBtn));
      actions.append(approveBtn);
    }

    if (res.status === 'Onaylandi') {
      const checkInBtn = document.createElement('button');
      checkInBtn.type = 'button';
      checkInBtn.className = 'btn btn-primary btn-sm';
      checkInBtn.textContent = 'Check-in';
      checkInBtn.addEventListener('click', () => triggerReservationCheckIn(res.id, checkInBtn));
      actions.append(checkInBtn);
    }

    if (res.status === 'Onaylandi' || res.status === 'Beklemede') {
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn btn-danger btn-sm';
      cancelBtn.textContent = 'İptal';
      cancelBtn.addEventListener('click', () => cancelReservation(res.id, cancelBtn));
      actions.append(cancelBtn);
    }

    if (!actions.childElementCount) {
      actions.textContent = '—';
    }

    tdActions.append(actions);
    tr.append(tdCode, tdGuest, tdRoom, tdIn, tdOut, tdTotal, tdStatus, tdActions);
    els.reservationsBody.append(tr);
  }
}

async function triggerReservationCheckIn(reservationId, button) {
  button.disabled = true;
  try {
    await apiRequest('/stays/check-in', {
      method: 'POST',
      body: { reservationId: Number(reservationId) },
    });
    showStatus(`Rezervasyon #${reservationId} için check-in tamamlandı.`, 'success');
    if (state.activeTab === 'overview') {
      await loadOverview();
    } else if (state.activeTab === 'reservations') {
      await loadReservationsTab();
    }
  } catch (error) {
    showStatus(error.message, 'error');
  } finally {
    button.disabled = false;
  }
}

async function cancelReservation(reservationId, button) {
  if (button.disabled) return;
  const actionButtons = reservationActionButtons(button);
  for (const actionButton of actionButtons) actionButton.disabled = true;
  try {
    await apiRequest(`/reservations/${reservationId}/cancel`, { method: 'POST' });
    showStatus(`Rezervasyon #${reservationId} iptal edildi.`, 'success');
    await loadReservationsTab();
  } catch (error) {
    showStatus(error.message, 'error');
  } finally {
    for (const actionButton of actionButtons) actionButton.disabled = false;
  }
}

function reservationActionButtons(button) {
  return button.closest('td')?.querySelectorAll('button') || [button];
}

async function approveReservation(reservationId, button) {
  if (button.disabled) return;
  // Aynı satırda onay ve iptal isteklerinin birlikte gönderilmesini önle.
  const actionButtons = reservationActionButtons(button);
  for (const actionButton of actionButtons) actionButton.disabled = true;
  button.textContent = 'Onaylanıyor…';
  try {
    await apiRequest(`/reservations/${encodeURIComponent(reservationId)}/approve`, { method: 'POST' });
    showStatus(`Rezervasyon #${reservationId} onaylandı.`, 'success');
    await loadReservationsTab();
  } catch (error) {
    if (error.status === 409) await loadReservationsTab();
    showStatus(error.message, 'error');
  } finally {
    button.textContent = 'Onayla';
    for (const actionButton of actionButtons) actionButton.disabled = false;
  }
}

/* --- Stays & Payments --- */
async function loadStaysTab() {
  setTableState(els.staysBody, 7, 'Yükleniyor...');
  setTableState(els.paymentsBody, 7, 'Yükleniyor...');
  const statusFilter = els.stayFilterStatus.value;
  const query = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';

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
    showStatus(error.message, 'error');
    setTableState(els.staysBody, 7, 'Konaklamalar yüklenemedi.');
    setTableState(els.paymentsBody, 7, 'Ödemeler yüklenemedi.');
  }
}

function renderStays(items) {
  if (!items.length) {
    setTableState(els.staysBody, 7, 'Seçilen kritere uygun konaklama bulunamadı.');
    return;
  }
  els.staysBody.textContent = '';

  for (const stay of items) {
    const tr = document.createElement('tr');
    const guestLabel = stay.guestName || `${stay.guestFirstName || ''} ${stay.guestLastName || ''}`.trim() || `#${stay.guestId}`;

    const tdId = document.createElement('td');
    tdId.className = 'num';
    tdId.textContent = `#${stay.id}`;

    const tdRoom = document.createElement('td');
    tdRoom.className = 'num';
    tdRoom.textContent = stay.roomNumber || `#${stay.roomId}`;

    const tdGuest = document.createElement('td');
    tdGuest.textContent = guestLabel;

    const tdIn = document.createElement('td');
    tdIn.className = 'num';
    tdIn.textContent = formatDateTime(stay.actualCheckIn);

    const tdOut = document.createElement('td');
    tdOut.className = 'num';
    tdOut.textContent = formatDateTime(stay.actualCheckOut);

    const tdStatus = document.createElement('td');
    tdStatus.append(createBadge(stay.status));

    const tdActions = document.createElement('td');
    const actions = document.createElement('div');
    actions.className = 'row-actions';

    if (stay.status === 'DevamEdiyor') {
      const srvBtn = document.createElement('button');
      srvBtn.type = 'button';
      srvBtn.className = 'btn btn-secondary btn-sm';
      srvBtn.textContent = 'Ek Hizmet Ekle';
      srvBtn.addEventListener('click', () => openAddServiceDialog(stay.id, guestLabel, srvBtn));

      const payBtn = document.createElement('button');
      payBtn.type = 'button';
      payBtn.className = 'btn btn-secondary btn-sm';
      payBtn.textContent = 'Ödeme Al';
      payBtn.addEventListener('click', () => openPaymentDialog(stay.id, stay.reservationId, guestLabel, payBtn));

      const outBtn = document.createElement('button');
      outBtn.type = 'button';
      outBtn.className = 'btn btn-primary btn-sm';
      outBtn.textContent = 'Check-out';
      outBtn.addEventListener('click', () => openCheckOutDialog(stay.id, guestLabel, outBtn));

      actions.append(srvBtn, payBtn, outBtn);
    } else {
      actions.textContent = '—';
    }

    tdActions.append(actions);
    tr.append(tdId, tdRoom, tdGuest, tdIn, tdOut, tdStatus, tdActions);
    els.staysBody.append(tr);
  }
}

function renderPayments(items) {
  if (!items.length) {
    setTableState(els.paymentsBody, 7, 'Henüz ödeme kaydı bulunmuyor.');
    return;
  }
  els.paymentsBody.textContent = '';

  for (const payment of items) {
    const tr = document.createElement('tr');

    const tdId = document.createElement('td');
    tdId.className = 'num';
    tdId.textContent = `#${payment.id}`;

    const tdStay = document.createElement('td');
    tdStay.className = 'num';
    tdStay.textContent = payment.stayId ? `#${payment.stayId}` : '—';

    const tdRes = document.createElement('td');
    tdRes.className = 'num';
    tdRes.textContent = payment.reservationId ? `#${payment.reservationId}` : '—';

    const tdAmount = document.createElement('td');
    tdAmount.className = 'num';
    tdAmount.textContent = formatCurrency(payment.amount);

    const tdMethod = document.createElement('td');
    tdMethod.textContent = PAYMENT_METHOD_LABELS[payment.paymentMethod] || payment.paymentMethod;

    const tdStatus = document.createElement('td');
    tdStatus.append(createBadge(payment.status));

    const tdTime = document.createElement('td');
    tdTime.className = 'num';
    tdTime.textContent = formatDateTime(payment.paidAt || payment.paymentTime);

    tr.append(tdId, tdStay, tdRes, tdAmount, tdMethod, tdStatus, tdTime);
    els.paymentsBody.append(tr);
  }
}

function openAddServiceDialog(stayId, guestLabel, trigger) {
  if (!state.extraServices.length) {
    showStatus('Ek hizmet kataloğu yüklenemedi veya boş.', 'error');
    return;
  }
  openDialog({
    title: `Ek Hizmet Ekle — Konaklama #${stayId} (${guestLabel})`,
    submitLabel: 'Hizmeti ekle',
    trigger,
    fields: [
      {
        id: 'dlg-service-id',
        name: 'serviceId',
        label: 'Hizmet',
        type: 'select',
        required: true,
        options: state.extraServices.map((s) => ({
          value: s.id,
          label: `${s.name} — ${formatCurrency(s.unitPrice)}`,
        })),
      },
      {
        id: 'dlg-service-qty',
        name: 'quantity',
        label: 'Adet',
        type: 'number',
        min: 1,
        max: 100,
        value: 1,
        required: true,
      },
    ],
    async onSubmit(formData) {
      await apiRequest(`/stays/${stayId}/services`, {
        method: 'POST',
        body: {
          serviceId: Number(formData.get('serviceId')),
          quantity: Number(formData.get('quantity')),
        },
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
      {
        id: 'dlg-pay-amount',
        name: 'amount',
        label: 'Tutar (TRY)',
        type: 'number',
        min: 0.01,
        step: '0.01',
        required: true,
        placeholder: '1500.00',
      },
      {
        id: 'dlg-pay-method',
        name: 'paymentMethod',
        label: 'Ödeme yöntemi',
        type: 'select',
        required: true,
        options: Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => ({ value, label })),
      },
      {
        id: 'dlg-pay-receipt',
        name: 'receiptCode',
        label: 'Dekont veya POS kodu (isteğe bağlı)',
        type: 'text',
        placeholder: 'POS-2026-001',
      },
    ],
    async onSubmit(formData) {
      const receiptCode = String(formData.get('receiptCode') || '').trim();
      const payload = {
        stayId: Number(stayId),
        amount: Number(formData.get('amount')),
        paymentMethod: String(formData.get('paymentMethod')),
      };
      if (reservationId) {
        payload.reservationId = Number(reservationId);
      }
      if (receiptCode) {
        payload.receiptCode = receiptCode;
      }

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
      {
        id: 'dlg-co-method',
        name: 'paymentMethod',
        label: 'Bakiye ödeme yöntemi',
        type: 'select',
        required: true,
        options: Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => ({ value, label })),
      },
      {
        id: 'dlg-co-receipt',
        name: 'receiptCode',
        label: 'Dekont veya POS kodu (isteğe bağlı)',
        type: 'text',
        placeholder: 'POS-CHK-001',
      },
    ],
    async onSubmit(formData) {
      const receiptCode = String(formData.get('receiptCode') || '').trim();
      const payload = {
        paymentMethod: String(formData.get('paymentMethod')),
      };
      if (receiptCode) {
        payload.receiptCode = receiptCode;
      }

      const data = await apiRequest(`/stays/${stayId}/check-out`, {
        method: 'POST',
        body: payload,
      });
      const co = data?.checkout;
      const summaryText = co
        ? `Check-out tamamlandı. Toplam: ${formatCurrency(co.totalAmount)}, tahsil edilen bakiye: ${formatCurrency(co.balancePaid)}.`
        : `Konaklama #${stayId} için check-out tamamlandı.`;
      showStatus(summaryText, 'success');

      if (state.activeTab === 'overview') {
        await loadOverview();
      } else if (state.activeTab === 'stays') {
        await loadStaysTab();
      }
    },
  });
}

/* --- Reports & Audit Logs (Yonetici) --- */
async function loadReportsTab() {
  const now = new Date();
  if (!els.reportYear.value) {
    els.reportYear.value = String(now.getFullYear());
    els.reportMonth.value = String(now.getMonth() + 1);
  }
  await Promise.all([loadMonthlyReport(), loadAuditLogs()]);
}

async function loadMonthlyReport() {
  const year = els.reportYear.value;
  const month = els.reportMonth.value;
  try {
    const data = await apiRequest(`/reports/monthly?year=${encodeURIComponent(year)}&month=${encodeURIComponent(month)}`);
    const report = data.report;
    els.repMonthStart.textContent = formatDate(report.monthStart);
    els.repRoomCount.textContent = String(report.roomCount);
    els.repCapacityNights.textContent = String(report.capacityNights);
    els.repOccupiedNights.textContent = String(report.occupiedNights);
    els.repOccupancyRate.textContent = `%${Number(report.occupancyRate).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    els.repRevenue.textContent = formatCurrency(report.revenue);
  } catch (error) {
    showStatus(error.message, 'error');
  }
}

async function loadAuditLogs() {
  setTableState(els.auditLogsBody, 7, 'Yükleniyor...');
  const params = new URLSearchParams();
  if (els.auditTableFilter.value) params.set('table', els.auditTableFilter.value);
  if (els.auditActionFilter.value) params.set('action', els.auditActionFilter.value);
  params.set('limit', '50');

  try {
    const data = await apiRequest(`/reports/audit-logs?${params.toString()}`);
    const items = data.items || [];
    if (!items.length) {
      setTableState(els.auditLogsBody, 7, 'Filtreye uygun işlem kaydı bulunamadı.');
      return;
    }

    els.auditLogsBody.textContent = '';
    for (const log of items) {
      const tr = document.createElement('tr');

      const tdId = document.createElement('td');
      tdId.className = 'num';
      tdId.textContent = `#${log.id}`;

      const tdTime = document.createElement('td');
      tdTime.className = 'num';
      tdTime.textContent = formatDateTime(log.createdAt);

      const tdUser = document.createElement('td');
      tdUser.textContent = log.username || (log.userId ? `#${log.userId}` : 'Sistem');

      const tdTable = document.createElement('td');
      tdTable.textContent = log.tableName;

      const tdAction = document.createElement('td');
      const tone = log.action === 'DELETE' ? 'error' : (log.action === 'UPDATE' ? 'warning' : 'success');
      const badge = document.createElement('span');
      badge.className = `badge badge-${tone}`;
      badge.textContent = log.action;
      tdAction.append(badge);

      const tdRecord = document.createElement('td');
      tdRecord.className = 'num';
      tdRecord.textContent = log.recordId != null ? `#${log.recordId}` : '—';

      const tdDetails = document.createElement('td');
      const detailEl = document.createElement('div');
      detailEl.className = 'audit-detail';
      const detailText = typeof log.details === 'string' ? log.details : JSON.stringify(log.details);
      detailEl.textContent = detailText;
      detailEl.title = detailText;
      tdDetails.append(detailEl);

      tr.append(tdId, tdTime, tdUser, tdTable, tdAction, tdRecord, tdDetails);
      els.auditLogsBody.append(tr);
    }
  } catch (error) {
    showStatus(error.message, 'error');
    setTableState(els.auditLogsBody, 7, 'İşlem geçmişi yüklenemedi.');
  }
}

/* --- Auth & Session --- */
function showLoginView(message = '') {
  els.appShell.hidden = true;
  els.loginView.hidden = false;
  if (message) {
    showAlert(els.loginFeedback, message, 'info');
  } else {
    hideAlert(els.loginFeedback);
  }
  els.loginUsername.focus();
}

function showAppView() {
  els.loginView.hidden = true;
  els.appShell.hidden = false;
  updateRoleUI();
  switchTab('overview');
}

function handleLogout(reason = '') {
  state.token = '';
  state.user = null;
  sessionStorage.removeItem(STORAGE_KEY);
  closeDialog();
  showLoginView(reason);
}

async function restoreSession() {
  if (!state.token) {
    showLoginView();
    return;
  }
  try {
    const data = await apiRequest('/auth/me');
    state.user = data.user;
    showAppView();
  } catch {
    handleLogout();
  }
}

/* --- Event Wiring --- */
els.loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  hideAlert(els.loginFeedback);
  els.loginUsernameError.textContent = '';
  els.loginPasswordError.textContent = '';

  const username = els.loginUsername.value.trim();
  const password = els.loginPassword.value;

  let valid = true;
  if (!username) {
    els.loginUsernameError.textContent = 'Kullanıcı adı zorunludur.';
    valid = false;
  }
  if (!password) {
    els.loginPasswordError.textContent = 'Parola zorunludur.';
    valid = false;
  }
  if (!valid) {
    return;
  }

  els.loginSubmit.disabled = true;
  try {
    const data = await apiRequest('/auth/login', {
      method: 'POST',
      auth: false,
      body: { username, password },
    });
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

for (const tabBtn of els.navTabs) {
  tabBtn.addEventListener('click', () => switchTab(tabBtn.dataset.tab));
}

els.btnRefreshOverview.addEventListener('click', () => loadOverview());
els.btnQuickReservation.addEventListener('click', () => switchTab('reservations'));

els.roomFilterStatus.addEventListener('change', () => loadRoomsAndTypes());
els.btnRefreshRooms.addEventListener('click', () => loadRoomsAndTypes());

els.createRoomTypeForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const fd = new FormData(els.createRoomTypeForm);
  const payload = {
    name: String(fd.get('name') || '').trim(),
    capacity: Number(fd.get('capacity')),
    bedCount: Number(fd.get('bedCount')),
    defaultPrice: Number(fd.get('defaultPrice')),
  };
  const sqm = String(fd.get('squareMeters') || '').trim();
  if (sqm) payload.squareMeters = Number(sqm);
  const desc = String(fd.get('description') || '').trim();
  if (desc) payload.description = desc;

  try {
    await apiRequest('/room-types', { method: 'POST', body: payload });
    els.createRoomTypeForm.reset();
    showStatus('Yeni oda türü eklendi.', 'success');
    await loadRoomsAndTypes();
  } catch (error) {
    showStatus(error.message, 'error');
  }
});

els.createRoomForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const fd = new FormData(els.createRoomForm);
  const payload = {
    roomTypeId: Number(fd.get('roomTypeId')),
    roomNumber: String(fd.get('roomNumber') || '').trim(),
    floor: Number(fd.get('floor')),
    status: String(fd.get('status') || 'Bos'),
    smokingAllowed: document.getElementById('room-smoking').checked,
  };
  const view = String(fd.get('view') || '').trim();
  if (view) payload.view = view;

  try {
    await apiRequest('/rooms', { method: 'POST', body: payload });
    els.createRoomForm.reset();
    showStatus('Yeni oda eklendi.', 'success');
    await loadRoomsAndTypes();
  } catch (error) {
    showStatus(error.message, 'error');
  }
});

els.guestSearchForm.addEventListener('submit', (event) => {
  event.preventDefault();
  loadGuests(els.guestSearchInput.value.trim());
});

els.createGuestForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const fd = new FormData(els.createGuestForm);
  const payload = {
    firstName: String(fd.get('firstName') || '').trim(),
    lastName: String(fd.get('lastName') || '').trim(),
    phone: String(fd.get('phone') || '').trim(),
  };
  const email = String(fd.get('email') || '').trim();
  if (email) payload.email = email;
  const nationalId = String(fd.get('nationalId') || '').trim();
  if (nationalId) payload.nationalId = nationalId;
  const nationality = String(fd.get('nationality') || '').trim();
  if (nationality) payload.nationality = nationality;

  try {
    await apiRequest('/guests', { method: 'POST', body: payload });
    els.createGuestForm.reset();
    document.getElementById('guest-nationality').value = 'T.C.';
    showStatus('Yeni misafir kaydı oluşturuldu.', 'success');
    await loadGuests(els.guestSearchInput.value.trim());
  } catch (error) {
    showStatus(error.message, 'error');
  }
});

els.reservationFilterStatus.addEventListener('change', () => loadReservationsTab());
els.btnRefreshReservations.addEventListener('click', () => loadReservationsTab());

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
    const items = data.items || [];
    if (!items.length) {
      setTableState(els.availabilityBody, 4, 'Bu tarihlerde müsait oda bulunamadı.');
      return;
    }

    els.availabilityBody.textContent = '';
    for (const room of items) {
      const tr = document.createElement('tr');

      const tdRoom = document.createElement('td');
      tdRoom.className = 'num';
      tdRoom.textContent = room.roomNumber;

      const tdFloor = document.createElement('td');
      tdFloor.className = 'num';
      tdFloor.textContent = String(room.floor);

      const tdPrice = document.createElement('td');
      tdPrice.className = 'num';
      tdPrice.textContent = formatCurrency(room.totalPrice);

      const tdSelect = document.createElement('td');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-secondary btn-sm';
      btn.textContent = 'Formda seç';
      btn.addEventListener('click', () => {
        els.resRoomSelect.value = String(room.id);
        els.resCheckIn.value = checkIn;
        els.resCheckOut.value = checkOut;
        els.resGuestSelect.focus();
      });
      tdSelect.append(btn);

      tr.append(tdRoom, tdFloor, tdPrice, tdSelect);
      els.availabilityBody.append(tr);
    }
  } catch (error) {
    showStatus(error.message, 'error');
    setTableState(els.availabilityBody, 4, 'Müsaitlik sorgulanamadı.');
  }
});

els.createReservationForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const fd = new FormData(els.createReservationForm);
  const payload = {
    guestId: Number(fd.get('guestId')),
    roomId: Number(fd.get('roomId')),
    checkIn: String(fd.get('checkIn')),
    checkOut: String(fd.get('checkOut')),
    adults: Number(fd.get('adults') || 1),
    children: Number(fd.get('children') || 0),
    prepaymentAmount: Number(fd.get('prepaymentAmount') || 0),
    status: String(fd.get('status') || 'Onaylandi'),
  };

  try {
    const data = await apiRequest('/reservations', { method: 'POST', body: payload });
    showStatus(
      `Rezervasyon oluşturuldu (${data?.reservation?.reservationCode || '#' + data?.reservation?.id}).`,
      'success',
    );
    await loadReservationsTab();
  } catch (error) {
    showStatus(error.message, 'error');
  }
});

els.stayFilterStatus.addEventListener('change', () => loadStaysTab());
els.btnRefreshStays.addEventListener('click', () => loadStaysTab());

els.monthlyReportForm.addEventListener('submit', (event) => {
  event.preventDefault();
  loadMonthlyReport();
});

els.auditFilterForm.addEventListener('submit', (event) => {
  event.preventDefault();
  loadAuditLogs();
});

els.dialogCloseBtn.addEventListener('click', () => closeDialog());
els.dialogCancelBtn.addEventListener('click', () => closeDialog());
els.dialog.addEventListener('cancel', (event) => {
  event.preventDefault();
  closeDialog();
});

els.dialogForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!state.dialogSubmitHandler) {
    return;
  }
  hideAlert(els.dialogFeedback);
  els.dialogSubmitBtn.disabled = true;
  try {
    await state.dialogSubmitHandler(new FormData(els.dialogForm));
    closeDialog();
  } catch (error) {
    showAlert(els.dialogFeedback, error.message, 'error');
  } finally {
    els.dialogSubmitBtn.disabled = false;
  }
});

restoreSession();
