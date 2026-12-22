import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import { createRfidRepository } from '../src/repositories/rfidRepository.js';
import { createRfidService } from '../src/services/rfidService.js';
import { createRfidController } from '../src/controllers/rfidController.js';
import { createRfidRoutes } from '../src/routes/rfidRoutes.js';
import { errorHandler, notFound } from '../src/middlewares/errorHandler.js';

const TOKENS = {
  manager: 'token-manager',
  reception: 'token-reception',
  guest: 'token-guest',
};

const USERS = {
  [TOKENS.manager]: { id: 1, username: 'yonetici', role: 'Yonetici' },
  [TOKENS.reception]: { id: 2, username: 'resepsiyon', role: 'Resepsiyon' },
  [TOKENS.guest]: { id: 3, username: 'misafir', role: 'Misafir' },
};

const BRIDGE_KEY = 'rfid-local-demo-key';

function createFakeAuthService() {
  return {
    async authenticate(token) {
      const user = USERS[token];
      if (!user) {
        const error = new Error('Invalid token');
        error.code = 'UNAUTHORIZED';
        throw error;
      }
      return user;
    },
  };
}

function createFakePool({
  rooms = [],
  stays = [],
  cards = [],
  presences = [],
  enrollment = null,
  checkoutError = null,
} = {}) {
  let nextCardId = Math.max(0, ...cards.map((c) => c.kart_id)) + 1;
  let nextLogId = 1;

  const state = {
    rooms: new Map(rooms.map((r) => [r.oda_id, { ...r }])),
    stays: new Map(stays.map((s) => [s.konaklama_id, { ...s }])),
    cards: new Map(cards.map((c) => [c.kart_id, { ...c }])),
    presences: new Map(presences.map((p) => [p.oda_id, { ...p }])),
    enrollment: {
      ayar_id: 1,
      tanimlama_modu_aktif: 0,
      tanimlama_modu_bitis: null,
      son_yakalanan_uid: null,
      son_yakalanan_zaman: null,
      not_expired: 1,
      ...(enrollment || {}),
    },
    logs: [],
    calls: [],
    transactions: [],
  };

  function findCardByUid(uid) {
    for (const card of state.cards.values()) {
      if (card.kart_uid === uid) {
        const room = card.oda_id ? state.rooms.get(card.oda_id) : null;
        return {
          ...card,
          oda_numarasi: room?.oda_numarasi ?? null,
        };
      }
    }
    return null;
  }

  function formatCardRow(card) {
    const room = card.oda_id ? state.rooms.get(card.oda_id) : null;
    return {
      ...card,
      oda_numarasi: room?.oda_numarasi ?? null,
      created_at: card.created_at ?? '2026-12-18 10:00:00',
      updated_at: card.updated_at ?? '2026-12-18 10:00:00',
    };
  }

  async function execute(sql, params = [], viaConnection = false) {
    const normalized = sql.replace(/\s+/g, ' ').trim();
    state.calls.push({ sql: normalized, params, viaConnection });

    // CALL sp_check_out
    if (normalized.startsWith('CALL sp_check_out')) {
      if (checkoutError) {
        throw checkoutError;
      }
      const [stayId] = params;
      const stay = state.stays.get(Number(stayId));
      if (stay) {
        stay.durum = 'Ayrildi';
        stay.fiili_cikis_zamani = '2026-12-18 20:00:00';
      }
      return [[[{ konaklama_id: stayId, odeme_id: null, toplam_tutar: 1000, onceki_odeme: 1000, bakiye: 0 }]]];
    }

    // Scan card lookup
    if (normalized.includes('FROM RfidKart AS k') && normalized.includes('WHERE k.kart_uid = ?')) {
      const found = findCardByUid(params[0]);
      return [found ? [found] : []];
    }

    // Fetch card by id
    if (normalized.includes('FROM RfidKart AS k') && normalized.includes('WHERE k.kart_id = ?')) {
      const found = state.cards.get(Number(params[0]));
      return [found ? [formatCardRow(found)] : []];
    }

    // List all cards
    if (normalized.includes('FROM RfidKart AS k') && normalized.includes('ORDER BY')) {
      const rows = Array.from(state.cards.values()).map(formatCardRow);
      return [rows];
    }

    // Fetch enrollment
    if (normalized.includes('FROM RfidAyar')) {
      return [[{ ...state.enrollment }]];
    }

    // Update enrollment captured UID
    if (normalized.startsWith('UPDATE RfidAyar SET son_yakalanan_uid = ?, son_yakalanan_zaman = NOW()')) {
      state.enrollment.son_yakalanan_uid = params[0];
      state.enrollment.son_yakalanan_zaman = '2026-12-18 20:00:00';
      return [{ affectedRows: 1 }];
    }

    // Clear enrollment captured UID on card create
    if (normalized.startsWith('UPDATE RfidAyar SET son_yakalanan_uid = NULL')) {
      if (state.enrollment.son_yakalanan_uid === params[0]) {
        state.enrollment.son_yakalanan_uid = null;
        state.enrollment.son_yakalanan_zaman = null;
      }
      return [{ affectedRows: 1 }];
    }

    // Set enrollment mode
    if (normalized.startsWith('INSERT INTO RfidAyar')) {
      const isEnable = normalized.includes('VALUES (1, 1,');
      state.enrollment.tanimlama_modu_aktif = isEnable ? 1 : 0;
      state.enrollment.tanimlama_modu_bitis = isEnable ? '2026-12-18 20:05:00' : null;
      state.enrollment.not_expired = 1;
      if (normalized.includes('son_yakalanan_uid = NULL')) {
        state.enrollment.son_yakalanan_uid = null;
        state.enrollment.son_yakalanan_zaman = null;
      }
      return [{ affectedRows: 1 }];
    }

    // Insert access log
    if (normalized.startsWith('INSERT INTO RfidErisimLog')) {
      const [uid, cardId, roomId, stayId, result, action, detail] = params;
      state.logs.push({
        rfid_log_id: nextLogId++,
        kart_uid: uid,
        kart_id: cardId,
        oda_id: roomId,
        konaklama_id: stayId,
        sonuc: result,
        aksiyon: action,
        detay: detail,
        okutma_zamani: '2026-12-18 20:00:00',
      });
      return [{ insertId: nextLogId - 1, affectedRows: 1 }];
    }

    // Recent logs
    if (normalized.includes('FROM RfidErisimLog AS l')) {
      const rows = [...state.logs].reverse().slice(0, 40).map((log) => ({
        ...log,
        oda_numarasi: log.oda_id ? state.rooms.get(log.oda_id)?.oda_numarasi ?? null : null,
      }));
      return [rows];
    }

    // Active stay lookup for scan
    if (normalized.includes('FROM Konaklama AS k') && normalized.includes('WHERE k.oda_id = ?')) {
      const roomId = Number(params[0]);
      const room = state.rooms.get(roomId);
      const matching = Array.from(state.stays.values())
        .filter((s) => s.oda_id === roomId && s.durum === 'DevamEdiyor' && !s.fiili_cikis_zamani)
        .sort((a, b) => b.konaklama_id - a.konaklama_id);
      if (matching.length === 0) {
        return [[]];
      }
      const stay = matching[0];
      return [[{
        konaklama_id: stay.konaklama_id,
        oda_id: stay.oda_id,
        kapi_karti_uid: stay.kapi_karti_uid ?? null,
        oda_numarasi: room?.oda_numarasi ?? null,
        cikis_tarihi: stay.cikis_tarihi ?? null,
        past_checkout_date: stay.past_checkout_date ? 1 : 0,
      }]];
    }

    // Update Konaklama.kapi_karti_uid
    if (normalized.startsWith('UPDATE Konaklama SET kapi_karti_uid = ?')) {
      const [uid, stayId] = params;
      const stay = state.stays.get(Number(stayId));
      if (stay && !stay.kapi_karti_uid) {
        stay.kapi_karti_uid = uid;
      }
      return [{ affectedRows: 1 }];
    }

    // Presence lookup
    if (normalized.includes('FROM OdaRfidDurum WHERE oda_id = ?')) {
      const p = state.presences.get(Number(params[0]));
      return [p ? [p] : []];
    }

    // Presence upsert (enter/exit)
    if (normalized.startsWith('INSERT INTO OdaRfidDurum')) {
      const isEnter = normalized.includes('VALUES (?, TRUE,');
      const [roomId, stayId, uid] = params;
      state.presences.set(Number(roomId), {
        oda_id: Number(roomId),
        odada_mi: isEnter ? 1 : 0,
        aktif_konaklama_id: Number(stayId),
        son_kart_uid: uid,
        son_islem_turu: isEnter ? 'Giris' : 'Cikis',
        son_okutma_zamani: '2026-12-18 20:00:00',
      });
      return [{ affectedRows: 1 }];
    }

    // Presence clear aktif_konaklama_id after auto-checkout
    if (normalized.startsWith('UPDATE OdaRfidDurum SET aktif_konaklama_id = NULL')) {
      const p = state.presences.get(Number(params[0]));
      if (p) {
        p.aktif_konaklama_id = null;
      }
      return [{ affectedRows: 1 }];
    }

    // Room overview
    if (normalized.includes('FROM Oda AS o') && normalized.includes('LEFT JOIN OdaRfidDurum AS d')) {
      const rows = Array.from(state.rooms.values()).map((room) => {
        const stay = Array.from(state.stays.values())
          .find((s) => s.oda_id === room.oda_id && s.durum === 'DevamEdiyor' && !s.fiili_cikis_zamani) ?? null;
        const presence = state.presences.get(room.oda_id) ?? null;
        return {
          oda_id: room.oda_id,
          oda_numarasi: room.oda_numarasi,
          kat: room.kat ?? 2,
          oda_durumu: room.durum ?? 'Bos',
          konaklama_id: stay?.konaklama_id ?? null,
          misafir_adi: stay?.misafir_adi ?? null,
          fiili_giris_zamani: stay?.fiili_giris_zamani ?? null,
          cikis_tarihi: stay?.cikis_tarihi ?? null,
          rezervasyon_kodu: stay?.rezervasyon_kodu ?? null,
          odada_mi: presence?.odada_mi ?? 0,
          aktif_konaklama_id: presence?.aktif_konaklama_id ?? null,
          son_islem_turu: presence?.son_islem_turu ?? null,
          son_okutma_zamani: presence?.son_okutma_zamani ?? null,
        };
      });
      return [rows];
    }

    // Room existence check
    if (normalized === 'SELECT oda_id FROM Oda WHERE oda_id = ? LIMIT 1') {
      const room = state.rooms.get(Number(params[0]));
      return [room ? [{ oda_id: room.oda_id }] : []];
    }

    // Create card
    if (normalized.startsWith('INSERT INTO RfidKart')) {
      const [uid, cardType, roomId, label, isActive] = params;
      if (findCardByUid(uid)) {
        const err = new Error('Duplicate entry');
        err.code = 'ER_DUP_ENTRY';
        throw err;
      }
      const id = nextCardId++;
      state.cards.set(id, {
        kart_id: id,
        kart_uid: uid,
        kart_tipi: cardType,
        oda_id: roomId,
        etiket: label,
        aktif_mi: isActive,
      });
      return [{ insertId: id, affectedRows: 1 }];
    }

    // Update card
    if (normalized.startsWith('UPDATE RfidKart SET')) {
      const cardId = Number(params[params.length - 1]);
      const card = state.cards.get(cardId);
      if (!card) {
        return [{ affectedRows: 0 }];
      }
      const setClause = normalized.slice('UPDATE RfidKart SET '.length, normalized.indexOf(' WHERE kart_id = ?'));
      const parts = setClause.split(', ');
      parts.forEach((part, index) => {
        const column = part.split(' = ')[0].trim();
        const val = params[index];
        if (column === 'kart_uid') {
          const dup = findCardByUid(val);
          if (dup && dup.kart_id !== cardId) {
            const err = new Error('Duplicate entry');
            err.code = 'ER_DUP_ENTRY';
            throw err;
          }
        }
        card[column] = val;
      });
      return [{ affectedRows: 1 }];
    }

    // Delete card
    if (normalized.startsWith('DELETE FROM RfidKart WHERE kart_id = ?')) {
      const deleted = state.cards.delete(Number(params[0]));
      return [{ affectedRows: deleted ? 1 : 0 }];
    }

    throw new Error(`Unhandled fake SQL: ${normalized}`);
  }

  return {
    state,
    execute: (sql, params) => execute(sql, params, false),
    async getConnection() {
      const tx = { committed: false, rolledBack: false, released: false };
      state.transactions.push(tx);
      return {
        execute: (sql, params) => execute(sql, params, true),
        async beginTransaction() {},
        async commit() {
          tx.committed = true;
        },
        async rollback() {
          tx.rolledBack = true;
        },
        release() {
          tx.released = true;
        },
        destroy() {
          tx.released = true;
        },
      };
    },
  };
}

