import 'server-only';

import { PoolClient } from 'pg';

import { SCHEMA } from '../schema';
import { createClient } from '../supabase-server';
import { SeikyuDatJuchuKizai } from '../types/t-seikyu-date-juchu-kizai-type';

/**
 * トランザクション用：受注請求完了日テーブル t_seikyu_date_juchu_kizai を更新する関数
 *
 * 該当行を削除してから入れ直す。削除だけ確定すると未請求に戻ってしまうので、
 * 呼び出し側のトランザクションの中で実行する。
 * @param {SeikyuDatJuchuKizai} newData t_seikyu_date_juchu_kizaiの型
 * @param connection トランザクション
 */
export const upsertSeikyuDat = async (newData: SeikyuDatJuchuKizai, connection: PoolClient) => {
  const deleteQuery = `
    DELETE FROM
      ${SCHEMA}.t_seikyu_date_juchu_kizai
    WHERE
      juchu_head_id = $1 AND juchu_kizai_head_id = $2
  `;
  const cols = Object.keys(newData) as (keyof SeikyuDatJuchuKizai)[];
  const insertQuery = `
    INSERT INTO
      ${SCHEMA}.t_seikyu_date_juchu_kizai (${cols.join(',')})
    VALUES
      (${cols.map((_, index) => `$${index + 1}`).join(',')})
  `;
  try {
    await connection.query(deleteQuery, [newData.juchu_head_id, newData.juchu_kizai_head_id]);
    await connection.query(
      insertQuery,
      cols.map((c) => newData[c] ?? null)
    );
  } catch (e) {
    throw new Error('[upsertSeikyuDat] DBエラー:', { cause: e });
  }
};

/**
 * 受注請求完了日テーブル t_seikyu_date_juchu_kizai から該当行を削除する関数（未請求に戻す）
 * @param target 削除対象の受注ヘッドID・受注機材ヘッドID
 */
export const deleteSeikyuDat = async (target: { juchu_head_id: number; juchu_kizai_head_id: number }) => {
  const supabase = await createClient();
  try {
    return await supabase
      .schema(SCHEMA)
      .from('t_seikyu_date_juchu_kizai')
      .delete()
      .eq('juchu_head_id', target.juchu_head_id)
      .eq('juchu_kizai_head_id', target.juchu_kizai_head_id);
  } catch (e) {
    throw new Error('[deleteSeikyuDat] DBエラー:', { cause: e });
  }
};

/**
 * トランザクション用：受注請求完了日テーブル t_seikyu_date_juchu_kizai を更新する関数
 * @param {SeikyuDatJuchuKizai} newData t_seikyu_date_juchu_kizaiの型
 */
export const delAndInsertSeikyuDat = async (data: SeikyuDatJuchuKizai[], connection: PoolClient) => {
  if (!data || Object.keys(data).length === 0) {
    throw new Error('受注請求日時リストが空です。');
  }
  // select準備
  const selectPlaceholders = data
    .map((_, index) => {
      const start = index * 2 + 1;
      return `($${start}, $${start + 1})`;
    })
    .join(',');
  const selectValues = data.flatMap((v) => [v.juchu_head_id, v.juchu_kizai_head_id]);
  const selectQuery = `
  SELECT
    juchu_head_id, juchu_kizai_head_id, seikyu_dat
  FROM
    ${SCHEMA}.t_seikyu_date_juchu_kizai
  WHERE
    (juchu_head_id, juchu_kizai_head_id) IN (${selectPlaceholders})`;

  try {
    // もともとある場合の請求完了日を取得
    const { rows } = await connection.query(selectQuery, selectValues);
    const insertData = data.filter((d) => {
      const match = rows.find(
        (r) => d.juchu_head_id === r.juchu_head_id && d.juchu_kizai_head_id === r.juchu_kizai_head_id
      );
      return !match || new Date(d.seikyu_dat) > new Date(match.seikyu_dat);
    });

    if (insertData.length === 0) {
      return;
    }
    const deletePlaceholders = insertData
      .map((_, index) => {
        const start = index * 2 + 1;
        return `($${start}, $${start + 1})`;
      })
      .join(',');
    const deleteValues = insertData.flatMap((v) => [v.juchu_head_id, v.juchu_kizai_head_id]);
    const deleteQuery = `
    DELETE FROM
      ${SCHEMA}.t_seikyu_date_juchu_kizai
    WHERE
      (juchu_head_id, juchu_kizai_head_id) IN (${deletePlaceholders})
  `;
    // 削除処理実行
    await connection.query(deleteQuery, deleteValues);

    const insertCols = Object.keys(insertData[0]) as (keyof (typeof insertData)[0])[];
    const insertValues = insertData.flatMap((d) => insertCols.map((c) => d[c] ?? null));
    const insertPlaceholders = insertData
      .map((_, rowIndex) => {
        const start = rowIndex * insertCols.length + 1;
        const group = Array.from({ length: insertCols.length }, (_, colIndex) => `$${start + colIndex}`);
        return `(${group.join(',')})`;
      })
      .join(',');

    const insertQuery = `
        INSERT INTO
          ${SCHEMA}.t_seikyu_date_juchu_kizai (${insertCols.join(',')})
        VALUES 
          ${insertPlaceholders}
      `;
    // 実行
    await connection.query(insertQuery, insertValues);
  } catch (e) {
    throw new Error('[delAndInsertSeikyuDat] DBエラー:', { cause: e });
  }
};
