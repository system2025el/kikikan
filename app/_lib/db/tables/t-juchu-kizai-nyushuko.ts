import 'server-only';

import { PoolClient } from 'pg';

import { SCHEMA } from '../schema';
import { createClient } from '../supabase-server';
import { JuchuKizaiNyushuko } from '../types/t-juchu-kizai-nyushuko-type';

/**
 * 指定した場所・日時の入出庫日を持つ受注機材ヘッダーid取得（トランザクション内）
 * 画面を開いた後に入出庫日時・場所が変わっていないかの確認に使う
 * @param juchuHeadId 受注ヘッダーid
 * @param juchuKizaiHeadIds 確認する受注機材ヘッダーid
 * @param nyushukoShubetuId 入出庫種別id
 * @param nyushukoBashoId 入出庫場所id
 * @param nyushukoDat 入出庫日時
 * @param connection
 * @returns 一致した受注機材ヘッダーid
 */
export const selectJuchuKizaiNyushukoMatchTx = async (
  juchuHeadId: number,
  juchuKizaiHeadIds: number[],
  nyushukoShubetuId: number,
  nyushukoBashoId: number,
  nyushukoDat: string,
  connection: PoolClient
) => {
  const query = `
    SELECT
      juchu_kizai_head_id
    FROM
      ${SCHEMA}.t_juchu_kizai_nyushuko
    WHERE
      juchu_head_id = $1
      AND juchu_kizai_head_id = ANY($2::int[])
      AND nyushuko_shubetu_id = $3
      AND nyushuko_basho_id = $4
      AND nyushuko_dat = $5::timestamptz
  `;

  try {
    const result = await connection.query<{ juchu_kizai_head_id: number }>(query, [
      juchuHeadId,
      juchuKizaiHeadIds,
      nyushukoShubetuId,
      nyushukoBashoId,
      nyushukoDat,
    ]);
    return result.rows.map((r) => r.juchu_kizai_head_id);
  } catch (e) {
    throw new Error('[selectJuchuKizaiNyushukoMatchTx] DBエラー:', { cause: e });
  }
};

/**
 * 受注機材ヘッダーの入出庫場所id取得（トランザクション内）
 * @param juchuHeadId 受注ヘッダーid
 * @param juchuKizaiHeadId 受注機材ヘッダーid
 * @param nyushukoShubetuId 入出庫種別id（出庫 1 / 入庫 2）
 * @param connection
 * @returns 入出庫場所id
 */
export const selectJuchuKizaiNyushukoBashoIdsTx = async (
  juchuHeadId: number,
  juchuKizaiHeadId: number,
  nyushukoShubetuId: number,
  connection: PoolClient
) => {
  const query = `
    SELECT
      nyushuko_basho_id
    FROM
      ${SCHEMA}.t_juchu_kizai_nyushuko
    WHERE
      juchu_head_id = $1
      AND juchu_kizai_head_id = $2
      AND nyushuko_shubetu_id = $3
  `;

  try {
    const result = await connection.query<{ nyushuko_basho_id: number }>(query, [
      juchuHeadId,
      juchuKizaiHeadId,
      nyushukoShubetuId,
    ]);
    return result.rows.map((r) => r.nyushuko_basho_id);
  } catch (e) {
    throw new Error('[selectJuchuKizaiNyushukoBashoIdsTx] DBエラー:', { cause: e });
  }
};

/**
 * 受注機材入出庫データ取得
 * @param juchuHeadId 受注ヘッダーid
 * @param juchuKizaiHeadId 受注機材ヘッダーid
 * @returns 受注機材入出庫データ
 */
export const selectJuchuKizaiNyushuko = async (juchuHeadId: number, juchuKizaiHeadId: number) => {
  const supabase = await createClient();
  try {
    return await supabase
      .schema(SCHEMA)
      .from('t_juchu_kizai_nyushuko')
      .select('nyushuko_shubetu_id, nyushuko_basho_id, nyushuko_dat')
      .eq('juchu_head_id', juchuHeadId)
      .eq('juchu_kizai_head_id', juchuKizaiHeadId);
  } catch (e) {
    throw new Error('[selectJuchuKizaiNyushuko] DBエラー:', { cause: e });
  }
};

