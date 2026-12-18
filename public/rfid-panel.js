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
  highlightTimer: null,
  lastCapturedUid: '',
  lastCapturedAt: '',
  enrollmentActive: false,
  rooms: [],
  cards: [],
  recentLogs: [],
  initialized: false,
};

const $ = (id) => document.getElementById(id);

function getEls() {
  return {
    pollBadge: $('rfid-poll-badge'),
    btnRefresh: $('btn-refresh-rfid'),
    kpiInside: $('rfid-kpi-inside'),
    kpiOutside: $('rfid-kpi-outside'),
    kpiPending: $('rfid-kpi-pending'),
    kpiCards: $('rfid-kpi-cards'),
    kpiMasters: $('rfid-kpi-masters'),
    roomsCount: $('rfid-rooms-count'),
    roomsBody: $('rfid-rooms-body'),
    enrollmentBanner: $('rfid-enrollment-banner'),
    enrollmentStatus: $('rfid-enrollment-status'),
    enrollmentHint: $('rfid-enrollment-hint'),
    btnToggleEnrollment: $('btn-toggle-enrollment'),
    capturedBar: $('rfid-captured-bar'),
    capturedUid: $('rfid-captured-uid'),
    capturedTime: $('rfid-captured-time'),
    cardForm: $('rfid-card-form'),
    cardUidInput: $('rfid-card-uid'),
    cardUidError: $('rfid-card-uid-error'),
    cardTypeSelect: $('rfid-card-type'),
    cardRoomSelect: $('rfid-card-room'),
    cardRoomError: $('rfid-card-room-error'),
    cardLabelInput: $('rfid-card-label'),
    cardActiveInput: $('rfid-card-active'),
    cardSubmitBtn: $('rfid-card-submit'),
    cardsCount: $('rfid-cards-count'),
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

function clearFormErrors() {
  const els = getEls();
  if (els.cardUidError) els.cardUidError.textContent = '';
  if (els.cardRoomError) els.cardRoomError.textContent = '';
}

function syncRoomSelectDisabled() {
  const els = getEls();
  if (!els.cardTypeSelect || !els.cardRoomSelect) return;
  const isMaster = els.cardTypeSelect.value === 'Master';
  els.cardRoomSelect.disabled = isMaster;
  if (isMaster) {
    els.cardRoomSelect.value = '';
    if (els.cardRoomError) els.cardRoomError.textContent = '';
  }
}

function updateRoomOptions(rooms) {
  const els = getEls();
  const select = els.cardRoomSelect;
  if (!select) return;
  const previous = select.value;
  select.textContent = '';

  const emptyOpt = el('option', '', 'Oda seçin...');
  emptyOpt.value = '';
  select.append(emptyOpt);

  for (const room of rooms) {
    const roomId = room.roomId ?? room.oda_id ?? room.id;
    const roomNumber = room.roomNumber ?? room.oda_numarasi ?? String(roomId);
    const roomStatus = room.roomStatus ?? room.oda_durumu ?? '';
    const statusLabel = ROOM_STATUS_META[roomStatus]?.[0] || roomStatus;
    const opt = el('option', '', statusLabel ? `Oda ${roomNumber} (${statusLabel})` : `Oda ${roomNumber}`);
    opt.value = String(roomId);
    select.append(opt);
  }

  if (previous) select.value = previous;
  syncRoomSelectDisabled();
}

function triggerUidHighlight(inputEl) {
  if (!inputEl) return;
  inputEl.classList.remove('rfid-uid-highlight');
  // Yeniden tetiklemek için reflow zorla.
  void inputEl.offsetWidth;
  inputEl.classList.add('rfid-uid-highlight');
  window.clearTimeout(state.highlightTimer);
  state.highlightTimer = window.setTimeout(() => {
    inputEl.classList.remove('rfid-uid-highlight');
  }, 4000);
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
  try {
    await fn();
  } catch (error) {
    state.ctx?.handleError?.(error);
  } finally {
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
}

function renderRooms(rooms, cards) {
  const els = getEls();
  if (els.roomsCount) els.roomsCount.textContent = String(rooms.length);
  if (!rooms.length) {
    return setTableState(els.roomsBody, 7, 'Kayıtlı oda bulunamadı.');
  }

  els.roomsBody.textContent = '';
  for (const room of rooms) {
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
      'Kart Okut (Test)',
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
      cell(formatDateTime(lastScanAt), 'num'),
      cell(scanBtn),
    ));
  }
}

function renderEnrollment(enrollment) {
  const els = getEls();
  const isActive = Boolean(enrollment?.active);
  state.enrollmentActive = isActive;

  if (els.enrollmentBanner) {
    els.enrollmentBanner.classList.toggle('is-active', isActive);
  }
  if (els.enrollmentStatus) {
    els.enrollmentStatus.className = `badge ${isActive ? 'badge-warning' : 'badge-neutral'}`;
    els.enrollmentStatus.textContent = isActive ? 'Açık (Kart Bekleniyor)' : 'Kapalı';
  }
  if (els.btnToggleEnrollment) {
    els.btnToggleEnrollment.textContent = isActive
      ? 'Kart Tanımlama Modunu Durdur'
      : 'Kart Tanımlama Modunu Başlat';
    els.btnToggleEnrollment.className = isActive ? 'btn btn-danger' : 'btn btn-primary';
  }
  if (els.enrollmentHint) {
    if (isActive) {
      const expiresText = enrollment?.expiresAt ? ` (Bitiş: ${formatDateTime(enrollment.expiresAt)})` : '';
      els.enrollmentHint.textContent = `Yeni bir kayıtsız kartı STM32 okuyucusuna okutun. Her 2 saniyede bir kontrol ediliyor${expiresText}.`;
    } else {
      els.enrollmentHint.textContent = 'Yeni kart eklemek için modu başlatın veya kart UID değerini elle girin.';
    }
  }

  const capturedUid = normalizeUid(enrollment?.capturedUid);
  const capturedAt = enrollment?.capturedAt || '';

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
      if (els.cardUidInput) {
        els.cardUidInput.value = capturedUid;
        triggerUidHighlight(els.cardUidInput);
        if (els.cardUidError) els.cardUidError.textContent = '';
      }
      state.ctx?.showStatus?.(`Yeni kart yakalandı ve forma dolduruldu: ${capturedUid}`, 'warning');
    }
  } else if (els.capturedBar) {
    els.capturedBar.hidden = true;
    state.lastCapturedUid = '';
    state.lastCapturedAt = '';
  }

  ensurePolling(isActive ? ENROLLMENT_POLL_MS : NORMAL_POLL_MS);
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

  const roomOptions = [{ value: '', label: 'Oda seçilmedi (Master için)' }];
  for (const r of state.rooms) {
    const rId = r.roomId ?? r.oda_id ?? r.id;
    const rNo = r.roomNumber ?? r.oda_numarasi ?? String(rId);
    roomOptions.push({ value: String(rId), label: `Oda ${rNo}` });
  }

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
        options: roomOptions,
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

  // Master seçildiğinde dialog'daki oda seçimini devre dışı bırak.
  const typeEl = $('edit-rfid-type');
  const roomEl = $('edit-rfid-room');
  const syncDialogRoom = () => {
    if (!typeEl || !roomEl) return;
    const isMaster = typeEl.value === 'Master';
    roomEl.disabled = isMaster;
    if (isMaster) roomEl.value = '';
  };
  syncDialogRoom();
  typeEl?.addEventListener('change', syncDialogRoom);
}

