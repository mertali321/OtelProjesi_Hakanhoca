/* RFID & Oda Takip — Yönetim Paneli Modülü */

const NORMAL_POLL_MS = 5000;
const ENROLLMENT_POLL_MS = 2000;
const UID_PATTERN = /^[0-9A-F]{2}(:[0-9A-F]{2}){3,6}$/;

const dateFmt = new Intl.DateTimeFormat('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' });
const dateTimeFmt = new Intl.DateTimeFormat('tr-TR', {
  day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit',
});

const ROOM_STATUS_META = {
  Bos: ['Boş', 'success'],
  Dolu: ['Dolu', 'info'],
  Temizlikte: ['Temizlikte', 'warning'],
  Tadilatta: ['Tadilatta', 'warning'],
  Arizali: ['Arızalı', 'error'],
};

const PRESENCE_META = {
  Odada: ['Odada', 'success'],
  Disarida: ['Dışarıda', 'warning'],
  HenuzGirmedi: ['Henüz Girmedi', 'info'],
  KonaklamaYok: ['Konaklama Yok', 'neutral'],
};

const LOG_RESULT_META = {
  ALLOW: ['ALLOW', 'success'],
  DENY: ['DENY', 'error'],
  ENROLL_CAPTURED: ['YAKALANDI', 'warning'],
};

const LOG_ACTION_LABELS = {
  OdayaGiris: 'Odaya Giriş',
  OdadanCikis: 'Odadan Çıkış',
  OtomatikCheckOut: 'Otomatik Check-Out',
  MasterErisim: 'Master Erişim',
  KayitModuYakalama: 'Kayıt Modu Yakalama',
  Reddedildi: 'Reddedildi',
};

const state = {
  active: false,
  ctx: null,
  pollTimer: null,
  pollIntervalMs: 0,
  loading: false,
  lastCapturedUid: '',
  lastCapturedAt: '',
  enrollmentActive: false,
  roomFilter: '',
  cardFilter: '',
  rooms: [],
  cards: [],
  recentLogs: [],
  initialized: false,
};

const $ = (id) => document.getElementById(id);

function getEls() {
  return {
    tabPanel: $('tab-rfid'),
    pollBadge: $('rfid-poll-badge'),
    btnCreate: $('btn-rfid-create'),
    btnRefresh: $('btn-refresh-rfid'),
    btnSaveCaptured: $('btn-rfid-save-captured'),
    kpiInside: $('rfid-kpi-inside'),
    kpiOutside: $('rfid-kpi-outside'),
    kpiPending: $('rfid-kpi-pending'),
    kpiCards: $('rfid-kpi-cards'),
    kpiMasters: $('rfid-kpi-masters'),
    roomsCount: $('rfid-rooms-count'),
    roomsFilterClear: $('rfid-rooms-filter-clear'),
    roomsBody: $('rfid-rooms-body'),
    enrollmentBanner: $('rfid-enrollment-banner'),
    enrollmentStatus: $('rfid-enrollment-status'),
    enrollmentHint: $('rfid-enrollment-hint'),
    btnToggleEnrollment: $('btn-toggle-enrollment'),
    capturedBar: $('rfid-captured-bar'),
    capturedUid: $('rfid-captured-uid'),
    capturedTime: $('rfid-captured-time'),
    cardsCount: $('rfid-cards-count'),
    cardsFilterClear: $('rfid-cards-filter-clear'),
    cardsBody: $('rfid-cards-body'),
    logsCount: $('rfid-logs-count'),
    logsBody: $('rfid-logs-body'),
  };
}

function el(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== '') node.textContent = text;
  return node;
}

function cell(content, className = '') {
  const td = el('td', className);
  if (content instanceof Node) td.append(content);
  else if (Array.isArray(content)) td.append(...content);
  else td.textContent = content ?? '—';
  return td;
}

function row(...cells) {
  const tr = document.createElement('tr');
  tr.append(...cells);
  return tr;
}

function badge(label, tone = 'neutral') {
  return el('span', `badge badge-${tone}`, label);
}

function actionBtn(label, variant, onClick, { disabled = false, title = '', ariaLabel = '' } = {}) {
  const btn = el('button', `btn btn-${variant} btn-sm`, label);
  btn.type = 'button';
  btn.disabled = disabled;
  if (title) btn.title = title;
  if (ariaLabel) btn.setAttribute('aria-label', ariaLabel);
  btn.addEventListener('click', () => onClick(btn));
  return btn;
}

