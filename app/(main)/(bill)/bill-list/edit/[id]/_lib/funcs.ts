'use server';

import { revalidatePath } from 'next/cache';
import { PoolClient } from 'pg';

import pool from '@/app/_lib/db/postgres';
import { delAndInsertSeikyuDat } from '@/app/_lib/db/tables/t-seikyu-date-juchu-kizai';
import { updateBillHead } from '@/app/_lib/db/tables/t-seikyu-head';
import {
  deleteBillMeisai,
  insertBillMeisai,
  selectBillMeisaiKeys,
  selectBillMeisaiMaxIds,
  updateBillMeisai,
} from '@/app/_lib/db/tables/t-seikyu-meisai';
import {
  deleteBillMeisaiHeads,
  insertBillMeisaiHead,
  selectBillMeisaiHeadKeys,
  selectBillMeisaiHeadMaxId,
  updateBillMeisaiHead,
} from '@/app/_lib/db/tables/t-seikyu-meisai-head';
import { SeikyuDatJuchuKizai } from '@/app/_lib/db/types/t-seikyu-date-juchu-kizai-type';
import { SeikyuHead } from '@/app/_lib/db/types/t-seikyu-head-type';
import { SeikyuMeisai } from '@/app/_lib/db/types/t-seikyu-meisai-type';
import { logError } from '@/app/_lib/log-error';
import { requirePermission } from '@/app/(main)/_lib/auth';
import { toJapanTimeString } from '@/app/(main)/_lib/date-conversion';
import { permission } from '@/app/(main)/_lib/permission';
import { FAKE_NEW_ID } from '@/app/(main)/(masters)/_lib/constants';

import { BillHeadValues } from '../../../_lib/types';

/**
 * 請求ヘッドの行を作る
 * @param data 請求ヘッドのデータ
 * @param user ユーザー名
 * @param now 更新日時
 */
const toBillHead = (data: BillHeadValues, user: string, now: string): SeikyuHead => ({
  seikyu_head_id: data.seikyuHeadId!,
  seikyu_sts: data.seikyuSts,
  seikyu_dat: data.seikyuDat ? toJapanTimeString(data.seikyuDat, '-') : null,
  seikyu_head_nam: data.seikyuHeadNam,
  adr_post: data.adrPost,
  adr_shozai: data.adrShozai,
  adr_tatemono: data.adrTatemono,
  adr_sonota: data.adrSonota,
  kokyaku_id: data.aite.id,
  kokyaku_nam: data.aite.nam,
  nyuryoku_user: data.nyuryokuUser,
  zei_rat: data.zeiRat,
  upd_dat: now,
  upd_user: user,
});

/**
 * 明細ヘッド（明細込み）の行を作る
 * 表示順を振り、id の無い明細ヘッド・明細は FAKE_NEW_ID（新規）にする
 * @param data 請求ヘッドのデータ
 * @param user ユーザー名
 * @param now 登録・更新日時
 */
