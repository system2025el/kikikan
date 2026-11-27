import 'server-only';

import { PoolClient } from 'pg';

import { selectCtnMaxMeisaiIdTx } from '@/app/_lib/db/tables/t-juchu-ctn-meisai';
import { selectJuchuKizaiMeisaiMaxIdWithDenTx } from '@/app/_lib/db/tables/t-juchu-kizai-meisai';
import { deleteKicsOrYardNyukoDen, deleteNyushukoDen } from '@/app/_lib/db/tables/t-nyushuko-den';
import { deleteKizaiIdNyushukoResult, deleteNyukoResult } from '@/app/_lib/db/tables/t-nyushuko-result';
import { logError } from '@/app/_lib/log-error';

import { createNyukoDenMeisaiIdPicker } from './reuse-nyuko-den';

/*
 * 受注機材明細（メイン・返却・キープ）の保存処理で、3画面とも同じ中身だった内部処理
 * 'use server' のファイルに置くと外から呼べる Server Action になるため、ここに分けている
 * 引数は明細のキー（受注ヘッダー・受注機材ヘッダー・明細・機材）を持つ行なら、どの画面の明細の型でも渡せる
 */

/** 明細のキー（各画面の明細の型はこれを含む） */
type MeisaiKey = {
  juchuHeadId: number;
  juchuKizaiHeadId: number;
  juchuKizaiMeisaiId: number;
  kizaiId: number;
};

/**
 * 明細の入出庫伝票を削除（全作業区分）
 * @param rows 明細
 * @param connection
 */
export const delNyushukoDen = async (rows: MeisaiKey[], connection: PoolClient) => {
  try {
    for (const d of rows) {
      await deleteNyushukoDen(
        {
          juchu_head_id: d.juchuHeadId,
          juchu_kizai_head_id: d.juchuKizaiHeadId,
          juchu_kizai_meisai_id: d.juchuKizaiMeisaiId,
          kizai_id: d.kizaiId,
        },
        connection
      );
    }
  } catch (e) {
    logError(e);
    throw e;
  }
};

/**
 * 明細の入庫伝票を削除（入庫場所を指定）
 * @param rows 明細
 * @param sagyoId 入庫場所
 * @param connection
 */
export const delKicsOrYardNyukoDen = async (rows: MeisaiKey[], sagyoId: number, connection: PoolClient) => {
  try {
    for (const d of rows) {
      await deleteKicsOrYardNyukoDen(
        {
          juchu_head_id: d.juchuHeadId,
          juchu_kizai_head_id: d.juchuKizaiHeadId,
          juchu_kizai_meisai_id: d.juchuKizaiMeisaiId,
          kizai_id: d.kizaiId,
          sagyo_id: sagyoId,
        },
        connection
      );
    }
  } catch (e) {
    logError(e);
    throw e;
  }
};

/**
 * 明細の入出庫実績を削除（全作業区分）
 * @param rows 明細
 * @param connection
 */
export const delNyushukoResult = async (rows: MeisaiKey[], connection: PoolClient) => {
  try {
    for (const d of rows) {
      await deleteKizaiIdNyushukoResult(d.juchuHeadId, d.juchuKizaiHeadId, d.juchuKizaiMeisaiId, d.kizaiId, connection);
    }
  } catch (e) {
    logError(e);
    throw e;
  }
};

/**
 * 明細の入庫実績を削除（入庫場所を指定）
 * @param rows 明細
 * @param sagyoId 入庫場所
 * @param connection
 */
export const delNyukoResult = async (rows: MeisaiKey[], sagyoId: number, connection: PoolClient) => {
  try {
    for (const d of rows) {
      await deleteNyukoResult(d.juchuHeadId, d.juchuKizaiHeadId, d.juchuKizaiMeisaiId, d.kizaiId, sagyoId, connection);
    }
  } catch (e) {
    logError(e);
    throw e;
  }
};

/**
 * HT・ゲートが先に作った入庫伝票（受注明細なし）の明細idを使い回すための選び出し関数（機材・コンテナで共有する）
 */
export type NyukoDenMeisaiIdPicker = ReturnType<typeof createNyukoDenMeisaiIdPicker>;

/** 明細id割り振りの対象になる明細の項目 */
type AssignableMeisai = {
  juchuKizaiMeisaiId: number;
  kizaiId: number;
  dspOrdNum: number;
  delFlag: boolean;
  saveFlag: boolean;
};

/**
 * 返却・キープ明細の新規の行に明細idを割り振り、追加・更新・削除に分ける（DBには書かない）
 * 採番は、機材は受注機材明細と入出庫伝票の最大値＋1（送信RPCが作った明細の無い伝票と重ならないように）、
 * コンテナは受注コンテナ明細とコンテナの入出庫伝票の最大値＋1（出庫明細・送信RPCと同じ）。
 * HT・ゲートが先に作った入庫伝票があれば、その明細idを使い回す
 * @param ctn コンテナの明細か
 * @param head 受注ヘッダーid・受注機材ヘッダーid
 * @param list 画面の明細（削除した明細を含む）
 * @param pickNyukoDenMeisaiId 使い回す明細idの選び出し関数
 * @param connection
 * @returns savedList 明細id割り振り済みの全明細（削除した明細を含む）、addList・updateList・deleteList
 */
export const assignMeisaiIds = async <T extends AssignableMeisai>(
  ctn: boolean,
  head: { juchuHeadId: number; juchuKizaiHeadId: number },
  list: T[],
  pickNyukoDenMeisaiId: NyukoDenMeisaiIdPicker,
  connection: PoolClient
) => {
  let newMeisaiId =
    (ctn
      ? await selectCtnMaxMeisaiIdTx(head.juchuHeadId, head.juchuKizaiHeadId, connection)
      : await selectJuchuKizaiMeisaiMaxIdWithDenTx(head.juchuHeadId, head.juchuKizaiHeadId, connection)) + 1;
  const savedList: T[] = list.map((d) =>
    d.juchuKizaiMeisaiId === 0 && !d.delFlag
      ? { ...d, juchuKizaiMeisaiId: pickNyukoDenMeisaiId(ctn, d.kizaiId, d.dspOrdNum) ?? newMeisaiId++ }
      : d
  );

  return {
    savedList,
    // 追加
    addList: savedList.filter((d) => !d.delFlag && !d.saveFlag),
    // 更新
    updateList: savedList.filter((d) => !d.delFlag && d.saveFlag),
    // 削除
    deleteList: savedList.filter((d) => d.delFlag && d.saveFlag),
  };
};

/** assignMeisaiIds の結果 */
export type AssignedMeisai<T extends AssignableMeisai> = Awaited<ReturnType<typeof assignMeisaiIds<T>>>;