function actionsCell(buttons) {
  const wrap = el('div', 'row-actions');
  if (buttons.length) wrap.append(...buttons);
  else wrap.textContent = '—';
  return cell(wrap, 'actions-cell');
}

function normalizeUid(value) {
  return String(value || '').trim().toUpperCase();
}

function formatDate(value) {
  if (!value) return '—';
  const str = String(value);
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(str);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(str);
  return Number.isNaN(d.getTime()) ? str : dateFmt.format(d);
}

function formatDateTime(value) {
  if (!value) return '—';
  const raw = String(value);
  // MySQL DATETIME ("YYYY-MM-DD HH:MM:SS") yerel saat olarak yorumlanır.
  const isoCandidate = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(raw) ? raw.replace(' ', 'T') : raw;
  const d = new Date(isoCandidate);
  return Number.isNaN(d.getTime()) ? raw : dateTimeFmt.format(d);
}

function setTableState(tbody, colSpan, message) {
  if (!tbody) return;
  tbody.textContent = '';
  const td = cell(message, 'table-state');
  td.colSpan = colSpan;
  tbody.append(row(td));
}

function stopPolling() {
  if (state.pollTimer !== null) {
    window.clearInterval(state.pollTimer);
    state.pollTimer = null;
  }
  state.pollIntervalMs = 0;
  const els = getEls();
  if (els.pollBadge) {
    els.pollBadge.className = 'badge badge-neutral';
    els.pollBadge.textContent = 'Canlı izleme kapalı';
  }
}

function ensurePolling(intervalMs) {
  if (!state.active) return;
  const els = getEls();
  if (els.pollBadge) {
    const isFast = intervalMs <= ENROLLMENT_POLL_MS;
    els.pollBadge.className = `badge ${isFast ? 'badge-warning' : 'badge-success'}`;
    els.pollBadge.textContent = isFast
      ? 'Kayıt modu: 2 sn yenileme'
      : 'Canlı izleme: 5 sn yenileme';
  }

  if (state.pollTimer !== null && state.pollIntervalMs === intervalMs) return;
  if (state.pollTimer !== null) window.clearInterval(state.pollTimer);
  state.pollIntervalMs = intervalMs;
  state.pollTimer = window.setInterval(() => {
    if (state.active) loadOverview({ silent: true });
  }, intervalMs);
}

function describeScanResponse(res) {
  if (!res) return { message: 'Kart okutma tamamlandı.', tone: 'info' };
  const code = res.code || '';
  if (code === 'ROOM_ENTER') {
    return { message: res.message || `Odaya giriş onaylandı (${res.uid}).`, tone: 'success' };
  }
  if (code === 'ROOM_EXIT') {
    return { message: res.message || `Odadan çıkış kaydedildi (${res.uid}).`, tone: 'info' };
  }
  if (code === 'AUTO_CHECKOUT') {
    return { message: res.message || `Çıkış günü geçtiği için otomatik check-out yapıldı (${res.uid}).`, tone: 'success' };
  }
  if (code === 'ROOM_EXIT_CHECKOUT_BLOCKED') {
    const warning = res.autoCheckoutWarning ? ` (${res.autoCheckoutWarning})` : '';
    return { message: `Odadan çıkış kaydedildi ancak otomatik check-out engellendi${warning}.`, tone: 'warning' };
  }
  if (code === 'MASTER_ACCESS') {
    return { message: res.message || `Master kart erişimi onaylandı (${res.uid}).`, tone: 'success' };
  }
  if (code === 'ENROLL_CAPTURED') {
    return { message: res.message || `Yeni kart tanımlama modunda yakalandı: ${res.uid}`, tone: 'warning' };
  }
  return {
    message: res.message || `Kart reddedildi (${res.uid || code}).`,
    tone: 'error',
  };
}

async function runButtonAction(btn, fn) {
  if (!btn || btn.disabled) return;
  btn.disabled = true;
  btn.setAttribute('aria-busy', 'true');
  try {
    await fn();
  } catch (error) {
    state.ctx?.handleError?.(error);
  } finally {
    btn.removeAttribute('aria-busy');
    btn.disabled = false;
  }
}