const toBillMeisaiHeads = (data: BillHeadValues, user: string, now: string) => {
  // 請求明細ヘッド準備
  // 明細ヘッドIDと明細IDの発番
  const meisaiheadList = data.meisaiHeads.map((l) => ({
    ...l,
    seikyuMeisaiHeadId: l?.seikyuMeisaiHeadId ?? FAKE_NEW_ID,
    meisai: l?.meisai?.map((m) => ({
      ...m,
      id: m.id ?? FAKE_NEW_ID,
    })),
  }));

  return meisaiheadList.map((l, index) => ({
    seikyu_head_id: data.seikyuHeadId!,
    seikyu_meisai_head_id: l.seikyuMeisaiHeadId,
    juchu_head_id: l.juchuHeadId,
    juchu_kizai_head_id: l.juchuKizaiHeadId,
    seikyu_str_dat: l.seikyuRange?.strt ? toJapanTimeString(l.seikyuRange.strt, '-') : null,
    seikyu_end_dat: l.seikyuRange?.end ? toJapanTimeString(l.seikyuRange.end, '-') : null,
    seikyu_meisai_head_nam: l.seikyuMeisaiHeadNam ?? null,
    koen_nam: l.koenNam,
    koenbasho_nam: l.koenbashoNam,
    kokyaku_tanto_nam: l.kokyakuTantoNam,
    nebiki_amt: l.nebikiAmt ?? null,
    zei_flg: Number(l.zeiFlg),
    dsp_ord_num: index + 1,
    add_dat: now,
    add_user: user,
    upd_dat: now,
    upd_user: user,
    meisai: l.meisai?.map((m) => ({
      seikyu_head_id: data.seikyuHeadId!,
      seikyu_meisai_head_id: l.seikyuMeisaiHeadId,
      seikyu_meisai_id: m.id,
      seikyu_meisai_nam: m.nam ?? null,
      meisai_qty: m.qty ?? 0,
      meisai_honbanbi_qty: m.honbanbiQty ?? 0,
      meisai_tanka_amt: m.tankaAmt ?? 0,
      dsp_ord_num: index + 1,
      add_dat: now,
      add_user: user,
      upd_dat: now,
      upd_user: user,
    })),
  }));
};

type BillMeisaiHeadRow = ReturnType<typeof toBillMeisaiHeads>[number];

/**
 * 請求完了日リスト（請求済み期間）を作る。受注機材ヘッダーに紐づく明細ヘッドだけで、請求完了日は明細ヘッドの請求終了日
 * @param meisaiHeads 明細ヘッド
 * @param user ユーザー名
 * @param now 登録日時
 */
const toSeikyuDatList = (meisaiHeads: BillMeisaiHeadRow[], user: string, now: string): SeikyuDatJuchuKizai[] =>
  meisaiHeads.length > 0
    ? meisaiHeads
        .filter((m) => m.juchu_head_id && m.juchu_head_id > 0 && m.juchu_kizai_head_id && m.juchu_kizai_head_id > 0)
        .map((d) => ({
          juchu_head_id: d.juchu_head_id!,
          juchu_kizai_head_id: d.juchu_kizai_head_id!,
          seikyu_dat: d.seikyu_end_dat!,
          add_dat: now,
          add_user: user,
        }))
    : [];

/**
 * [保存2] 明細ヘッドを新規と更新に分け、新規には明細ヘッドidの最大値＋1から振る
 * @param seikyuHeadId 請求ヘッドID
 * @param meisaiHeads 明細ヘッド（明細込み）
 * @param connection トランザクションの接続
 * @returns insertMHeadList 新規（登録者のみ）、updateMHeadList 更新（更新者のみ）
 */
const numberBillMeisaiHeads = async (
  seikyuHeadId: number | null | undefined,
  meisaiHeads: BillMeisaiHeadRow[],
  connection: PoolClient
) => {
  // 明細ヘッドの最大IDを取得
  let currentHeadMaxId = (await selectBillMeisaiHeadMaxId(seikyuHeadId, connection)) || 0;

  // idがFAKE_NEW_IDなら新規の請求ヘッダ
  const insertMHeadList = meisaiHeads
    .filter((d) => d.seikyu_meisai_head_id === FAKE_NEW_ID)
    .map(({ upd_dat, upd_user, ...rest }) => rest)
    .map((h) => {
      currentHeadMaxId++;
      return {
        ...h, // ネストされた meisai 配列も維持
        seikyu_meisai_head_id: currentHeadMaxId, // 新しいID
      };
    });
  const updateMHeadList = meisaiHeads
    .filter((d) => d.seikyu_meisai_head_id !== FAKE_NEW_ID)
    .map(({ add_dat, add_user, ...rest }) => rest);

  return { insertMHeadList, updateMHeadList };
};

/**
 * [保存3] 明細を新規と更新に分け、新規には明細ヘッドごとに明細idの最大値＋1から振る。表示順は明細ヘッド内の並び順
 * @param allMeisaiHeads 採番済みの明細ヘッド（明細込み）
 * @param connection トランザクションの接続
 * @returns insertMeisaiList 新規、updateMeisaiList 更新
 */
