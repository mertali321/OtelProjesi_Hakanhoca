/**
 * Windows STM32 RFID Bridge (ST-Link SWD HOTPLUG & opsiyonel SERIAL modu)
 *
 * Kullanim:
 *   node scripts/rfidBridge.js
 *   node scripts/rfidBridge.js --dry-run
 *   node scripts/rfidBridge.js --test-uid AC:9F:1A:06
 *   node scripts/rfidBridge.js --dry-run --test-uid AC:9F:1A:06
 *
 * SWD modu yalnizca Node.js yerlesik modullerini kullanir (ek npm paketi gerektirmez).
 * SERIAL modu icin: npm install serialport @serialport/parser-readline
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const DEFAULT_API_URL = 'http://127.0.0.1:3003';
const DEFAULT_BRIDGE_KEY = 'rfid-local-demo-key';
const DEFAULT_MAP_PATH =
  'C:\\Users\\MertAliAlbayrak\\Desktop\\Stm32_ogrenme\\KartTarama\\Rfid\\Debug\\Rfid.map';
const DEFAULT_POLL_MS = 350;
const DEFAULT_DEBOUNCE_MS = 3000;
const UID_PATTERN = /^[0-9A-F]{2}(:[0-9A-F]{2}){3,6}$/;

/**
 * Ek paket gerektirmeden yerel .env dosyasini yukler (mevcut process.env uzerine yazmaz).
 */
function loadEnvFile(envPath) {
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    if (!key || Object.prototype.hasOwnProperty.call(process.env, key)) continue;
    let value = line.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

loadEnvFile(path.join(REPO_ROOT, '.env'));

function parseArgs(argv) {
  const args = {
    dryRun: false,
    testUid: null,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--dry-run') {
      args.dryRun = true;
    } else if (token === '--test-uid') {
      args.testUid = argv[i + 1] || '';
      i += 1;
    } else if (token.startsWith('--test-uid=')) {
      args.testUid = token.slice('--test-uid='.length);
    }
  }
  return args;
}

function getConfig() {
  const apiBase = (process.env.RFID_API_URL || DEFAULT_API_URL).replace(/\/+$/, '');
  const apiKey = process.env.RFID_BRIDGE_KEY || DEFAULT_BRIDGE_KEY;
  const pollMsRaw = Number(process.env.RFID_POLL_MS || DEFAULT_POLL_MS);
  const pollMs = Number.isFinite(pollMsRaw) && pollMsRaw >= 100 ? pollMsRaw : DEFAULT_POLL_MS;
  const debounceMsRaw = Number(process.env.RFID_DEBOUNCE_MS || DEFAULT_DEBOUNCE_MS);
  const debounceMs = Number.isFinite(debounceMsRaw) && debounceMsRaw >= 500 ? debounceMsRaw : DEFAULT_DEBOUNCE_MS;
  const mapPath = process.env.STM32_MAP_PATH || DEFAULT_MAP_PATH;
  const connectionMode = (process.env.CONNECTION_MODE || 'SWD').trim().toUpperCase();
  return {
    apiBase,
    scanUrl: `${apiBase}/api/v1/rfid/scan`,
    apiKey,
    pollMs,
    debounceMs,
    mapPath,
    connectionMode,
  };
}

function normalizeUid(raw) {
  const cleaned = String(raw || '').trim().toUpperCase();
  const uid = cleaned.startsWith('UID:') ? cleaned.slice(4).trim() : cleaned;
  if (!UID_PATTERN.test(uid)) return null;
  return uid;
}

function hexAddr(addr) {
  return `0x${addr.toString(16)}`;
}

