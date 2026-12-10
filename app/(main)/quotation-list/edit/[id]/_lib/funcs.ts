'use server';

import { revalidatePath } from 'next/cache';
import { PoolClient } from 'pg';

import pool from '@/app/_lib/db/postgres';
import { selectKokyakuIdByNam } from '@/app/_lib/db/tables/m-kokyaku';
import { updateQuotHead } from '@/app/_lib/db/tables/t-mitu-head';
import {
  deleteQuotMeisai,
  insertQuotMeisai,
  selectQuotMeisaiKeys,
  selectQuotMeisaiMaxIds,
  updateQuotMeisai,
} from '@/app/_lib/db/tables/t-mitu-meisai';
import {
  deleteQuotMeisaiHeads,
  insertQuotMeisaiHead,
  selectQuotMeisaiHeadKeys,
  selectQuotMeisaiHeadMaxId,
  updateQuoteMeisaiHead,
} from '@/app/_lib/db/tables/t-mitu-meisai-head';
import { MituHead } from '@/app/_lib/db/types/t-mitu-head-types';
import { MituMeisai } from '@/app/_lib/db/types/t-mitu-meisai-type';
import { logError } from '@/app/_lib/log-error';
import { requirePermission } from '@/app/(main)/_lib/auth';
import { toJapanTimeString } from '@/app/(main)/_lib/date-conversion';
import { permission } from '@/app/(main)/_lib/permission';
import { FAKE_NEW_ID } from '@/app/(main)/(masters)/_lib/constants';

import { QuotHeadValues } from '../../../_lib/types';

/**
 * 見積ヘッドの行を作る
 * @param data 見積ヘッドのデータ
 * @param kokyakuId 顧客名から引いた顧客id（無ければ null）
 * @param user ユーザー名
 * @param now 更新日時
 */
const toQuotHead = (data: QuotHeadValues, kokyakuId: number | null, user: string, now: string): MituHead => ({
  mitu_head_id: data.mituHeadId!,
  juchu_head_id: data.juchuHeadId,
  mitu_sts: data.mituSts,
  mitu_dat: data.mituDat ? toJapanTimeString(data.mituDat) : null,
  mitu_head_nam: data.mituHeadNam,
  kokyaku_id: kokyakuId,
  kokyaku_nam: data.kokyaku,
  nyuryoku_user: data.nyuryokuUser,
  mitu_str_dat: data.mituRange.strt ? toJapanTimeString(data.mituRange.strt) : null,
  mitu_end_dat: data.mituRange.end ? toJapanTimeString(data.mituRange.end) : null,
  kokyaku_tanto_nam: data.kokyakuTantoNam,
  koen_nam: data.koenNam,
  koenbasho_nam: data.koenbashoNam,
  mitu_honbanbi_qty: data.mituHonbanbiQty,
  biko: data.biko,
  comment: data.comment,
  chukei_mei: data.chukeiMei,
  toku_nebiki_mei: data.tokuNebikiMei,
  toku_nebiki_amt: data.tokuNebikiAmt,
  zei_amt: data.zeiAmt,
  zei_rat: data.zeiRat,
  gokei_mei: data.gokeiMei,
  gokei_amt: data.gokeiAmt,
  upd_dat: now,
  upd_user: user,
  kizai_chukei_mei: data.kizaiChukeiMei,
});

/**
 * 明細ヘッド（明細込み）の行を作る
 * 機材・人件費・その他の明細ヘッドを1列に並べ、表示順を振る。id の無い明細ヘッド・明細は FAKE_NEW_ID（新規）にする
 * @param data 見積ヘッドのデータ
 * @param user ユーザー名
 * @param now 登録・更新日時
 */
const toQuotMeisaiHeads = (data: QuotHeadValues, user: string, now: string) => {
  // 見積明細ヘッド準備
  const keys = ['kizai', 'labor', 'other'];
  // 明細ヘッドIDと明細IDの発番
  const meisaiheadList = keys
    .flatMap((key) => data.meisaiHeads?.[key as keyof typeof data.meisaiHeads] ?? [])
    .map((l) => ({
      ...l,
      mituMeisaiHeadId: l.mituMeisaiHeadId ?? FAKE_NEW_ID,
      meisai: l.meisai?.map((m) => ({
        ...m,
        id: m.id ?? FAKE_NEW_ID,
      })),
    }));

  return meisaiheadList.map((l, index) => ({
    mitu_head_id: data.mituHeadId!,
    mitu_meisai_head_id: l.mituMeisaiHeadId,
    mitu_meisai_head_kbn: l.mituMeisaiKbn,
    mitu_meisai_head_nam: l.mituMeisaiHeadNam ?? null,
    head_nam_dsp_flg: Number(l.headNamDspFlg),
    nebiki_nam: l.nebikiNam ?? null,
    nebiki_amt: l.nebikiAmt ?? null,
    nebiki_aft_nam: l.nebikiAftNam ?? null,
    nebiki_aft_amt: l.nebikiAftAmt ?? null,
    dsp_ord_num: index + 1,
    biko_1: l.biko1,
    biko_2: l.biko2,
    biko_3: l.biko3,
    add_dat: now,
    add_user: user,
    upd_dat: now,
    upd_user: user,
    meisai: l.meisai?.map((m) => ({
      mitu_head_id: data.mituHeadId!,
      mitu_meisai_head_id: l.mituMeisaiHeadId,
      mitu_meisai_id: m.id,
      mitu_meisai_nam: m.nam ?? null,
      meisai_qty: m.qty ?? 0,
      meisai_honbanbi_qty: m.honbanbiQty ?? 0,
      meisai_tanka_amt: m.tankaAmt ?? 0,
      shokei_amt: m.shokeiAmt ?? null,
      dsp_ord_num: index + 1,
      add_dat: now,
      add_user: user,
      upd_dat: now,
      upd_user: user,
    })),
  }));
};