function renderCards(cards) {
  const els = getEls();
  if (els.cardsCount) els.cardsCount.textContent = String(cards.length);
  if (!cards.length) {
    return setTableState(els.cardsBody, 6, 'Henüz tanımlı RFID kartı yok.');
  }

  const canDelete = Boolean(state.ctx?.isManager?.());
  els.cardsBody.textContent = '';

  for (const card of cards) {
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

    const actionsWrap = el('div', 'row-actions');
    actionsWrap.append(
      actionBtn('Düzenle', 'secondary', (btn) => openEditCardDialog(card, btn)),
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
      ),
      actionBtn(
        'Test Okut',
        'secondary',
        (btn) => simulateScan({ uid, targetRoomId: roomId, btn }),
      ),
    );

    if (canDelete) {
      actionsWrap.append(
        actionBtn(
          'Sil',
          'danger',
          async (btn) => {
            if (!window.confirm(`${uid} kartını kalıcı olarak silmek istiyor musunuz?`)) return;
            await runButtonAction(btn, async () => {
              await state.ctx.apiRequest(`/rfid/cards/${cardId}`, { method: 'DELETE' });
              state.ctx?.showStatus?.(`Kart silindi: ${uid}`, 'success');
              await loadOverview({ silent: true });
            });
          },
        ),
      );
    }

    els.cardsBody.append(row(
      cell(el('span', 'rfid-uid', uid)),
      cell(typeBadge),
      cell(cardType === 'Master' ? 'Tüm Odalar' : (roomNumber ? `Oda ${roomNumber}` : '—'), 'num'),
      cell(label || '—'),
      cell(statusBadge),
      cell(actionsWrap),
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
      cell(formatDateTime(scanTime), 'num'),
      cell(el('span', 'rfid-uid', uid)),
      cell(roomNumber ? `Oda ${roomNumber}` : '—', 'num'),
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
    updateRoomOptions(rooms);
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
  if (!els.cardForm) return;
  state.initialized = true;

  els.btnRefresh?.addEventListener('click', () => loadOverview({ silent: false }));

  els.cardTypeSelect?.addEventListener('change', syncRoomSelectDisabled);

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

  els.cardForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearFormErrors();

    const uid = normalizeUid(els.cardUidInput?.value);
    const cardType = els.cardTypeSelect?.value || 'OdaKarti';
    const roomRaw = els.cardRoomSelect?.value || '';
    const label = String(els.cardLabelInput?.value || '').trim();
    const isActive = Boolean(els.cardActiveInput?.checked);

    let hasError = false;
    if (!UID_PATTERN.test(uid)) {
      if (els.cardUidError) {
        els.cardUidError.textContent = 'Geçerli bir UID girin (örn. AC:9F:1A:06).';
      }
      els.cardUidInput?.focus();
      hasError = true;
    }

    if (cardType === 'OdaKarti' && !roomRaw) {
      if (els.cardRoomError) {
        els.cardRoomError.textContent = 'Oda Kartı için bağlı oda seçilmelidir.';
      }
      if (!hasError) els.cardRoomSelect?.focus();
      hasError = true;
    }

    if (hasError) return;

    await runButtonAction(els.cardSubmitBtn, async () => {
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
      els.cardForm.reset();
      if (els.cardActiveInput) els.cardActiveInput.checked = true;
      syncRoomSelectDisabled();
      state.lastCapturedUid = '';
      state.lastCapturedAt = '';
      state.ctx?.showStatus?.(`Yeni kart tanımlandı: ${uid}`, 'success');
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
  window.clearTimeout(state.highlightTimer);
  if (els.capturedBar) els.capturedBar.hidden = true;
  if (els.cardForm) els.cardForm.reset();
  if (els.cardActiveInput) els.cardActiveInput.checked = true;
  clearFormErrors();
  syncRoomSelectDisabled();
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
