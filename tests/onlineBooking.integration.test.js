import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

const origin = process.env.ONLINE_BOOKING_TEST_URL;
const base = origin ? new URL(origin) : null;

function assertIsolatedTarget() {
  assert.equal(base.protocol, 'http:');
  assert.equal(base.hostname, '127.0.0.1');
  assert.ok(base.port && base.port !== '3000', 'Use a fresh, explicitly isolated Compose project.');
}

function dateAfter(days) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

async function request(path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body) headers['Content-Type'] = 'application/json';
  const response = await fetch(new URL(`/api/v1${path}`, base), {
    method, headers, body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  return { status: response.status, data: response.status === 204 ? null : await response.json() };
}

async function register() {
  const username = `booking-${randomBytes(9).toString('hex')}`;
  const password = randomBytes(18).toString('base64url');
  const result = await request('/customer-auth/register', {
    method: 'POST',
    body: { username, password, firstName: 'Demo', lastName: 'Test', phone: '05000000000', email: `${username}@otel.example` },
  });
  assert.equal(result.status, 201, result.data?.error?.message);
  assert.equal(result.data.user.role, 'Misafir');
  const signedIn = await request('/customer-auth/login', { method: 'POST', body: { username, password } });
  assert.equal(signedIn.status, 200, signedIn.data?.error?.message);
  return signedIn.data.token;
}

test('isolated MySQL serializes customers and persists one pending reservation', { skip: !base }, async () => {
  assertIsolatedTarget();
  const offset = 40 + randomBytes(1)[0];
  const checkIn = dateAfter(offset);
  const checkOut = dateAfter(offset + 1);
  const query = `?checkIn=${checkIn}&checkOut=${checkOut}&adults=1&children=0`;
  const catalog = await request('/booking/services');
  const availability = await request(`/booking/availability${query}`);
  assert.equal(catalog.status, 200, catalog.data?.error?.message);
  assert.equal(availability.status, 200, availability.data?.error?.message);
  const service = catalog.data.items[0];
  const room = availability.data.items[0];
  assert.ok(service && room, 'Load synthetic rooms and extra services in the test database.');

  const tokens = await Promise.all([register(), register()]);
  const body = { roomId: room.roomId, checkIn, checkOut, adults: 1, children: 0, services: [{ serviceId: service.id, quantity: 2 }] };
  const attempts = await Promise.all(tokens.map((token) => request('/booking/holds', { method: 'POST', body, token })));
  assert.deepEqual(attempts.map(({ status }) => status).sort(), [201, 409], JSON.stringify(attempts.map(({ data }) => data?.error)));
  const winner = attempts.findIndex(({ status }) => status === 201);
  const owner = tokens[winner];
  const other = tokens[1 - winner];
  const { hold } = attempts[winner].data;
  const duplicate = await request('/booking/holds', { method: 'POST', body, token: owner });
  assert.equal(duplicate.data.hold.id, hold.id);
  assert.equal(duplicate.data.hold.expiresAt, hold.expiresAt);
  assert.equal(Math.round(hold.totalPrice * 100), Math.round(hold.roomPrice * 100) + 2 * Math.round(service.unitPrice * 100));
  assert.equal((await request(`/booking/availability${query}`)).data.items.some((item) => item.roomId === room.roomId), false);
  assert.equal((await request(`/booking/holds/${hold.id}/confirm`, { method: 'POST', token: other })).status, 404);
  assert.equal((await request('/rooms', { token: owner })).status, 401);

  const adjacent = await request('/booking/holds', {
    method: 'POST', token: other,
    body: { ...body, checkIn: checkOut, checkOut: dateAfter(offset + 2) },
  });
  assert.equal(adjacent.status, 201, adjacent.data?.error?.message);
  assert.equal((await request(`/booking/holds/${adjacent.data.hold.id}`, { method: 'DELETE', token: other })).status, 204);
  assert.equal((await request('/booking/holds/current', { token: other })).data.hold, null);

  const confirmations = await Promise.all([
    request(`/booking/holds/${hold.id}/confirm`, { method: 'POST', token: owner }),
    request(`/booking/holds/${hold.id}/confirm`, { method: 'POST', token: owner }),
  ]);
  for (const result of confirmations) {
    assert.equal(result.status, 200, result.data?.error?.message);
    assert.equal(result.data.reservation.status, 'Beklemede');
  }
  assert.equal(confirmations[0].data.reservation.id, confirmations[1].data.reservation.id);
  const ownHistory = await request('/booking/reservations', { token: owner });
  assert.equal(ownHistory.status, 200, ownHistory.data?.error?.message);
  assert.equal(ownHistory.data.items.length, 1);
  assert.equal(ownHistory.data.items[0].status, 'Beklemede');
  assert.deepEqual((await request('/booking/reservations', { token: other })).data.items, []);
});

test('an abandoned hold expires without a cancellation request', {
  skip: !base || process.env.ONLINE_BOOKING_TEST_EXPIRY !== '1',
  timeout: 340000,
}, async () => {
  assertIsolatedTarget();
  const checkIn = dateAfter(31);
  const checkOut = dateAfter(32);
  const [owner, nextGuest] = await Promise.all([register(), register()]);
  const result = await request(`/booking/availability?checkIn=${checkIn}&checkOut=${checkOut}`);
  const room = result.data?.items?.[0];
  assert.ok(room, 'Load synthetic rooms in the test database.');
  const body = { roomId: room.roomId, checkIn, checkOut, adults: 1, children: 0, services: [] };
  const first = await request('/booking/holds', { method: 'POST', body, token: owner });
  assert.equal(first.status, 201, first.data?.error?.message);
  const remaining = Date.parse(first.data.hold.expiresAt) - Date.now();
  assert.ok(remaining > 280000 && remaining <= 310000, 'A new hold should last five minutes.');
  assert.equal((await request('/booking/holds', { method: 'POST', body, token: nextGuest })).status, 409);
  // Son anda gelen kalp atışı ilk bitiş saatini uzatmamalı.
  const expiresAt = Date.parse(first.data.hold.expiresAt);
  await delay(Math.max(0, expiresAt - Date.now() - 4000));
  const heartbeat = await request(`/booking/holds/${first.data.hold.id}/heartbeat`, { method: 'POST', token: owner });
  assert.equal(heartbeat.status, 200, heartbeat.data?.error?.message);
  assert.equal(heartbeat.data.hold.expiresAt, first.data.hold.expiresAt);
  await delay(Math.max(0, expiresAt - Date.now() + 1000));
  const expired = await request(`/booking/holds/${first.data.hold.id}/confirm`, { method: 'POST', token: owner });
  assert.equal(expired.status, 410, expired.data?.error?.message);
  assert.deepEqual((await request('/booking/reservations', { token: owner })).data.items, []);
  const second = await request('/booking/holds', { method: 'POST', body, token: nextGuest });
  assert.equal(second.status, 201, second.data?.error?.message);
  assert.equal((await request(`/booking/holds/${second.data.hold.id}`, { method: 'DELETE', token: nextGuest })).status, 204);
});

test('staff rejects pending bookings, respects active holds, and approves payment and services exactly once', {
  skip: !base || !process.env.ONLINE_BOOKING_TEST_STAFF_USERNAME || !process.env.ONLINE_BOOKING_TEST_STAFF_PASSWORD,
}, async () => {
  assertIsolatedTarget();
  const staffLogin = await request('/auth/login', { method: 'POST', body: {
    username: process.env.ONLINE_BOOKING_TEST_STAFF_USERNAME,
    password: process.env.ONLINE_BOOKING_TEST_STAFF_PASSWORD,
  } });
  assert.equal(staffLogin.status, 200, staffLogin.data?.error?.message);
  const staff = staffLogin.data.token;
  const token = await register();
  const { user } = (await request('/customer-auth/me', { token })).data;
  const roomTypes = await request('/room-types', { token: staff });
  const service = (await request('/booking/services')).data.items[0];
  const roomType = roomTypes.data?.items?.[0];
  assert.ok(roomType && service, 'Load synthetic room types and services.');
  const existingRooms = await request('/rooms', { token: staff });
  assert.equal(existingRooms.status, 200, existingRooms.data?.error?.message);
  const usedRoomNumbers = new Set((existingRooms.data?.items || []).map((item) => String(item.roomNumber)));
  const pickNextRoomNumber = () => {
    for (let num = 401; num <= 999; num += 1) {
      const candidate = String(num);
      if (!usedRoomNumbers.has(candidate)) {
        usedRoomNumbers.add(candidate);
        return candidate;
      }
    }
    throw new Error('Boş 3 haneli test oda numarası kalmadı.');
  };
  const freshRoomNumber = pickNextRoomNumber();
  const freshRoom = await request('/rooms', { method: 'POST', token: staff, body: {
    roomTypeId: roomType.id, roomNumber: freshRoomNumber, floor: Math.floor(Number(freshRoomNumber) / 100),
  } });
  assert.equal(freshRoom.status, 201, freshRoom.data?.error?.message);
  const checkIn = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Istanbul', dateStyle: 'short' }).format(new Date());
  const checkOut = new Date(Date.parse(checkIn) + 86400000).toISOString().slice(0, 10);
  const body = { roomId: freshRoom.data.room.id, checkIn, checkOut, adults: 1, children: 0 };
  const raceRoomNumber = pickNextRoomNumber();
  const raceRoom = await request('/rooms', { method: 'POST', token: staff, body: {
    roomTypeId: roomType.id, roomNumber: raceRoomNumber, floor: Math.floor(Number(raceRoomNumber) / 100),
  } });
  assert.equal(raceRoom.status, 201, raceRoom.data?.error?.message);
  const raceBody = { ...body, roomId: raceRoom.data.room.id };
  const race = await Promise.all([
    request('/booking/holds', { method: 'POST', token, body: raceBody }),
    request('/reservations', { method: 'POST', token: staff, body: { ...raceBody, guestId: user.guestId } }),
  ]);
  assert.deepEqual(race.map((item) => item.status).sort(), [201, 409], JSON.stringify(race.map(({ data }) => data?.error)));
  if (race[0].status === 201) {
    assert.equal((await request(`/booking/holds/${race[0].data.hold.id}`, { method: 'DELETE', token })).status, 204);
  }

  const held = await request('/booking/holds', { method: 'POST', token, body: {
    ...body, services: [{ serviceId: service.id, quantity: 2 }],
  } });
  assert.equal(held.status, 201, held.data?.error?.message);
  const blocked = await request('/reservations', { method: 'POST', token: staff, body: { ...body, guestId: user.guestId } });
  assert.equal(blocked.status, 409, blocked.data?.error?.message);
  const confirmed = await request(`/booking/holds/${held.data.hold.id}/confirm`, { method: 'POST', token });
  assert.equal(confirmed.status, 200, confirmed.data?.error?.message);
  assert.equal(confirmed.data.reservation.status, 'Beklemede');
  const rejectedId = confirmed.data.reservation.id;
  const pending = await request(`/reservations?status=Beklemede&guestId=${user.guestId}`, { token: staff });
  assert.equal(pending.status, 200, pending.data?.error?.message);
  assert.equal(pending.data.items.find((item) => item.id === rejectedId)?.status, 'Beklemede');
  const pendingLedger = await request(`/payments?reservationId=${rejectedId}`, { token: staff });
  assert.equal(pendingLedger.status, 200, pendingLedger.data?.error?.message);
  assert.deepEqual(pendingLedger.data.items, []);
  const prematureStay = await request('/stays/check-in', {
    method: 'POST', token: staff, body: { reservationId: rejectedId },
  });
  assert.equal(prematureStay.status, 409, prematureStay.data?.error?.message);

  const rejected = await request(`/reservations/${rejectedId}/cancel`, { method: 'POST', token: staff });
  assert.equal(rejected.status, 200, rejected.data?.error?.message);
  const rejectedDetail = await request(`/reservations/${rejectedId}`, { token: staff });
  assert.equal(rejectedDetail.status, 200, rejectedDetail.data?.error?.message);
  assert.equal(rejectedDetail.data.reservation.status, 'Iptal');
  const query = `?checkIn=${checkIn}&checkOut=${checkOut}&adults=1&children=0`;
  const releasedAvailability = await request(`/booking/availability${query}`);
  assert.equal(releasedAvailability.status, 200, releasedAvailability.data?.error?.message);
  assert.equal(releasedAvailability.data.items.some((item) => item.roomId === body.roomId), true);
  const rejectedLedger = await request(`/payments?reservationId=${rejectedId}`, { token: staff });
  assert.equal(rejectedLedger.status, 200, rejectedLedger.data?.error?.message);
  assert.deepEqual(rejectedLedger.data.items, []);

  // İptal edilen rezervasyonun ardından alınan bağımsız tutma da envanteri korumalı.
  const nextHold = await request('/booking/holds', { method: 'POST', token, body: {
    ...body, services: [{ serviceId: service.id, quantity: 2 }],
  } });
  assert.equal(nextHold.status, 201, nextHold.data?.error?.message);
  assert.notEqual(nextHold.data.hold.id, held.data.hold.id);
  const staffAvailability = await request(
    `/reservations/availability?checkIn=${checkIn}&checkOut=${checkOut}&roomTypeId=${roomType.id}`,
    { token: staff },
  );
  assert.equal(staffAvailability.status, 200, staffAvailability.data?.error?.message);
  assert.equal(staffAvailability.data.items.some((item) => item.id === body.roomId), false);
  const stillBlocked = await request('/reservations', {
    method: 'POST', token: staff, body: { ...body, guestId: user.guestId },
  });
  assert.equal(stillBlocked.status, 409, stillBlocked.data?.error?.message);

  const nextConfirmation = await request(`/booking/holds/${nextHold.data.hold.id}/confirm`, { method: 'POST', token });
  assert.equal(nextConfirmation.status, 200, nextConfirmation.data?.error?.message);
  assert.equal(nextConfirmation.data.reservation.status, 'Beklemede');
  const reservationId = nextConfirmation.data.reservation.id;
  assert.notEqual(reservationId, rejectedId);
  const beforeApprovalLedger = await request(`/payments?reservationId=${reservationId}`, { token: staff });
  assert.equal(beforeApprovalLedger.status, 200, beforeApprovalLedger.data?.error?.message);
  assert.deepEqual(beforeApprovalLedger.data.items, []);

  const prematurePayment = await request('/payments', {
    method: 'POST', token: staff, body: { reservationId, amount: 1, paymentMethod: 'Nakit' },
  });
  assert.equal(prematurePayment.status, 409, prematurePayment.data?.error?.message);

  const approvals = await Promise.all([
    request(`/reservations/${reservationId}/approve`, { method: 'POST', token: staff }),
    request(`/reservations/${reservationId}/approve`, { method: 'POST', token: staff }),
  ]);
  for (const result of approvals) assert.equal(result.status, 200, result.data?.error?.message);
  const approvedDetail = await request(`/reservations/${reservationId}`, { token: staff });
  assert.equal(approvedDetail.status, 200, approvedDetail.data?.error?.message);
  assert.equal(approvedDetail.data.reservation.status, 'Onaylandi');
  const approvalLedger = await request(`/payments?reservationId=${reservationId}`, { token: staff });
  assert.equal(approvalLedger.status, 200, approvalLedger.data?.error?.message);
  assert.equal(approvalLedger.data.items.length, 1);
  assert.equal(approvalLedger.data.items[0].amount, nextHold.data.hold.totalPrice);
  const customerHistory = await request('/booking/reservations', { token });
  assert.equal(customerHistory.status, 200, customerHistory.data?.error?.message);
  assert.equal(customerHistory.data.items.find((item) => item.id === reservationId)?.status, 'Onaylandi');

  const beforeArrival = await request('/reports/today-arrivals', { token: staff });
  assert.equal(beforeArrival.status, 200, beforeArrival.data?.error?.message);
  const planned = beforeArrival.data.items.find((item) => item.reservationId === reservationId);
  assert.ok(planned, 'The approved booking appears in today’s arrivals.');
  assert.equal(planned.guestFullName, 'Demo Test');
  assert.equal(planned.roomNumber, freshRoomNumber);
  assert.equal(planned.plannedArrivalDate, checkIn);
  assert.equal(planned.actualArrivalTime, null);
  assert.equal(planned.reservationCode, nextConfirmation.data.reservation.code);

  const stay = await request('/stays/check-in', { method: 'POST', token: staff, body: { reservationId } });
  assert.equal(stay.status, 201, stay.data?.error?.message);
  const stayId = stay.data.stay.id;
  const afterArrival = await request('/reports/today-arrivals', { token: staff });
  assert.equal(afterArrival.status, 200, afterArrival.data?.error?.message);
  const arrived = afterArrival.data.items.find((item) => item.reservationId === reservationId);
  assert.equal(arrived?.stayId, stayId);
  assert.ok(arrived.actualArrivalTime, 'Check-in records a real arrival time.');
  const duplicate = await request('/stays/check-in', { method: 'POST', token: staff, body: { reservationId } });
  assert.equal(duplicate.status, 409, duplicate.data?.error?.message);
  const detail = await request(`/stays/${stayId}`, { token: staff });
  assert.equal(detail.status, 200, detail.data?.error?.message);
  assert.equal(detail.data.services.length, 1);
  assert.equal(detail.data.services[0].quantity, 2);
  assert.equal(detail.data.services[0].unitPrice, service.unitPrice);
  const settled = await request(`/stays/${stayId}/check-out`, { method: 'POST', token: staff, body: { paymentMethod: 'Nakit' } });
  assert.equal(settled.status, 200, settled.data?.error?.message);
  assert.equal(settled.data.checkout.totalAmount, nextHold.data.hold.totalPrice);
  assert.equal(settled.data.checkout.previousPaid, nextHold.data.hold.totalPrice);
  assert.equal(settled.data.checkout.balancePaid, 0);
  assert.equal(settled.data.checkout.paymentId, null);
  const ledger = await request(`/payments?reservationId=${reservationId}`, { token: staff });
  assert.equal(ledger.status, 200, ledger.data?.error?.message);
  assert.equal(ledger.data.items.length, 1);
  assert.equal(ledger.data.items[0].amount, nextHold.data.hold.totalPrice);
  assert.equal(ledger.data.items[0].id, approvalLedger.data.items[0].id);
});