async function simulateScan({ uid, targetRoomId, btn }) {
  await runButtonAction(btn, async () => {
    const payload = { uid: normalizeUid(uid) };
    if (targetRoomId !== undefined && targetRoomId !== null && targetRoomId !== '') {
      payload.targetRoomId = Number(targetRoomId);
    }
    const res = await state.ctx.apiRequest('/rfid/scan', { method: 'POST', body: payload });
    const { message, tone } = describeScanResponse(res);
    state.ctx?.showStatus?.(message, tone);
    await loadOverview({ silent: true });
  });
}

function syncKpiFilterState() {
  const els = getEls();
  if (!els.tabPanel) return;
  for (const btn of els.tabPanel.querySelectorAll('[data-rfid-room-filter]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.rfidRoomFilter === state.roomFilter));
  }
  for (const btn of els.tabPanel.querySelectorAll('[data-rfid-card-filter]')) {
    const target = btn.dataset.rfidCardFilter;
    const active = target === 'all' ? state.cardFilter === '' && state.cards.length > 0 && state.roomFilter === '' : target === state.cardFilter;
    btn.setAttribute('aria-pressed', String(active));
  }
  if (els.roomsFilterClear) els.roomsFilterClear.hidden = !state.roomFilter;
  if (els.cardsFilterClear) els.cardsFilterClear.hidden = !state.cardFilter;
}

function renderKpis(rooms, cards) {
  const els = getEls();
  let inside = 0;
  let outside = 0;
  let pending = 0;

  for (const r of rooms) {
    const ps = r.presenceState || 'KonaklamaYok';
    if (ps === 'Odada') inside += 1;
    else if (ps === 'Disarida') outside += 1;
    else if (ps === 'HenuzGirmedi') pending += 1;
  }

  const masterCount = cards.filter((c) => (c.cardType ?? c.kart_tipi) === 'Master').length;

  if (els.kpiInside) els.kpiInside.textContent = String(inside);
  if (els.kpiOutside) els.kpiOutside.textContent = String(outside);
  if (els.kpiPending) els.kpiPending.textContent = String(pending);
  if (els.kpiCards) els.kpiCards.textContent = String(cards.length);
  if (els.kpiMasters) els.kpiMasters.textContent = String(masterCount);
  syncKpiFilterState();
}

function renderRooms(rooms, cards) {
  const els = getEls();
  const visibleRooms = state.roomFilter
    ? rooms.filter((r) => (r.presenceState || 'KonaklamaYok') === state.roomFilter)
    : rooms;

  if (els.roomsCount) {
    els.roomsCount.textContent = state.roomFilter
      ? `${visibleRooms.length} / ${rooms.length}`
      : String(rooms.length);
  }
  syncKpiFilterState();

  if (!visibleRooms.length) {
    const emptyMsg = state.roomFilter
      ? 'Seçilen varlık durumunda oda bulunmuyor.'
      : 'Kayıtlı oda bulunamadı.';
    return setTableState(els.roomsBody, 7, emptyMsg);
  }

  els.roomsBody.textContent = '';
  for (const room of visibleRooms) {
    const roomId = room.roomId ?? room.oda_id ?? room.id;
    const roomNumber = room.roomNumber ?? room.oda_numarasi ?? String(roomId);
    const roomStatus = room.roomStatus ?? room.oda_durumu ?? '';
    const [roomStatusLabel, roomStatusTone] = ROOM_STATUS_META[roomStatus] || [roomStatus || '—', 'neutral'];

    const activeStay = room.stay || room.activeStay || null;
    const guestName = activeStay?.guestName ?? activeStay?.misafir_adi ?? room.guestName ?? room.misafir_adi ?? '';
    const checkOut = activeStay?.checkOutDate ?? activeStay?.checkOut ?? activeStay?.cikis_tarihi ?? room.checkOut ?? room.cikis_tarihi ?? '';
    const resCode = activeStay?.reservationCode ?? activeStay?.rezervasyon_kodu ?? room.reservationCode ?? room.rezervasyon_kodu ?? '';

    const guestCellContent = guestName
      ? (() => {
        const wrap = el('div', 'rfid-guest-meta');
        wrap.append(el('strong', '', guestName));
        const parts = [];
        if (checkOut) parts.push(`Çıkış: ${formatDate(checkOut)}`);
        if (resCode) parts.push(resCode);
        if (parts.length) wrap.append(el('span', 'rfid-guest-sub num', parts.join(' · ')));
        return wrap;
      })()
      : el('span', 'muted', '—');

    const presenceKey = room.presenceState || 'KonaklamaYok';
    const [presenceLabel, presenceTone] = PRESENCE_META[presenceKey] || [presenceKey, 'neutral'];

    const assignedCards = Array.isArray(room.assignedCards)
      ? room.assignedCards
      : cards.filter((c) => Number(c.roomId ?? c.oda_id) === Number(roomId));

    let uidContent;
    if (assignedCards.length) {
      const list = el('div', 'rfid-uid-list');
      for (const c of assignedCards) {
        const cUid = c.uid ?? c.kart_uid ?? '';
        const cActive = Boolean(c.isActive ?? c.aktif_mi ?? true);
        const chip = el('span', 'rfid-uid-chip', cActive ? cUid : `${cUid} (pasif)`);
        list.append(chip);
      }
      uidContent = list;
    } else {
      uidContent = el('span', 'muted', 'Kart atanmadı');
    }

    const activeCard = assignedCards.find((c) => Boolean(c.isActive ?? c.aktif_mi ?? true)) || assignedCards[0];
    const testUid = activeCard ? (activeCard.uid ?? activeCard.kart_uid) : '';

    const lastScanAt = room.lastScanAt ?? room.son_okutma_zamani ?? null;
    const scanBtn = actionBtn(
      'Test Okut',
      'secondary',
      (btn) => simulateScan({ uid: testUid, targetRoomId: roomId, btn }),
      {
        disabled: !testUid,
        title: testUid ? `${testUid} kartını Oda ${roomNumber} için test okut` : 'Bu odaya atanmış kart yok',
        ariaLabel: `Oda ${roomNumber} için test kart okut`,
      },
    );

    els.roomsBody.append(row(
      cell(el('strong', 'num', String(roomNumber))),
      cell(badge(roomStatusLabel, roomStatusTone)),
      cell(guestCellContent),
      cell(badge(presenceLabel, presenceTone)),
      cell(uidContent),
      cell(formatDateTime(lastScanAt), 'num nowrap'),
      actionsCell([scanBtn]),
    ));
  }
}

function renderEnrollment(enrollment) {
  const els = getEls();
  const isActive = Boolean(enrollment?.active);
  const capturedUid = normalizeUid(enrollment?.capturedUid);
  const capturedAt = enrollment?.capturedAt || '';
  state.enrollmentActive = isActive;

  if (els.enrollmentStatus) {
    els.enrollmentStatus.className = `badge ${isActive ? 'badge-warning' : 'badge-neutral'}`;
    els.enrollmentStatus.textContent = isActive ? 'Tanımlama: Açık' : 'Tanımlama: Kapalı';
  }
  if (els.btnToggleEnrollment) {
    els.btnToggleEnrollment.textContent = isActive
      ? 'Tanımlama Modunu Durdur'
      : 'Kart Tanımlama Modunu Başlat';
    els.btnToggleEnrollment.className = isActive ? 'btn btn-danger' : 'btn btn-secondary';
  }
  if (els.enrollmentBanner) {
    els.enrollmentBanner.hidden = !isActive && !capturedUid;
    els.enrollmentBanner.classList.toggle('is-active', isActive);
  }
  if (els.enrollmentHint) {
    if (isActive) {
      const expiresText = enrollment?.expiresAt ? ` (Bitiş: ${formatDateTime(enrollment.expiresAt)})` : '';
      els.enrollmentHint.textContent = `Yeni bir kayıtsız kartı STM32 okuyucusuna okutun. Her 2 saniyede bir kontrol ediliyor${expiresText}.`;
    } else if (capturedUid) {
      els.enrollmentHint.textContent = 'Yakalanan kart UID bilgisini "Kartı Kaydet" ile sisteme ekleyebilirsiniz.';
    } else {
      els.enrollmentHint.textContent = '';
    }
  }

  if (capturedUid && els.capturedBar && els.capturedUid) {
    els.capturedBar.hidden = false;
    els.capturedUid.textContent = capturedUid;
    if (els.capturedTime) {
      els.capturedTime.textContent = capturedAt ? `(${formatDateTime(capturedAt)})` : '';
    }

    const isNewCapture = capturedUid !== state.lastCapturedUid || capturedAt !== state.lastCapturedAt;
    if (isNewCapture) {
      state.lastCapturedUid = capturedUid;
      state.lastCapturedAt = capturedAt;
      state.ctx?.showStatus?.(`Yeni kart yakalandı: ${capturedUid}`, 'warning');
    }
  } else if (els.capturedBar) {
    els.capturedBar.hidden = true;
    state.lastCapturedUid = '';
    state.lastCapturedAt = '';
  }

  ensurePolling(isActive ? ENROLLMENT_POLL_MS : NORMAL_POLL_MS);
}

function buildRoomSelectOptions(includeMasterEmpty = true) {
  const options = includeMasterEmpty ? [{ value: '', label: 'Oda seçin...' }] : [];
  for (const r of state.rooms) {
    const rId = r.roomId ?? r.oda_id ?? r.id;
    const rNo = r.roomNumber ?? r.oda_numarasi ?? String(rId);
    const rStatus = r.roomStatus ?? r.oda_durumu ?? '';
    const statusLabel = ROOM_STATUS_META[rStatus]?.[0] || rStatus;
    options.push({
      value: String(rId),
      label: statusLabel ? `Oda ${rNo} (${statusLabel})` : `Oda ${rNo}`,
    });
  }
  return options;
}

function bindCardTypeRoomSync(typeId, roomId) {
  const typeEl = $(typeId);
  const roomEl = $(roomId);
  const syncDialogRoom = () => {
    if (!typeEl || !roomEl) return;
    const isMaster = typeEl.value === 'Master';
    roomEl.disabled = isMaster;
    if (isMaster) {
      roomEl.value = '';
      roomEl.removeAttribute('aria-invalid');
    }
  };
  syncDialogRoom();
  typeEl?.addEventListener('change', syncDialogRoom);
}

function openCreateCardDialog(triggerBtn, prefillUid = '') {
  const openDialog = state.ctx?.openDialog;
  if (!openDialog) return;

  openDialog({
    title: 'Yeni RFID Kartı Ekle',
    submitLabel: 'Kartı Kaydet',
    trigger: triggerBtn,
    fields: [
      {
        id: 'new-rfid-uid',
        name: 'uid',
        label: 'Kart UID',
        type: 'text',
        required: true,
        maxlength: 50,
        value: normalizeUid(prefillUid),
        placeholder: 'Örn. AC:9F:1A:06',
      },
      {
        id: 'new-rfid-type',
        name: 'cardType',
        label: 'Kart Tipi',
        type: 'select',
        value: 'OdaKarti',
        options: [
          { value: 'OdaKarti', label: 'Oda Kartı' },
          { value: 'Master', label: 'Master Kart' },
        ],
      },
      {
        id: 'new-rfid-room',
        name: 'roomId',
        label: 'Bağlı Oda',
        type: 'select',
        value: '',
        options: buildRoomSelectOptions(true),
      },
      {
        id: 'new-rfid-label',
        name: 'label',
        label: 'Etiket (isteğe bağlı)',
        type: 'text',
        maxlength: 100,
        placeholder: 'Örn. Oda 201 Yedek Kartı',
      },
      {
        id: 'new-rfid-active',
        name: 'isActive',
        label: 'Kart aktif olsun',
        type: 'checkbox',
        checked: true,
      },
    ],
    onSubmit: async (fd) => {
      const uidInput = $('new-rfid-uid');
      const roomSelect = $('new-rfid-room');
      const uid = normalizeUid(fd.get('uid'));
      const cardType = String(fd.get('cardType') || 'OdaKarti');
      const roomRaw = String(fd.get('roomId') || '').trim();
      const label = String(fd.get('label') || '').trim();
      const isActive = $('new-rfid-active')?.checked ?? false;

      if (!UID_PATTERN.test(uid)) {
        uidInput?.setAttribute('aria-invalid', 'true');
        uidInput?.focus();
        throw new Error('Geçerli bir UID girin (örn. AC:9F:1A:06).');
      }
      if (cardType === 'OdaKarti' && !roomRaw) {
        roomSelect?.setAttribute('aria-invalid', 'true');
        roomSelect?.focus();
        throw new Error('Oda Kartı için bağlı oda seçilmelidir.');
      }

      await state.ctx.apiRequest('/rfid/cards', {
        method: 'POST',
        body: {
          uid,
          cardType,
          roomId: cardType === 'Master' ? null : Number(roomRaw),
          label: label || undefined,
          isActive,
        },
      });
      state.lastCapturedUid = '';
      state.lastCapturedAt = '';
      state.ctx?.showStatus?.(`Yeni kart tanımlandı: ${uid}`, 'success');
      await loadOverview({ silent: true });
    },
  });

  const uidEl = $('new-rfid-uid');
  if (uidEl) uidEl.classList.add('rfid-uid');
  bindCardTypeRoomSync('new-rfid-type', 'new-rfid-room');
}

function openEditCardDialog(card, triggerBtn) {
  const openDialog = state.ctx?.openDialog;
  if (!openDialog) return;

  const cardId = card.id ?? card.kart_id;
  const uid = card.uid ?? card.kart_uid ?? '';
  const currentType = card.cardType ?? card.kart_tipi ?? 'OdaKarti';
  const currentRoomId = card.roomId ?? card.oda_id ?? '';
  const currentLabel = card.label ?? card.etiket ?? '';
  const currentActive = Boolean(card.isActive ?? card.aktif_mi ?? true);

  openDialog({
    title: `Kart Düzenle — ${uid}`,
    submitLabel: 'Değişiklikleri Kaydet',
    trigger: triggerBtn,
    fields: [
      {
        id: 'edit-rfid-type',
        name: 'cardType',
        label: 'Kart Tipi',
        type: 'select',
        value: currentType,
        options: [
          { value: 'OdaKarti', label: 'Oda Kartı' },
          { value: 'Master', label: 'Master Kart' },
        ],
      },
      {
        id: 'edit-rfid-room',
        name: 'roomId',
        label: 'Bağlı Oda',
        type: 'select',
        value: currentRoomId ? String(currentRoomId) : '',
        options: buildRoomSelectOptions(true),
      },
      {
        id: 'edit-rfid-label',
        name: 'label',
        label: 'Etiket',
        type: 'text',
        value: currentLabel,
        maxlength: 100,
      },
      {
        id: 'edit-rfid-active',
        name: 'isActive',
        label: 'Kart aktif olsun',
        type: 'checkbox',
        checked: currentActive,
      },
    ],
    onSubmit: async (fd) => {
      const cardType = String(fd.get('cardType') || 'OdaKarti');
      const roomRaw = String(fd.get('roomId') || '').trim();
      const label = String(fd.get('label') || '').trim();
      const isActive = $('edit-rfid-active')?.checked ?? false;

      if (cardType === 'OdaKarti' && !roomRaw) {
        const roomSelect = $('edit-rfid-room');
        roomSelect?.setAttribute('aria-invalid', 'true');
        roomSelect?.focus();
        throw new Error('Oda Kartı için bağlı oda seçilmelidir.');
      }

      const body = {
        cardType,
        roomId: cardType === 'Master' ? null : Number(roomRaw),
        label: label || null,
        isActive,
      };
      await state.ctx.apiRequest(`/rfid/cards/${cardId}`, { method: 'PATCH', body });
      state.ctx?.showStatus?.(`Kart güncellendi: ${uid}`, 'success');
      await loadOverview({ silent: true });
    },
  });

  bindCardTypeRoomSync('edit-rfid-type', 'edit-rfid-room');
}

function confirmDeleteCard(cardId, uid, triggerBtn) {
  const openDialog = state.ctx?.openDialog;
  if (!openDialog) return;
  openDialog({
    title: 'RFID Kartı Silme Onayı',
    submitLabel: 'Sil',
    submitVariant: 'danger',
    notice: `${uid} kartını kalıcı olarak silmek istediğinize emin misiniz?`,
    noticeTone: 'error',
    fields: [],
    trigger: triggerBtn,
    onSubmit: async () => {
      await state.ctx.apiRequest(`/rfid/cards/${cardId}`, { method: 'DELETE' });
      state.ctx?.showStatus?.(`Kart silindi: ${uid}`, 'success');
      await loadOverview({ silent: true });
    },
  });
}

function renderCards(cards) {
  const els = getEls();
  const visibleCards = state.cardFilter
    ? cards.filter((c) => (c.cardType ?? c.kart_tipi) === state.cardFilter)
    : cards;

  if (els.cardsCount) {
    els.cardsCount.textContent = state.cardFilter
      ? `${visibleCards.length} / ${cards.length}`
      : String(cards.length);
  }
  syncKpiFilterState();

  if (!visibleCards.length) {
    const emptyMsg = state.cardFilter
      ? 'Seçilen kart tipinde kayıt bulunmuyor.'
      : 'Henüz tanımlı RFID kartı yok.';
    return setTableState(els.cardsBody, 6, emptyMsg);
  }

  const canDelete = Boolean(state.ctx?.isManager?.());
  els.cardsBody.textContent = '';

  for (const card of visibleCards) {
    const cardId = card.id ?? card.kart_id;
    const uid = card.uid ?? card.kart_uid ?? '';
    const cardType = card.cardType ?? card.kart_tipi ?? 'OdaKarti';
    const roomNumber = card.roomNumber ?? card.oda_numarasi ?? null;
    const roomId = card.roomId ?? card.oda_id ?? null;
    const label = card.label ?? card.etiket ?? '';
    const isActive = Boolean(card.isActive ?? card.aktif_mi ?? true);

    const typeBadge = cardType === 'Master'
      ? badge('Master', 'info')
      : badge('Oda Kartı', 'neutral');

    const statusBadge = isActive
      ? badge('Aktif', 'success')
      : badge('Pasif', 'error');

    const buttons = [
      actionBtn('Düzenle', 'secondary', (btn) => openEditCardDialog(card, btn), {
        ariaLabel: `${uid} kartını düzenle`,
      }),
      actionBtn(
        isActive ? 'Pasifleştir' : 'Aktifleştir',
        'secondary',
        (btn) => runButtonAction(btn, async () => {
          await state.ctx.apiRequest(`/rfid/cards/${cardId}`, {
            method: 'PATCH',
            body: { isActive: !isActive },
          });
          state.ctx?.showStatus?.(`${uid} kartı ${isActive ? 'pasifleştirildi' : 'aktifleştirildi'}.`, 'success');
          await loadOverview({ silent: true });
        }),
        { ariaLabel: `${uid} kartını ${isActive ? 'pasifleştir' : 'aktifleştir'}` },
      ),
      actionBtn(
        'Test Okut',
        'secondary',
        (btn) => simulateScan({ uid, targetRoomId: roomId, btn }),
        { ariaLabel: `${uid} kartını test okut` },
      ),
    ];

    if (canDelete) {
      buttons.push(
        actionBtn('Sil', 'danger', (btn) => confirmDeleteCard(cardId, uid, btn), {
          ariaLabel: `${uid} kartını sil`,
        }),
      );
    }

    els.cardsBody.append(row(
      cell(el('span', 'rfid-uid nowrap', uid)),
      cell(typeBadge),
      cell(cardType === 'Master' ? 'Tüm Odalar' : (roomNumber ? `Oda ${roomNumber}` : '—'), 'num nowrap'),
      cell(label || '—'),
      cell(statusBadge),
      actionsCell(buttons),
    ));
  }
}

function renderLogs(logs) {
  const els = getEls();
  if (els.logsCount) els.logsCount.textContent = String(logs.length);
  if (!logs.length) {
    return setTableState(els.logsBody, 6, 'Henüz RFID erişim kaydı bulunmuyor.');
  }

  els.logsBody.textContent = '';
  for (const log of logs) {
    const scanTime = log.scannedAt ?? log.okutma_zamani ?? log.createdAt ?? null;
    const uid = log.uid ?? log.kart_uid ?? '—';
    const roomNumber = log.roomNumber ?? log.oda_numarasi ?? null;
    const actionKey = log.action ?? log.aksiyon ?? '';
    const actionLabel = LOG_ACTION_LABELS[actionKey] || actionKey || '—';
    const resultKey = log.result ?? log.sonuc ?? '';
    const [resultLabel, resultTone] = LOG_RESULT_META[resultKey] || [resultKey || '—', 'neutral'];
    const detail = log.detail ?? log.detay ?? '—';

    els.logsBody.append(row(
      cell(formatDateTime(scanTime), 'num nowrap'),
      cell(el('span', 'rfid-uid nowrap', uid)),
      cell(roomNumber ? `Oda ${roomNumber}` : '—', 'num nowrap'),
      cell(actionLabel),
      cell(badge(resultLabel, resultTone)),
      cell(detail, 'rfid-detail-cell'),
    ));
  }
}

async function loadOverview({ silent = false } = {}) {
  if (!state.ctx?.apiRequest || state.loading) return;
  state.loading = true;
  const els = getEls();

  if (!silent && !state.rooms.length) {
    setTableState(els.roomsBody, 7, 'Yükleniyor...');
    setTableState(els.cardsBody, 6, 'Yükleniyor...');
    setTableState(els.logsBody, 6, 'Yükleniyor...');
  }

  try {
    const data = await state.ctx.apiRequest('/rfid/overview');
    if (!state.active) return;

    const rooms = Array.isArray(data?.rooms) ? data.rooms : [];
    const cards = Array.isArray(data?.cards) ? data.cards : [];
    const recentLogs = Array.isArray(data?.recentLogs) ? data.recentLogs : [];
    const enrollment = data?.enrollment || { active: false };

    state.rooms = rooms;
    state.cards = cards;
    state.recentLogs = recentLogs;

    renderKpis(rooms, cards);
    renderRooms(rooms, cards);
    renderEnrollment(enrollment);
    renderCards(cards);
    renderLogs(recentLogs);
  } catch (error) {
    if (error?.stale) return;
    if (!silent) {
      state.ctx?.handleError?.(error);
      setTableState(els.roomsBody, 7, 'RFID verileri yüklenemedi.');
      setTableState(els.cardsBody, 6, 'Kart listesi yüklenemedi.');
      setTableState(els.logsBody, 6, 'Erişim logları yüklenemedi.');
    }
  } finally {
    state.loading = false;
  }
}

function bindEvents() {
  if (state.initialized) return;
  const els = getEls();
  if (!els.tabPanel) return;
  state.initialized = true;

  els.btnRefresh?.addEventListener('click', () => loadOverview({ silent: false }));
  els.btnCreate?.addEventListener('click', (e) => openCreateCardDialog(e.currentTarget, state.lastCapturedUid));
  els.btnSaveCaptured?.addEventListener('click', (e) => openCreateCardDialog(e.currentTarget, state.lastCapturedUid));

  els.roomsFilterClear?.addEventListener('click', () => {
    state.roomFilter = '';
    renderRooms(state.rooms, state.cards);
  });
  els.cardsFilterClear?.addEventListener('click', () => {
    state.cardFilter = '';
    renderCards(state.cards);
  });

  for (const btn of els.tabPanel.querySelectorAll('[data-rfid-room-filter]')) {
    btn.addEventListener('click', () => {
      const target = btn.dataset.rfidRoomFilter || '';
      state.roomFilter = state.roomFilter === target ? '' : target;
      renderRooms(state.rooms, state.cards);
    });
  }
  for (const btn of els.tabPanel.querySelectorAll('[data-rfid-card-filter]')) {
    btn.addEventListener('click', () => {
      const target = btn.dataset.rfidCardFilter || '';
      if (target === 'all') {
        state.roomFilter = '';
        state.cardFilter = '';
        renderRooms(state.rooms, state.cards);
        renderCards(state.cards);
        return;
      }
      state.cardFilter = state.cardFilter === target ? '' : target;
      renderCards(state.cards);
    });
  }

  els.btnToggleEnrollment?.addEventListener('click', async () => {
    const nextActive = !state.enrollmentActive;
    await runButtonAction(els.btnToggleEnrollment, async () => {
      await state.ctx.apiRequest('/rfid/enrollment-mode', {
        method: 'POST',
        body: { active: nextActive, durationMinutes: 5, clearCaptured: nextActive },
      });
      if (nextActive) {
        state.lastCapturedUid = '';
        state.lastCapturedAt = '';
      }
      state.ctx?.showStatus?.(
        nextActive
          ? 'Kart tanımlama modu başlatıldı. Yeni kartı STM32 okuyucusuna okutun.'
          : 'Kart tanımlama modu durduruldu.',
        nextActive ? 'warning' : 'info',
      );
      await loadOverview({ silent: true });
    });
  });
}

function clearPanel() {
  const els = getEls();
  state.rooms = [];
  state.cards = [];
  state.recentLogs = [];
  state.lastCapturedUid = '';
  state.lastCapturedAt = '';
  state.enrollmentActive = false;
  state.roomFilter = '';
  state.cardFilter = '';
  if (els.enrollmentBanner) els.enrollmentBanner.hidden = true;
  if (els.capturedBar) els.capturedBar.hidden = true;
  syncKpiFilterState();
}

export function activate(ctx) {
  state.ctx = ctx;
  state.active = true;
  bindEvents();
  loadOverview({ silent: false });
  ensurePolling(state.enrollmentActive ? ENROLLMENT_POLL_MS : NORMAL_POLL_MS);
}

export function deactivate({ clear = false } = {}) {
  state.active = false;
  stopPolling();
  if (clear) clearPanel();
}

window.OtelRfidPanel = { activate, deactivate };
