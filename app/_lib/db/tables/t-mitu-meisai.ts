import 'server-only';

import { PoolClient } from 'pg';

import { SCHEMA } from '../schema';
import { createClient } from '../supabase-server';
import { MituMeisai } from '../types/t-mitu-meisai-type';

export const insertQuotMeisai = async (data: MituMeisai[], connection: PoolClient) => {
  if (!data || Object.keys(data).length === 0) {
    throw new Error('見積明細が空です。');
  }
  const quotHeadCols = Object.keys(data[0]) as (keyof (typeof data)[0])[];
  const quotValues = data.flatMap((d) => quotHeadCols.map((c) => d[c] ?? null));
  const placeholders = data
    .map((_, rowIndex) => {
      const start = rowIndex * quotHeadCols.length + 1;
      const group = Array.from({ length: quotHeadCols.length }, (_, colIndex) => `$${start + colIndex}`);
      return `(${group.join(',')})`;
    })
    .join(',');

  const query = `
      INSERT INTO
        ${SCHEMA}.t_mitu_meisai (${quotHeadCols.join(',')})
      VALUES 
        ${placeholders}
    `;
  try {
    await connection.query(query, quotValues);
  } catch (e) {
    throw new Error('[insertQuotMeisai] DBエラー:', { cause: e });
  }
};

/**
 * t_mitu_meisaiのデータを比較して差分を更新する関数
 * @param data 更新するデータ
 * @param connection トランザクション
 * @returns 更新した明細のID
 */
export const updateQuotMeisai = async (data: MituMeisai[], connection: PoolClient) => {
  if (!data || data.length === 0) {
    throw new Error('見積明細ヘッダーが空です。');
  }
  const updateMeisaiCols = Object.keys(data[0]) as Array<keyof (typeof data)[0]>;
  const updateMeisaiValues = data.flatMap((d) => updateMeisaiCols.map((col) => d[col] ?? null));
  const updatePlaceholders = data
    .map((_, rowIndex) => {
      const start = rowIndex * updateMeisaiCols.length + 1;
      const group = Array.from({ length: updateMeisaiCols.length }, (_, colIndex) => `$${start + colIndex}`);
      return `(${group.join(',')})`;
    })
    .join(',');
  const upsetValues = updateMeisaiCols.map((col) => `${col} = EXCLUDED.${col}`).join(', ');
  const updateQuery = `
    INSERT INTO ${SCHEMA}.t_mitu_meisai (${updateMeisaiCols.join(',')})
    VALUES ${updatePlaceholders}
    ON CONFLICT (mitu_head_id, mitu_meisai_head_id, mitu_meisai_id)
    DO UPDATE SET ${upsetValues}
    RETURNING mitu_meisai_id;
  `;
  try {
    // 更新処理実行
    await connection.query(updateQuery, updateMeisaiValues);
  } catch (e) {
    throw new Error('[updateQuotMeisai] DBエラー:', { cause: e });
  }
};
/**
 * 見積ヘッドIDが一致する見積明細を取得する
 * @param id 見積ヘッドID
 * @returns 見積明細の配列
 */
export const selectQuotMeisai = async (id: number) => {
  const supabase = await createClient();
  try {
    return await supabase
      .schema(SCHEMA)
      .from('t_mitu_meisai')
      .select(
        'mitu_meisai_id, mitu_meisai_head_id, mitu_head_id, mitu_meisai_nam, meisai_qty, meisai_honbanbi_qty, meisai_tanka_amt, shokei_amt'
      )
      .eq('mitu_head_id', id)
      .order('dsp_ord_num');
  } catch (e) {
    throw new Error('[selectQuotMeisai] DBエラー:', { cause: e });
  }
};

/**
 * 明細ヘッドごとの明細idの最大値を取得する（見積の保存で、新しい明細のidを振る）
 * @param mituMeisaiHeadIds 明細ヘッドidの配列
 * @param mituHeadId 見積ヘッドID
 * @param connection トランザクションの接続
 * @returns 明細ヘッドidと明細idの最大値の配列（明細の無い明細ヘッドは含まない）
 */
export const selectQuotMeisaiMaxIds = async (
  mituMeisaiHeadIds: number[],
  mituHeadId: number,
  connection: PoolClient
) => {
  const query = `
    SELECT mitu_meisai_head_id, MAX(mitu_meisai_id) as max_id
    FROM ${SCHEMA}.t_mitu_meisai
    WHERE mitu_meisai_head_id = ANY($1::bigint[]) AND mitu_head_id = $2
    GROUP BY mitu_meisai_head_id;
  `;
  try {
    const result = await connection.query<{ mitu_meisai_head_id: number; max_id: number }>(query, [
      mituMeisaiHeadIds,
      mituHeadId,
    ]);
    return result.rows;
  } catch (e) {
    throw new Error('[selectQuotMeisaiMaxIds] DBエラー:', { cause: e });
  }
};

/**
 * 見積の明細のキーを取得する（見積の保存で、画面から消えた明細を削除する）
 * @param mituHeadId 見積ヘッドID
 * @param connection トランザクションの接続
 * @returns 明細のキーの配列
 */
export const selectQuotMeisaiKeys = async (mituHeadId: number | null | undefined, connection: PoolClient) => {
  try {
    const result = await connection.query<{
      mitu_head_id: number;
      mitu_meisai_head_id: number;
      mitu_meisai_id: number;
    }>(
      `SELECT mitu_head_id, mitu_meisai_head_id, mitu_meisai_id FROM ${SCHEMA}.t_mitu_meisai WHERE mitu_head_id = $1`,
      [mituHeadId]
    );
    return result.rows;
  } catch (e) {
    throw new Error('[selectQuotMeisaiKeys] DBエラー:', { cause: e });
  }
};

/**
 * 明細ID合致するものをt_mitu_meisaiから削除する関数
 * @param ids 削除する明細のIDの組み合わせの配列
 */
export const deleteQuotMeisai = async (
  ids: {
    mitu_head_id: number;
    mitu_meisai_head_id: number;
    mitu_meisai_id: number;
  }[],
  connection: PoolClient
) => {
  const placeholders = ids.map((_, i) => `($${i * 3 + 1}, $${i * 3 + 2}, $${i * 3 + 3})`).join(', ');
  const values = ids.flatMap((d) => [d.mitu_head_id, d.mitu_meisai_head_id, d.mitu_meisai_id]);

  const query = `DELETE FROM ${SCHEMA}.t_mitu_meisai WHERE (mitu_head_id, mitu_meisai_head_id, mitu_meisai_id) IN (${placeholders})`;
  try {
    await connection.query(query, values);
  } catch (e) {
    throw new Error('[deleteQuotMeisai] DBエラー:', { cause: e });
  }
};