type QuotMeisaiHeadRow = ReturnType<typeof toQuotMeisaiHeads>[number];

/**
 * [保存2] 明細ヘッドを新規と更新に分け、新規には明細ヘッドidの最大値＋1から振る
 * @param mituHeadId 見積ヘッドID
 * @param meisaiHeads 明細ヘッド（明細込み）
 * @param connection トランザクションの接続
 * @returns insertMHeadList 新規（登録者のみ）、updateMHeadList 更新（更新者のみ）
 */
const numberQuotMeisaiHeads = async (
  mituHeadId: number | null | undefined,
  meisaiHeads: QuotMeisaiHeadRow[],
  connection: PoolClient
) => {
  // 明細ヘッドの最大IDを取得
  let currentHeadMaxId = (await selectQuotMeisaiHeadMaxId(mituHeadId, connection)) || 0;

  // idがFAKE_NEW_IDなら新規の見積ヘッダ
  const insertMHeadList = meisaiHeads
    .filter((d) => d.mitu_meisai_head_id === FAKE_NEW_ID)
    .map(({ upd_dat, upd_user, ...rest }) => rest)
    .map((h) => {
      currentHeadMaxId++;
      return {
        ...h, // ネストされた meisai 配列も維持
        mitu_meisai_head_id: currentHeadMaxId, // 新しいID
      };
    });
  const updateMHeadList = meisaiHeads
    .filter((d) => d.mitu_meisai_head_id !== FAKE_NEW_ID)
    .map(({ add_dat, add_user, ...rest }) => rest);

  return { insertMHeadList, updateMHeadList };
};

/**
 * [保存3] 明細を新規と更新に分け、新規には明細ヘッドごとに明細idの最大値＋1から振る。表示順は明細ヘッド内の並び順
 * @param allMeisaiHeads 採番済みの明細ヘッド（明細込み）
 * @param connection トランザクションの接続
 * @returns insertMeisaiList 新規、updateMeisaiList 更新
 */
