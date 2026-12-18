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
  searchDirty: false,
  search: null,
  rooms: [],
  selectedRoom: null,
  services: [],
  quantities: new Map(),
  hold: null,
  history: [],
  historyFilter: 'all',
  pendingHoldAfterAuth: false,
  accountTrigger: null,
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
  const modal = byId('account-dialog');
  const modalFeedback = byId('account-dialog-feedback');
  const isError = tone === 'error';
  if (modal?.open && modalFeedback && (isError || tone === 'warning')) {
    modalFeedback.className = `notice ${tone}`;
    modalFeedback.textContent = message;
    modalFeedback.hidden = false;
    return;
  }

  const feedback = byId('feedback');
  feedback.className = `notice ${tone}`;
  feedback.setAttribute('role', isError ? 'alert' : 'status');
  feedback.setAttribute('aria-live', isError ? 'assertive' : 'polite');
  feedback.textContent = message;
  feedback.hidden = false;

  if (isError || tone === 'warning') {
    const headerHeight = document.querySelector('.site-header')?.getBoundingClientRect().height || 0;
    const rect = feedback.getBoundingClientRect();
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
    const inViewport = rect.top >= headerHeight && rect.bottom <= viewportHeight;
    if (!inViewport) {
      const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      feedback.scrollIntoView({
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
        block: 'nearest',
      });
    }
  }
}

function clearNotice() {
  const feedback = byId('feedback');
  feedback.hidden = true;
  feedback.textContent = '';
  feedback.className = 'notice';
  feedback.setAttribute('role', 'status');
  feedback.setAttribute('aria-live', 'polite');

  const modalFeedback = byId('account-dialog-feedback');
  if (modalFeedback) {
    modalFeedback.hidden = true;
    modalFeedback.textContent = '';
    modalFeedback.className = 'notice error';
  }
}

function clearFieldInvalid(field) {
  if (!field || !field.removeAttribute) return;
  field.removeAttribute('aria-invalid');
  const describedBy = field.getAttribute('aria-describedby');
  if (!describedBy) return;
  const remaining = describedBy.split(/\s+/).filter((id) => id && id !== 'feedback');
  if (remaining.length) {
    field.setAttribute('aria-describedby', remaining.join(' '));
  } else {
    field.removeAttribute('aria-describedby');
  }
}

function clearFormInvalid(form) {
  if (!form) return;
  for (const field of form.elements) {
    clearFieldInvalid(field);
  }
}

function getFieldLabel(field) {
  const ariaLabel = field.getAttribute('aria-label');
  if (ariaLabel) return ariaLabel.trim();
  const label = field.closest('label') || field.labels?.[0];
  if (label) {
    const firstText = [...label.childNodes]
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent.trim())
      .find(Boolean);
    if (firstText) return firstText;
  }
  return field.name || 'Alan';
}

