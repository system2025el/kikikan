import 'server-only';

import { Pool, PoolClient } from 'pg';

import { SAGYO_KBN_ID } from '@/app/_lib/constants';

import pool from '../postgres';
import { SCHEMA } from '../schema';
import { createClient } from '../supabase-server';
import { NyushukoDen } from '../types/t-nyushuko-den-type';

// ============================================================
// 基本（追加・更新・UPSERT・採番のロック）
// ============================================================

/**
 * 入出庫伝票新規追加
 * @param data 入出庫伝票データ
 * @returns
 */
export const insertNyushukoDen = async (data: NyushukoDen[], connection: PoolClient) => {
  if (!data || data.length === 0) {
    return;
  }

  const cols = Object.keys(data[0]) as (keyof (typeof data)[0])[];
  const values = data.flatMap((obj) => cols.map((col) => obj[col] ?? null));
  let placeholderIndex = 1;
  const placeholders = data
    .map(() => {
      const rowPlaceholders = cols.map(() => `$${placeholderIndex++}`);
      return `(${rowPlaceholders.join(', ')})`;
    })
    .join(', ');

  const query = `
    INSERT INTO
      ${SCHEMA}.t_nyushuko_den (${cols.join(',')})
    VALUES 
      ${placeholders}
  `;

  try {
    await connection.query(query, values);
  } catch (e) {
    throw new Error('[insertNyushukoDen] DBエラー:', { cause: e });
  }
};

/**
 * 入出庫伝票更新(受注機材明細画面の機材明細からの更新以外)
 * @param data 入出庫伝票データ
 * @returns
 */
export const updateNyushukoDen = async (data: NyushukoDen, connection: PoolClient) => {
  const whereKeys = [
    'juchu_head_id',
    'juchu_kizai_head_id',
    'juchu_kizai_meisai_id',
    'sagyo_kbn_id',
    'sagyo_id',
    'kizai_id',
  ] as const;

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
        ${SCHEMA}.t_nyushuko_den
      SET
        ${setClause}
      WHERE
        ${whereClause}
    `;
  try {
    await connection.query(query, allValues);
  } catch (e) {
    throw new Error('[updateNyushukoDen] DBエラー:', { cause: e });
  }
};

/**
 * 入出庫伝票更新(受注機材明細画面の機材明細からの更新)
 * 出庫（ピッキング・最終確認）は作業場所（sagyo_id）も条件にする。同じ明細id・機材の受注削除の行が別の場所に
 * あることがあり（読取画面を開いたまま出庫場所が変わり、元の明細idのまま元の場所に送信された行）、作業場所を
 * 見ないとその行まで新しい日時・場所に書き換えて主キーが重なるため。出庫の呼び出し元は場所の変わらない明細だけを渡す。
 * 入庫は明細の所属から作業場所を決め直して書き換えるので、作業場所を条件にしない。
 * @param data 入出庫伝票データ
 * @returns
 */
export const updateNyushukoDenFromKizaiMeisai = async (data: NyushukoDen, connection: PoolClient) => {
  const isShuko =
    data.sagyo_kbn_id === SAGYO_KBN_ID.shukoPicking || data.sagyo_kbn_id === SAGYO_KBN_ID.shukoConfirmation;
  const whereKeys: (keyof NyushukoDen)[] = [
    'juchu_head_id',
    'juchu_kizai_head_id',
    'juchu_kizai_meisai_id',
    'sagyo_kbn_id',
    'kizai_id',
    ...(isShuko ? (['sagyo_id'] as const) : []),
  ];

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
        ${SCHEMA}.t_nyushuko_den
      SET
        ${setClause}
      WHERE
        ${whereClause}
    `;
  try {
    await connection.query(query, allValues);
  } catch (e) {
    throw new Error('[updateNyushukoDenFromKizaiMeisai] DBエラー:', { cause: e });
  }
};

/**
 * 入出庫伝票UPSERT
 * @param data 入出庫伝票データ
 * @param connection
 */
export const upsertNyushukoDen = async (data: NyushukoDen[], connection: PoolClient) => {
  const cols = Object.keys(data[0]) as (keyof (typeof data)[0])[];

  // INSERT用の values 配列の生成
  const insertValues = data.flatMap((obj) => cols.map((col) => obj[col] ?? null));

  // INSERT用の placeholders を生成
  let placeholderIndex = 1;
  const placeholders = data
    .map(() => {
      const rowPlaceholders = cols.map(() => `$${placeholderIndex++}`);
      return `(${rowPlaceholders.join(', ')})`;
    })
    .join(', ');

  // UPDATE用の値を $ プレースホルダー用に準備(INSERT用プレースホルダーの続きの番号を使う)
  const updateTimestampPlaceholder = `$${placeholderIndex++}`;
  const updateUserPlaceholder = `$${placeholderIndex++}`;

  // 最終的な values 配列を作成(INSERT用の値配列 ...insertValues の後ろに、UPDATE用の値を追加)
  const values = [...insertValues, data[0].add_dat, data[0].add_user];

  // 競合キー(複合キー)の定義
  const conflictKeys = [
    'juchu_head_id',
    'juchu_kizai_head_id',
    'juchu_kizai_meisai_id',
    'sagyo_den_dat',
    'sagyo_kbn_id',
    'sagyo_id',
    'kizai_id',
  ];

  // UPDATE用の競合キー(複合キー)の定義
  const updateKeys = [
    'juchu_head_id',
    'juchu_kizai_head_id',
    'juchu_kizai_meisai_id',
    'sagyo_kbn_id',
    'sagyo_id',
    'kizai_id',
  ];

  // UPDATE対象列のリストを動的生成(競合キー、add_* 列、upd_* 列 を除く)
  const columnsToUpdate = cols.filter(
    (col) =>
      !updateKeys.includes(col as string) &&
      col !== 'add_dat' &&
      col !== 'add_user' &&
      col !== 'upd_dat' &&
      col !== 'upd_user'
  );

  // DO UPDATE SET 句のSQL文字列を生成
  const updateSetNormal = columnsToUpdate.map((col) => `${col as string} = EXCLUDED.${col as string}`).join(',\n    ');

  // upd_datとupd_userは別途作成
  const updateSetAudit = [`upd_dat = ${updateTimestampPlaceholder}`, `upd_user = ${updateUserPlaceholder}`].join(
    ',\n    '
  );

  // 最終的な UPSERT クエリの構築
  const query = `
    INSERT INTO
      ${SCHEMA}.t_nyushuko_den (${cols.join(',')})
    VALUES 
      ${placeholders}
    ON CONFLICT (${conflictKeys.join(', ')})
    DO UPDATE SET
      ${updateSetNormal ? updateSetNormal + ',\n    ' : ''}${updateSetAudit}
  `;

  try {
    await connection.query(query, values);
  } catch (e) {
    throw new Error('[upsertNyushukoDen] DBエラー:', { cause: e });
  }
};

/**
 * 入出庫伝票テーブルを、送信RPCと同時に採番しないようロックする（トランザクション内、COMMIT/ROLLBACK で解除）
 * 送信RPC（nyushuko_send_*）は冒頭で SHARE モードのロックを取ってから明細idを採番する。
 * SHARE ROW EXCLUSIVE はその SHARE とも、このモードどうしとも衝突するので、Web と RPC の採番が順番に行われる
 * （RPC は Web の COMMIT まで待ってから最新の最大値を読む。デッドロックにはならない）
 * @param connection
 */
export const lockNyushukoDenForNumberingTx = async (connection: PoolClient) => {
  try {
    await connection.query(`LOCK TABLE ${SCHEMA}.t_nyushuko_den IN SHARE ROW EXCLUSIVE MODE`);
  } catch (e) {
    throw new Error('[lockNyushukoDenForNumberingTx] DBエラー:', { cause: e });
  }
};

// ============================================================
// 削除（条件を変えただけのもの。中身は deleteDenWhere）
// ============================================================

/** 出庫（ピッキング・最終確認）の作業区分 */
const SHUKO_KBN = [SAGYO_KBN_ID.shukoPicking, SAGYO_KBN_ID.shukoConfirmation];

/** 入庫の作業区分 */
const NYUKO_KBN = [SAGYO_KBN_ID.nyukoCount];

/**
 * 入出庫伝票を条件で削除する（下の「条件を変えただけの削除関数」の共通処理）
 * 受注ヘッダー・受注機材ヘッダーは必ず条件に入れる（書き忘れで消す範囲が広がらないように）。それ以外は指定したものだけ入れる
 * @param fnName 呼び出し元の関数名（エラー文に使う）
 * @param cond 条件
 * @param cond.juchuKizaiMeisaiId 受注機材明細id
 * @param cond.kizaiIds 機材id（1件でも配列で渡す）
 * @param cond.sagyoKbnIds 作業区分（省略すると全作業区分）
 * @param cond.sagyoId 作業場所
 * @param cond.ctnOnly true ならコンテナ機材（m_kizai.ctn_flg = 1）の行だけ
 * @param connection
 */
const deleteDenWhere = async (
  fnName: string,
  cond: {
    juchuHeadId: number;
    juchuKizaiHeadId: number;
    juchuKizaiMeisaiId?: number;
    kizaiIds?: number[];
    sagyoKbnIds?: number[];
    sagyoId?: number;
    ctnOnly?: boolean;
  },
  connection: PoolClient
) => {
  const values: (number | number[])[] = [cond.juchuHeadId, cond.juchuKizaiHeadId];
  const where = ['d.juchu_head_id = $1', 'd.juchu_kizai_head_id = $2'];
  const add = (sql: (n: number) => string, value: number | number[]) => {
    values.push(value);
    where.push(sql(values.length));
  };
  // 条件は「キーを渡したか」で入れる。渡したのに値が空（取り損ね）のときは、条件を外すと消す範囲が広がるので例外にする
  const required = <T>(key: keyof typeof cond, value: T | null | undefined): T => {
    if (value === undefined || value === null) {
      throw new Error(`[${fnName}] 削除条件 ${String(key)} が空です`);
    }
    return value;
  };
  if ('juchuKizaiMeisaiId' in cond)
    add((n) => `d.juchu_kizai_meisai_id = $${n}`, required('juchuKizaiMeisaiId', cond.juchuKizaiMeisaiId));
  if ('kizaiIds' in cond) add((n) => `d.kizai_id = ANY($${n})`, required('kizaiIds', cond.kizaiIds));
  if ('sagyoKbnIds' in cond) add((n) => `d.sagyo_kbn_id = ANY($${n})`, required('sagyoKbnIds', cond.sagyoKbnIds));
  if ('sagyoId' in cond) add((n) => `d.sagyo_id = $${n}`, required('sagyoId', cond.sagyoId));
  if (cond.juchuHeadId == null || cond.juchuKizaiHeadId == null) {
    throw new Error(`[${fnName}] 削除条件の受注ヘッダー・受注機材ヘッダーが空です`);
  }
  if (cond.ctnOnly) where.push('k.kizai_id = d.kizai_id', 'k.ctn_flg = 1');

  const query = `
    DELETE FROM
      ${SCHEMA}.t_nyushuko_den AS d
    ${cond.ctnOnly ? `USING ${SCHEMA}.m_kizai AS k` : ''}
    WHERE
      ${where.join('\n      AND ')}
  `;

  try {
    await connection.query(query, values);
  } catch (e) {
    throw new Error(`[${fnName}] DBエラー:`, { cause: e });
  }
};