function findCubeProgrammerCli() {
  if (process.env.STM32_CLI_PATH && fs.existsSync(process.env.STM32_CLI_PATH)) {
    return process.env.STM32_CLI_PATH;
  }

  const stRoot = 'C:\\ST';
  if (fs.existsSync(stRoot)) {
    let ides = [];
    try {
      ides = fs.readdirSync(stRoot).filter((d) => d.startsWith('STM32CubeIDE'));
    } catch {
      ides = [];
    }
    for (const ide of ides) {
      const pluginsDir = path.join(stRoot, ide, 'STM32CubeIDE', 'plugins');
      if (!fs.existsSync(pluginsDir)) continue;
      const matches = fs
        .readdirSync(pluginsDir)
        .filter((p) => p.startsWith('com.st.stm32cube.ide.mcu.externaltools.cubeprogrammer.win32_'));
      for (const m of matches) {
        const exe = path.join(pluginsDir, m, 'tools', 'bin', 'STM32_Programmer_CLI.exe');
        if (fs.existsSync(exe)) return exe;
      }
    }
  }

  return null;
}

function readSymbolAddresses(mapPath) {
  const content = fs.readFileSync(mapPath, 'utf8');
  const wanted = [
    'card_uid_hex',
    'card_read_count',
    'usb_rx_buf',
    'usb_rx_flag',
    'kart_yetkili',
    'backend_status',
  ];
  const symbols = {};
  for (const name of wanted) {
    const re = new RegExp(`^\\s*(0x[0-9a-fA-F]+)\\s+${name}\\s*$`, 'm');
    const match = content.match(re);
    if (match) {
      symbols[name] = parseInt(match[1], 16);
    }
  }
  return symbols;
}

function parseReadBytes(stdout) {
  const bytes = [];
  for (const line of stdout.split(/\r?\n/)) {
    const match = line.match(/^0x[0-9A-Fa-f]+\s*:\s*((?:[0-9A-Fa-f]{2}\s*)+)$/);
    if (match) {
      for (const hex of match[1].trim().split(/\s+/)) {
        bytes.push(parseInt(hex, 16));
      }
    }
  }
  return bytes;
}

function formatScanLog(uid, response) {
  const code = String(response?.code || '').toUpperCase();
  const room = response?.roomNumber ? ` | Oda: ${response.roomNumber}` : '';
  const guest = response?.guestName ? ` | Misafir: ${response.guestName}` : '';
  const msg = response?.message ? ` | ${response.message}` : '';

  if (code === 'ROOM_ENTER') {
    return `[ODAYA GIRIS]        OK   | UID: ${uid}${room}${guest}${msg}`;
  }
  if (code === 'AUTO_CHECKOUT') {
    return `[OTOMATIK CHECK-OUT] OK   | UID: ${uid}${room}${guest}${msg}`;
  }
  if (code === 'ROOM_EXIT_CHECKOUT_BLOCKED') {
    const warn = response?.autoCheckoutWarning ? ` (Uyari: ${response.autoCheckoutWarning})` : '';
    return `[ODADAN CIKIS]       OK   | UID: ${uid}${room}${guest}${msg}${warn}`;
  }
  if (code === 'ROOM_EXIT') {
    return `[ODADAN CIKIS]       OK   | UID: ${uid}${room}${guest}${msg}`;
  }
  if (code === 'MASTER_ACCESS') {
    const label = response?.label ? ` | Etiket: ${response.label}` : '';
    return `[MASTER ERISIM]      OK   | UID: ${uid}${label}${room}${msg}`;
  }
  if (code === 'ENROLL_CAPTURED') {
    return `[KART TANIMLAMA]     YAKALANDI | UID: ${uid}${msg}`;
  }
  if (response?.allowed) {
    return `[IZIN VERILDI]       OK   | UID: ${uid}${room}${guest}${msg}`;
  }
  return `[REDDEDILDI]         DENY | UID: ${uid}${room}${msg || ' | Erisim reddedildi'}`;
}

async function sendScanToBackend(config, uid) {
  const res = await fetch(config.scanUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-RFID-API-Key': config.apiKey,
    },
    body: JSON.stringify({ uid }),
  });

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const errMsg = data?.error || data?.message || `HTTP ${res.status}`;
    throw new Error(`Backend yaniti hatali (${res.status}): ${errMsg}`);
  }

  return data || { allowed: false, message: 'Bos yanit' };
}

async function resetCardReadCount(cli, sym) {
  await execFileAsync(
    cli,
    ['-c', 'port=SWD', 'mode=HOTPLUG', '-w32', hexAddr(sym.card_read_count), '0x00000000'],
    { timeout: 5000, windowsHide: true }
  );
  console.log("[SWD] STM32 card_read_count sayaci 0'a sifirlandi.");
}

