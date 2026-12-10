import 'server-only';

import { PoolClient } from 'pg';

import { SCHEMA } from '../schema';
import { createClient } from '../supabase-server';
import { SeikyuMeisai } from '../types/t-seikyu-meisai-type';

export const insertBillMeisai = async (data: SeikyuMeisai[], connection: PoolClient) => {
  if (!data || Object.keys(data).length === 0) {
    throw new Error('請求明細が空です。');
  }
  const billHeadCols = Object.keys(data[0]) as (keyof (typeof data)[0])[];
  const billValues = data.flatMap((d) => billHeadCols.map((c) => d[c] ?? null));
  const placeholders = data
    .map((_, rowIndex) => {
      const start = rowIndex * billHeadCols.length + 1;
      const group = Array.from({ length: billHeadCols.length }, (_, colIndex) => `$${start + colIndex}`);
      return `(${group.join(',')})`;
    })
    .join(',');

  const query = `
      INSERT INTO
        ${SCHEMA}.t_seikyu_meisai (${billHeadCols.join(',')})
      VALUES 
        ${placeholders}
    `;
  try {
    await connection.query(query, billValues);
  } catch (e) {
    throw new Error('[insertBillMeisai] DBエラー:', { cause: e });
  }
};

/**
 * t_seikyu_meisaiのデータを比較して差分を更新する関数
 * @param data 更新するデータ
 * @param connection トランザクション
 * @returns 更新した明細のID
 */
export const updateBillMeisai = async (data: SeikyuMeisai[], connection: PoolClient) => {
  if (!data || data.length === 0) {
    throw new Error('請求明細ヘッダーが空です。');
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
    INSERT INTO ${SCHEMA}.t_seikyu_meisai (${updateMeisaiCols.join(',')})
    VALUES ${updatePlaceholders}
    ON CONFLICT (seikyu_head_id, seikyu_meisai_head_id, seikyu_meisai_id)
    DO UPDATE SET ${upsetValues}
    RETURNING seikyu_meisai_id;
  `;
  try {
    // 更新処理実行
    await connection.query(updateQuery, updateMeisaiValues);
  } catch (e) {
    throw new Error('[updateBillMeisai] DBエラー:', { cause: e });
  }
};
/**
 * 請求ヘッドIDが一致する請求明細を取得する
 * @param id 請求ヘッドID
 * @returns 請求明細の配列
 */
export const selectBillMeisai = async (id: number) => {
  const supabase = await createClient();
  try {
    return await supabase
      .schema(SCHEMA)
      .from('t_seikyu_meisai')
      .select(
        'seikyu_meisai_id, seikyu_meisai_head_id, seikyu_head_id, seikyu_meisai_nam, meisai_qty, meisai_honbanbi_qty, meisai_tanka_amt'
      )
      .eq('seikyu_head_id', id)
      .order('dsp_ord_num');
  } catch (e) {
    throw new Error('[selectBillMeisai] DBエラー:', { cause: e });
  }
};

/**
 * 明細ヘッドごとの明細idの最大値を取得する（請求の保存で、新しい明細のidを振る）
 * @param seikyuMeisaiHeadIds 明細ヘッドidの配列
 * @param seikyuHeadId 請求ヘッドID
 * @param connection トランザクションの接続
 * @returns 明細ヘッドidと明細idの最大値の配列（明細の無い明細ヘッドは含まない）
 */
export const selectBillMeisaiMaxIds = async (
  seikyuMeisaiHeadIds: number[],
  seikyuHeadId: number,
  connection: PoolClient
) => {
  const query = `
    SELECT seikyu_meisai_head_id, MAX(seikyu_meisai_id) as max_id
    FROM ${SCHEMA}.t_seikyu_meisai
    WHERE seikyu_meisai_head_id = ANY($1::bigint[]) AND seikyu_head_id = $2
    GROUP BY seikyu_meisai_head_id;
  `;
  try {
    const result = await connection.query<{ seikyu_meisai_head_id: number; max_id: number }>(query, [
      seikyuMeisaiHeadIds,
      seikyuHeadId,
    ]);
    return result.rows;
  } catch (e) {
    throw new Error('[selectBillMeisaiMaxIds] DBエラー:', { cause: e });
  }
};

/**
 * 請求の明細のキーを取得する（請求の保存で、画面から消えた明細を削除する）
 * @param seikyuHeadId 請求ヘッドID
 * @param connection トランザクションの接続
 * @returns 明細のキーの配列
 */
export const selectBillMeisaiKeys = async (seikyuHeadId: number | null | undefined, connection: PoolClient) => {
  try {
    const result = await connection.query<{
      seikyu_head_id: number;
      seikyu_meisai_head_id: number;
      seikyu_meisai_id: number;
    }>(
      `SELECT seikyu_head_id, seikyu_meisai_head_id, seikyu_meisai_id FROM ${SCHEMA}.t_seikyu_meisai WHERE seikyu_head_id = $1`,
      [seikyuHeadId]
    );
    return result.rows;
  } catch (e) {
    throw new Error('[selectBillMeisaiKeys] DBエラー:', { cause: e });
  }
};

/**
 * 明細ID合致するものをt_seikyu_meisaiから削除する関数
 * @param ids 削除する明細のIDの組み合わせの配列
 */
export const deleteBillMeisai = async (
  ids: {
    seikyu_head_id: number;
    seikyu_meisai_head_id: number;
    seikyu_meisai_id: number;
  }[],
  connection: PoolClient
) => {
  const placeholders = ids.map((_, i) => `($${i * 3 + 1}, $${i * 3 + 2}, $${i * 3 + 3})`).join(', ');
  const values = ids.flatMap((d) => [d.seikyu_head_id, d.seikyu_meisai_head_id, d.seikyu_meisai_id]);

  const query = `DELETE FROM ${SCHEMA}.t_seikyu_meisai WHERE (seikyu_head_id, seikyu_meisai_head_id, seikyu_meisai_id) IN (${placeholders})`;
  try {
    await connection.query(query, values);
  } catch (e) {
    throw new Error('[deleteBillMeisai] DBエラー:', { cause: e });
  }
};