/**
 * 明細単位の削除条件（受注ヘッダー・受注機材ヘッダー・明細・機材）
 * @param data 伝票のキー
 * @returns deleteDenWhere の条件
 */
const toMeisaiCond = (data: {
  juchu_head_id: number;
  juchu_kizai_head_id: number;
  juchu_kizai_meisai_id: number;
  kizai_id: number;
}) => ({
  juchuHeadId: data.juchu_head_id,
  juchuKizaiHeadId: data.juchu_kizai_head_id,
  juchuKizaiMeisaiId: data.juchu_kizai_meisai_id,
  kizaiIds: [data.kizai_id],
});

/**
 * 受注機材ヘッダーの入出庫伝票をすべて削除（受注画面の削除処理で使う）
 */
export const deleteNyushukoDenFromOrder = async (
  juchuHeadId: number,
  juchuKizaiHeadId: number,
  connection: PoolClient
) => deleteDenWhere('deleteNyushukoDenFromOrder', { juchuHeadId, juchuKizaiHeadId }, connection);

/**
 * 入出庫伝票削除
 * @param juchuHeadId 受注ヘッダーid
 * @param juchuKizaiHeadId 受注機材ヘッダーid
 * @param juchuKizaiMeisaiIds 受注機材ヘッダーid
 * @returns
 */
export const deleteNyushukoDen = async (
  data: { juchu_head_id: number; juchu_kizai_head_id: number; juchu_kizai_meisai_id: number; kizai_id: number },
  connection: PoolClient
) => deleteDenWhere('deleteNyushukoDen', toMeisaiCond(data), connection);

/**
 * 出庫伝票削除
 * @param data 出庫伝票削除データ
 * @param connection
 */
export const deleteShukoDen = async (
  data: {
    juchu_head_id: number;
    juchu_kizai_head_id: number;
    juchu_kizai_meisai_id: number;
    kizai_id: number;
  },
  connection: PoolClient
) => deleteDenWhere('deleteShukoDen', { ...toMeisaiCond(data), sagyoKbnIds: SHUKO_KBN }, connection);

/**
 * 入庫伝票削除
 * @param data 入庫伝票削除データ
 * @param connection
 */
export const deleteNyukoDen = async (
  data: {
    juchu_head_id: number;
    juchu_kizai_head_id: number;
    juchu_kizai_meisai_id: number;
    kizai_id: number;
  },
  connection: PoolClient
) => deleteDenWhere('deleteNyukoDen', { ...toMeisaiCond(data), sagyoKbnIds: NYUKO_KBN }, connection);

/**
 * 入庫伝票削除(KICS/YARD)
 * @param data 入庫伝票削除データ
 * @param connection
 */
export const deleteKicsOrYardNyukoDen = async (
  data: {
    juchu_head_id: number;
    juchu_kizai_head_id: number;
    juchu_kizai_meisai_id: number;
    kizai_id: number;
    sagyo_id: number;
  },
  connection: PoolClient
) =>
  deleteDenWhere(
    'deleteKicsOrYardNyukoDen',
    { ...toMeisaiCond(data), sagyoKbnIds: NYUKO_KBN, sagyoId: data.sagyo_id },
    connection
  );

/**
 * KICS/YARD入庫伝票全削除
 * @param juchuHeadId 受注ヘッダーid
 * @param juchuKizaiHeadId 受注機材ヘッダーid
 * @param sagyoId 出庫区分ID
 * @param connection
 */
export const deleteAllKicsOrYardNyukoDen = async (
  juchuHeadId: number,
  juchuKizaiHeadId: number,
  sagyoId: number,
  connection: PoolClient
) =>
  deleteDenWhere(
    'deleteAllKicsOrYardNyukoDen',
    { juchuHeadId, juchuKizaiHeadId, sagyoKbnIds: NYUKO_KBN, sagyoId },
    connection
  );

/**
 * コンテナ1件の出庫伝票（ピッキング・最終確認）を削除（作業場所単位）
 * @param data 受注ヘッダーid、受注機材ヘッダーid、受注機材明細id、機材id
 * @param sagyoId 作業id（作業場所）
 * @param connection
 */
export const deleteShukoCtnDen = async (
  data: { juchuHeadId: number; juchuKizaiHeadId: number; juchuKizaiMeisaiId: number; kizaiId: number },
  sagyoId: number,
  connection: PoolClient
) =>
  deleteDenWhere(
    'deleteShukoCtnDen',
    {
      juchuHeadId: data.juchuHeadId,
      juchuKizaiHeadId: data.juchuKizaiHeadId,
      juchuKizaiMeisaiId: data.juchuKizaiMeisaiId,
      kizaiIds: [data.kizaiId],
      sagyoKbnIds: SHUKO_KBN,
      sagyoId,
    },
    connection
  );

/**
 * コンテナの出庫伝票（ピッキング・最終確認）を作業場所単位で全削除
 * @param juchuHeadId 受注ヘッダーid
 * @param juchuKizaiHeadId 受注機材ヘッダーid
 * @param sagyoId 作業id（作業場所）
 * @param connection
 */
export const deleteAllShukoCtnDenBasho = async (
  juchuHeadId: number,
  juchuKizaiHeadId: number,
  sagyoId: number,
  connection: PoolClient
) =>
  deleteDenWhere(
    'deleteAllShukoCtnDenBasho',
    { juchuHeadId, juchuKizaiHeadId, sagyoKbnIds: SHUKO_KBN, sagyoId, ctnOnly: true },
    connection
  );

/**
 * 指定したコンテナの出庫伝票（ピッキング・最終確認）を作業場所単位で削除
 */
export const deleteAllKicsOrYardShukoCtnDen = async (
  juchuHeadId: number,
  juchuKizaiHeadId: number,
  kizaiIds: number[],
  sagyoId: number,
  connection: PoolClient
) =>
  deleteDenWhere(
    'deleteAllKicsOrYardShukoCtnDen',
    { juchuHeadId, juchuKizaiHeadId, kizaiIds, sagyoKbnIds: SHUKO_KBN, sagyoId },
    connection
  );

// ============================================================
// 入庫（30）・到着
// ============================================================

/**
 * 親機材入庫伝票更新
 * @param data 入出庫伝票データ
 * @param connection
 */
export const updateOyaKizaiNyukoDen = async (data: NyushukoDen, connection: PoolClient) => {
  const query = `
    UPDATE
      ${SCHEMA}.t_nyushuko_den
    SET
      plan_qty = plan_qty - $1,
      upd_dat = $2,
      upd_user = $3
    WHERE
      juchu_head_id = $4
      AND juchu_kizai_head_id = (
        SELECT 
          oya_juchu_kizai_head_id 
        FROM 
          ${SCHEMA}.t_juchu_kizai_head 
        WHERE 
          juchu_head_id = $4 
          AND juchu_kizai_head_id = $5
      )
      AND sagyo_kbn_id = $6
      AND kizai_id = $7
      AND dsp_ord_num = $8
  `;

  const values = [
    data.plan_qty,
    data.upd_dat,
    data.upd_user,
    data.juchu_head_id,
    data.juchu_kizai_head_id,
    data.sagyo_kbn_id,
    data.kizai_id,
    data.dsp_ord_num,
  ];

  try {
    await connection.query(query, values);
  } catch (e) {
    throw new Error('[updateOyaKizaiNyukoDen] DBエラー:', { cause: e });
  }
};

/**
 * 親コンテナ入庫伝票更新
 * @param data 入出庫伝票データ
 * @param connection
 */
export const updateOyaCtnNyukoDen = async (data: NyushukoDen, connection: PoolClient) => {
  const query = `
    UPDATE
      ${SCHEMA}.t_nyushuko_den
    SET
      plan_qty = plan_qty - $1,
      upd_dat = $2,
      upd_user = $3
    WHERE
      juchu_head_id = $4
      AND juchu_kizai_head_id = (
        SELECT 
          oya_juchu_kizai_head_id 
        FROM 
          ${SCHEMA}.t_juchu_kizai_head 
        WHERE 
          juchu_head_id = $4 
          AND juchu_kizai_head_id = $5
      )
      AND sagyo_kbn_id = $6
      AND sagyo_id = $7
      AND kizai_id = $8
      AND dsp_ord_num = $9
  `;

  const values = [
    data.plan_qty,
    data.upd_dat,
    data.upd_user,
    data.juchu_head_id,
    data.juchu_kizai_head_id,
    data.sagyo_kbn_id,
    data.sagyo_id,
    data.kizai_id,
    data.dsp_ord_num,
  ];

  try {
    await connection.query(query, values);
  } catch (e) {
    throw new Error('[updateOyaCtnNyukoDen] DBエラー:', { cause: e });
  }
};

/**
 * 入庫伝票の「到着で親から引いた読取数」取得（入庫明細画面の到着・到着解除用）
 * @param juchuHeadId 受注ヘッダーid
 * @param juchuKizaiHeadIds 受注機材ヘッダーid
 * @param sagyoDenDat 作業日時（入庫日時）
 * @param sagyoId 作業id（入庫場所）
 * 行をロック（FOR UPDATE）してから読むので、同時に到着・到着解除されても後の処理は先の COMMIT 後の値を読む
 * （2人がほぼ同時に解除しても、親に二重に戻さない）
 * @param connection
 * @returns 入庫チェック（作業区分30）の行ごとの nyuko_fix_qty と、親の更新に使う列
 */
export const selectNyukoFixQty = async (
  juchuHeadId: number,
  juchuKizaiHeadIds: number[],
  sagyoDenDat: string,
  sagyoId: number,
  connection: PoolClient
) => {
  const query = `
    SELECT
      d.juchu_head_id
      ,d.juchu_kizai_head_id
      ,d.juchu_kizai_meisai_id
      ,d.kizai_id
      ,d.nyuko_fix_qty
      ,d.dsp_ord_num
      ,d.indent_num
      ,d.sagyo_den_dat
      ,d.sagyo_id
      ,COALESCE(k.ctn_flg, 0) AS ctn_flg
    FROM
      ${SCHEMA}.t_nyushuko_den AS d
    LEFT JOIN
      ${SCHEMA}.m_kizai AS k
    ON
      k.kizai_id = d.kizai_id
    WHERE
      d.juchu_head_id = $1
      AND d.juchu_kizai_head_id = ANY($2::int[])
      AND d.sagyo_kbn_id = 30
      AND d.sagyo_den_dat = $3::timestamptz
      AND d.sagyo_id = $4
    FOR UPDATE OF d
  `;

  try {
    const result = await connection.query<{
      juchu_head_id: number;
      juchu_kizai_head_id: number;
      juchu_kizai_meisai_id: number;
      kizai_id: number;
      nyuko_fix_qty: number | null;
      dsp_ord_num: number | null;
      indent_num: number | null;
      sagyo_den_dat: Date;
      sagyo_id: number;
      ctn_flg: number;
    }>(query, [juchuHeadId, juchuKizaiHeadIds, sagyoDenDat, sagyoId]);
    return result.rows;
  } catch (e) {
    throw new Error('[selectNyukoFixQty] DBエラー:', { cause: e });
  }
};