const numberBillMeisai = async (
  allMeisaiHeads: (Omit<BillMeisaiHeadRow, 'upd_dat' | 'upd_user'> | Omit<BillMeisaiHeadRow, 'add_dat' | 'add_user'>)[],
  connection: PoolClient
) => {
  // 明細ヘッダIDのリスト
  const headIds = allMeisaiHeads.map((p) => p.seikyu_meisai_head_id);
  // seikyu_meisai_head_idと最大seikyu_meisai_idのmap化
  const maxIdMap = new Map<number, number>();
  if (headIds.length > 0) {
    // 明細ヘッドごとの最大明細IDを取得
    const maxMeisaiIds = await selectBillMeisaiMaxIds(headIds, allMeisaiHeads[0].seikyu_head_id, connection);
    maxMeisaiIds.forEach((row) => {
      maxIdMap.set(row.seikyu_meisai_head_id, row.max_id);
    });
  }
  const insertMeisaiList: SeikyuMeisai[] = [];
  const updateMeisaiList: SeikyuMeisai[] = [];

  allMeisaiHeads.forEach((head) => {
    // 明細無ければreturn
    if (!head.meisai) {
      return;
    }

    // 親ごとに子の最大IDカウンターを初期化
    let currentMeisaiMaxId = maxIdMap.get(head.seikyu_meisai_head_id) || 0;

    head.meisai.forEach((meisai, i) => {
      const isNewMeisai = meisai.seikyu_meisai_id === FAKE_NEW_ID;

      const meisaiList = { ...meisai, seikyu_meisai_head_id: head.seikyu_meisai_head_id, dsp_ord_num: i + 1 };

      if (isNewMeisai) {
        currentMeisaiMaxId++;
        insertMeisaiList.push({
          ...meisaiList,
          seikyu_meisai_id: currentMeisaiMaxId,
        });
      } else {
        updateMeisaiList.push({
          ...meisaiList,
        });
      }
    });
  });

  return { insertMeisaiList, updateMeisaiList };
};

/**
 * [保存4] 画面から消えた明細と明細ヘッドを削除する
 * DB にあって、更新する明細（updateMeisaiList）に無いものを消す。明細ヘッドは、更新する明細を1件も持たないものを消す
 * @param seikyuHeadId 請求ヘッドID
 * @param updateMeisaiList 更新する明細（既存の明細）
 * @param connection トランザクションの接続
 */
const delRemovedBillMeisai = async (
  seikyuHeadId: number | null | undefined,
  updateMeisaiList: SeikyuMeisai[],
  connection: PoolClient
) => {
  // meisaiのIDの組み合わせ比較
  const existingMeisaiIds = await selectBillMeisaiKeys(seikyuHeadId, connection);
  const formedMeisai = updateMeisaiList.map((d) => ({
    seikyu_head_id: d.seikyu_head_id,
    seikyu_meisai_head_id: d.seikyu_meisai_head_id,
    seikyu_meisai_id: d.seikyu_meisai_id,
  }));

  const meisaiToDelete = existingMeisaiIds.filter(
    (ex) =>
      // incomingItemsの中に、existingとキーが完全一致するものが「一つも無い」(`!some`)場合にtrueを返す
      !formedMeisai.some(
        (f) =>
          ex.seikyu_head_id === f.seikyu_head_id &&
          ex.seikyu_meisai_head_id === f.seikyu_meisai_head_id &&
          f.seikyu_meisai_id === ex.seikyu_meisai_id
      )
  );
  // 削除明細リストがあれば削除処理
  if (meisaiToDelete.length > 0) {
    await deleteBillMeisai(meisaiToDelete, connection);
  }
  // meisaiHeads
  const existingMeisaiHeadIds = await selectBillMeisaiHeadKeys(seikyuHeadId, connection);
  const exHeads: { seikyu_head_id: number; seikyu_meisai_head_id: number }[] = Array.from(
    new Set(existingMeisaiHeadIds.map((row) => JSON.stringify(row)))
  ).map((str) => JSON.parse(str));
  const formedHeads: { seikyu_head_id: number; seikyu_meisai_head_id: number }[] = Array.from(
    new Set(formedMeisai.map(({ seikyu_meisai_id, ...rest }) => JSON.stringify(rest)))
  ).map((str) => JSON.parse(str));

  const HeadsToDelete = exHeads.filter(
    (ex) =>
      // incomingItemsの中に、existingとキーが完全一致するものが「一つも無い」(`!some`)場合にtrueを返す
      !formedHeads.some(
        (f) => ex.seikyu_head_id === f.seikyu_head_id && ex.seikyu_meisai_head_id === f.seikyu_meisai_head_id
      )
  );
  // 明細ヘッド削除処理
  if (HeadsToDelete.length > 0) {
    await deleteBillMeisaiHeads(HeadsToDelete, connection);
  }
};