async function writeResultToMcu(cli, sym, allowed) {
  if (!sym.kart_yetkili || !sym.backend_status) return;
  const args = ['-c', 'port=SWD', 'mode=HOTPLUG'];

  if (sym.usb_rx_buf && sym.usb_rx_flag) {
    if (allowed) {
      args.push('-w32', hexAddr(sym.usb_rx_buf), '0x00004B4F'); // "OK\0\0"
    } else {
      args.push('-w32', hexAddr(sym.usb_rx_buf), '0x594E4544'); // "DENY"
      args.push('-w8', hexAddr(sym.usb_rx_buf + 4), '0x00');
    }
    args.push('-w8', hexAddr(sym.usb_rx_flag), '0x01');
  }

  args.push('-w8', hexAddr(sym.kart_yetkili), allowed ? '0x01' : '0x00');
  args.push('-w8', hexAddr(sym.backend_status), allowed ? '0x01' : '0x02');

  await execFileAsync(cli, args, { timeout: 5000, windowsHide: true });
}

function isStLinkUnavailable(err) {
  const msg = `${err?.stdout || ''} ${err?.stderr || ''} ${err?.message || ''}`;
  return (
    msg.includes('DEV_CONNECT_ERR') ||
    msg.includes('No ST-LINK') ||
    msg.includes('ST-LINK error')
  );
}