/**
 * 入庫伝票の「到着で親から引いた読取数」を消す（到着解除用）
 * @param juchuHeadId 受注ヘッダーid
 * @param juchuKizaiHeadIds 受注機材ヘッダーid
 * @param sagyoDenDat 作業日時（入庫日時）
 * @param sagyoId 作業id（入庫場所）
 * @param connection
 */
export const clearNyukoFixQty = async (
  juchuHeadId: number,
  juchuKizaiHeadIds: number[],
  sagyoDenDat: string,
  sagyoId: number,
  connection: PoolClient
) => {
  const query = `
    UPDATE
      ${SCHEMA}.t_nyushuko_den
    SET
      nyuko_fix_qty = NULL
    WHERE
      juchu_head_id = $1
      AND juchu_kizai_head_id = ANY($2::int[])
      AND sagyo_kbn_id = 30
      AND sagyo_den_dat = $3::timestamptz
      AND sagyo_id = $4
      AND nyuko_fix_qty IS NOT NULL
  `;

  try {
    await connection.query(query, [juchuHeadId, juchuKizaiHeadIds, sagyoDenDat, sagyoId]);
  } catch (e) {
    throw new Error('[clearNyukoFixQty] DBエラー:', { cause: e });
  }
};

/**
 * 受注明細の無い入庫伝票（sagyo_kbn_id = 30）取得（トランザクション内。返却・キープの明細追加時の採番用）
 * HT・ゲートが親機材として読んだ分を送ると、送信RPCは親の表示順で入庫伝票だけを作る（受注機材明細・受注コンテナ明細は無い）。
 * 返却・キープ明細で同じ機材を追加するときに、この伝票の明細idを使い回して合流させる（送信RPCの再利用と同じ考え方）
 * @param juchuHeadId 受注ヘッダーid
 * @param juchuKizaiHeadId 受注機材ヘッダーid
 * @param connection
 * @returns 明細id・機材id・表示順・コンテナフラグ
 */
export const selectNyukoDenWithoutMeisaiTx = async (
  juchuHeadId: number,
  juchuKizaiHeadId: number,
  connection: PoolClient
) => {
  const query = `
    SELECT DISTINCT
      d.juchu_kizai_meisai_id,
      d.kizai_id,
      d.dsp_ord_num,
      COALESCE(k.ctn_flg, 0) AS ctn_flg
    FROM
      ${SCHEMA}.t_nyushuko_den AS d
      INNER JOIN ${SCHEMA}.m_kizai AS k
        ON k.kizai_id = d.kizai_id
    WHERE
      d.juchu_head_id = $1
      AND d.juchu_kizai_head_id = $2
      AND d.sagyo_kbn_id = ${SAGYO_KBN_ID.nyukoCount}
      AND d.dsp_ord_num IS NOT NULL
      AND NOT EXISTS (
        SELECT
          1
        FROM
          ${SCHEMA}.t_juchu_kizai_meisai AS m
        WHERE
          m.juchu_head_id = d.juchu_head_id
          AND m.juchu_kizai_head_id = d.juchu_kizai_head_id
          AND m.juchu_kizai_meisai_id = d.juchu_kizai_meisai_id
          AND m.kizai_id = d.kizai_id
      )
      AND NOT EXISTS (
        SELECT
          1
        FROM
          ${SCHEMA}.t_juchu_ctn_meisai AS c
        WHERE
          c.juchu_head_id = d.juchu_head_id
          AND c.juchu_kizai_head_id = d.juchu_kizai_head_id
          AND c.juchu_kizai_meisai_id = d.juchu_kizai_meisai_id
          AND c.kizai_id = d.kizai_id
      )
    ORDER BY
      d.juchu_kizai_meisai_id
  `;

  try {
    return (
      await connection.query<{
        juchu_kizai_meisai_id: number;
        kizai_id: number;
        dsp_ord_num: number;
        ctn_flg: number;
      }>(query, [juchuHeadId, juchuKizaiHeadId])
    ).rows;
  } catch (e) {
    throw new Error('[selectNyukoDenWithoutMeisaiTx] DBエラー:', { cause: e });
  }
};

// ============================================================
// コンテナ
// ============================================================

/**
 * コンテナの出庫伝票（ピッキング・最終確認）の作業日時を更新（作業場所単位）
 * 出庫日時を変えたときに、伝票を削除せず日時だけ変えるために使う
 * @param juchuHeadId 受注ヘッダーid
 * @param juchuKizaiHeadId 受注機材ヘッダーid
 * @param sagyoId 作業id（作業場所）
 * @param sagyoDenDat 新しい作業日時
 * @param connection
 */
export const updateShukoCtnDenDat = async (
  juchuHeadId: number,
  juchuKizaiHeadId: number,
  sagyoId: number,
  sagyoDenDat: string,
  connection: PoolClient
) => {
  const query = `
    UPDATE
      ${SCHEMA}.t_nyushuko_den AS d
    SET
      sagyo_den_dat = $4
    FROM
      ${SCHEMA}.m_kizai AS k
    WHERE
      k.kizai_id = d.kizai_id
      AND k.ctn_flg = 1
      AND d.juchu_head_id = $1
      AND d.juchu_kizai_head_id = $2
      AND d.sagyo_id = $3
      AND d.sagyo_kbn_id = ANY($5)
  `;

  const values = [juchuHeadId, juchuKizaiHeadId, sagyoId, sagyoDenDat, [10, 20]];

  try {
    await connection.query(query, values);
  } catch (e) {
    throw new Error('[updateShukoCtnDenDat] DBエラー:', { cause: e });
  }
};

/**
 * コンテナの出庫チェック伝票（sagyo_kbn_id = 20）取得（トランザクション内。採番用）
 * @param juchuHeadId 受注ヘッダーid
 * @param juchuKizaiHeadId 受注機材ヘッダーid
 * @param connection
 * @returns 受注機材明細id、機材id、作業id、作業日時、表示順
 */
export const selectShukoCtnDenRowsTx = async (
  juchuHeadId: number,
  juchuKizaiHeadId: number,
  connection: PoolClient
) => {
  const query = `
    SELECT
      d.juchu_kizai_meisai_id,
      d.kizai_id,
      d.sagyo_id,
      d.sagyo_den_dat,
      d.dsp_ord_num
    FROM
      ${SCHEMA}.t_nyushuko_den AS d
      INNER JOIN ${SCHEMA}.m_kizai AS k
        ON k.kizai_id = d.kizai_id
        AND k.ctn_flg = 1
    WHERE
      d.juchu_head_id = $1
      AND d.juchu_kizai_head_id = $2
      AND d.sagyo_kbn_id = 20
  `;

  try {
    return (
      await connection.query<{
        juchu_kizai_meisai_id: number;
        kizai_id: number;
        sagyo_id: number;
        sagyo_den_dat: Date;
        dsp_ord_num: number | null;
      }>(query, [juchuHeadId, juchuKizaiHeadId])
    ).rows;
  } catch (e) {
    throw new Error('[selectShukoCtnDenRowsTx] DBエラー:', { cause: e });
  }
};

/**
 * コンテナの入庫伝票（sagyo_kbn_id = 30）を削除（コンテナ・入庫場所を指定）
 * @param juchuHeadId 受注ヘッダーid
 * @param juchuKizaiHeadId 受注機材ヘッダーid
 * @param targets 削除するコンテナ（受注機材明細id、機材id、作業id＝入庫場所）
 * @param connection
 */
export const deleteNyukoCtnDen = async (
  juchuHeadId: number,
  juchuKizaiHeadId: number,
  targets: { juchuKizaiMeisaiId: number; kizaiId: number; sagyoId: number }[],
  connection: PoolClient
) => {
  if (targets.length === 0) return;

  const query = `
    DELETE FROM
      ${SCHEMA}.t_nyushuko_den
    WHERE
      juchu_head_id = $1
      AND juchu_kizai_head_id = $2
      AND sagyo_kbn_id = 30
      AND (juchu_kizai_meisai_id, kizai_id, sagyo_id) IN (SELECT * FROM UNNEST($3::int[], $4::int[], $5::int[]))
  `;

  try {
    await connection.query(query, [
      juchuHeadId,
      juchuKizaiHeadId,
      targets.map((t) => t.juchuKizaiMeisaiId),
      targets.map((t) => t.kizaiId),
      targets.map((t) => t.sagyoId),
    ]);
  } catch (e) {
    throw new Error('[deleteNyukoCtnDen] DBエラー:', { cause: e });
  }
};

/**
 * コンテナの入庫伝票（sagyo_kbn_id = 30）の予定数を更新（コンテナ・入庫場所を指定）
 * @param juchuHeadId 受注ヘッダーid
 * @param juchuKizaiHeadId 受注機材ヘッダーid
 * @param juchuKizaiMeisaiId 受注機材明細id
 * @param kizaiId 機材id
 * @param sagyoId 作業id（入庫場所）
 * @param planQty 予定数
 * @param userNam ユーザー名
 * @param connection
 */
export const updateNyukoCtnDenPlanQty = async (
  juchuHeadId: number,
  juchuKizaiHeadId: number,
  juchuKizaiMeisaiId: number,
  kizaiId: number,
  sagyoId: number,
  planQty: number,
  userNam: string,
  connection: PoolClient
) => {
  const query = `
    UPDATE
      ${SCHEMA}.t_nyushuko_den
    SET
      plan_qty = $6,
      upd_dat = $7,
      upd_user = $8
    WHERE
      juchu_head_id = $1
      AND juchu_kizai_head_id = $2
      AND juchu_kizai_meisai_id = $3
      AND kizai_id = $4
      AND sagyo_id = $5
      AND sagyo_kbn_id = 30
  `;

  try {
    await connection.query(query, [
      juchuHeadId,
      juchuKizaiHeadId,
      juchuKizaiMeisaiId,
      kizaiId,
      sagyoId,
      planQty,
      new Date().toISOString(),
      userNam,
    ]);
  } catch (e) {
    throw new Error('[updateNyukoCtnDenPlanQty] DBエラー:', { cause: e });
  }
};