const numberQuotMeisai = async (
  allMeisaiHeads: (Omit<QuotMeisaiHeadRow, 'upd_dat' | 'upd_user'> | Omit<QuotMeisaiHeadRow, 'add_dat' | 'add_user'>)[],
  connection: PoolClient
) => {
  // 明細ヘッダIDのリスト
  const headIds = allMeisaiHeads.map((p) => p.mitu_meisai_head_id);
  // mitu_meisai_head_idと最大mitu_meisai_idのmap化
  const maxIdMap = new Map<number, number>();
  if (headIds.length > 0) {
    // 明細ヘッドごとの最大明細IDを取得
    const maxMeisaiIds = await selectQuotMeisaiMaxIds(headIds, allMeisaiHeads[0].mitu_head_id, connection);
    maxMeisaiIds.forEach((row) => {
      maxIdMap.set(row.mitu_meisai_head_id, row.max_id);
    });
  }
  const insertMeisaiList: MituMeisai[] = [];
  const updateMeisaiList: MituMeisai[] = [];

  allMeisaiHeads.forEach((head) => {
    // 明細無ければreturn
    if (!head.meisai) {
      return;
    }

    // 親ごとに子の最大IDカウンターを初期化
    let currentMeisaiMaxId = maxIdMap.get(head.mitu_meisai_head_id) || 0;

    head.meisai.forEach((meisai, i) => {
      const isNewMeisai = meisai.mitu_meisai_id === FAKE_NEW_ID;

      const meisaiList = { ...meisai, mitu_meisai_head_id: head.mitu_meisai_head_id, dsp_ord_num: i + 1 };

      if (isNewMeisai) {
        currentMeisaiMaxId++;
        insertMeisaiList.push({
          ...meisaiList,
          mitu_meisai_id: currentMeisaiMaxId,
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
 * @param mituHeadId 見積ヘッドID
 * @param updateMeisaiList 更新する明細（既存の明細）
 * @param connection トランザクションの接続
 */
const delRemovedQuotMeisai = async (
  mituHeadId: number | null | undefined,
  updateMeisaiList: MituMeisai[],
  connection: PoolClient
) => {
  // meisaiのIDの組み合わせ比較
  const existingMeisaiIds = await selectQuotMeisaiKeys(mituHeadId, connection);
  const formedMeisai = updateMeisaiList.map((d) => ({
    mitu_head_id: d.mitu_head_id,
    mitu_meisai_head_id: d.mitu_meisai_head_id,
    mitu_meisai_id: d.mitu_meisai_id,
  }));

  const meisaiToDelete = existingMeisaiIds.filter(
    (ex) =>
      // incomingItemsの中に、existingとキーが完全一致するものが「一つも無い」(`!some`)場合にtrueを返す
      !formedMeisai.some(
        (f) =>
          ex.mitu_head_id === f.mitu_head_id &&
          ex.mitu_meisai_head_id === f.mitu_meisai_head_id &&
          f.mitu_meisai_id === ex.mitu_meisai_id
      )
  );
  // 削除明細リストがあれば削除処理
  if (meisaiToDelete.length > 0) {
    await deleteQuotMeisai(meisaiToDelete, connection);
  }
  // meisaiHeads
  const existingMeisaiHeadIds = await selectQuotMeisaiHeadKeys(mituHeadId, connection);
  const exHeads: { mitu_head_id: number; mitu_meisai_head_id: number }[] = Array.from(
    new Set(existingMeisaiHeadIds.map((row) => JSON.stringify(row)))
  ).map((str) => JSON.parse(str));
  const formedHeads: { mitu_head_id: number; mitu_meisai_head_id: number }[] = Array.from(
    new Set(formedMeisai.map(({ mitu_meisai_id, ...rest }) => JSON.stringify(rest)))
  ).map((str) => JSON.parse(str));

  const HeadsToDelete = exHeads.filter(
    (ex) =>
      // incomingItemsの中に、existingとキーが完全一致するものが「一つも無い」(`!some`)場合にtrueを返す
      !formedHeads.some((f) => ex.mitu_head_id === f.mitu_head_id && ex.mitu_meisai_head_id === f.mitu_meisai_head_id)
  );
  // 明細ヘッド削除処理
  if (HeadsToDelete.length > 0) {
    await deleteQuotMeisaiHeads(HeadsToDelete, connection);
  }
};

/**
 * 見積ヘッドを更新する関数
 * @param data 見積ヘッドのデータ
 * @returns 見積ヘッドID
 *
 * 処理は段ごとに関数に分けてあり、ここでは段の呼び出しとトランザクションだけを持つ。段の順番は変えないこと。
 */
export const updateQuot = async (data: QuotHeadValues): Promise<number | null> => {
  const { name: user } = await requirePermission('juchu', permission.juchu_upd);

  /* トランザクション準備 */
  const connection = await pool.connect();

  const now = new Date().toISOString();

  // 明細ヘッド（明細込み）
  const meisaiHeads = toQuotMeisaiHeads(data, user, now);

  try {
    // トランザクション開始
    await connection.query('BEGIN');

    // 1. 見積ヘッダ更新処理（顧客idは入力された顧客名から引く）
    const kokyakuId = await selectKokyakuIdByNam(data.kokyaku, connection);
    const quotHead = toQuotHead(data, kokyakuId[0]?.kokyaku_id ?? null, user, now);
    await updateQuotHead(quotHead, connection);

    // 2. 明細ヘッドの採番
    const { insertMHeadList, updateMHeadList } = await numberQuotMeisaiHeads(data.mituHeadId, meisaiHeads, connection);

    // 3. 明細の採番
    const { insertMeisaiList, updateMeisaiList } = await numberQuotMeisai(
      [...insertMHeadList, ...updateMHeadList],
      connection
    );

    // 4. 画面から消えた明細・明細ヘッドの削除
    await delRemovedQuotMeisai(data.mituHeadId, updateMeisaiList, connection);

    // 5. 明細ヘッド新規挿入
    if (insertMHeadList.length > 0) {
      // 新規処理実行
      await insertQuotMeisaiHead(
        insertMHeadList.map(({ meisai, ...rest }) => rest),
        connection
      );
    }
    // 6. 明細ヘッド更新処理
    if (updateMHeadList.length > 0) {
      // 更新処理実行
      await updateQuoteMeisaiHead(
        updateMHeadList.map(({ meisai, ...rest }) => rest),
        connection
      );
    }
    // 7. 明細新規挿入
    if (insertMeisaiList.length > 0) {
      await insertQuotMeisai(
        insertMeisaiList.map(({ upd_dat, upd_user, ...rest }) => rest),
        connection
      );
    }
    // 8. 明細更新処理
    if (updateMeisaiList.length > 0) {
      await updateQuotMeisai(
        updateMeisaiList.map(({ add_dat, add_user, ...rest }) => rest),
        connection
      );
    }

    await connection.query('COMMIT');
    await revalidatePath('/quotation-list');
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