/**
 * 請求ヘッドを更新する関数
 * @param data 請求ヘッドのデータ
 * @returns 請求ヘッドID
 *
 * 処理は段ごとに関数に分けてあり、ここでは段の呼び出しとトランザクションだけを持つ。段の順番は変えないこと。
 */
export const updateBill = async (data: BillHeadValues): Promise<number | null> => {
  const { name: user } = await requirePermission('juchu', permission.juchu_upd);

  /* トランザクション準備 */
  const connection = await pool.connect();

  const now = new Date().toISOString();

  // 請求ヘッド
  const billHead = toBillHead(data, user, now);
  // 明細ヘッド（明細込み）
  const meisaiHeads = toBillMeisaiHeads(data, user, now);
  // 請求完了日リスト（請求済み期間）
  const seikyuDatList = toSeikyuDatList(meisaiHeads, user, now);

  try {
    // トランザクション開始
    await connection.query('BEGIN');

    // 1. 請求ヘッダ更新処理
    await updateBillHead(billHead, connection);

    // 2. 明細ヘッドの採番
    const { insertMHeadList, updateMHeadList } = await numberBillMeisaiHeads(
      data.seikyuHeadId,
      meisaiHeads,
      connection
    );

    // 3. 明細の採番
    const { insertMeisaiList, updateMeisaiList } = await numberBillMeisai(
      [...insertMHeadList, ...updateMHeadList],
      connection
    );

    // 4. 画面から消えた明細・明細ヘッドの削除
    await delRemovedBillMeisai(data.seikyuHeadId, updateMeisaiList, connection);

    // 5. 請求明細ヘッダ新規挿入
    if (insertMHeadList.length > 0) {
      // 新規処理実行
      await insertBillMeisaiHead(
        insertMHeadList.map(({ meisai, ...rest }) => rest),
        connection
      );
    }
    // 6. 請求明細ヘッダ更新処理
    if (updateMHeadList.length > 0) {
      // 更新処理実行
      await updateBillMeisaiHead(
        updateMHeadList.map(({ meisai, ...rest }) => rest),
        connection
      );
    }
    // 7. 明細新規挿入
    if (insertMeisaiList.length > 0) {
      await insertBillMeisai(
        insertMeisaiList.map(({ upd_dat, upd_user, ...rest }) => rest),
        connection
      );
    }
    // 8. 明細更新処理
    if (updateMeisaiList.length > 0) {
      await updateBillMeisai(
        updateMeisaiList.map(({ add_dat, add_user, ...rest }) => rest),
        connection
      );
    }
    // 9. 請求済みにしたときは、請求完了日（請求済み期間）を作り直す
    if (seikyuDatList && seikyuDatList.length !== 0 && billHead.seikyu_sts === 9) {
      await delAndInsertSeikyuDat(seikyuDatList, connection);
    }

    await connection.query('COMMIT');
    await revalidatePath('/bill-list');
    return null;
  } catch (e) {
    logError(e);
    // エラーでロールバック
    await connection.query('ROLLBACK');
    throw e;
  } finally {
    // なんにしてもpool解放
    connection.release();
  }
};