// ============================================================
// 受注削除・出庫場所の変更（実績のある伝票を予定数0で残す／空になったら消す）
// ============================================================

/**
 * 受注削除として予定数0で残す出庫伝票行の条件（d は対象の伝票行）
 * ・出庫（ピッキング・最終確認）で実績・補正がある
 * ・ピッキングの行は、同じ日時・場所の最終確認に実績・補正が無いときだけ
 * deleteNyushukoDenKeepResulted（明細の削除）と deleteShukoDenBashoKeepResulted（出庫場所の変更・準備日の削除）で共通
 * @param jizen true なら事前（事前ピッキング 80・事前最終確認 90）で同じ条件にする
 * @returns SQL の条件式
 */
const shukoKeepCondition = (jizen = false) => {
  const picking = jizen ? SAGYO_KBN_ID.jizenPicking : SAGYO_KBN_ID.shukoPicking;
  const confirmation = jizen ? SAGYO_KBN_ID.jizenConfirmation : SAGYO_KBN_ID.shukoConfirmation;
  return `
    d.sagyo_kbn_id IN (${picking}, ${confirmation})
    AND COALESCE(d.result_qty, 0) + COALESCE(d.result_adj_qty, 0) > 0
    AND NOT (
      d.sagyo_kbn_id = ${picking}
      AND EXISTS (
        SELECT
          1
        FROM
          ${SCHEMA}.t_nyushuko_den AS c
        WHERE
          c.juchu_head_id = d.juchu_head_id
          AND c.juchu_kizai_head_id = d.juchu_kizai_head_id
          AND c.juchu_kizai_meisai_id = d.juchu_kizai_meisai_id
          AND c.kizai_id = d.kizai_id
          AND c.sagyo_kbn_id = ${confirmation}
          AND c.sagyo_den_dat = d.sagyo_den_dat
          AND c.sagyo_id = d.sagyo_id
          AND COALESCE(c.result_qty, 0) + COALESCE(c.result_adj_qty, 0) > 0
      )
    )
  `;
};

/**
 * 入出庫伝票削除（出庫実績が残っている行は予定数0にして残す）
 *
 * 受注機材明細を削除しても、既にピッキングで読み取られている出庫伝票行は消さずに
 * 予定数0にして残す。差異（実績−予定）が過剰として検出されるため、出庫画面に
 * 「受注から削除された＝現物をカートから取り除くべきもの」として表示できる。
 * 実績のない出庫行と入庫行は従来どおり物理削除する。
 *
 * ピッキング（10）の行は、同じ日時・場所の最終確認（20）に実績・補正があれば残さず削除する。
 * 現物は最終確認まで進んでいるので、最終確認の段階で取り除けば足りる（ピッキングと最終確認の
 * 両方に残すと、それぞれで実績をクリアする二度手間になり、出発後もピッキングの△が残るため）。
 *
 * 事前（80/90）も同じ条件で予定数0にして残す（事前明細にも受注削除として出す。2026-11-19）。
 * 事前でタグ削除・補正を0にすると本番の同じ明細にも反映され、両方の伝票が空になれば消える。
 * 事前の受注削除の判定は「事前準備の行が無い」なので、明細の削除で事前準備の行を消せば受注削除になる。
 *
 * @param data 入出庫伝票削除データ
 * @param updDat 更新日時
 * @param updUser 更新者
 * @param connection
 */
export const deleteNyushukoDenKeepResulted = async (
  data: { juchu_head_id: number; juchu_kizai_head_id: number; juchu_kizai_meisai_id: number; kizai_id: number },
  updDat: string,
  updUser: string,
  connection: PoolClient
) => {
  const keys = [data.juchu_head_id, data.juchu_kizai_head_id, data.juchu_kizai_meisai_id, data.kizai_id];
  const keepCondition = `((${shukoKeepCondition()}) OR (${shukoKeepCondition(true)}))`;

  // 残す行は予定数0にする
  const updateQuery = `
    UPDATE
      ${SCHEMA}.t_nyushuko_den AS d
    SET
      plan_qty = 0
      ,upd_dat = $5
      ,upd_user = $6
    WHERE
      d.juchu_head_id = $1
      AND d.juchu_kizai_head_id = $2
      AND d.juchu_kizai_meisai_id = $3
      AND d.kizai_id = $4
      AND ${keepCondition}
  `;

  // それ以外（入庫行・実績のない出庫行・最終確認に実績があるピッキング行）は削除
  const deleteQuery = `
    DELETE FROM
      ${SCHEMA}.t_nyushuko_den AS d
    WHERE
      d.juchu_head_id = $1
      AND d.juchu_kizai_head_id = $2
      AND d.juchu_kizai_meisai_id = $3
      AND d.kizai_id = $4
      AND NOT (${keepCondition})
  `;

  try {
    await connection.query(updateQuery, [...keys, updDat, updUser]);
    await connection.query(deleteQuery, keys);
  } catch (e) {
    throw new Error('[deleteNyushukoDenKeepResulted] DBエラー:', { cause: e });
  }
};

/**
 * 出庫場所が変わった機材の、元の場所の出庫伝票（ピッキング・最終確認）を整理する（明細idは変えない）
 * - 残す条件（shukoKeepCondition）に当たる行：予定数0にして受注削除として残す
 * - それ以外の行（実績の無い行、最終確認に実績があるピッキングの行）：削除する
 *
 * 明細id・機材は変えないので、元の場所に戻したとき（K → Y → K）は、残した行がそのまま通常の行に戻り実績も引き継ぐ。
 * 受注削除かどうかは、出庫では「その場所の受注明細が無い」（明細の出庫場所も照合する）で判定するので、
 * 同じ明細idのままでも受注削除として扱われる（v_nyushuko_den2_lst・deleteEmptyNyushukoDen・updateDeletedShukoDenDat）。
 * 実績は deleteShukoResultBashoKeepDen で、伝票が無くなった分だけ削除する（この関数の後に呼ぶ）。
 *
 * 事前（jizen = true）では、準備日を消したとき・出庫場所を変えたときに事前の伝票（80/90）を同じ形で整理する。
 * 事前の受注削除は「事前準備の行（t_juchu_kizai_jizen）が無い、または明細の出庫場所が伝票の場所と違う」で判定する
 * （v_nyushuko_den2_lst・deleteEmptyNyushukoDen）。
 *
 * @param data 対象の明細（受注ヘッダーid・受注機材ヘッダーid・明細id・機材id）
 * @param oldSagyoId 変更前の出庫場所（事前では事前の伝票の作業場所＝明細の出庫場所）
 * @param updDat 更新日時
 * @param updUser 更新者
 * @param connection
 * @param jizen true なら事前（事前ピッキング 80・事前最終確認 90）の伝票を対象にする
 */
export const deleteShukoDenBashoKeepResulted = async (
  data: { juchu_head_id: number; juchu_kizai_head_id: number; juchu_kizai_meisai_id: number; kizai_id: number },
  oldSagyoId: number,
  updDat: string,
  updUser: string,
  connection: PoolClient,
  jizen = false
) => {
  const keys = [data.juchu_head_id, data.juchu_kizai_head_id, data.juchu_kizai_meisai_id, data.kizai_id, oldSagyoId];
  // 対象の作業区分（本番はピッキング・最終確認、事前は事前ピッキング・事前最終確認）
  const kbnList = jizen
    ? `${SAGYO_KBN_ID.jizenPicking}, ${SAGYO_KBN_ID.jizenConfirmation}`
    : `${SAGYO_KBN_ID.shukoPicking}, ${SAGYO_KBN_ID.shukoConfirmation}`;

  // 残す行は予定数0にする
  const updateQuery = `
    UPDATE
      ${SCHEMA}.t_nyushuko_den AS d
    SET
      plan_qty = 0
      ,upd_dat = $6
      ,upd_user = $7
    WHERE
      d.juchu_head_id = $1
      AND d.juchu_kizai_head_id = $2
      AND d.juchu_kizai_meisai_id = $3
      AND d.kizai_id = $4
      AND d.sagyo_id = $5
      AND ${shukoKeepCondition(jizen)}
  `;

  // 元の場所の出庫伝票のうち、残さない行は削除
  const deleteQuery = `
    DELETE FROM
      ${SCHEMA}.t_nyushuko_den AS d
    WHERE
      d.juchu_head_id = $1
      AND d.juchu_kizai_head_id = $2
      AND d.juchu_kizai_meisai_id = $3
      AND d.kizai_id = $4
      AND d.sagyo_id = $5
      AND d.sagyo_kbn_id IN (${kbnList})
      AND NOT (${shukoKeepCondition(jizen)})
  `;

  try {
    await connection.query(updateQuery, [...keys, updDat, updUser]);
    await connection.query(deleteQuery, keys);
  } catch (e) {
    throw new Error('[deleteShukoDenBashoKeepResulted] DBエラー:', { cause: e });
  }
};

/**
 * 出庫伝票（ピッキング・最終確認）を、作業場所の行があれば更新し、無ければ作る（1行）
 * 出庫場所を変えた明細の、新しい場所の伝票に使う。元の場所に戻したとき（K → Y → K）は、そこに同じ明細id・機材の
 * 受注削除の行（予定0・実績あり）が残っているので、作り直さずに予定数などを更新して通常の行に戻す（実績を引き継ぐ）。
 * 作業日時は主キーに入っているので ON CONFLICT ではなく、作業場所で探して UPDATE → 無ければ INSERT の順にする
 * （受注削除の行の日時が今の出庫日時とずれていても、同じ行を更新できるように）。
 * @param data 入出庫伝票データ（作業日時・作業場所は新しい値）
 * @param connection
 */
export const upsertShukoDenBasho = async (data: NyushukoDen, connection: PoolClient) => {
  const updateQuery = `
    UPDATE
      ${SCHEMA}.t_nyushuko_den
    SET
      plan_qty = $7
      ,sagyo_den_dat = $8
      ,dsp_ord_num = $9
      ,indent_num = $10
      ,upd_dat = $11
      ,upd_user = $12
    WHERE
      juchu_head_id = $1
      AND juchu_kizai_head_id = $2
      AND juchu_kizai_meisai_id = $3
      AND kizai_id = $4
      AND sagyo_kbn_id = $5
      AND sagyo_id = $6
  `;

  try {
    const { rowCount } = await connection.query(updateQuery, [
      data.juchu_head_id,
      data.juchu_kizai_head_id,
      data.juchu_kizai_meisai_id,
      data.kizai_id,
      data.sagyo_kbn_id,
      data.sagyo_id,
      data.plan_qty,
      data.sagyo_den_dat,
      data.dsp_ord_num,
      data.indent_num,
      data.add_dat,
      data.add_user,
    ]);
    if ((rowCount ?? 0) === 0) {
      await insertNyushukoDen([data], connection);
    }
  } catch (e) {
    throw new Error('[upsertShukoDenBasho] DBエラー:', { cause: e });
  }
};

