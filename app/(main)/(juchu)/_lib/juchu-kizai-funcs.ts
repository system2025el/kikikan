import 'server-only';

import { PoolClient } from 'pg';

import { BASHO_ID, SAGYO_KBN_ID } from '@/app/_lib/constants';
import { insertIdoDenJuchu, selectIdoDenJuchuMaxId } from '@/app/_lib/db/tables/t-ido-den-juchu';
import { insertJuchuKizaiHead } from '@/app/_lib/db/tables/t-juchu-kizai-head';
import { insertJuchuKizaiMeisai } from '@/app/_lib/db/tables/t-juchu-kizai-meisai';
import { insertNyushukoDen } from '@/app/_lib/db/tables/t-nyushuko-den';
import { IdoDenJuchu } from '@/app/_lib/db/types/t-ido-den-juchu-type';
import { JuchuKizaiHead } from '@/app/_lib/db/types/t-juchu-kizai-head-type';
import { JuchuKizaiMeisai } from '@/app/_lib/db/types/t-juchu-kizai-meisai-type';
import { NyushukoDen } from '@/app/_lib/db/types/t-nyushuko-den-type';
import { logError } from '@/app/_lib/log-error';
import { toJapanYMDString } from '@/app/(main)/_lib/date-conversion';

/*
 * メインの受注機材ヘッダー・明細・伝票・移動伝票を新しく作る処理
 * メイン受注機材明細（保存・コピー・分離）と受注画面（受注機材明細のコピー）の両方で使う
 * 'use server' のファイルに置くと外から呼べる Server Action になるため、ここに分けている
 * 引数の型は使う項目だけにしてあり、メイン明細の型（JuchuKizaiHeadValues など）をそのまま渡せる
 */

/** 新しく作るメイン受注機材ヘッダー（使う項目） */
type NewJuchuKizaiHead = {
  juchuHeadId: number;
  juchuHonbanbiQty: number | null;
  nebikiAmt: number | null;
  nebikiRat: number | null;
  mem: string | null;
  headNam: string | null;
};

/** 伝票の日時を決めるための出庫日時・入庫日時 */
type JuchuKizaiHeadDats = {
  kicsShukoDat: Date | null;
  yardShukoDat: Date | null;
  kicsNyukoDat: Date | null;
  yardNyukoDat: Date | null;
};

/** 新しく作るメイン受注機材明細（使う項目） */
type NewJuchuKizaiMeisai = {
  juchuHeadId: number;
  juchuKizaiHeadId: number;
  juchuKizaiMeisaiId: number;
  mShozokuId: number;
  shozokuId: number;
  mem: string | null;
  mem2: string | null;
  kizaiId: number;
  kizaiTankaAmt: number;
  planKizaiQty: number;
  planYobiQty: number;
  planQty: number;
  dspOrdNum: number;
  indentNum: number;
};

/** 新しく作る移動伝票（使う項目） */
type NewIdoDenJuchu = {
  juchuHeadId: number;
  juchuKizaiHeadId: number;
  sagyoDenDat: Date | null;
  mShozokuId: number;
  kizaiId: number;
  planQty: number;
};

/**
 * メイン受注機材ヘッダー新規追加
 * @param juchuKizaiHeadId 受注機材ヘッダーid
 * @param juchuKizaiHeadData 受注機材ヘッダーデータ
 * @param juchuKizaiHeadKbn 受注機材ヘッダー区分
 * @param userNam ユーザー名
 * @param connection
 */
export const addJuchuKizaiHead = async (
  juchuKizaiHeadId: number,
  juchuKizaiHeadData: NewJuchuKizaiHead,
  juchuKizaiHeadKbn: number,
  userNam: string,
  connection: PoolClient
) => {
  const newData: JuchuKizaiHead = {
    juchu_head_id: juchuKizaiHeadData.juchuHeadId,
    juchu_kizai_head_id: juchuKizaiHeadId,
    juchu_kizai_head_kbn: juchuKizaiHeadKbn,
    juchu_honbanbi_qty: juchuKizaiHeadData.juchuHonbanbiQty,
    nebiki_amt: juchuKizaiHeadData.nebikiAmt,
    nebiki_rat: juchuKizaiHeadData.nebikiRat,
    mem: juchuKizaiHeadData.mem,
    head_nam: juchuKizaiHeadData.headNam,
    oya_juchu_kizai_head_id: null,
    ht_kbn: 0,
    add_dat: new Date().toISOString(),
    add_user: userNam,
  };
  try {
    await insertJuchuKizaiHead(newData, connection);
  } catch (e) {
    logError(e);
    throw e;
  }
};

