import sql from 'mssql/msnodesqlv8';
import { env } from '../../config/env';

/**
 * Ekstensi tipe sql.config karena driver msnodesqlv8 mendukung properti
 * connectionString yang tidak dideklarasikan pada @types/mssql standar.
 */
type MsNodeSqlConfig = sql.config & {
  connectionString?: string;
};

/**
 * Mengamankan nilai string untuk ODBC connection string menggunakan kurung kurawal.
 */
function escapeOdbcValue(value: string): string {
  return `{${value.replace(/}/g, '}}')}}`;
}

/**
 * Menentukan target server untuk ODBC:
 * - Jika DB_PORT terisi, gunakan TCP eksplisit `<host>,<port>` (tanpa instanceName).
 * - Jika DB_PORT kosong dan DB_INSTANCE terisi, gunakan `<host>\<instance>`.
 * - Jika keduanya kosong, gunakan `<host>`.
 */
function buildServerTarget(): string {
  if (env.DB_PORT) {
    return `${env.DB_HOST},${env.DB_PORT}`;
  }
  if (env.DB_INSTANCE) {
    return `${env.DB_HOST}\\${env.DB_INSTANCE}`;
  }
  return env.DB_HOST;
}

function buildWindowsAuthConfig(): MsNodeSqlConfig {
  const serverTarget = buildServerTarget();
  const connectionString =
    [
      'Driver={ODBC Driver 18 for SQL Server}',
      `Server=${serverTarget}`,
      `Database=${env.DB_NAME}`,
      'Trusted_Connection=Yes',
      `Encrypt=${env.DB_ENCRYPT ? 'Yes' : 'No'}`,
      `TrustServerCertificate=${env.DB_TRUST_SERVER_CERTIFICATE ? 'Yes' : 'No'}`
    ].join(';') + ';';

  return {
    server: env.DB_HOST,
    database: env.DB_NAME,
    connectionString,
    connectionTimeout: env.DB_CONNECTION_TIMEOUT,
    requestTimeout: env.DB_REQUEST_TIMEOUT,
    pool: {
      min: env.DB_POOL_MIN,
      max: env.DB_POOL_MAX,
      idleTimeoutMillis: 30000
    }
  };
}

function buildSqlAuthConfig(): MsNodeSqlConfig {
  const user = env.DB_USER as string;
  const password = env.DB_PASSWORD as string;
  const serverTarget = buildServerTarget();

  // Menggunakan connectionString eksplisit agar msnodesqlv8 memakai ODBC Driver 18
  // dan menghormati Encrypt + TrustServerCertificate sesuai environment.
  const connectionString =
    [
      'Driver={ODBC Driver 18 for SQL Server}',
      `Server=${serverTarget}`,
      `Database=${env.DB_NAME}`,
      `UID=${escapeOdbcValue(user)}`,
      `PWD=${escapeOdbcValue(password)}`,
      `Encrypt=${env.DB_ENCRYPT ? 'Yes' : 'No'}`,
      `TrustServerCertificate=${env.DB_TRUST_SERVER_CERTIFICATE ? 'Yes' : 'No'}`
    ].join(';') + ';';

  return {
    server: env.DB_HOST,
    database: env.DB_NAME,
    connectionString,
    connectionTimeout: env.DB_CONNECTION_TIMEOUT,
    requestTimeout: env.DB_REQUEST_TIMEOUT,
    pool: {
      min: env.DB_POOL_MIN,
      max: env.DB_POOL_MAX,
      idleTimeoutMillis: 30000
    }
  };
}

function buildSqlConfig(): MsNodeSqlConfig {
  if (env.DB_AUTH === 'sql') {
    return buildSqlAuthConfig();
  }
  return buildWindowsAuthConfig();
}

let pool: sql.ConnectionPool | null = null;

export async function getDbPool(): Promise<sql.ConnectionPool> {
  if (pool?.connected) {
    return pool;
  }

  try {
    if (pool) {
      await pool.close();
      pool = null;
    }

    const sqlConfig = buildSqlConfig();
    pool = await new sql.ConnectionPool(sqlConfig).connect();

    const serverLabel = env.DB_PORT
      ? `${env.DB_HOST}:${env.DB_PORT}/${env.DB_NAME}`
      : env.DB_INSTANCE
        ? `${env.DB_HOST}\\${env.DB_INSTANCE}/${env.DB_NAME}`
        : `${env.DB_HOST}/${env.DB_NAME}`;

    console.log(`[Database] Connected: ${serverLabel} (auth=${env.DB_AUTH})`);

    return pool;
  } catch (error) {
    pool = null;
    const errMessage = error instanceof Error ? error.message : 'Unknown database error';
    console.error(`[Database] Connection failed (auth=${env.DB_AUTH}): ${errMessage}`);
    throw error;
  }
}

export async function closeDbPool(): Promise<void> {
  if (pool) {
    await pool.close();
    pool = null;
    console.log('[Database] Connection closed');
  }
}

export { sql as mssql };