/**
 * 受注削除で残した機材の出庫伝票（ピッキング・最終確認）の作業日時を更新（作業場所単位）
 * 出庫日時を変えたときに、受注明細の無い伝票も新しい日時に移して、新しい日時の出庫明細に「受注削除」として出す。
 * 通常の機材の伝票は画面の明細ごとに日時を更新しているため、受注明細が無いこの行は別に更新する必要がある。
 * 「その作業場所の受注明細が無い」で判定する（明細はあっても出庫場所が違う＝送信とのすれ違いで残った行も含む）。
 * コンテナ（受注コンテナ明細を持つ）は updateShukoCtnDenDat で更新するので対象外
 * @param juchuHeadId 受注ヘッダーid
 * @param juchuKizaiHeadId 受注機材ヘッダーid
 * @param sagyoId 作業id（作業場所）
 * @param sagyoDenDat 新しい作業日時
 * @param connection
 */
export const updateDeletedShukoDenDat = async (
  juchuHeadId: number,
  juchuKizaiHeadId: number,
  sagyoId: number,
  sagyoDenDat: string,
  connection: PoolClient
) => {
  const query = `
    UPDATE
      ${SCHEMA}.t_nyushuko_den AS d
    SET
      sagyo_den_dat = $4
    FROM
      ${SCHEMA}.m_kizai AS k
    WHERE
      k.kizai_id = d.kizai_id
      AND COALESCE(k.ctn_flg, 0) <> 1
      AND d.juchu_head_id = $1
      AND d.juchu_kizai_head_id = $2
      AND d.sagyo_id = $3
      AND d.sagyo_kbn_id = ANY($5)
      AND NOT EXISTS (
        SELECT
          1
        FROM
          ${SCHEMA}.t_juchu_kizai_meisai AS m
        WHERE
          m.juchu_head_id = d.juchu_head_id
          AND m.juchu_kizai_head_id = d.juchu_kizai_head_id
          AND m.juchu_kizai_meisai_id = d.juchu_kizai_meisai_id
          AND m.kizai_id = d.kizai_id
          AND m.shozoku_id = d.sagyo_id
      )
  `;

  const values = [juchuHeadId, juchuKizaiHeadId, sagyoId, sagyoDenDat, [10, 20]];

  try {
    await connection.query(query, values);
  } catch (e) {
    throw new Error('[updateDeletedShukoDenDat] DBエラー:', { cause: e });
  }
};

/**
 * 受注明細が存在せず、実績数・補正数が0になった入出庫伝票を削除
 *
 * 受注明細が無く実績も補正も0の伝票行は、どこからも参照されず表示する意味も無いので削除する。
 * 対象は2種類ある。
 * - deleteNyushukoDenKeepResulted で残した「受注から削除された」行（予定数0）。現場が現物を
 *   取り除いた時点で不要になる。
 * - ハンディが予定外に読み取って作った行（予定数に読取数が入る）。誤送信した場合に、出発して
 *   受注明細を作ってから消すのではなく、実績を消すだけで伝票ごと消せるようにする。
 * 予定数は種類によって0だったり読取数だったりするため、条件に含めない。
 *
 * 1つの明細は機材（t_juchu_kizai_meisai）とコンテナ（t_juchu_ctn_meisai）のどちらか
 * 一方にしか存在しないため、両方に無いことを確認すればコンテナも正しく判定できる。
 * 受注明細がある行（コンテナ片側0や数量0保存などの正当な数量0の行を含む）は削除されない。
 *
 * @param data 入出庫伝票データ
 * @param connection トランザクション中の PoolClient、または Pool
 * @returns 削除した場合true
 */
export const deleteEmptyNyushukoDen = async (
  data: {
    juchu_head_id: number;
    juchu_kizai_head_id: number;
    juchu_kizai_meisai_id: number;
    sagyo_kbn_id: number;
    sagyo_den_dat: string;
    sagyo_id: number;
    kizai_id: number;
  },
  connection: PoolClient | Pool
) => {
  const query = `
    DELETE FROM
      ${SCHEMA}.t_nyushuko_den AS d
    WHERE
      d.juchu_head_id = $1
      AND d.juchu_kizai_head_id = $2
      AND d.juchu_kizai_meisai_id = $3
      AND d.sagyo_kbn_id = $4
      AND d.sagyo_den_dat = $5
      AND d.sagyo_id = $6
      AND d.kizai_id = $7
      AND COALESCE(d.result_qty, 0) = 0
      AND COALESCE(d.result_adj_qty, 0) = 0
      -- 事前（80/90）は「事前準備の行が無い」で判定する（準備日を消しても受注明細は同じ場所に残るため）
      -- 事前準備の行があっても、明細の今の出庫場所が伝票の場所と違えば受注削除として扱う（出庫と同じ場所の照合。
      -- 準備日を消して元の場所に残した伝票が、場所を変えて準備日を付け直したときに残り続けないように。
      -- v_nyushuko_den2_lst の受注削除の判定と同じ）
      AND NOT EXISTS (
        SELECT
          1
        FROM
          ${SCHEMA}.t_juchu_kizai_jizen AS j
          JOIN ${SCHEMA}.t_juchu_kizai_meisai AS m
            ON m.juchu_head_id = j.juchu_head_id
            AND m.juchu_kizai_head_id = j.juchu_kizai_head_id
            AND m.juchu_kizai_meisai_id = j.juchu_kizai_meisai_id
            AND m.kizai_id = j.kizai_id
        WHERE
          d.sagyo_kbn_id IN (${SAGYO_KBN_ID.jizenPicking}, ${SAGYO_KBN_ID.jizenConfirmation})
          AND j.juchu_head_id = d.juchu_head_id
          AND j.juchu_kizai_head_id = d.juchu_kizai_head_id
          AND j.juchu_kizai_meisai_id = d.juchu_kizai_meisai_id
          AND j.kizai_id = d.kizai_id
          AND m.shozoku_id = d.sagyo_id
      )
      AND NOT EXISTS (
        SELECT
          1
        FROM
          ${SCHEMA}.t_juchu_kizai_meisai AS m
        WHERE
          d.sagyo_kbn_id NOT IN (${SAGYO_KBN_ID.jizenPicking}, ${SAGYO_KBN_ID.jizenConfirmation})
          AND m.juchu_head_id = d.juchu_head_id
          AND m.juchu_kizai_head_id = d.juchu_kizai_head_id
          AND m.juchu_kizai_meisai_id = d.juchu_kizai_meisai_id
          AND m.kizai_id = d.kizai_id
          -- 出庫は明細の出庫場所も照合する（明細はあっても出庫場所が変わった＝元の場所に残った受注削除の行を消せるように。
          -- v_nyushuko_den2_lst の受注削除の判定と同じ）
          AND (d.sagyo_kbn_id NOT IN (${SAGYO_KBN_ID.shukoPicking}, ${SAGYO_KBN_ID.shukoConfirmation}) OR m.shozoku_id = d.sagyo_id)
      )
      AND NOT EXISTS (
        SELECT
          1
        FROM
          ${SCHEMA}.t_juchu_ctn_meisai AS c
        WHERE
          c.juchu_head_id = d.juchu_head_id
          AND c.juchu_kizai_head_id = d.juchu_kizai_head_id
          AND c.juchu_kizai_meisai_id = d.juchu_kizai_meisai_id
          AND c.kizai_id = d.kizai_id
          AND c.shozoku_id = d.sagyo_id
      )
  `;

  const values = [
    data.juchu_head_id,
    data.juchu_kizai_head_id,
    data.juchu_kizai_meisai_id,
    data.sagyo_kbn_id,
    data.sagyo_den_dat,
    data.sagyo_id,
    data.kizai_id,
  ];

  try {
    const result = await connection.query(query, values);
    return (result.rowCount ?? 0) > 0;
  } catch (e) {
    throw new Error('[deleteEmptyNyushukoDen] DBエラー:', { cause: e });
  }
};

/**
 * 受注明細が無く、実績数・補正数が0になった入出庫伝票を、条件に合う伝票すべてについて削除する
 * 事前でのタグ削除・補正を本番（10/20）に反映したあと、本番側の受注削除の伝票が空になったら消すために使う
 * （本番のタグは機材単位で消すので、合体ヘッダーで別の明細の伝票が空になることもある）。
 * 削除するかどうかの判定は deleteEmptyNyushukoDen と同じ（受注明細がある伝票は残る）
 * @param cond 受注・作業区分・作業場所・機材は必須。作業日時・受注機材ヘッダー・明細は指定したときだけ絞る
 * @param connection
 */
export const deleteEmptyNyushukoDenMatching = async (
  cond: {
    juchu_head_id: number;
    sagyo_kbn_id: number;
    sagyo_id: number;
    kizai_id: number;
    sagyo_den_dat?: Date | string;
    juchu_kizai_head_id?: number;
    juchu_kizai_meisai_id?: number;
  },
  connection: PoolClient
) => {
  const query = `
    SELECT
      juchu_kizai_head_id
      ,juchu_kizai_meisai_id
      ,sagyo_den_dat
    FROM
      ${SCHEMA}.t_nyushuko_den
    WHERE
      juchu_head_id = $1
      AND sagyo_kbn_id = $2
      AND sagyo_id = $3
      AND kizai_id = $4
      AND ($5::timestamptz IS NULL OR sagyo_den_dat = $5)
      AND ($6::integer IS NULL OR juchu_kizai_head_id = $6)
      AND ($7::integer IS NULL OR juchu_kizai_meisai_id = $7)
      AND COALESCE(result_qty, 0) = 0
      AND COALESCE(result_adj_qty, 0) = 0
  `;
  const values = [
    cond.juchu_head_id,
    cond.sagyo_kbn_id,
    cond.sagyo_id,
    cond.kizai_id,
    cond.sagyo_den_dat ?? null,
    cond.juchu_kizai_head_id ?? null,
    cond.juchu_kizai_meisai_id ?? null,
  ];

  try {
    const { rows } = await connection.query<{
      juchu_kizai_head_id: number;
      juchu_kizai_meisai_id: number;
      sagyo_den_dat: Date;
    }>(query, values);
    for (const r of rows) {
      await deleteEmptyNyushukoDen(
        {
          juchu_head_id: cond.juchu_head_id,
          juchu_kizai_head_id: r.juchu_kizai_head_id,
          juchu_kizai_meisai_id: r.juchu_kizai_meisai_id,
          sagyo_kbn_id: cond.sagyo_kbn_id,
          sagyo_den_dat: r.sagyo_den_dat.toISOString(),
          sagyo_id: cond.sagyo_id,
          kizai_id: cond.kizai_id,
        },
        connection
      );
    }
  } catch (e) {
    throw new Error('[deleteEmptyNyushukoDenMatching] DBエラー:', { cause: e });
  }
};

