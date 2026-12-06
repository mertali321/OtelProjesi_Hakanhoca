import mysql from 'mysql2/promise';

export function createDatabasePool(databaseConfig) {
  const { connectionLimit = 10, ...restConfig } = databaseConfig;

  return mysql.createPool({
    ...restConfig,
    waitForConnections: true,
    connectionLimit,
    queueLimit: 20,
    connectTimeout: 5000,
    enableKeepAlive: true,
    multipleStatements: false,
    charset: 'utf8mb4',
  });
}

export { createDatabasePool as createPool };
