import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const eventSqlPath = path.join(rootDir, 'sql', '12_tablo_koruma_event.sql');
const mysqlInitPath = path.join(rootDir, 'docker', 'mysql-init.sh');
const composePath = path.join(rootDir, 'compose.yaml');

const PROTECTED_TABLES = [
  'IslemLog',
  'TemizlikKaydi',
  'SezonFiyati',
  'OdaTipiUcretsizHizmet',
  'RezervasyonOdaTalebi',
];

test('sql/12_tablo_koruma_event.sql kritik uc tablolar icin MySQL Event tanimlar', () => {
  const sql = fs.readFileSync(eventSqlPath, 'utf8');

  assert.match(sql, /DROP EVENT IF EXISTS ev_kritik_tablo_onarim;/);
  assert.match(sql, /CREATE EVENT ev_kritik_tablo_onarim/);
  assert.match(sql, /ON SCHEDULE EVERY 10 SECOND/);
  assert.match(sql, /ON COMPLETION PRESERVE/);
  assert.match(sql, /\bENABLE\b/);

  for (const table of PROTECTED_TABLES) {
    assert.match(
      sql,
      new RegExp(`TABLE_NAME\\s*=\\s*'${table}'`),
      `${table} icin information_schema.TABLES kontrolu eksik`,
    );
    assert.match(
      sql,
      new RegExp(`CREATE TABLE IF NOT EXISTS ${table}\\b`),
      `${table} icin CREATE TABLE IF NOT EXISTS tanimi eksik`,
    );
    assert.match(
      sql,
      new RegExp(`'tablo',\\s*'${table}'`),
      `${table} onarimi icin IslemLog kaydi eksik`,
    );
  }
});

test('docker/mysql-init.sh 12_tablo_koruma_event.sql dosyasini kurar ve DROP yetkisi vermez', () => {
  const initScript = fs.readFileSync(mysqlInitPath, 'utf8');

  assert.match(initScript, /run_sql < \/opt\/otel\/sql\/12_tablo_koruma_event\.sql/);
  assert.doesNotMatch(initScript, /GRANT\s+[^\n]*\bDROP\b/i);
  assert.doesNotMatch(initScript, /GRANT\s+[^\n]*\bEVENT\b/i);
});

test('compose.yaml MySQL 8.4 servisinde event-scheduler ozelligini acik tutar', () => {
  const compose = fs.readFileSync(composePath, 'utf8');

  assert.match(compose, /--event-scheduler=ON/);
});