// ============================================================
// 実績・補正の有無と件数（受注側の作業中の確認・警告）
// ============================================================

/**
 * 出庫実績または補正数がある機材の件数を取得
 *
 * 受注機材明細の削除確認ダイアログで「出庫準備中です」の警告を出すために使う。
 * ピッキング(10)と最終確認(20)の両方が対象。
 * deleteNyushukoDenKeepResulted が残す行とまったく同じ条件で数えるため、RFIDタグを
 * 付けられない機材で補正数だけ入っているケースも拾える。
 * 3つの配列は同じ長さで、同じ添字が1つの明細を表す。
 *
 * @param juchuHeadId 受注ヘッダーid
 * @param juchuKizaiHeadIds 受注機材ヘッダーidの配列
 * @param juchuKizaiMeisaiIds 受注機材明細idの配列
 * @param kizaiIds 機材idの配列
 * @returns 出庫実績または補正数がある機材の件数
 */
export const selectShukoResultDenKizaiCount = async (
  juchuHeadId: number,
  juchuKizaiHeadIds: number[],
  juchuKizaiMeisaiIds: number[],
  kizaiIds: number[]
) => {
  const query = `
    SELECT
      COUNT(DISTINCT (d.juchu_kizai_head_id, d.juchu_kizai_meisai_id, d.kizai_id))::integer AS kizai_cnt
    FROM
      ${SCHEMA}.t_nyushuko_den AS d
      JOIN unnest($2::integer[], $3::integer[], $4::integer[])
        AS k(juchu_kizai_head_id, juchu_kizai_meisai_id, kizai_id)
        ON d.juchu_kizai_head_id = k.juchu_kizai_head_id
        AND d.juchu_kizai_meisai_id = k.juchu_kizai_meisai_id
        AND d.kizai_id = k.kizai_id
    WHERE
      d.juchu_head_id = $1
      AND d.sagyo_kbn_id = ANY($5)
      AND COALESCE(d.result_qty, 0) + COALESCE(d.result_adj_qty, 0) > 0
  `;

  const values = [
    juchuHeadId,
    juchuKizaiHeadIds,
    juchuKizaiMeisaiIds,
    kizaiIds,
    // 事前（80/90）の実績・補正も含める（事前の伝票も受注削除として残る）
    [
      SAGYO_KBN_ID.shukoPicking,
      SAGYO_KBN_ID.shukoConfirmation,
      SAGYO_KBN_ID.jizenPicking,
      SAGYO_KBN_ID.jizenConfirmation,
    ],
  ];

  try {
    return (await pool.query(query, values)).rows;
  } catch (e) {
    throw new Error('[selectShukoResultDenKizaiCount] DBエラー:', { cause: e });
  }
};

/**
 * 数量を変えた明細のうち、出庫の伝票に実績または補正数がある機材の件数を取得
 *
 * 受注機材明細（メイン・キープ）の保存前に「出庫準備中です」の警告を出すために使う。
 * 数量変更（plan_chg_flg）のトリガーが立てる条件（変える前の読取数＋補正数が1以上）と同じ条件で数える。
 * 明細ごとに、本番の数量（受注数・予備数・キープ数）を変えたならピッキング(10)・最終確認(20)、
 * 事前数を変えたなら事前ピッキング(80)・事前最終確認(90)の伝票を見る。
 * 伝票の場所は明細の出庫場所と照合する（出庫場所を変えて元の場所に残した受注削除の行を数えないため）。
 * 5つの配列は同じ長さで、同じ添字が1つの対象を表す（同じ明細を本番・事前の両方で渡してもよい。1件と数える）。
 *
 * @param juchuHeadId 受注ヘッダーid
 * @param juchuKizaiHeadIds 受注機材ヘッダーidの配列
 * @param juchuKizaiMeisaiIds 受注機材明細idの配列
 * @param kizaiIds 機材idの配列
 * @param shozokuIds 明細の出庫場所の配列
 * @param jizenFlgs 事前の伝票を見るか（false は本番）の配列
 * @returns 実績または補正数がある機材の件数
 */
export const selectPlanChangedResultKizaiCount = async (
  juchuHeadId: number,
  juchuKizaiHeadIds: number[],
  juchuKizaiMeisaiIds: number[],
  kizaiIds: number[],
  shozokuIds: number[],
  jizenFlgs: boolean[]
) => {
  const query = `
    SELECT
      COUNT(DISTINCT (d.juchu_kizai_head_id, d.juchu_kizai_meisai_id, d.kizai_id))::integer AS kizai_cnt
    FROM
      ${SCHEMA}.t_nyushuko_den AS d
      JOIN unnest($2::integer[], $3::integer[], $4::integer[], $5::integer[], $6::boolean[])
        AS k(juchu_kizai_head_id, juchu_kizai_meisai_id, kizai_id, shozoku_id, jizen_flg)
        ON d.juchu_kizai_head_id = k.juchu_kizai_head_id
        AND d.juchu_kizai_meisai_id = k.juchu_kizai_meisai_id
        AND d.kizai_id = k.kizai_id
        AND d.sagyo_id = k.shozoku_id
    WHERE
      d.juchu_head_id = $1
      AND d.sagyo_kbn_id = ANY(CASE WHEN k.jizen_flg THEN $8::integer[] ELSE $7::integer[] END)
      AND COALESCE(d.result_qty, 0) + COALESCE(d.result_adj_qty, 0) > 0
  `;

  const values = [
    juchuHeadId,
    juchuKizaiHeadIds,
    juchuKizaiMeisaiIds,
    kizaiIds,
    shozokuIds,
    jizenFlgs,
    [SAGYO_KBN_ID.shukoPicking, SAGYO_KBN_ID.shukoConfirmation],
    [SAGYO_KBN_ID.jizenPicking, SAGYO_KBN_ID.jizenConfirmation],
  ];

  try {
    return (await pool.query(query, values)).rows;
  } catch (e) {
    throw new Error('[selectPlanChangedResultKizaiCount] DBエラー:', { cause: e });
  }
};

/**
 * 出庫の伝票（10/20/80/90）に、明細ごとの指定の作業場所で実績・補正があるか
 * 明細画面で出庫場所が変わった明細について、変更前の場所に実績があれば保存前の作業中の確認を出すために使う
 * （移動日の入力・解除では出庫日時が変わらないため、出庫日時の変更の確認では拾えない）
 * @param juchuHeadId 受注ヘッダーid
 * @param juchuKizaiHeadId 受注機材ヘッダーid
 * @param juchuKizaiMeisaiIds 受注機材明細idの配列
 * @param kizaiIds 機材idの配列（juchuKizaiMeisaiIds と同じ添字が1つの明細）
 * @param sagyoIds 作業場所の配列（同じ添字の明細の変更前の出庫場所）
 * @returns あれば true
 */
export const selectShukoResultExistsBasho = async (
  juchuHeadId: number,
  juchuKizaiHeadId: number,
  juchuKizaiMeisaiIds: number[],
  kizaiIds: number[],
  sagyoIds: number[]
) => {
  const query = `
    SELECT
      EXISTS (
        SELECT
          1
        FROM
          ${SCHEMA}.t_nyushuko_den AS d
          JOIN unnest($3::integer[], $4::integer[], $5::integer[]) AS k(juchu_kizai_meisai_id, kizai_id, sagyo_id)
            ON d.juchu_kizai_meisai_id = k.juchu_kizai_meisai_id
            AND d.kizai_id = k.kizai_id
            AND d.sagyo_id = k.sagyo_id
        WHERE
          d.juchu_head_id = $1
          AND d.juchu_kizai_head_id = $2
          AND d.sagyo_kbn_id = ANY($6)
          AND COALESCE(d.result_qty, 0) + COALESCE(d.result_adj_qty, 0) > 0
      ) AS exists_flg
  `;

  const values = [
    juchuHeadId,
    juchuKizaiHeadId,
    juchuKizaiMeisaiIds,
    kizaiIds,
    sagyoIds,
    [
      SAGYO_KBN_ID.shukoPicking,
      SAGYO_KBN_ID.shukoConfirmation,
      SAGYO_KBN_ID.jizenPicking,
      SAGYO_KBN_ID.jizenConfirmation,
    ],
  ];

  try {
    const { rows } = await pool.query<{ exists_flg: boolean }>(query, values);
    return rows[0]?.exists_flg ?? false;
  } catch (e) {
    throw new Error('[selectShukoResultExistsBasho] DBエラー:', { cause: e });
  }
};

/**
 * 事前の伝票（80/90）に実績・補正がある明細があるか
 * 明細画面で準備日時・準備数を変えたときに、作業中の確認を出すために使う
 * @param juchuHeadId 受注ヘッダーid
 * @param juchuKizaiHeadId 受注機材ヘッダーid
 * @param juchuKizaiMeisaiIds 受注機材明細idの配列
 * @param kizaiIds 機材idの配列（juchuKizaiMeisaiIds と同じ添字が1つの明細）
 * @returns あれば true
 */
export const selectJizenResultExists = async (
  juchuHeadId: number,
  juchuKizaiHeadId: number,
  juchuKizaiMeisaiIds: number[],
  kizaiIds: number[]
) => {
  const query = `
    SELECT
      EXISTS (
        SELECT
          1
        FROM
          ${SCHEMA}.t_nyushuko_den AS d
          JOIN unnest($3::integer[], $4::integer[]) AS k(juchu_kizai_meisai_id, kizai_id)
            ON d.juchu_kizai_meisai_id = k.juchu_kizai_meisai_id
            AND d.kizai_id = k.kizai_id
        WHERE
          d.juchu_head_id = $1
          AND d.juchu_kizai_head_id = $2
          AND d.sagyo_kbn_id = ANY($5)
          AND COALESCE(d.result_qty, 0) + COALESCE(d.result_adj_qty, 0) > 0
      ) AS exists_flg
  `;

  const values = [
    juchuHeadId,
    juchuKizaiHeadId,
    juchuKizaiMeisaiIds,
    kizaiIds,
    [SAGYO_KBN_ID.jizenPicking, SAGYO_KBN_ID.jizenConfirmation],
  ];

  try {
    const { rows } = await pool.query<{ exists_flg: boolean }>(query, values);
    return rows[0]?.exists_flg ?? false;
  } catch (e) {
    throw new Error('[selectJizenResultExists] DBエラー:', { cause: e });
  }
};

// ============================================================
// 事前準備（80/90）と本番への反映
// ============================================================

/**
 * 事前の伝票（事前ピッキング 80・事前最終確認 90）を明細1件分作る・更新する
 * 作業場所（明細の出庫場所）で既存の行を探し、あれば準備日時・準備数・表示順を更新、無ければ追加する。
 * 準備日時は伝票の主キーに入っているので、ON CONFLICT ではなく UPDATE → INSERT の順で行う。
 * 予定数は準備数。読取数・補正数は変えない（準備日時の変更は実績の日時も updateJizenResultDat で付け替える）
 * @param data 明細のキー・作業場所・準備日時・準備数・表示順
 * @param userNam ユーザー名
 * @param connection
 */