function getFieldValidationMessage(field) {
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

function failFormField(field, message) {
  notify(message, 'error');
  if (!field) return false;
  field.setAttribute('aria-invalid', 'true');
  const existing = (field.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
  if (!existing.includes('feedback')) {
    existing.push('feedback');
    field.setAttribute('aria-describedby', existing.join(' '));
  }
  field.focus({ preventScroll: true });
  return false;
}

function validateBookingForm(form) {
  clearFormInvalid(form);
  for (const field of form.elements) {
    if (typeof field.checkValidity !== 'function' || field.disabled) continue;
    if (!field.checkValidity()) {
      return failFormField(field, getFieldValidationMessage(field));
    }
  }
  return true;
}

function bindFormInvalidReset(form) {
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
    // Eski oturumun tamamlanan işi yeni oturumun düğmelerini değiştiremez.
    if (session === state.session) {
      state.busy.delete(key);
      if (button) {
        button.disabled = false;
        button.removeAttribute('aria-busy');
      }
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
  const searchBusy = state.busy.has('search');
  byId('search-button').disabled = searchBusy;
  byId('refresh-search-button').disabled = searchBusy;
  byId('hold-button').disabled = !state.selectedRoom || !!state.hold || state.busy.has('hold');
  byId('submit-request-button').disabled = !state.hold || state.busy.has('hold');
  byId('abandon-button').disabled = !state.hold || state.busy.has('hold');
  byId('login-button').disabled = state.busy.has('auth');
  byId('register-button').disabled = state.busy.has('auth');
}

function openAccountDialog({ register = false, trigger = null, continueHold = false } = {}) {
  const modal = byId('account-dialog');
  if (!modal) return;
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  state.accountTrigger = trigger || active;
  state.pendingHoldAfterAuth = Boolean(continueHold);
  setAuthMode(register);
  const subtitle = byId('account-dialog-subtitle');
  if (subtitle) {
    subtitle.textContent = continueHold
      ? 'Seçtiğiniz odayı ayırtmak ve talebinizi tamamlamak için giriş yapın veya hesap oluşturun.'
      : 'Rezervasyon talebi göndermek ve geçmişinizi görmek için giriş yapın.';
  }
  if (!modal.open) modal.showModal();
  const activeForm = byId(register ? 'register-form' : 'login-form');
  activeForm?.querySelector('input')?.focus();
}

function closeAccountDialog({ restoreFocus = true } = {}) {
  const modal = byId('account-dialog');
  if (modal?.open) modal.close();
  const modalFeedback = byId('account-dialog-feedback');
  if (modalFeedback) {
    modalFeedback.hidden = true;
    modalFeedback.textContent = '';
  }
  const trigger = state.accountTrigger;
  state.accountTrigger = null;
  if (!restoreFocus) return;
  if (trigger && trigger.isConnected && typeof trigger.focus === 'function') {
    trigger.focus({ preventScroll: true });
  }
}

function renderAccount() {
  const loggedIn = !!state.user;
  byId('open-account-button').hidden = loggedIn;
  byId('account-status').hidden = !loggedIn;
  byId('logout-button').hidden = !loggedIn;
  byId('nav-history-link').hidden = !loggedIn;
  byId('history-section').hidden = !loggedIn;
  byId('summary-auth-hint').hidden = loggedIn;
  const username = state.user?.username || state.user?.firstName || 'Müşteri';
  byId('account-status').textContent = loggedIn ? `${username}` : '';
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

function setPasswordToggleState(button, input, visible) {
  if (!button || !input) return;
  input.type = visible ? 'text' : 'password';
  button.textContent = visible ? 'Gizle' : 'Göster';
  button.setAttribute('aria-pressed', String(visible));
  button.setAttribute('aria-label', visible ? 'Parolayı gizle' : 'Parolayı göster');
}

function resetPasswordToggles(root = document) {
  for (const button of root.querySelectorAll('[data-password-toggle]')) {
    setPasswordToggleState(button, byId(button.dataset.passwordToggle), false);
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
  state.history = [];
  state.historyFilter = 'all';
  state.pendingHoldAfterAuth = false;
  closeAccountDialog({ restoreFocus: false });
  for (const id of ['history', 'receipt-details', 'hold-details']) {
    byId(id).replaceChildren();
  }
  byId('history-filters').hidden = true;
  byId('receipt-section').hidden = true;
  byId('services-section').hidden = true;
  byId('login-form').reset();
  byId('register-form').reset();
  resetPasswordToggles(byId('account-forms'));
  clearFormInvalid(byId('login-form'));
  clearFormInvalid(byId('register-form'));
  clearFormInvalid(byId('search-form'));
  byId('search-button').disabled = false;
  byId('refresh-history').disabled = false;
  clearNotice();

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
  resetPasswordToggles(byId('account-forms'));
  clearFormInvalid(byId('login-form'));
  clearFormInvalid(byId('register-form'));
  if (byId('feedback').classList.contains('error')) clearNotice();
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

function scrollToSelection() {
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const heading = byId('selection-heading');
  heading.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' });
  heading.focus({ preventScroll: true });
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

function getSelectedExtraServiceCount() {
  const includedIds = getIncludedServiceIds();
  let total = 0;
  for (const service of state.services) {
    if (!includedIds.has(service.id)) {
      total += Math.max(0, Number(state.quantities.get(service.id)) || 0);
    }
  }
  return total;
}

function syncResetServicesButton() {
  const resetButton = byId('reset-services-button');
  if (!resetButton) return;
  resetButton.hidden = !state.selectedRoom || getSelectedExtraServiceCount() === 0;
}

function renderSelection() {
  const target = byId('selection');
  target.replaceChildren();
  byId('estimate').hidden = !state.selectedRoom;
  byId('estimate-note').hidden = !state.selectedRoom;
  syncResetServicesButton();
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
      button.dataset.roomTypeId = String(room.id);
      button.setAttribute('aria-pressed', String(selected));
      button.setAttribute('aria-label', `${room.name} seç`);
      button.addEventListener('click', () => {
        const shouldRestoreFocus = document.activeElement === button;
        if (byId('feedback').classList.contains('error')) clearNotice();
        state.selectedRoom = room;
        renderRooms();
        renderServices();
        renderSelection();
        byId('services-section').hidden = !state.services.length;
        if (shouldRestoreFocus) {
          target.querySelector(`button[data-room-type-id="${room.id}"]`)?.focus({ preventScroll: true });
        }
      });
      actions.append(button);
      if (selected) {
        const jumpButton = element('button', 'Seçiminizi inceleyin ↓', 'secondary mobile-selection-jump');
        jumpButton.type = 'button';
        jumpButton.setAttribute('aria-label', `${room.name} seçimi için özet bölümüne geç`);
        jumpButton.addEventListener('click', scrollToSelection);
        actions.append(jumpButton);
      }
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
  syncResetServicesButton();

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
      const currentQty = Math.min(100, Math.max(0, Number(state.quantities.get(service.id)) || 0));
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

      const syncStepButtons = (qty) => {
        minusBtn.disabled = qty <= 0;
        plusBtn.disabled = qty >= 100;
      };
      const applyQuantity = (qty) => {
        input.value = String(qty);
        input.setCustomValidity('');
        clearFieldInvalid(input);
        state.quantities.set(service.id, qty);
        syncStepButtons(qty);
        renderSelection();
      };
      const stepBy = (delta) => {
        const parsed = Number(input.value);
        const base = input.value !== '' && Number.isInteger(parsed)
          ? Math.min(100, Math.max(0, parsed))
          : (state.quantities.get(service.id) || 0);
        applyQuantity(Math.min(100, Math.max(0, base + delta)));
      };

      syncStepButtons(currentQty);
      minusBtn.addEventListener('click', () => stepBy(-1));
      plusBtn.addEventListener('click', () => stepBy(1));
      input.addEventListener('input', () => {
        const quantity = Number(input.value);
        const valid = input.value !== '' && Number.isInteger(quantity) && quantity >= 0 && quantity <= 100;
        input.setCustomValidity(valid ? '' : '0 ile 100 arasında bir tam sayı girin.');
        if (valid) {
          clearFieldInvalid(input);
          state.quantities.set(service.id, quantity);
          syncStepButtons(quantity);
          renderSelection();
        }
      });

      stepper.append(minusBtn, input, plusBtn);
      qtyWrap.append(label, stepper);
      row.append(thumb, description, qtyWrap);
    }

    target.append(row);
  }
}

async function loadServices() {
  const servicesData = await request('/booking/services', { authenticated: false });
  state.services = servicesData?.items || [];
  renderServices();
  byId('services-section').hidden = !state.selectedRoom || !state.services.length;
}

// ============================================================================
// Ödeme, Kademeli Kilit & Heartbeat
// ============================================================================
function checkedHold(hold) {
  if (!hold) return null;
  if (
    typeof hold.id !== 'string' ||
    !/^[a-f0-9]{32}$/.test(hold.id) ||
    !Number.isFinite(Number(hold.totalPrice)) ||
    Number(hold.totalPrice) < 0
  ) {
    throw new Error('Ödeme oturumu bilgisi okunamadı. Güncel durum için tekrar giriş yapın.');
  }
  return hold;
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

    const viewers = Number(hold.activeViewers || 1);
    const hasExclusiveWindow = Number(hold.exclusiveRemainingSeconds || 0) > 0;
    if (viewers > 1) {
      viewerNotice.className = 'notice warning';
      viewerNotice.textContent = `Bu oda seçeneğini şu anda ${viewers} misafirimiz inceliyor — talebi ilk onaylayan misafirimize ayrılır.`;
      viewerNotice.hidden = false;
      statusBadge.className = 'status-badge status-warning';
      statusBadge.textContent = 'Ortak Havuz — Ödeme Bekleniyor';
    } else if (hasExclusiveWindow) {
      viewerNotice.className = 'notice info';
      viewerNotice.textContent = 'Bu oda seçeneği şu anda yalnızca sizin için ayrılmıştır — talebinizi göndererek rezervasyonunuzu tamamlayabilirsiniz.';
      viewerNotice.hidden = false;
      statusBadge.className = 'status-badge status-success';
      statusBadge.textContent = 'Size Özel Ayrıldı — Ödeme Bekleniyor';
    } else {
      viewerNotice.className = 'notice info';
      viewerNotice.textContent = 'Oda seçiminiz talep gönderimi için hazır — talebinizi onayladığınızda resepsiyonumuza iletilir.';
      viewerNotice.hidden = false;
      statusBadge.className = 'status-badge status-warning';
      statusBadge.textContent = 'Ödeme Bekleniyor';
    }
  } else {
    viewerNotice.hidden = true;
    viewerNotice.textContent = '';
    viewerNotice.className = 'notice info';
    statusBadge.className = 'status-badge status-warning';
    statusBadge.textContent = 'Ödeme Bekleniyor';
  }
  renderButtons();
}

async function refreshHold() {
  const data = await request('/booking/holds/current');
  state.hold = checkedHold(data?.hold);
  renderHold();
}

async function sendHeartbeat() {
  const hold = state.hold;
  const session = state.session;
  if (!hold || !state.token || state.busy.has('hold')) return;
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
        'Seçtiğiniz oda başka bir misafir tarafından rezerve edildi veya oturum sona erdi. Lütfen uygun oda türlerinden yeniden seçim yapın.',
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

function syncHistoryFilterButtons() {
  const filterBar = byId('history-filters');
  filterBar.hidden = !state.history.length;
  for (const button of filterBar.querySelectorAll('[data-history-filter]')) {
    button.setAttribute('aria-pressed', String(button.dataset.historyFilter === state.historyFilter));
  }
}

function renderHistory() {
  const target = byId('history');
  target.replaceChildren();
  syncHistoryFilterButtons();

  if (!state.history.length) {
    target.append(element('p', 'Henüz bir rezervasyonunuz bulunmuyor.', 'muted'));
    return;
  }

  const items = state.historyFilter === 'all'
    ? state.history
    : state.history.filter((reservation) => reservation.status === state.historyFilter);

  if (!items.length) {
    const empty = element('div', undefined, 'history-empty');
    empty.append(element('p', 'Seçili durumda rezervasyonunuz bulunmuyor.', 'muted'));
    const resetBtn = element('button', 'Tüm rezervasyonları göster', 'secondary');
    resetBtn.type = 'button';
    resetBtn.addEventListener('click', () => {
      state.historyFilter = 'all';
      renderHistory();
      byId('history-filters').querySelector('[data-history-filter="all"]')?.focus({ preventScroll: true });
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
    const statusClass = statusClasses[reservation.status] ?? 'status-info';
    content.append(element('h3', reservation.code), reservationDetails(reservation));
    side.append(element('span', statusLabels[reservation.status] ?? reservation.status, `status-badge ${statusClass}`));
    if (reservation.status === 'Beklemede') {
      const cancelButton = element('button', 'Talebi iptal et', 'secondary');
      cancelButton.type = 'button';
      cancelButton.setAttribute('aria-label', `${reservation.code} rezervasyon talebini iptal et`);

      const confirmGroup = element('div', undefined, 'history-cancel-confirm');
      confirmGroup.setAttribute('role', 'group');
      confirmGroup.setAttribute('aria-label', `${reservation.code} iptal onayı`);
      confirmGroup.hidden = true;

      const confirmButton = element('button', 'İptali onayla', 'danger-button');
      confirmButton.type = 'button';
      confirmButton.setAttribute('aria-label', `${reservation.code} rezervasyon talebinin iptalini onayla`);

      const keepButton = element('button', 'Vazgeç', 'secondary');
      keepButton.type = 'button';
      keepButton.setAttribute('aria-label', `${reservation.code} iptal işleminden vazgeç`);

      const closeConfirm = ({ restoreFocus = false } = {}) => {
        confirmGroup.hidden = true;
        cancelButton.hidden = false;
        if (restoreFocus) cancelButton.focus({ preventScroll: true });
      };

      cancelButton.addEventListener('click', () => {
        cancelButton.hidden = true;
        confirmGroup.hidden = false;
        keepButton.focus({ preventScroll: true });
      });

      keepButton.addEventListener('click', () => closeConfirm({ restoreFocus: true }));
      confirmGroup.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          closeConfirm({ restoreFocus: true });
        }
      });

      confirmButton.addEventListener('click', () =>
        action(`history-cancel-${reservation.id}`, confirmButton, async () => {
          keepButton.disabled = true;
          try {
            await request(`/booking/reservations/${encodeURIComponent(reservation.id)}/cancel`, { method: 'POST' });
            await loadHistory();
            if (state.search) await performSearch(state.search);
            notify('Rezervasyon talebiniz iptal edildi.', 'success');
          } finally {
            keepButton.disabled = false;
          }
        }),
      );

      confirmGroup.append(confirmButton, keepButton);
      side.append(cancelButton, confirmGroup);
    }
    article.append(content, side);
    target.append(article);
  }
}

async function loadHistory() {
  const data = await request('/booking/reservations');
  state.history = data?.items || [];
  renderHistory();
}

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

function formatLocalPhone(raw, code = '+90') {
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

function composePhoneValue(code, localRaw) {
  const cleanCode = String(code || '').trim();
  const formattedLocal = formatLocalPhone(localRaw, cleanCode);
  if (!formattedLocal) return '';
  return cleanCode ? `${cleanCode} ${formattedLocal}` : formattedLocal;
}

function bindRegisterPhoneFormatting() {
  const codeSelect = byId('register-phone-code');
  const phoneInput = byId('register-phone');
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

async function authenticate(form, registration) {
  const body = Object.fromEntries(new FormData(form));
  for (const key of Object.keys(body)) if (key !== 'password') body[key] = body[key].trim();
  if (registration) {
    body.phone = composePhoneValue(body.phoneCode, body.phone);
    delete body.phoneCode;
    if (body.phone.length < 5 || body.phone.length > 20) {
      failFormField(byId('register-phone'), 'Telefon numarası alan koduyla birlikte 5 ile 20 karakter arasında olmalıdır.');
      return;
    }
  }
  const data = await request(registration ? '/customer-auth/register' : '/customer-auth/login', {
    method: 'POST',
    body,
    authenticated: false,
  });
  form.reset();
  resetPasswordToggles(form);
  clearFormInvalid(form);
  // Müşteri tokenı bu sayfanın belleğinde tutulur.
  state.token = data.token;
  state.user = data.user;

  const shouldStartHold = state.pendingHoldAfterAuth;
  state.pendingHoldAfterAuth = false;
  renderAccount();
  closeAccountDialog({ restoreFocus: false });
  notify('Giriş yapıldı. Seçiminizle devam edebilirsiniz.', 'success');
  await Promise.all([refreshHold(), loadHistory()]);
  if (shouldStartHold && state.selectedRoom && state.search && !state.hold) {
    startHold();
  }
}

function readSearchFormValues() {
  const formData = new FormData(byId('search-form'));
  return {
    checkIn: String(formData.get('checkIn') || ''),
    checkOut: String(formData.get('checkOut') || ''),
    adults: Number(formData.get('adults')),
    children: Number(formData.get('children')),
  };
}

function setSearchStale(stale) {
  state.searchDirty = stale;
  byId('search-stale-hint').hidden = !stale;
}

function syncSearchStaleState() {
  if (!state.search) {
    setSearchStale(false);
    return;
  }
  const current = readSearchFormValues();
  const changed =
    current.checkIn !== state.search.checkIn ||
    current.checkOut !== state.search.checkOut ||
    current.adults !== state.search.adults ||
    current.children !== state.search.children;
  setSearchStale(changed);
}

function invalidateSearch() {
  state.searchVersion += 1;
  state.rooms = [];
  state.search = null;
  state.selectedRoom = null;
  setSearchStale(false);
  byId('rooms').replaceChildren();
  byId('services-section').hidden = true;
  byId('search-summary').textContent = 'Tarih ve kişi seçiminizle yeniden arama yapın.';
  renderSelection();
}

async function performSearch(search) {
  const searchVersion = ++state.searchVersion;
  byId('search-summary').textContent = 'Uygun oda seçenekleri aranıyor…';
  const data = await request(`/booking/room-types?${new URLSearchParams(search)}`, { authenticated: false });
  if (searchVersion !== state.searchVersion) return;
  state.search = search;
  state.rooms = data?.items || [];
  state.selectedRoom = null;
  byId('services-section').hidden = true;
  syncSearchStaleState();
  const hasAvailable = state.rooms.some((r) => r.available !== false);
  const nights = nightCount(search);
  const guestLabel = search.children > 0
    ? `${search.adults} yetişkin, ${search.children} çocuk`
    : `${search.adults} yetişkin`;
  const rangeLabel = `${formatDate(search.checkIn)} – ${formatDate(search.checkOut)} (${nights} gece, ${guestLabel})`;
  byId('search-summary').textContent = hasAvailable
    ? `${rangeLabel} için oda seçeneklerimiz aşağıda listelenmiştir.`
    : `${rangeLabel} tarihlerinde rezervasyon için uygun oda kalmamıştır.`;
  renderRooms();
  renderSelection();
  if (!state.services.length) await loadServices();
}

function submitSearch(triggerButton = byId('search-button')) {
  const form = byId('search-form');
  if (!validateBookingForm(form)) return;
  const search = readSearchFormValues();
  if (search.checkOut <= search.checkIn) {
    failFormField(byId('check-out'), 'Çıkış tarihi giriş tarihinden sonra olmalıdır.');
    return;
  }
  clearNotice();
  const refreshedFromHint = triggerButton === byId('refresh-search-button');
  action('search', triggerButton, async () => {
    await performSearch(search);
    if (refreshedFromHint) byId('search-summary').focus({ preventScroll: true });
  });
}

byId('search-form').addEventListener('input', syncSearchStaleState);
bindFormInvalidReset(byId('search-form'));
byId('search-form').addEventListener('submit', (event) => {
  event.preventDefault();
  submitSearch(byId('search-button'));
});
byId('refresh-search-button').addEventListener('click', () => submitSearch(byId('refresh-search-button')));

function startHold() {
  if (!state.selectedRoom || !state.search || state.hold) return;
  if (state.searchDirty) {
    notify('Tarih veya kişi sayısını değiştirdiniz. Devam etmeden önce güncel müsaitlik için yeniden arama yapın.', 'warning');
    scrollToSearch();
    return;
  }
  if (!state.user) {
    openAccountDialog({ register: false, trigger: byId('hold-button'), continueHold: true });
    return;
  }
  for (const input of byId('services').querySelectorAll('input')) {
    if (!input.checkValidity()) {
      failFormField(input, `${getFieldLabel(input)} için 0 ile 100 arasında bir tam sayı girin.`);
      return;
    }
  }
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
}

byId('hold-button').addEventListener('click', startHold);

// ============================================================================
// Talep gönderme ve seçimi bırakma
// ============================================================================
byId('submit-request-button').addEventListener('click', () => {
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
  const form = byId(id);
  bindFormInvalidReset(form);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const currentForm = event.currentTarget;
    if (validateBookingForm(currentForm)) {
      action('auth', currentForm.querySelector('button[type="submit"]'), () => authenticate(currentForm, registration));
    }
  });
}
byId('open-account-button').addEventListener('click', (e) => {
  openAccountDialog({ register: false, trigger: e.currentTarget, continueHold: false });
});
byId('summary-login-link').addEventListener('click', (e) => {
  openAccountDialog({ register: false, trigger: e.currentTarget, continueHold: false });
});
byId('close-account-dialog').addEventListener('click', () => {
  state.pendingHoldAfterAuth = false;
  closeAccountDialog({ restoreFocus: true });
});
byId('account-dialog').addEventListener('cancel', (event) => {
  event.preventDefault();
  state.pendingHoldAfterAuth = false;
  closeAccountDialog({ restoreFocus: true });
});
byId('account-dialog').addEventListener('click', (event) => {
  const modal = byId('account-dialog');
  if (event.target !== modal || event.detail === 0) return;
  const rect = modal.getBoundingClientRect();
  const inside =
    event.clientX >= rect.left &&
    event.clientX <= rect.right &&
    event.clientY >= rect.top &&
    event.clientY <= rect.bottom;
  if (!inside) {
    state.pendingHoldAfterAuth = false;
    closeAccountDialog({ restoreFocus: true });
  }
});
byId('show-login').addEventListener('click', () => setAuthMode(false));
byId('show-register').addEventListener('click', () => setAuthMode(true));
bindRegisterPhoneFormatting();
for (const button of document.querySelectorAll('[data-password-toggle]')) {
  button.addEventListener('click', () => {
    const input = byId(button.dataset.passwordToggle);
    const nextVisible = input?.type === 'password';
    setPasswordToggleState(button, input, nextVisible);
  });
}
for (const button of byId('history-filters').querySelectorAll('[data-history-filter]')) {
  button.addEventListener('click', () => {
    state.historyFilter = button.dataset.historyFilter || 'all';
    renderHistory();
  });
}
byId('logout-button').addEventListener('click', () => {
  releaseHoldOnLeave();
  clearSession();
  notify('Çıkış yaptınız.');
});
byId('refresh-history').addEventListener('click', () => action('history', byId('refresh-history'), loadHistory));
byId('reset-services-button').addEventListener('click', () => {
  state.quantities.clear();
  if (byId('feedback').classList.contains('error')) clearNotice();
  renderServices();
  renderSelection();
  byId('services-heading').focus({ preventScroll: true });
});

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

function syncCheckOutMin() {
  const nextDate = new Date(`${byId('check-in').value}T12:00:00`);
  if (Number.isNaN(nextDate.getTime())) return;
  nextDate.setDate(nextDate.getDate() + 1);
  byId('check-out').min = localDate(nextDate);
  if (!byId('check-out').value || byId('check-out').value <= byId('check-in').value) {
    byId('check-out').value = localDate(nextDate);
  }
  clearFieldInvalid(byId('check-out'));
  syncSearchStaleState();
}

byId('check-in').addEventListener('change', syncCheckOutMin);
byId('check-in').addEventListener('input', syncCheckOutMin);

renderAccount();
renderSelection();
setInterval(sendHeartbeat, 20000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && state.hold) sendHeartbeat();
});
window.addEventListener('pagehide', (event) => {
  if (event.persisted) return;
  releaseHoldOnLeave();
  clearSession();
});

// İlk açılışta ek hizmet kataloğunu ve varsayılan tarihlerle oda seçeneklerini yükle
Promise.all([
  loadServices().catch(reportError),
  performSearch({ checkIn: defaultCheckIn, checkOut: defaultCheckOut, adults: 1, children: 0 }).catch(reportError),
]);