async function startSwdBridge(config) {
  const cli = findCubeProgrammerCli();
  if (!cli) {
    console.error(
      '[SWD] STM32_Programmer_CLI.exe bulunamadi. .env icine STM32_CLI_PATH ekleyebilirsiniz.'
    );
    process.exitCode = 1;
    return;
  }

  if (!fs.existsSync(config.mapPath)) {
    console.error(`[SWD] ${config.mapPath} bulunamadi. Once STM32CubeIDE icinde Build alin.`);
    process.exitCode = 1;
    return;
  }

  const sym = readSymbolAddresses(config.mapPath);
  if (!sym.card_uid_hex || !sym.card_read_count) {
    console.error('[SWD] Rfid.map icinde card_uid_hex veya card_read_count bulunamadi.');
    process.exitCode = 1;
    return;
  }

  const startAddr = Math.min(sym.card_uid_hex, sym.card_read_count);
  const endAddr = Math.max(sym.card_uid_hex + 16, sym.card_read_count + 4);
  const readLen = endAddr - startAddr;
  const uidOffset = sym.card_uid_hex - startAddr;
  const countOffset = sym.card_read_count - startAddr;

  console.log('[SWD] ST-Link SWD (HOTPLUG) koprusu baslatiliyor...');
  console.log(`[SWD] CLI: ${cli}`);
  console.log(`[SWD] Map: ${config.mapPath}`);
  console.log(`[SWD] Backend API: ${config.scanUrl}`);
  console.log(`[SWD] Izlenen adres: ${hexAddr(startAddr)} (${readLen} byte), aralik: ${config.pollMs}ms, debounce: ${config.debounceMs}ms`);
  console.log('[SWD] Not: STM32CubeIDE Debug aciksa kapatin (kirmizi kare), yoksa ST-Link mesgul olur.');

  let initialized = false;
  let lastCount = 0;
  let busyErrorShown = false;
  let running = false;
  // Kart okuyucuda tutuldugu surece art arda gelen ayni UID okumalarini tek okutma sayar.
  const lastSeenByUid = new Map();
  const debounceLoggedByUid = new Set();

  const poll = async () => {
    if (running) return;
    running = true;
    try {
      // Kopru her basladiginda (ve ST-Link'e ilk baglandiginda) sayaci 0'a sifirla.
      if (!initialized) {
        await resetCardReadCount(cli, sym);
        lastCount = 0;
        initialized = true;
        busyErrorShown = false;
        console.log('[SWD] Baglandi! Kart okutabilirsiniz...');
        return;
      }

      const { stdout } = await execFileAsync(
        cli,
        ['-c', 'port=SWD', 'mode=HOTPLUG', '-r8', hexAddr(startAddr), String(readLen)],
        { timeout: 5000, windowsHide: true }
      );

      const bytes = parseReadBytes(stdout);
      if (bytes.length < readLen) return;

      if (busyErrorShown) {
        console.log('[SWD] ST-Link tekrar baglandi!');
        busyErrorShown = false;
      }

      const count =
        bytes[countOffset] |
        (bytes[countOffset + 1] << 8) |
        (bytes[countOffset + 2] << 16) |
        (bytes[countOffset + 3] << 24);
      const countU32 = count >>> 0;

      // MCU calisma sirasinda elle resetlendiyse sayac geriye duser.
      if (countU32 < lastCount) {
        console.log(
          `[SWD] MCU reset algilandi (sayac ${lastCount} -> ${countU32}). Takip guncellendi.`
        );
        lastCount = countU32;
        return;
      }

      if (countU32 !== lastCount) {
        lastCount = countU32;

        const uidBytes = bytes.slice(uidOffset, uidOffset + 16);
        const nullIdx = uidBytes.indexOf(0);
        const rawUid = Buffer.from(nullIdx >= 0 ? uidBytes.slice(0, nullIdx) : uidBytes)
          .toString('ascii')
          .trim();

        const uid = normalizeUid(rawUid);
        if (!uid) {
          console.log(`[SWD] Okunan deger gecersiz UID: "${rawUid}"`);
          return;
        }

        const now = Date.now();
        const prevSeen = lastSeenByUid.get(uid) || 0;
        lastSeenByUid.set(uid, now);
        if (now - prevSeen < config.debounceMs) {
          if (!debounceLoggedByUid.has(uid)) {
            console.log(
              `[DEBOUNCE] ${uid} art arda okundu; karti kaldirip ${Math.round(config.debounceMs / 1000)} sn bekleyene kadar tekrar islenmeyecek.`
            );
            debounceLoggedByUid.add(uid);
          }
          return;
        }
        debounceLoggedByUid.delete(uid);

        let response;
        try {
          response = await sendScanToBackend(config, uid);
          console.log(formatScanLog(uid, response));
        } catch (apiErr) {
          console.error(`[API HATA] UID: ${uid} | ${apiErr.message}`);
          return;
        }

        try {
          await writeResultToMcu(cli, sym, Boolean(response.allowed));
        } catch (writeErr) {
          console.warn(`[SWD] MCU RAM geri yazma basarisiz: ${writeErr.message}`);
        }
      }
    } catch (err) {
      if (isStLinkUnavailable(err)) {
        if (!busyErrorShown) {
          console.warn(
            '[SWD] ST-Link mesgul veya bagli degil. CubeIDE Debug aciksa kapatip (kirmizi kare) bekleyin...'
          );
          busyErrorShown = true;
        }
      } else {
        console.error('[SWD HATA]', err.message);
      }
    } finally {
      running = false;
    }
  };

  await poll();
  setInterval(poll, config.pollMs);
}