/**
 * メイン受注機材明細新規追加
 * @param juchuKizaiMeisaiData 受注機材明細データ
 * @param userNam ユーザー名
 * @param connection
 */
export const addJuchuKizaiMeisai = async (
  juchuKizaiMeisaiData: NewJuchuKizaiMeisai[],
  userNam: string,
  connection: PoolClient
) => {
  const newData: JuchuKizaiMeisai[] = juchuKizaiMeisaiData.map((d) => ({
    juchu_head_id: d.juchuHeadId,
    juchu_kizai_head_id: d.juchuKizaiHeadId,
    juchu_kizai_meisai_id: d.juchuKizaiMeisaiId,
    kizai_id: d.kizaiId,
    kizai_tanka_amt: d.kizaiTankaAmt,
    plan_kizai_qty: d.planKizaiQty,
    plan_yobi_qty: d.planYobiQty,
    mem: d.mem,
    mem2: d.mem2,
    keep_qty: null,
    add_dat: new Date().toISOString(),
    add_user: userNam,
    shozoku_id: d.shozokuId,
    dsp_ord_num: d.dspOrdNum,
    indent_num: d.indentNum,
  }));

  try {
    await insertJuchuKizaiMeisai(newData, connection);
  } catch (e) {
    logError(e);
    throw e;
  }
};

/**
 * 入出庫伝票新規追加（出庫ピッキング・出庫最終確認・入庫の3行を明細ごとに作る）
 * @param juchuKizaiHeadData 受注機材ヘッダーの出庫日時・入庫日時
 * @param juchuKizaiMeisaiData 受注機材明細データ
 * @param userNam ユーザー名
 * @param connection
 */
export const addNyushukoDen = async (
  juchuKizaiHeadData: JuchuKizaiHeadDats,
  juchuKizaiMeisaiData: NewJuchuKizaiMeisai[],
  userNam: string,
  connection: PoolClient
) => {
  const newShukoStandbyData: NyushukoDen[] = juchuKizaiMeisaiData.map((d) => ({
    juchu_head_id: d.juchuHeadId,
    juchu_kizai_head_id: d.juchuKizaiHeadId,
    juchu_kizai_meisai_id: d.juchuKizaiMeisaiId,
    sagyo_kbn_id: SAGYO_KBN_ID.shukoPicking,
    sagyo_den_dat:
      d.shozokuId === BASHO_ID.kics
        ? juchuKizaiHeadData.kicsShukoDat!.toISOString()
        : juchuKizaiHeadData.yardShukoDat!.toISOString(),
    sagyo_id: d.shozokuId,
    kizai_id: d.kizaiId,
    plan_qty: d.planQty,
    dsp_ord_num: d.dspOrdNum,
    indent_num: d.indentNum,
    add_dat: new Date().toISOString(),
    add_user: userNam,
  }));

  const newShukoCheckData: NyushukoDen[] = juchuKizaiMeisaiData.map((d) => ({
    juchu_head_id: d.juchuHeadId,
    juchu_kizai_head_id: d.juchuKizaiHeadId,
    juchu_kizai_meisai_id: d.juchuKizaiMeisaiId,
    sagyo_kbn_id: SAGYO_KBN_ID.shukoConfirmation,
    sagyo_den_dat:
      d.shozokuId === BASHO_ID.kics
        ? juchuKizaiHeadData.kicsShukoDat!.toISOString()
        : juchuKizaiHeadData.yardShukoDat!.toISOString(),
    sagyo_id: d.shozokuId,
    kizai_id: d.kizaiId,
    plan_qty: d.planQty,
    dsp_ord_num: d.dspOrdNum,
    indent_num: d.indentNum,
    add_dat: new Date().toISOString(),
    add_user: userNam,
  }));

  const newNyukoCheckData: NyushukoDen[] = juchuKizaiMeisaiData.map((d) => ({
    juchu_head_id: d.juchuHeadId,
    juchu_kizai_head_id: d.juchuKizaiHeadId,
    juchu_kizai_meisai_id: d.juchuKizaiMeisaiId,
    sagyo_kbn_id: SAGYO_KBN_ID.nyukoCount,
    // sagyo_den_dat:
    //   d.shozokuId === BASHO_ID.kics
    //     ? juchuKizaiHeadData.kicsNyukoDat!.toISOString()
    //     : juchuKizaiHeadData.yardNyukoDat!.toISOString(),
    sagyo_den_dat:
      juchuKizaiHeadData.kicsNyukoDat && juchuKizaiHeadData.yardNyukoDat && d.mShozokuId === BASHO_ID.kics
        ? juchuKizaiHeadData.kicsNyukoDat.toISOString()
        : juchuKizaiHeadData.kicsNyukoDat && juchuKizaiHeadData.yardNyukoDat && d.mShozokuId === BASHO_ID.yard
          ? juchuKizaiHeadData.yardNyukoDat.toISOString()
          : juchuKizaiHeadData.kicsNyukoDat && !juchuKizaiHeadData.yardNyukoDat
            ? juchuKizaiHeadData.kicsNyukoDat.toISOString()
            : !juchuKizaiHeadData.kicsNyukoDat && juchuKizaiHeadData.yardNyukoDat
              ? juchuKizaiHeadData.yardNyukoDat.toISOString()
              : '',
    // sagyo_id: d.shozokuId,
    sagyo_id:
      juchuKizaiHeadData.kicsNyukoDat && juchuKizaiHeadData.yardNyukoDat && d.mShozokuId === BASHO_ID.kics
        ? BASHO_ID.kics
        : juchuKizaiHeadData.kicsNyukoDat && juchuKizaiHeadData.yardNyukoDat && d.mShozokuId === BASHO_ID.yard
          ? BASHO_ID.yard
          : juchuKizaiHeadData.kicsNyukoDat && !juchuKizaiHeadData.yardNyukoDat
            ? BASHO_ID.kics
            : !juchuKizaiHeadData.kicsNyukoDat && juchuKizaiHeadData.yardNyukoDat
              ? BASHO_ID.yard
              : BASHO_ID.others,
    kizai_id: d.kizaiId,
    plan_qty: d.planQty,
    dsp_ord_num: d.dspOrdNum,
    indent_num: d.indentNum,
    add_dat: new Date().toISOString(),
    add_user: userNam,
  }));

  const mergeData = [...newShukoStandbyData, ...newShukoCheckData, ...newNyukoCheckData];

  try {
    await insertNyushukoDen(mergeData, connection);
  } catch (e) {
    logError(e);
    throw e;
  }
};

