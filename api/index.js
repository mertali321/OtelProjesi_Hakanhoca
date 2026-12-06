import { createApp } from '../src/app.js';
import { readConfig } from '../src/config/env.js';
import { createDatabasePool } from '../src/config/database.js';

let cachedApp = null;

function getApp() {
  if (!cachedApp) {
    const config = readConfig();
    const pool = createDatabasePool(config.database);
    cachedApp = createApp({ pool, auth: config.auth, onlineBookingEnabled: config.onlineBookingEnabled });
  }
  return cachedApp;
}

export default function handler(request, response) {
  return getApp()(request, response);
}