/**
 * 受注機材入出庫データ確認(入出庫場所指定あり)
 * @param confirmData 受注機材入出庫確認データ
 * @returns
 */
export const selectJuchuKizaiNyushukoConfirmSingle = async (data: {
  juchu_head_id: number;
  juchu_kizai_head_id: number;
  nyushuko_shubetu_id: number;
  nyushuko_basho_id: number;
}) => {
  const supabase = await createClient();
  try {
    return await supabase
      .schema(SCHEMA)
      .from('t_juchu_kizai_nyushuko')
      .select('*')
      .eq('juchu_head_id', data.juchu_head_id)
      .eq('juchu_kizai_head_id', data.juchu_kizai_head_id)
      .eq('nyushuko_shubetu_id', data.nyushuko_shubetu_id)
      .eq('nyushuko_basho_id', data.nyushuko_basho_id)
      .single();
  } catch (e) {
    throw new Error('[selectJuchuKizaiNyushukoConfirmSingle] DBエラー:', { cause: e });
  }
};

/**
 * 受注機材ヘッダーの入出庫場所と日時の一覧（入出庫場所指定なし。トランザクション内）
 * @param juchuHeadId 受注ヘッダーid
 * @param juchuKizaiHeadId 受注機材ヘッダーid
 * @param nyushukoShubetuId 入出庫種別id（出庫 1 / 入庫 2）
 * @param connection
 * @returns 入出庫場所id と入出庫日時（ISO 形式の文字列）
 */
export const selectJuchuKizaiNyushukoConfirmListTx = async (
  juchuHeadId: number,
  juchuKizaiHeadId: number,
  nyushukoShubetuId: number,
  connection: PoolClient
) => {
  const query = `
    SELECT
      nyushuko_basho_id,
      nyushuko_dat
    FROM
      ${SCHEMA}.t_juchu_kizai_nyushuko
    WHERE
      juchu_head_id = $1
      AND juchu_kizai_head_id = $2
      AND nyushuko_shubetu_id = $3
  `;

  try {
    const result = await connection.query<{ nyushuko_basho_id: number; nyushuko_dat: Date }>(query, [
      juchuHeadId,
      juchuKizaiHeadId,
      nyushukoShubetuId,
    ]);
    return result.rows.map((r) => ({
      nyushuko_basho_id: r.nyushuko_basho_id,
      nyushuko_dat: r.nyushuko_dat.toISOString(),
    }));
  } catch (e) {
    throw new Error('[selectJuchuKizaiNyushukoConfirmListTx] DBエラー:', { cause: e });
  }
};

/**
 * 親受注機材入出庫データ確認
 * @param confirmData 受注機材入出庫確認データ
 * @returns
 */
export const selectOyaJuchuKizaiNyushukoConfirm = async (
  data: {
    juchu_head_id: number;
    juchu_kizai_head_id: number;
    nyushuko_shubetu_id: number;
  },
  connection: PoolClient
) => {
  const query = `
    SELECT
      juchu_head_id,
      juchu_kizai_head_id,
      nyushuko_basho_id
    FROM 
      ${SCHEMA}.t_juchu_kizai_nyushuko
    WHERE
      juchu_head_id = $1
      AND juchu_kizai_head_id = (
        SELECT 
          oya_juchu_kizai_head_id 
        FROM 
          ${SCHEMA}.t_juchu_kizai_head 
        WHERE 
          juchu_head_id = $1 
          AND juchu_kizai_head_id = $2
      )
      AND nyushuko_shubetu_id = $3
  `;

  const values = [data.juchu_head_id, data.juchu_kizai_head_id, data.nyushuko_shubetu_id];
  try {
    return (await connection.query(query, values)).rows;
  } catch (e) {
    throw new Error('[selectOyaJuchuKizaiNyushukoConfirm] DBエラー:', { cause: e });
  }
};