async function startServer(t, poolOptions) {
  const pool = createFakePool(poolOptions);
  const model = createRfidRepository(pool);
  const service = createRfidService(model);
  const controller = createRfidController(service);
  const authService = createFakeAuthService();

  const app = express();
  app.use(express.json());
  app.use('/api/v1/rfid', createRfidRoutes(controller, authService));
  app.use(notFound);
  app.use(errorHandler);

  const server = app.listen(0);
  await once(server, 'listening');
  t.after(() => server.close());

  const { port } = server.address();
  return { baseUrl: `http://127.0.0.1:${port}`, pool };
}

async function requestJson(baseUrl, path, { method = 'GET', token, apiKey, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (apiKey !== undefined) headers['X-RFID-API-Key'] = apiKey;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  return { status: response.status, data };
}

test('scan endpoint enforces API key or staff JWT auth', async (t) => {
  const { baseUrl } = await startServer(t, {});

  const noAuth = await requestJson(baseUrl, '/api/v1/rfid/scan', {
    method: 'POST', body: { uid: 'AC:9F:1A:06' },
  });
  assert.equal(noAuth.status, 401);

  const badKey = await requestJson(baseUrl, '/api/v1/rfid/scan', {
    method: 'POST', apiKey: 'wrong-key', body: { uid: 'AC:9F:1A:06' },
  });
  assert.equal(badKey.status, 401);

  const guestJwt = await requestJson(baseUrl, '/api/v1/rfid/scan', {
    method: 'POST', token: TOKENS.guest, body: { uid: 'AC:9F:1A:06' },
  });
  assert.equal(guestJwt.status, 403);

  const okKey = await requestJson(baseUrl, '/api/v1/rfid/scan', {
    method: 'POST', apiKey: BRIDGE_KEY, body: { uid: '  aa:bb:cc:dd  ' },
  });
  assert.equal(okKey.status, 200);
  assert.equal(okKey.data.code, 'UNKNOWN_CARD');
  assert.equal(okKey.data.uid, 'AA:BB:CC:DD');

  const okJwt = await requestJson(baseUrl, '/api/v1/rfid/scan', {
    method: 'POST', token: TOKENS.reception, body: { uid: 'AA:BB:CC:DD' },
  });
  assert.equal(okJwt.status, 200);
});

test('scan rejects malformed UIDs with 400', async (t) => {
  const { baseUrl } = await startServer(t, {});
  const res = await requestJson(baseUrl, '/api/v1/rfid/scan', {
    method: 'POST', apiKey: BRIDGE_KEY, body: { uid: 'NOT-A-UID' },
  });
  assert.equal(res.status, 400);
  assert.equal(res.data.error.code, 'VALIDATION_ERROR');
});

test('unknown card is captured when enrollment mode is active', async (t) => {
  const { baseUrl, pool } = await startServer(t, {
    enrollment: { tanimlama_modu_aktif: 1, not_expired: 1 },
  });

  const res = await requestJson(baseUrl, '/api/v1/rfid/scan', {
    method: 'POST', apiKey: BRIDGE_KEY, body: { uid: 'de:ad:be:ef' },
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.allowed, false);
  assert.equal(res.data.code, 'ENROLL_CAPTURED');
  assert.equal(res.data.uid, 'DE:AD:BE:EF');
  assert.equal(pool.state.enrollment.son_yakalanan_uid, 'DE:AD:BE:EF');
  assert.equal(pool.state.logs[0].sonuc, 'ENROLL_CAPTURED');
  assert.equal(pool.state.logs[0].aksiyon, 'KayitModuYakalama');
});

test('inactive card is denied and master card always allowed', async (t) => {
  const { baseUrl, pool } = await startServer(t, {
    rooms: [{ oda_id: 1, oda_numarasi: '201', durum: 'Bos' }],
    cards: [
      { kart_id: 1, kart_uid: '11:22:33:44', kart_tipi: 'OdaKarti', oda_id: 1, etiket: 'Pasif', aktif_mi: 0 },
      { kart_id: 2, kart_uid: 'FF:EE:DD:CC', kart_tipi: 'Master', oda_id: null, etiket: 'Yönetici Kartı', aktif_mi: 1 },
    ],
  });

  const inactive = await requestJson(baseUrl, '/api/v1/rfid/scan', {
    method: 'POST', apiKey: BRIDGE_KEY, body: { uid: '11:22:33:44' },
  });
  assert.equal(inactive.status, 200);
  assert.equal(inactive.data.allowed, false);
  assert.equal(inactive.data.code, 'INACTIVE_CARD');

  const master = await requestJson(baseUrl, '/api/v1/rfid/scan', {
    method: 'POST', apiKey: BRIDGE_KEY, body: { uid: 'FF:EE:DD:CC', targetRoomId: 1 },
  });
  assert.equal(master.status, 200);
  assert.equal(master.data.allowed, true);
  assert.equal(master.data.code, 'MASTER_ACCESS');
  assert.equal(master.data.cardType, 'Master');
  assert.equal(master.data.label, 'Yönetici Kartı');
  assert.equal(pool.state.logs[1].oda_id, 1);
  assert.equal(pool.state.logs[1].aksiyon, 'MasterErisim');
});

test('room card denied without active stay, toggles enter and exit with active stay', async (t) => {
  const { baseUrl, pool } = await startServer(t, {
    rooms: [{ oda_id: 1, oda_numarasi: '201', durum: 'Dolu' }],
    cards: [{ kart_id: 1, kart_uid: 'AC:9F:1A:06', kart_tipi: 'OdaKarti', oda_id: 1, etiket: 'Oda 201 Kartı', aktif_mi: 1 }],
  });

  const denied = await requestJson(baseUrl, '/api/v1/rfid/scan', {
    method: 'POST', apiKey: BRIDGE_KEY, body: { uid: 'AC:9F:1A:06' },
  });
  assert.equal(denied.status, 200);
  assert.equal(denied.data.allowed, false);
  assert.equal(denied.data.code, 'NO_ACTIVE_STAY');

  // Add active stay with future checkout date
  pool.state.stays.set(10, {
    konaklama_id: 10,
    oda_id: 1,
    durum: 'DevamEdiyor',
    fiili_cikis_zamani: null,
    kapi_karti_uid: null,
    cikis_tarihi: '2026-12-20',
    past_checkout_date: false,
  });

  const enter = await requestJson(baseUrl, '/api/v1/rfid/scan', {
    method: 'POST', apiKey: BRIDGE_KEY, body: { uid: 'AC:9F:1A:06' },
  });
  assert.equal(enter.status, 200);
  assert.equal(enter.data.allowed, true);
  assert.equal(enter.data.code, 'ROOM_ENTER');
  assert.equal(enter.data.inRoom, true);
  assert.equal(enter.data.autoCheckedOut, false);
  assert.equal(pool.state.stays.get(10).kapi_karti_uid, 'AC:9F:1A:06');

  const exit = await requestJson(baseUrl, '/api/v1/rfid/scan', {
    method: 'POST', apiKey: BRIDGE_KEY, body: { uid: 'AC:9F:1A:06' },
  });
  assert.equal(exit.status, 200);
  assert.equal(exit.data.allowed, true);
  assert.equal(exit.data.code, 'ROOM_EXIT');
  assert.equal(exit.data.inRoom, false);
  assert.equal(exit.data.autoCheckedOut, false);
});

test('room exit past checkout date runs sp_check_out outside open tx', async (t) => {
  const { baseUrl, pool } = await startServer(t, {
    rooms: [{ oda_id: 1, oda_numarasi: '201', durum: 'Dolu' }],
    stays: [{
      konaklama_id: 20,
      oda_id: 1,
      durum: 'DevamEdiyor',
      fiili_cikis_zamani: null,
      cikis_tarihi: '2026-12-17',
      past_checkout_date: true,
    }],
    cards: [{ kart_id: 1, kart_uid: 'AC:9F:1A:06', kart_tipi: 'OdaKarti', oda_id: 1, etiket: 'Oda 201', aktif_mi: 1 }],
    presences: [{ oda_id: 1, odada_mi: 1, aktif_konaklama_id: 20 }],
  });

  const res = await requestJson(baseUrl, '/api/v1/rfid/scan', {
    method: 'POST', apiKey: BRIDGE_KEY, body: { uid: 'AC:9F:1A:06' },
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.allowed, true);
  assert.equal(res.data.code, 'AUTO_CHECKOUT');
  assert.equal(res.data.inRoom, false);
  assert.equal(res.data.autoCheckedOut, true);
  assert.equal(pool.state.stays.get(20).durum, 'Ayrildi');
  assert.equal(pool.state.presences.get(1).odada_mi, 0);
  assert.equal(pool.state.presences.get(1).aktif_konaklama_id, null);

  const spCall = pool.state.calls.find((c) => c.sql.startsWith('CALL sp_check_out'));
  assert.ok(spCall);
  assert.equal(spCall.viaConnection, false);
});

test('room exit past checkout date handles sp_check_out failure gracefully', async (t) => {
  const checkoutError = new Error('Ödenmemiş bakiye var');
  checkoutError.sqlMessage = 'Ödenmemiş bakiye var';
  const { baseUrl, pool } = await startServer(t, {
    rooms: [{ oda_id: 1, oda_numarasi: '201', durum: 'Dolu' }],
    stays: [{
      konaklama_id: 21,
      oda_id: 1,
      durum: 'DevamEdiyor',
      fiili_cikis_zamani: null,
      cikis_tarihi: '2026-12-17',
      past_checkout_date: true,
    }],
    cards: [{ kart_id: 1, kart_uid: 'AC:9F:1A:06', kart_tipi: 'OdaKarti', oda_id: 1, etiket: 'Oda 201', aktif_mi: 1 }],
    presences: [{ oda_id: 1, odada_mi: 1, aktif_konaklama_id: 21 }],
    checkoutError,
  });

  const res = await requestJson(baseUrl, '/api/v1/rfid/scan', {
    method: 'POST', apiKey: BRIDGE_KEY, body: { uid: 'AC:9F:1A:06' },
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.allowed, true);
  assert.equal(res.data.code, 'ROOM_EXIT_CHECKOUT_BLOCKED');
  assert.equal(res.data.inRoom, false);
  assert.equal(res.data.autoCheckedOut, false);
  assert.equal(res.data.autoCheckoutWarning, 'Ödenmemiş bakiye var');
  assert.equal(pool.state.presences.get(1).odada_mi, 0);
  assert.equal(pool.state.logs[0].aksiyon, 'OdadanCikis');
});

test('overview returns rooms with all presence states, cards, enrollment and logs', async (t) => {
  const { baseUrl } = await startServer(t, {
    rooms: [
      { oda_id: 1, oda_numarasi: '201', durum: 'Dolu' },
      { oda_id: 2, oda_numarasi: '202', durum: 'Dolu' },
      { oda_id: 3, oda_numarasi: '203', durum: 'Dolu' },
      { oda_id: 4, oda_numarasi: '204', durum: 'Bos' },
    ],
    stays: [
      { konaklama_id: 1, oda_id: 1, durum: 'DevamEdiyor', misafir_adi: 'Ali Veli' },
      { konaklama_id: 2, oda_id: 2, durum: 'DevamEdiyor', misafir_adi: 'Ayşe Kaya' },
      { konaklama_id: 3, oda_id: 3, durum: 'DevamEdiyor', misafir_adi: 'Can Demir' },
    ],
    presences: [
      { oda_id: 1, odada_mi: 1, aktif_konaklama_id: 1 },
      { oda_id: 2, odada_mi: 0, aktif_konaklama_id: 2 },
    ],
    cards: [{ kart_id: 1, kart_uid: 'AC:9F:1A:06', kart_tipi: 'OdaKarti', oda_id: 1, etiket: 'Oda 201', aktif_mi: 1 }],
  });

  const unauth = await requestJson(baseUrl, '/api/v1/rfid/overview');
  assert.equal(unauth.status, 401);

  const res = await requestJson(baseUrl, '/api/v1/rfid/overview', { token: TOKENS.reception });
  assert.equal(res.status, 200);
  const byNumber = new Map(res.data.rooms.map((r) => [r.roomNumber, r.presenceState]));
  assert.equal(byNumber.get('201'), 'Odada');
  assert.equal(byNumber.get('202'), 'Disarida');
  assert.equal(byNumber.get('203'), 'HenuzGirmedi');
  assert.equal(byNumber.get('204'), 'KonaklamaYok');
  assert.equal(res.data.cards.length, 1);
  assert.equal(res.data.enrollment.active, false);
  assert.ok(Array.isArray(res.data.recentLogs));
});

test('card CRUD and enrollment mode endpoints enforce roles and constraints', async (t) => {
  const { baseUrl, pool } = await startServer(t, {
    rooms: [{ oda_id: 1, oda_numarasi: '201', durum: 'Bos' }],
    enrollment: { tanimlama_modu_aktif: 1, son_yakalanan_uid: '12:34:56:78' },
  });

  // Create room card (clears captured UID)
  const created = await requestJson(baseUrl, '/api/v1/rfid/cards', {
    method: 'POST',
    token: TOKENS.reception,
    body: { uid: '12:34:56:78', cardType: 'OdaKarti', roomId: 1, label: 'Yeni Kart' },
  });
  assert.equal(created.status, 201);
  assert.equal(created.data.card.roomId, 1);
  assert.equal(pool.state.enrollment.son_yakalanan_uid, null);

  // Duplicate UID rejected
  const dup = await requestJson(baseUrl, '/api/v1/rfid/cards', {
    method: 'POST',
    token: TOKENS.reception,
    body: { uid: '12:34:56:78', cardType: 'Master' },
  });
  assert.equal(dup.status, 409);
  assert.equal(dup.data.error.code, 'DUPLICATE_UID');

  // Update card to Master forces roomId = null
  const updated = await requestJson(baseUrl, `/api/v1/rfid/cards/${created.data.card.id}`, {
    method: 'PATCH',
    token: TOKENS.reception,
    body: { cardType: 'Master', isActive: false },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.card.cardType, 'Master');
  assert.equal(updated.data.card.roomId, null);
  assert.equal(updated.data.card.isActive, false);

  // Delete forbidden for reception, allowed for manager
  const delForbidden = await requestJson(baseUrl, `/api/v1/rfid/cards/${created.data.card.id}`, {
    method: 'DELETE',
    token: TOKENS.reception,
  });
  assert.equal(delForbidden.status, 403);

  const delOk = await requestJson(baseUrl, `/api/v1/rfid/cards/${created.data.card.id}`, {
    method: 'DELETE',
    token: TOKENS.manager,
  });
  assert.equal(delOk.status, 200);
  assert.equal(delOk.data.deleted, true);

  // Toggle enrollment mode
  const enrollOff = await requestJson(baseUrl, '/api/v1/rfid/enrollment-mode', {
    method: 'POST',
    token: TOKENS.reception,
    body: { active: false, clearCaptured: true },
  });
  assert.equal(enrollOff.status, 200);
  assert.equal(enrollOff.data.enrollment.active, false);
});
