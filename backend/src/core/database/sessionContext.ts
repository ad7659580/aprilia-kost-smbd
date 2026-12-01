import { mssql, getDbPool } from './pool';

export interface ActorContext {
  actorId: string | null;
  actorType: 'SUPER_ADMIN' | 'OWNER' | 'RESIDENT' | 'SYSTEM' | 'ANONYMOUS';
}

/**
 * Menjalankan operasi database di dalam koneksi fisik terisolasi dengan SESSION_CONTEXT
 * Menjamin pembersihan SESSION_CONTEXT (@value = NULL) pada blok finally agar tidak bocor di connection pool
 */
export async function withActorContext<T>(
  actor: ActorContext,
  operation: (transaction: mssql.Transaction) => Promise<T>
): Promise<T> {
  const pool = await getDbPool();
  const transaction = new mssql.Transaction(pool);

  await transaction.begin();

  try {
    // 1. Setel SESSION_CONTEXT pada koneksi fisik transaksi yang sama
    const setContextReq = new mssql.Request(transaction);
    setContextReq.input('actorId', mssql.UniqueIdentifier, actor.actorId);
    setContextReq.input('actorType', mssql.NVarChar(30), actor.actorType);
    await setContextReq.batch(`
      EXEC sys.sp_set_session_context @key = N'app_actor_id', @value = @actorId;
      EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = @actorType;
    `);

    // 2. Jalankan operasi bisnis
    const result = await operation(transaction);

    // 3. Bersihkan (Nullify) SESSION_CONTEXT sebelum commit
    const clearContextReq = new mssql.Request(transaction);
    await clearContextReq.batch(`
      EXEC sys.sp_set_session_context @key = N'app_actor_id', @value = NULL;
      EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = NULL;
    `);

    await transaction.commit();
    return result;
  } catch (error) {
    try {
      const rollbackReq = new mssql.Request(transaction);
      await rollbackReq.batch(`
        EXEC sys.sp_set_session_context @key = N'app_actor_id', @value = NULL;
        EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = NULL;
      `);
    } catch (_) {
      // Abaikan jika koneksi sudah terputus
    }

    try {
      await transaction.rollback();
    } catch (_) {
      // Abaikan jika transaksi sudah di-rollback oleh SQL Server
    }

    throw error;
  }
}