/**
 * 受注機材入出庫新規追加
 * @param juchuKizaiHeadId 受注機材ヘッダーid
 * @param juchuKizaiHeadData 受注機材ヘッダーデータ
 * @param userNam ユーザー名
 * @returns
 */
export const insertJuchuKizaiNyushuko = async (data: JuchuKizaiNyushuko, connection: PoolClient) => {
  const cols = Object.keys(data);
  const values = Object.values(data);
  const placeholders = values.map((_, i) => `$${i + 1}`).join(', ');

  const query = `
      INSERT INTO
        ${SCHEMA}.t_juchu_kizai_nyushuko (${cols.join(',')})
      VALUES 
        (${placeholders})
    `;

  try {
    await connection.query(query, values);
  } catch (e) {
    throw new Error('[insertJuchuKizaiNyushuko] DBエラー:', { cause: e });
  }
};

/**
 * 受注機材入出庫更新
 * @param juchuKizaiHeadData 受注機材ヘッダーデータ
 * @param userNam ユーザー名
 * @returns
 */
export const updateJuchuKizaiNyushuko = async (data: JuchuKizaiNyushuko, connection: PoolClient) => {
  const whereKeys = ['juchu_head_id', 'juchu_kizai_head_id', 'nyushuko_shubetu_id', 'nyushuko_basho_id'] as const;

  const allKeys = Object.keys(data) as (keyof typeof data)[];

  const updateKeys = allKeys.filter((key) => !(whereKeys as readonly string[]).includes(key));

  if (updateKeys.length === 0) {
    throw new Error('No columns to update.');
  }

  const allValues: (string | number | null | undefined)[] = [];
  let placeholderIndex = 1;

  const setClause = updateKeys
    .map((key) => {
      allValues.push(data[key]);
      return `${key} = $${placeholderIndex++}`;
    })
    .join(', ');

  const whereClause = whereKeys
    .map((key) => {
      allValues.push(data[key]);
      return `${key} = $${placeholderIndex++}`;
    })
    .join(' AND ');

  const query = `
      UPDATE
        ${SCHEMA}.t_juchu_kizai_nyushuko
      SET
        ${setClause}
      WHERE
        ${whereClause}
    `;
  try {
    await connection.query(query, allValues);
  } catch (e) {
    throw new Error('[updateJuchuKizaiNyushuko] DBエラー:', { cause: e });
  }
};

export const deleteJuchuKizaiNyushuko = async (
  data: {
    juchu_head_id: number;
    juchu_kizai_head_id: number;
    nyushuko_shubetu_id: number;
    nyushuko_basho_id: number;
  },
  connection: PoolClient
) => {
  const whereKeys = Object.keys(data) as (keyof typeof data)[];

  if (whereKeys.length === 0) {
    throw new Error('DELETE conditions cannot be empty.');
  }

  const whereClause = whereKeys.map((key, index) => `${key} = $${index + 1}`).join(' AND ');

  const values = whereKeys.map((key) => data[key]);

  const query = `
    DELETE FROM
      ${SCHEMA}.t_juchu_kizai_nyushuko
    WHERE
      ${whereClause}
  `;

  try {
    await connection.query(query, values);
  } catch (e) {
    throw new Error('[deleteJuchuKizaiNyushuko] DBエラー:', { cause: e });
  }
};

export const deleteJuchuKizaiNyushukoFromOrder = async (
  juchuHeadId: number,
  juchuKizaiHeadId: number,
  connection: PoolClient
) => {
  const query = `
    DELETE FROM
      ${SCHEMA}.t_juchu_kizai_nyushuko
    WHERE
      juchu_head_id = $1
      AND juchu_kizai_head_id = $2
  `;

  const values = [juchuHeadId, juchuKizaiHeadId];

  try {
    await connection.query(query, values);
  } catch (e) {
    throw new Error('[deleteJuchuKizaiNyushukoFromOrder] DBエラー:', { cause: e });
  }
};