async function startSerialBridge(config) {
  let serialportMod;
  let parserMod;
  try {
    serialportMod = await import('serialport');
    parserMod = await import('@serialport/parser-readline');
  } catch {
    console.error(
      '[SERIAL] "serialport" paketi yuklu degil. SERIAL modu icin su komutu calistirin:\n' +
        '  npm install serialport @serialport/parser-readline\n' +
        'Not: ST-Link SWD modu icin ek paket gerekmez (CONNECTION_MODE=SWD).'
    );
    process.exitCode = 1;
    return;
  }

  const { SerialPort } = serialportMod;
  const { ReadlineParser } = parserMod;

  const ports = await SerialPort.list();
  console.log(
    '[SERIAL] Mevcut COM portlari:',
    ports.map((p) => `${p.path} (${p.friendlyName || p.manufacturer || 'Bilinmiyor'})`).join(', ') || 'Yok'
  );

  const portPath = process.env.SERIAL_PORT || 'COM5';
  const baudRate = Number(process.env.SERIAL_BAUD || 115200);

  const port = new SerialPort({ path: portPath, baudRate, autoOpen: false });
  port.open((err) => {
    if (err) {
      console.error(`[SERIAL] ${portPath} acilamadi:`, err.message);
      return;
    }
    console.log(`[SERIAL] STM32 baglandi: ${portPath} @ ${baudRate}`);
    console.log(`[SERIAL] Backend API: ${config.scanUrl}`);
  });

  const lastSeenByUid = new Map();
  const parser = port.pipe(new ReadlineParser({ delimiter: '\n' }));
  parser.on('data', async (line) => {
    const trimmed = String(line || '').trim();
    if (!trimmed) return;
    const uid = normalizeUid(trimmed);
    if (!uid) return;
    const now = Date.now();
    const prevSeen = lastSeenByUid.get(uid) || 0;
    lastSeenByUid.set(uid, now);
    if (now - prevSeen < config.debounceMs) return;
    try {
      const response = await sendScanToBackend(config, uid);
      console.log(formatScanLog(uid, response));
      port.write(response.allowed ? 'OK\n' : 'DENY\n');
    } catch (err) {
      console.error('[SERIAL/API HATA]:', err.message);
      port.write('ERR\n');
    }
  });

  port.on('error', (err) => {
    console.error('[SERIAL HATA]:', err.message);
  });
}

async function runDryRun(config, testUid) {
  console.log('[DRY-RUN] Donanim baglantisi yapilmadan test modu calisiyor.');
  console.log(`[DRY-RUN] CONNECTION_MODE: ${config.connectionMode}`);
  console.log(`[DRY-RUN] RFID_API_URL: ${config.scanUrl}`);
  console.log(`[DRY-RUN] RFID_POLL_MS: ${config.pollMs}ms`);
  console.log(`[DRY-RUN] STM32_MAP_PATH: ${config.mapPath}`);

  const cli = findCubeProgrammerCli();
  console.log(`[DRY-RUN] STM32_Programmer_CLI: ${cli || 'BULUNAMADI'}`);

  if (fs.existsSync(config.mapPath)) {
    const sym = readSymbolAddresses(config.mapPath);
    console.log(
      '[DRY-RUN] Semboller:',
      Object.entries(sym)
        .map(([k, v]) => `${k}=${hexAddr(v)}`)
        .join(', ')
    );
    if (sym.card_read_count) {
      console.log(
        `[DRY-RUN] Baslangic reset komutu: -c port=SWD mode=HOTPLUG -w32 ${hexAddr(sym.card_read_count)} 0x00000000`
      );
    }
  } else {
    console.log('[DRY-RUN] Map dosyasi bulunamadi.');
  }

  if (testUid !== null) {
    const uid = normalizeUid(testUid);
    if (!uid) {
      console.error(`[DRY-RUN] Gecersiz --test-uid degeri: "${testUid}"`);
      process.exitCode = 1;
      return;
    }
    console.log(`[DRY-RUN] Ornek POST govdesi: ${JSON.stringify({ uid })}`);
    console.log('[DRY-RUN] Ornek header: X-RFID-API-Key: <tanimli>');
  }
}

async function runTestUid(config, rawUid) {
  const uid = normalizeUid(rawUid);
  if (!uid) {
    console.error(`[TEST-UID] Gecersiz UID: "${rawUid}" (Ornek: AC:9F:1A:06)`);
    process.exitCode = 1;
    return;
  }
  console.log(`[TEST-UID] ${config.scanUrl} adresine UID gonderiliyor: ${uid}`);
  try {
    const response = await sendScanToBackend(config, uid);
    console.log(formatScanLog(uid, response));
    console.log('[TEST-UID] Ham yanit:', JSON.stringify(response));
  } catch (err) {
    console.error(`[TEST-UID HATA] ${err.message}`);
    process.exitCode = 1;
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const config = getConfig();

  if (args.dryRun) {
    await runDryRun(config, args.testUid);
    return;
  }

  if (args.testUid !== null) {
    await runTestUid(config, args.testUid);
    return;
  }

  if (config.connectionMode === 'SERIAL') {
    await startSerialBridge(config);
  } else {
    await startSwdBridge(config);
  }
}

main();