export const upsertJizenDen = async (
  data: {
    juchu_head_id: number;
    juchu_kizai_head_id: number;
    juchu_kizai_meisai_id: number;
    kizai_id: number;
    sagyo_id: number;
    sagyo_den_dat: string;
    plan_qty: number;
    dsp_ord_num: number;
    indent_num: number;
  },
  userNam: string,
  connection: PoolClient
) => {
  const now = new Date().toISOString();
  const updateQuery = `
    UPDATE
      ${SCHEMA}.t_nyushuko_den
    SET
      sagyo_den_dat = $7
      ,plan_qty = $8
      ,dsp_ord_num = $9
      ,indent_num = $10
      ,upd_dat = $11
      ,upd_user = $12
    WHERE
      juchu_head_id = $1
      AND juchu_kizai_head_id = $2
      AND juchu_kizai_meisai_id = $3
      AND kizai_id = $4
      AND sagyo_kbn_id = $5
      AND sagyo_id = $6
      AND (
        sagyo_den_dat IS DISTINCT FROM $7::timestamptz
        OR plan_qty IS DISTINCT FROM $8::integer
        OR dsp_ord_num IS DISTINCT FROM $9::integer
        OR indent_num IS DISTINCT FROM $10::integer
      )
  `;
  const insertQuery = `
    INSERT INTO ${SCHEMA}.t_nyushuko_den (
      juchu_head_id
      ,juchu_kizai_head_id
      ,juchu_kizai_meisai_id
      ,kizai_id
      ,sagyo_kbn_id
      ,sagyo_id
      ,sagyo_den_dat
      ,plan_qty
      ,result_qty
      ,result_adj_qty
      ,dsp_ord_num
      ,indent_num
      ,add_dat
      ,add_user
    )
    SELECT
      $1::integer, $2::integer, $3::integer, $4::integer, $5::integer, $6::integer, $7::timestamptz, $8::integer
      ,0, 0, $9::integer, $10::integer, $11::timestamptz, $12::varchar
    WHERE NOT EXISTS (
      SELECT
        1
      FROM
        ${SCHEMA}.t_nyushuko_den
      WHERE
        juchu_head_id = $1
        AND juchu_kizai_head_id = $2
        AND juchu_kizai_meisai_id = $3
        AND kizai_id = $4
        AND sagyo_kbn_id = $5
        AND sagyo_id = $6
    )
  `;

  try {
    for (const sagyoKbnId of [SAGYO_KBN_ID.jizenPicking, SAGYO_KBN_ID.jizenConfirmation]) {
      const values = [
        data.juchu_head_id,
        data.juchu_kizai_head_id,
        data.juchu_kizai_meisai_id,
        data.kizai_id,
        sagyoKbnId,
        data.sagyo_id,
        data.sagyo_den_dat,
        data.plan_qty,
        data.dsp_ord_num,
        data.indent_num,
        now,
        userNam,
      ];
      await connection.query(updateQuery, values);
      await connection.query(insertQuery, values);
    }
  } catch (e) {
    throw new Error('[upsertJizenDen] DBエラー:', { cause: e });
  }
};

/**
 * 本番の受注削除の伝票が空になって消えたあと、同じ明細・機材・作業場所の事前の受注削除の伝票（80/90）と実績を削除する
 * 本番の受注削除が空になった＝その明細の現物（事前で準備した物も含む）をすべて取り除いたので、事前側も残す理由が無い
 * （2026-11-19。本番→事前の反映は受注削除のこの片付けだけ。タグ・補正の個別の反映はしない）。
 * 次のどちらかに当たると何もしない
 * - 同じ明細・機材・作業場所に本番（10/20）の伝票がまだある（ピッキング・最終確認の片方だけ空になった、受注削除でない等）
 * - 事前の伝票が受注削除でない（事前準備の行があり、明細の出庫場所が伝票の場所と同じ。v_nyushuko_den2_lst と同じ判定）
 * 伝票と実績を1文で消すので、トランザクションの外（Pool）から呼んでもよい
 * @param data 明細のキー
 * @param sagyoId 作業場所
 * @param connection トランザクション中の PoolClient、または Pool
 */
export const deleteJizenDeletedDenAfterHonban = async (
  data: { juchu_head_id: number; juchu_kizai_head_id: number; juchu_kizai_meisai_id: number; kizai_id: number },
  sagyoId: number,
  connection: PoolClient | Pool
) => {
  const query = `
    WITH del_den AS (
      DELETE FROM
        ${SCHEMA}.t_nyushuko_den AS d
      WHERE
        d.juchu_head_id = $1
        AND d.juchu_kizai_head_id = $2
        AND d.juchu_kizai_meisai_id = $3
        AND d.kizai_id = $4
        AND d.sagyo_id = $5
        AND d.sagyo_kbn_id IN (${SAGYO_KBN_ID.jizenPicking}, ${SAGYO_KBN_ID.jizenConfirmation})
        AND NOT EXISTS (
          SELECT
            1
          FROM
            ${SCHEMA}.t_nyushuko_den AS h
          WHERE
            h.juchu_head_id = d.juchu_head_id
            AND h.juchu_kizai_head_id = d.juchu_kizai_head_id
            AND h.juchu_kizai_meisai_id = d.juchu_kizai_meisai_id
            AND h.kizai_id = d.kizai_id
            AND h.sagyo_id = d.sagyo_id
            AND h.sagyo_kbn_id IN (${SAGYO_KBN_ID.shukoPicking}, ${SAGYO_KBN_ID.shukoConfirmation})
        )
        AND NOT EXISTS (
          SELECT
            1
          FROM
            ${SCHEMA}.t_juchu_kizai_jizen AS j
            JOIN ${SCHEMA}.t_juchu_kizai_meisai AS m
              ON m.juchu_head_id = j.juchu_head_id
              AND m.juchu_kizai_head_id = j.juchu_kizai_head_id
              AND m.juchu_kizai_meisai_id = j.juchu_kizai_meisai_id
              AND m.kizai_id = j.kizai_id
          WHERE
            j.juchu_head_id = d.juchu_head_id
            AND j.juchu_kizai_head_id = d.juchu_kizai_head_id
            AND j.juchu_kizai_meisai_id = d.juchu_kizai_meisai_id
            AND j.kizai_id = d.kizai_id
            AND m.shozoku_id = d.sagyo_id
        )
      RETURNING
        d.juchu_head_id
        ,d.juchu_kizai_head_id
        ,d.juchu_kizai_meisai_id
        ,d.kizai_id
        ,d.sagyo_kbn_id
        ,d.sagyo_den_dat
        ,d.sagyo_id
    )
    DELETE FROM
      ${SCHEMA}.t_nyushuko_result AS r
    USING
      del_den AS x
    WHERE
      r.juchu_head_id = x.juchu_head_id
      AND r.juchu_kizai_head_id = x.juchu_kizai_head_id
      AND r.juchu_kizai_meisai_id = x.juchu_kizai_meisai_id
      AND r.kizai_id = x.kizai_id
      AND r.sagyo_kbn_id = x.sagyo_kbn_id
      AND r.sagyo_den_dat = x.sagyo_den_dat
      AND r.sagyo_id = x.sagyo_id
  `;

  try {
    await connection.query(query, [
      data.juchu_head_id,
      data.juchu_kizai_head_id,
      data.juchu_kizai_meisai_id,
      data.kizai_id,
      sagyoId,
    ]);
  } catch (e) {
    throw new Error('[deleteJizenDeletedDenAfterHonban] DBエラー:', { cause: e });
  }
};

/**
 * 伝票1行の今の補正数を取得し、行をロックする（トランザクション内で使う）
 * 事前の補正を変える前の値を読み、本番に足し引きする差分を求めるために使う（updateHonbanAdjFromJizen）
 * @param data 伝票の主キー
 * @param connection
 * @returns 補正数（伝票が無ければ null）
 */
export const selectNyushukoDenAdjQtyForUpdate = async (
  data: {
    juchu_head_id: number;
    juchu_kizai_head_id: number;
    juchu_kizai_meisai_id: number;
    sagyo_kbn_id: number;
    sagyo_den_dat: string;
    sagyo_id: number;
    kizai_id: number;
  },
  connection: PoolClient
) => {
  const query = `
    SELECT
      COALESCE(result_adj_qty, 0) AS result_adj_qty
    FROM
      ${SCHEMA}.t_nyushuko_den
    WHERE
      juchu_head_id = $1
      AND juchu_kizai_head_id = $2
      AND juchu_kizai_meisai_id = $3
      AND sagyo_kbn_id = $4
      AND sagyo_den_dat = $5
      AND sagyo_id = $6
      AND kizai_id = $7
    FOR UPDATE
  `;

  try {
    const { rows } = await connection.query<{ result_adj_qty: number }>(query, [
      data.juchu_head_id,
      data.juchu_kizai_head_id,
      data.juchu_kizai_meisai_id,
      data.sagyo_kbn_id,
      data.sagyo_den_dat,
      data.sagyo_id,
      data.kizai_id,
    ]);
    return rows.length > 0 ? rows[0].result_adj_qty : null;
  } catch (e) {
    throw new Error('[selectNyushukoDenAdjQtyForUpdate] DBエラー:', { cause: e });
  }
};

/**
 * 事前で変えた補正の差分を、本番（同じ明細・機材・作業場所の 10/20 の伝票）の補正に足し引きする
 * 上書きではなく差分にするのは、本番で入れた補正を残すため（2026-11-19。事前 1→0 で本番 2 が 0 になり、
 * 受注削除の伝票ごと消えてしまっていた）。0 未満にはしない（補正数は0以上）。
 * 補正は個数なのでタグのように同じ物かを見分けられず、本番で先に数えた物を事前で後から足すと二重に数える。
 * 更新者は事前で入れた人になる（本番の詳細画面の「最終作業(補正)者」に出る）
 * @param data 明細のキー
 * @param honbanSagyoKbnId 本番の作業区分（10/20）
 * @param sagyoId 作業場所
 * @param adjQtyDiff 事前の補正数の差分（新しい値 − 変える前の値）。0 なら何もしない
 * @param userNam 更新者
 * @param connection
 */