/**
 * 移動伝票受注id最大値取得
 * @returns 移動伝票受注id最大値（無ければ null）
 */
export const getIdoDenJuchuMaxId = async () => {
  try {
    const { data, error } = await selectIdoDenJuchuMaxId();
    if (error) {
      if (error.code === 'PGRST116') {
        return null;
      }
      throw new Error('[selectIdoDenJuchuMaxId] DBエラー:', { cause: error });
    }
    return data.ido_den_id;
  } catch (e) {
    logError(e);
    throw e;
  }
};

/**
 * 移動伝票受注新規追加（移動出庫・移動入庫の2行を機材ごとに作る）
 * @param newIdoDenId 新規移動伝票受注id
 * @param idoKizaiData 移動伝票受注データ
 * @param userNam ユーザー名
 * @param connection
 */
export const addIdoDenJuchu = async (
  newIdoDenId: number,
  idoKizaiData: NewIdoDenJuchu[],
  userNam: string,
  connection: PoolClient
) => {
  const newLoadData: IdoDenJuchu[] = idoKizaiData.map((d, index) => ({
    ido_den_id: newIdoDenId + index,
    sagyo_den_dat: toJapanYMDString(d.sagyoDenDat as Date, '-'),
    sagyo_siji_id: d.mShozokuId,
    sagyo_id: d.mShozokuId,
    sagyo_kbn_id: SAGYO_KBN_ID.idoShuko,
    kizai_id: d.kizaiId,
    plan_qty: d.planQty,
    juchu_head_id: d.juchuHeadId,
    juchu_kizai_head_id: d.juchuKizaiHeadId,
    add_dat: new Date().toISOString(),
    add_user: userNam,
  }));

  const newUnloadData: IdoDenJuchu[] = idoKizaiData.map((d, index) => ({
    ido_den_id: newIdoDenId + index,
    sagyo_den_dat: toJapanYMDString(d.sagyoDenDat as Date, '-'),
    sagyo_siji_id: d.mShozokuId,
    sagyo_id: d.mShozokuId === BASHO_ID.kics ? BASHO_ID.yard : BASHO_ID.kics,
    sagyo_kbn_id: SAGYO_KBN_ID.idoNyuko,
    kizai_id: d.kizaiId,
    plan_qty: d.planQty,
    juchu_head_id: d.juchuHeadId,
    juchu_kizai_head_id: d.juchuKizaiHeadId,
    add_dat: new Date().toISOString(),
    add_user: userNam,
  }));

  const mergeData = [...newLoadData, ...newUnloadData];

  try {
    await insertIdoDenJuchu(mergeData, connection);
  } catch (e) {
    logError(e);
    throw e;
  }
};
