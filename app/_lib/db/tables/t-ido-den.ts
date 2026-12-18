import 'server-only';

import { PoolClient } from 'pg';

import { SCHEMA } from '../schema';
import { createClient } from '../supabase-server';
import { IdoDen } from '../types/t-ido-den-type';

/**
 * 移動伝票id最大値取得
 * @returns
 */
export const selectIdoDenMaxId = async () => {
  const supabase = await createClient();
  try {
    return await supabase
      .schema(SCHEMA)
      .from('t_ido_den')
      .select('ido_den_id')
      .order('ido_den_id', {
        ascending: false,
      })
      .limit(1)
      .single();
  } catch (e) {
    throw new Error('[selectIdoDenMaxId] DBエラー:', { cause: e });
  }
};

/**
 * 移動伝票新規追加
 * @param data 移動伝票データ
 * @param connection
 */
export const insertIdoDen = async (data: IdoDen[], connection: PoolClient) => {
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
      ${SCHEMA}.t_ido_den (${cols.join(',')})
    VALUES 
      ${placeholders}
  `;
  try {
    await connection.query(query, values);
  } catch (e) {
    throw new Error('[insertIdoDen] DBエラー:', { cause: e });
  }
};

/**
 * 移動伝票更新
 * @param data 移動伝票データ
 * @param connection
 */
export const updateIdoDen = async (data: IdoDen, connection: PoolClient) => {
  // 受注2列まで含めないと、同じ機材の別明細の行まで巻き込んで更新してしまう。
  // 手動追加行は 0 / 0 なので、呼び出し側は必ず両方を埋めて渡すこと
  const whereKeys = [
    'sagyo_kbn_id',
    'sagyo_siji_id',
    'sagyo_den_dat',
    'sagyo_id',
    'kizai_id',
    'juchu_head_id',
    'juchu_kizai_head_id',
  ] as const;

  const allKeys = Object.keys(data) as (keyof typeof data)[];

  const updateKeys = allKeys.filter(
    (key) => !(whereKeys as readonly string[]).includes(key) && !(key === 'ido_den_id')
  );

  if (updateKeys.length === 0) {
    throw new Error('No columns to update.');
  }

  // 受注2列は IdoDen 型では任意（DB側に DEFAULT 0 があるため）なので、
  // 渡し忘れても型では気づけない。undefined のまま WHERE に入ると NULL 比較になり、
  // エラーも出さず1行も更新しないまま終わる。ここで止める
  if (data.juchu_head_id === undefined || data.juchu_kizai_head_id === undefined) {
    throw new Error('[updateIdoDen] juchu_head_id / juchu_kizai_head_id は必須です（手動追加行は0を渡すこと）');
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
        ${SCHEMA}.t_ido_den
      SET
        ${setClause}
      WHERE
        ${whereClause}
    `;
  try {
    await connection.query(query, allValues);
  } catch (e) {
    throw new Error('[updateIdoDen] DBエラー:', { cause: e });
  }
};

/**
 * 移動伝票1行の読取数を実績から数え直す（トランザクション内で使う）
 *
 * 機材詳細の実績クリアで、画面を開いたときの読取数から引くと、開いている間にゲートが送信したときや
 * 別のタブで先にクリアしたときにずれるため、削除した後の実績の件数をそのまま入れる
 * （出庫・入庫の updateNyushukoDenResultQtyByCount と同じ考え方）。
 * 作業区分・場所まで指定するので、更新するのは開いている側（移動出庫か移動入庫）の1行だけ。
 * @param data 伝票のキー
 * @param ctn コンテナの伝票か（実績は t_ido_ctn_result にある）
 * @param userNam 更新者
 * @param connection
 */
export const updateIdoDenResultQtyByCount = async (
  data: {
    sagyo_kbn_id: number;
    sagyo_siji_id: number;
    sagyo_den_dat: string;
    sagyo_id: number;
    kizai_id: number;
    juchu_head_id: number;
    juchu_kizai_head_id: number;
  },
  ctn: boolean,
  userNam: string,
  connection: PoolClient
) => {
  const resultTable = ctn ? 't_ido_ctn_result' : 't_ido_result';
  const query = `
    UPDATE
      ${SCHEMA}.t_ido_den AS d
    SET
      result_qty = (
        SELECT
          count(*)
        FROM
          ${SCHEMA}.${resultTable} AS r
        WHERE
          r.sagyo_kbn_id = d.sagyo_kbn_id
          AND r.sagyo_siji_id = d.sagyo_siji_id
          AND r.sagyo_den_dat = d.sagyo_den_dat
          AND r.sagyo_id = d.sagyo_id
          AND r.kizai_id = d.kizai_id
          AND r.juchu_head_id = d.juchu_head_id
          AND r.juchu_kizai_head_id = d.juchu_kizai_head_id
      )::integer
      ,upd_dat = now()
      ,upd_user = $8
    WHERE
      d.sagyo_kbn_id = $1
      AND d.sagyo_siji_id = $2
      AND d.sagyo_den_dat = $3
      AND d.sagyo_id = $4
      AND d.kizai_id = $5
      AND d.juchu_head_id = $6
      AND d.juchu_kizai_head_id = $7
  `;

  try {
    await connection.query(query, [
      data.sagyo_kbn_id,
      data.sagyo_siji_id,
      data.sagyo_den_dat,
      data.sagyo_id,
      data.kizai_id,
      data.juchu_head_id,
      data.juchu_kizai_head_id,
      userNam,
    ]);
  } catch (e) {
    throw new Error('[updateIdoDenResultQtyByCount] DBエラー:', { cause: e });
  }
};

/**
 * 移動伝票削除（受注機材ヘッダー単位）
 *
 * 作業区分を絞っていないので、移動出庫(40)と移動入庫(50)の両方がまとめて消える。
 * 移動は「積んで運んで降ろす」で1セットなので、片側だけ残っても意味がないため。
 *
 * ★ 受注2列を必ず指定すること。省くと同じ機材の他の公演の明細まで消える。
 *   画面の削除ボタンは juchuFlg = 0 の行（手動追加・受注削除後）にしか出ないが、
 *   そこでも「その機材の全明細」ではなく「その明細だけ」を消すのが正しい。
 * @param deleteData 削除対象の明細キー
 * @param connection
 */
export const deleteIdoDen = async (
  deleteData: {
    sagyo_siji_id: number;
    sagyo_den_dat: string;
    kizai_id: number;
    juchu_head_id: number;
    juchu_kizai_head_id: number;
  },
  connection: PoolClient
) => {
  const query = `
    DELETE FROM
      ${SCHEMA}.t_ido_den
    WHERE
      sagyo_siji_id = $1
      AND sagyo_den_dat = $2
      AND kizai_id = $3
      AND juchu_head_id = $4
      AND juchu_kizai_head_id = $5
  `;

  const values = [
    deleteData.sagyo_siji_id,
    deleteData.sagyo_den_dat,
    deleteData.kizai_id,
    deleteData.juchu_head_id,
    deleteData.juchu_kizai_head_id,
  ];

  try {
    await connection.query(query, values);
  } catch (e) {
    throw new Error('[deleteIdoDen] DBエラー:', { cause: e });
  }
};