export const updateHonbanAdjFromJizen = async (
  data: { juchu_head_id: number; juchu_kizai_head_id: number; juchu_kizai_meisai_id: number; kizai_id: number },
  honbanSagyoKbnId: number,
  sagyoId: number,
  adjQtyDiff: number,
  userNam: string,
  connection: PoolClient
) => {
  if (adjQtyDiff === 0) return;
  const query = `
    UPDATE
      ${SCHEMA}.t_nyushuko_den
    SET
      result_adj_qty = GREATEST(0, COALESCE(result_adj_qty, 0) + $7::integer)
      ,upd_dat = now()
      ,upd_user = $8
    WHERE
      juchu_head_id = $1
      AND juchu_kizai_head_id = $2
      AND juchu_kizai_meisai_id = $3
      AND kizai_id = $4
      AND sagyo_kbn_id = $5
      AND sagyo_id = $6
  `;

  try {
    await connection.query(query, [
      data.juchu_head_id,
      data.juchu_kizai_head_id,
      data.juchu_kizai_meisai_id,
      data.kizai_id,
      honbanSagyoKbnId,
      sagyoId,
      adjQtyDiff,
      userNam,
    ]);
  } catch (e) {
    throw new Error('[updateHonbanAdjFromJizen] DBエラー:', { cause: e });
  }
};

/**
 * 出庫伝票の読取数を実績から数え直す（受注・作業区分・日時・作業場所・機材の伝票すべて）
 * 事前で削除したタグを本番からも消したとき、本番の伝票の読取数を合わせるために使う。値が変わる行だけ更新する
 * @param juchuHeadId 受注ヘッダーid
 * @param sagyoKbnId 作業区分
 * @param sagyoDenDat 作業日時
 * @param sagyoId 作業場所
 * @param kizaiId 機材id
 * @param userNam 更新者
 * @param connection
 */
export const recountNyushukoDenResult = async (
  juchuHeadId: number,
  sagyoKbnId: number,
  sagyoDenDat: Date | string,
  sagyoId: number,
  kizaiId: number,
  userNam: string,
  connection: PoolClient
) => {
  const query = `
    UPDATE
      ${SCHEMA}.t_nyushuko_den AS d
    SET
      result_qty = c.n
      ,upd_dat = now()
      ,upd_user = $6
    FROM
      (
        SELECT
          d2.juchu_kizai_head_id
          ,d2.juchu_kizai_meisai_id
          ,(
            SELECT
              count(*)
            FROM
              ${SCHEMA}.t_nyushuko_result AS r
            WHERE
              r.juchu_head_id = d2.juchu_head_id
              AND r.juchu_kizai_head_id = d2.juchu_kizai_head_id
              AND r.juchu_kizai_meisai_id = d2.juchu_kizai_meisai_id
              AND r.sagyo_kbn_id = d2.sagyo_kbn_id
              AND r.sagyo_den_dat = d2.sagyo_den_dat
              AND r.sagyo_id = d2.sagyo_id
              AND r.kizai_id = d2.kizai_id
          )::integer AS n
        FROM
          ${SCHEMA}.t_nyushuko_den AS d2
        WHERE
          d2.juchu_head_id = $1
          AND d2.sagyo_kbn_id = $2
          AND d2.sagyo_den_dat = $3
          AND d2.sagyo_id = $4
          AND d2.kizai_id = $5
      ) AS c
    WHERE
      d.juchu_head_id = $1
      AND d.sagyo_kbn_id = $2
      AND d.sagyo_den_dat = $3
      AND d.sagyo_id = $4
      AND d.kizai_id = $5
      AND d.juchu_kizai_head_id = c.juchu_kizai_head_id
      AND d.juchu_kizai_meisai_id = c.juchu_kizai_meisai_id
      AND COALESCE(d.result_qty, 0) <> c.n
  `;

  try {
    await connection.query(query, [juchuHeadId, sagyoKbnId, sagyoDenDat, sagyoId, kizaiId, userNam]);
  } catch (e) {
    throw new Error('[recountNyushukoDenResult] DBエラー:', { cause: e });
  }
};

// ============================================================
// 読取数・補正数
// ============================================================

/**
 * 入出庫伝票補正数更新
 * @param data 補正数更新データ
 * @returns
 */
export const updateResultAdjQty = async (data: NyushukoDen) => {
  // const whereKeys = [
  //   'juchu_head_id',
  //   'juchu_kizai_head_id',
  //   'juchu_kizai_meisai_id',
  //   'sagyo_kbn_id',
  //   'sagyo_den_dat',
  //   'sagyo_id',
  //   'kizai_id',
  // ] as const;

  // const allKeys = Object.keys(data) as (keyof typeof data)[];

  // const updateKeys = allKeys.filter((key) => !(whereKeys as readonly string[]).includes(key));

  // if (updateKeys.length === 0) {
  //   throw new Error('No columns to update.');
  // }

  // const allValues: (string | number | null | undefined)[] = [];
  // let placeholderIndex = 1;

  // const setClause = updateKeys
  //   .map((key) => {
  //     allValues.push(data[key]);
  //     return `${key} = $${placeholderIndex++}`;
  //   })
  //   .join(', ');

  // const whereClause = whereKeys
  //   .map((key) => {
  //     allValues.push(data[key]);
  //     return `${key} = $${placeholderIndex++}`;
  //   })
  //   .join(' AND ');

  // const query = `
  //     UPDATE
  //       ${SCHEMA}.t_nyushuko_den
  //     SET
  //       ${setClause}
  //     WHERE
  //       ${whereClause}
  //   `;
  try {
    const supabase = await createClient();
    return await supabase
      .schema(SCHEMA)
      .from('t_nyushuko_den')
      .update(data)
      .eq('juchu_head_id', data.juchu_head_id)
      .eq('juchu_kizai_head_id', data.juchu_kizai_head_id)
      .eq('juchu_kizai_meisai_id', data.juchu_kizai_meisai_id)
      .eq('sagyo_kbn_id', data.sagyo_kbn_id)
      .eq('sagyo_den_dat', data.sagyo_den_dat)
      .eq('kizai_id', data.kizai_id)
      .eq('sagyo_id', data.sagyo_id);
  } catch (e) {
    throw new Error('[updateResultAdjQty] DBエラー:', { cause: e });
  }
};

/**
 * 伝票1行の読取数を実績から数え直す（トランザクション内で使う）
 * 機材詳細の実績クリアで、画面を開いたときの読取数から引くと、続けてクリアしたときや開いている間に
 * HT・ゲートが送信したときにずれるため、削除した後の実績の件数をそのまま入れる（送信RPCと同じ考え方）
 * @param data 伝票の主キー
 * @param ctn コンテナの伝票か（実績は t_nyushuko_ctn_result にある）
 * @param userNam 更新者
 * @param connection
 */
export const updateNyushukoDenResultQtyByCount = async (
  data: {
    juchu_head_id: number;
    juchu_kizai_head_id: number;
    juchu_kizai_meisai_id: number;
    sagyo_kbn_id: number;
    sagyo_den_dat: string;
    sagyo_id: number;
    kizai_id: number;
  },
  ctn: boolean,
  userNam: string,
  connection: PoolClient
) => {
  const resultTable = ctn ? 't_nyushuko_ctn_result' : 't_nyushuko_result';
  const query = `
    UPDATE
      ${SCHEMA}.t_nyushuko_den AS d
    SET
      result_qty = (
        SELECT
          count(*)
        FROM
          ${SCHEMA}.${resultTable} AS r
        WHERE
          r.juchu_head_id = d.juchu_head_id
          AND r.juchu_kizai_head_id = d.juchu_kizai_head_id
          AND r.juchu_kizai_meisai_id = d.juchu_kizai_meisai_id
          AND r.sagyo_kbn_id = d.sagyo_kbn_id
          AND r.sagyo_den_dat = d.sagyo_den_dat
          AND r.sagyo_id = d.sagyo_id
          AND r.kizai_id = d.kizai_id
      )::integer
      ,upd_dat = now()
      ,upd_user = $8
    WHERE
      d.juchu_head_id = $1
      AND d.juchu_kizai_head_id = $2
      AND d.juchu_kizai_meisai_id = $3
      AND d.sagyo_kbn_id = $4
      AND d.sagyo_den_dat = $5
      AND d.sagyo_id = $6
      AND d.kizai_id = $7
  `;

  try {
    await connection.query(query, [
      data.juchu_head_id,
      data.juchu_kizai_head_id,
      data.juchu_kizai_meisai_id,
      data.sagyo_kbn_id,
      data.sagyo_den_dat,
      data.sagyo_id,
      data.kizai_id,
      userNam,
    ]);
  } catch (e) {
    throw new Error('[updateNyushukoDenResultQtyByCount] DBエラー:', { cause: e });
  }
};

/**
 * 出庫明細の一括補正。画面で不足になっている伝票の補正数を 画面の予定数 − 読取数 にする
 * 予定数は書き換えない。画面を開いたあとに受注側で予定数が変わっていても、補正は画面に出ている予定数までにとどめる
 * （予定数は DB の新しい値のまま残るので、補正後の再表示で数量変更の強調と差が出て、追加・取り除きが必要と分かる）。
 * 読取数は DB の今の値を使い、画面の予定数に対してまだ不足している行（画面の予定数 − 読取数 − 補正数 > 0）だけ
 * 更新する（開いたあとに HT・ゲートで読み足されて一致・過剰になった行は変わらない）
 * @param data 伝票の主キー
 * @param planQty 画面に出ている予定数
 * @param userNam 更新者
 * @param connection
 * @returns 更新した行の補正数（不足でなく更新しなかったときは null）
 */
export const updateNyushukoDenAdjustToPlan = async (
  data: {
    juchu_head_id: number;
    juchu_kizai_head_id: number;
    juchu_kizai_meisai_id: number;
    sagyo_kbn_id: number;
    sagyo_den_dat: string;
    sagyo_id: number;
    kizai_id: number;
  },
  planQty: number,
  userNam: string,
  connection: PoolClient
) => {
  const query = `
    UPDATE
      ${SCHEMA}.t_nyushuko_den
    SET
      result_adj_qty = $9::integer - COALESCE(result_qty, 0)
      ,upd_dat = now()
      ,upd_user = $8
    WHERE
      juchu_head_id = $1
      AND juchu_kizai_head_id = $2
      AND juchu_kizai_meisai_id = $3
      AND sagyo_kbn_id = $4
      AND sagyo_den_dat = $5
      AND sagyo_id = $6
      AND kizai_id = $7
      AND $9::integer - COALESCE(result_qty, 0) - COALESCE(result_adj_qty, 0) > 0
    RETURNING
      result_adj_qty
  `;

  try {
    const { rows } = await connection.query<{ result_adj_qty: number }>(query, [
      data.juchu_head_id,
      data.juchu_kizai_head_id,
      data.juchu_kizai_meisai_id,
      data.sagyo_kbn_id,
      data.sagyo_den_dat,
      data.sagyo_id,
      data.kizai_id,
      userNam,
      planQty,
    ]);
    return rows.length > 0 ? rows[0].result_adj_qty : null;
  } catch (e) {
    throw new Error('[updateNyushukoDenAdjustToPlan] DBエラー:', { cause: e });
  }
};
