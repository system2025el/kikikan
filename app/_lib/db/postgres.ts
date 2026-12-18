import { Pool } from 'pg';

import { SCHEMA } from './schema';

const globalForPool = global as unknown as { pool?: Pool };

const createPool = () => {
  const p = new Pool({
    connectionString: process.env.DATABASE_URL,
  });
  // 待機中の接続が DB 側から切られたときの通知。受け口が無いと未処理の例外になり、プロセスが落ちる。
  // 切れた接続はプールが捨てるので、ログに出すだけでよい（実行中のクエリのエラーは呼び出し元に返る）
  p.on('error', (err) => {
    console.error('[pg pool] 待機中の接続でエラー:', err);
  });
  return p;
};

export const pool = globalForPool.pool ?? (globalForPool.pool = createPool());

export default pool;

/**
 * マテリアライズドビューのv_rfidを更新する関数
 */
export const refreshVRfid = async () => {
  try {
    // await をつけて確実に実行を待つ
    await pool.query(`refresh materialized view ${SCHEMA}.v_rfid;`);
  } catch (error) {
    // ログだけ残して、エラーは投げない（握り潰す）
    console.error('Materialized Viewの更新に失敗しました:', error);
  }
};
