'use server';

import { revalidatePath } from 'next/cache';
import { PoolClient } from 'pg';

import { isJizenSagyoKbn, JUCHU_KIZAI_HEAD_KBN, NYUSHUKO_SHUBETU_ID, SAGYO_KBN_ID } from '@/app/_lib/constants';
import pool, { refreshVRfid } from '@/app/_lib/db/postgres';
import {
  deleteJuchuContainerMeisaiShozoku,
  selectCtnMaxMeisaiIdTx,
  selectJuchuContainerMeisaiRowsTx,
  selectMeisaiMaxDspOrdNumTx,
  updateJuchuContainerMeisaiMem,
  updateJuchuContainerMeisaiPlanMem,
  upsertJuchuContainerMeisaiColumns,
} from '@/app/_lib/db/tables/t-juchu-ctn-meisai';
import {
  lockJuchuKizaiHeadsTx,
  selectChildJuchuKizaiHeadCountTx,
  selectJuchuKizaiHeadNams,
} from '@/app/_lib/db/tables/t-juchu-kizai-head';
import {
  selectJuchuKizaiNyushukoConfirmListTx,
  selectJuchuKizaiNyushukoMatchTx,
} from '@/app/_lib/db/tables/t-juchu-kizai-nyushuko';
import { deleteShukoCtnResult } from '@/app/_lib/db/tables/t-nyushuko-ctn-result';
import {
  deleteShukoCtnDen,
  lockNyushukoDenForNumberingTx,
  selectShukoCtnDenRowsTx,
  updateNyushukoDen,
  updateNyushukoDenAdjustToPlan,
  upsertNyushukoDen,
} from '@/app/_lib/db/tables/t-nyushuko-den';
import {
  deleteNyushukoFix,
  insertNyushukoFix,
  selectFixedJuchuKizaiHeadIdsTx,
  selectFixedSagyoIdsTx,
} from '@/app/_lib/db/tables/t-nyushuko-fix';
import { selectActiveEqpts } from '@/app/_lib/db/tables/v-kizai-lst-sel';
import { selectNyushukoOne } from '@/app/_lib/db/tables/v-nyushuko-den2-head';
import { selectCtnNyushukoDetailTx, selectNyushukoDetail } from '@/app/_lib/db/tables/v-nyushuko-den2-lst';
import { JuchuCtnMeisai } from '@/app/_lib/db/types/t_juchu_ctn_meisai-type';
import { NyushukoDen } from '@/app/_lib/db/types/t-nyushuko-den-type';
import { NyushukoFix } from '@/app/_lib/db/types/t-nyushuko-fix-type';
import { logError } from '@/app/_lib/log-error';
import { requirePermission } from '@/app/(main)/_lib/auth';
import { syncNyukoCtnAfterDelete } from '@/app/(main)/_lib/ctn-nyuko-funcs';
import {
  NYUSHUKO_FIX_ERROR,
  NyushukoFixError,
  NyushukoFixResult,
  toNyushukoFixErrorReason,
} from '@/app/(main)/_lib/nyushuko-fix-error';
import { permission } from '@/app/(main)/_lib/permission';

import { getJizenDetail, getJizenDetailTable, updJizenAdjust } from './jizen-funcs';
import { hasShukoDiff, toShukoDetailTableValues } from './shuko-diff';
import { ShukoCtnSaveResult, ShukoCtnSelectionValues, ShukoDetailTableValues, ShukoDetailValues } from './types';

/**
 * 出庫明細取得
 * @param juchuHeadId 受注ヘッダーid
 * @param juchuKizaiHeadKbn 受注機材ヘッダー区分
 * @param nyushukoBashoId 入出庫場所id
 * @param nyushukoDat 入出庫日時
 * @param sagyoKbnId 作業区分id
 * @param juchuKizaiHeadId 受注機材ヘッダーid（事前（80/90）のときだけ。事前は機材ヘッダーごとに開く）
 * @returns
 */
export const getShukoDetail = async (
  juchuHeadId: number,
  juchuKizaiHeadKbn: number,
  nyushukoBashoId: number,
  nyushukoDat: string,
  sagyoKbnId: number,
  juchuKizaiHeadId?: number
) => {
  await requirePermission('nyushuko', permission.nyushuko_ref);

  if (isJizenSagyoKbn(sagyoKbnId)) {
    return juchuKizaiHeadId
      ? await getJizenDetail(juchuHeadId, juchuKizaiHeadId, nyushukoBashoId, nyushukoDat, sagyoKbnId)
      : null;
  }
  try {
    const data = await selectNyushukoOne(
      juchuHeadId,
      juchuKizaiHeadKbn,
      nyushukoBashoId,
      nyushukoDat,
      NYUSHUKO_SHUBETU_ID.shuko
    );

    // 出庫日時が設定されていてもその場所に出庫伝票が無い場合（例：KICS出庫日時だけあり明細は全てYARD所属）は
    // 該当行が無い。呼び出し元で「見つかりません」を表示させるためnullを返す。
    if (data.length === 0) return null;

    const juchuKizaiHeadIds: number[] =
      data[0].juchu_kizai_head_idv?.split(',').map((id: string) => parseInt(id)) || [];

    // 受注機材ヘッダーごとの明細名（head_namv は合体しているヘッダーの明細名をつないだものなので、ヘッダーごとに取り直す）
    const { data: headNams, error: headNamsError } =
      juchuKizaiHeadIds.length > 0
        ? await selectJuchuKizaiHeadNams(juchuHeadId, juchuKizaiHeadIds)
        : { data: [], error: null };
    if (headNamsError) {
      throw new Error('[getShukoDetail] DBエラー:', { cause: headNamsError });
    }

    const nyukoDetailData: ShukoDetailValues = {
      juchuHeadId: juchuHeadId,
      juchuKizaiHeadKbn: juchuKizaiHeadKbn,
      nyushukoBashoId: nyushukoBashoId,
      nyushukoDat: nyushukoDat,
      sagyoKbnId: sagyoKbnId,
      juchuKizaiHeadIds: juchuKizaiHeadIds,
      juchuKizaiHeadNams: (headNams ?? []).map((h) => ({
        juchuKizaiHeadId: h.juchu_kizai_head_id,
        headNam: h.head_nam,
      })),
      nyushukoShubetuId: NYUSHUKO_SHUBETU_ID.shuko,
      headNamv: data[0].head_namv,
      koenNam: data[0].koen_nam,
      koenbashoNam: data[0].koenbasho_nam,
      kokyakuNam: data[0].kokyaku_nam,
      juchuDat: data[0].juchu_dat,
      memv: data[0].memv,
      nyuryokuUser: data[0].nyuryoku_user,
    };

    return nyukoDetailData;
  } catch (e) {
    logError(e);
    throw e;
  }
};

/**
 * 出庫明細テーブルデータ取得
 * @param juchuHeadId 受注ヘッダーid
 * @param nyushukoBashoId 入出庫場所id
 * @param nyushukoDat 入出庫日
 * @param sagyoKbnId 作業区分id
 * @param juchuKizaiHeadId 受注機材ヘッダーid（事前（80/90）のときだけ）
 * @returns
 */
export const getShukoDetailTable = async (
  juchuHeadId: number,
  juchuKizaiHeadKbn: number,
  nyushukoBashoId: number,
  nyushukoDat: string,
  sagyoKbnId: number,
  juchuKizaiHeadId?: number
) => {
  await requirePermission('nyushuko', permission.nyushuko_ref);

  if (isJizenSagyoKbn(sagyoKbnId)) {
    return juchuKizaiHeadId
      ? await getJizenDetailTable(juchuHeadId, juchuKizaiHeadId, nyushukoBashoId, nyushukoDat, sagyoKbnId)
      : [];
  }
  try {
    const data = await selectNyushukoDetail(juchuHeadId, juchuKizaiHeadKbn, nyushukoBashoId, nyushukoDat, sagyoKbnId);

    return toShukoDetailTableValues(data);
  } catch (e) {
    logError(e);
    throw e;
  }
};

/**
 * 出庫明細画面に合体している受注機材ヘッダーid（画面のヘッダー一覧と明細行の両方から集める）
 * @param shukoDetailData 出庫データ
 * @param shukoDetailTableData 出庫テーブルデータ
 * @returns
 */
const collectJuchuKizaiHeadIds = (
  shukoDetailData: ShukoDetailValues,
  shukoDetailTableData: ShukoDetailTableValues[]
) => [
  ...new Set(
    [...shukoDetailData.juchuKizaiHeadIds, ...shukoDetailTableData.map((d) => d.juchuKizaiHeadId)].filter(
      (id) => id !== null && id !== undefined && !Number.isNaN(id)
    )
  ),
];

/**
 * [出発1] 出発できるかを確かめ、出発する（未出発の受注機材ヘッダーの）行を返す
 * 画面を開いた後に出発・出発解除や HT・ゲートからの送信があった場合に備えて、確定済みのヘッダーと明細をトランザクション内で取り直す
 * @param shukoDetailData 出庫データ
 * @param shukoDetailTableData 出庫テーブルデータ（画面の値。合体しているヘッダーを集めるのに使う）
 * @param connection
 * @returns unfixedJuchuKizaiHeadIds 未出発のヘッダー、targetTableData それらの行（読取数は DB から取り直した値）
 * @throws NyushukoFixError 出発できないとき（すべて出発済み・不足過剰・ピッキングに受注削除の行）
 */
const checkShukoDeparture = async (
  shukoDetailData: ShukoDetailValues,
  shukoDetailTableData: ShukoDetailTableValues[],
  connection: PoolClient
) => {
  // 画面を開いた後に出発・出発解除された場合に備えて、確定済みのヘッダーをトランザクション内で取り直す
  const allJuchuKizaiHeadIds = collectJuchuKizaiHeadIds(shukoDetailData, shukoDetailTableData);
  const fixedJuchuKizaiHeadIds = await selectFixedJuchuKizaiHeadIdsTx(
    shukoDetailData.juchuHeadId,
    allJuchuKizaiHeadIds,
    SAGYO_KBN_ID.shukoConfirmed,
    shukoDetailData.nyushukoDat,
    shukoDetailData.nyushukoBashoId,
    connection
  );
  const unfixedJuchuKizaiHeadIds = allJuchuKizaiHeadIds.filter((id) => !fixedJuchuKizaiHeadIds.includes(id));
  if (unfixedJuchuKizaiHeadIds.length === 0) {
    throw new NyushukoFixError(NYUSHUKO_FIX_ERROR.allFixed, '[updShukoDetail] すでにすべて出発済みです');
  }

  // 不足・過剰の確認を DB から取り直した明細でやり直す（画面を開いた後に HT・ゲートから送信された分も含める）
  // 出発するのは未出発のヘッダーだけなので、確認も未出発のヘッダーの行だけで行う（条件は画面と同じ hasShukoDiff）
  const currentTableData = toShukoDetailTableValues(
    await selectNyushukoDetail(
      shukoDetailData.juchuHeadId,
      shukoDetailData.juchuKizaiHeadKbn,
      shukoDetailData.nyushukoBashoId,
      shukoDetailData.nyushukoDat,
      shukoDetailData.sagyoKbnId,
      connection
    )
  );
  if (currentTableData.some((d) => unfixedJuchuKizaiHeadIds.includes(d.juchuKizaiHeadId) && hasShukoDiff(d))) {
    throw new NyushukoFixError(NYUSHUKO_FIX_ERROR.diff, '[updShukoDetail] 不足・過剰があります');
  }

  // 最終確認から出発するときは、同じ出庫のピッキングに受注削除の行（実績が残っている）が無いかも確認する
  // ピッキングだけに実績がある機材を削除すると、受注削除はピッキングの行にだけ残り、最終確認の差異チェックに掛からない
  // （そのヘッダーは最終確認の行が無くても合体しているヘッダーとして出発済みになるため、取り除く前に出発させない）
  if (shukoDetailData.sagyoKbnId === SAGYO_KBN_ID.shukoConfirmation) {
    const pickingTableData = toShukoDetailTableValues(
      await selectNyushukoDetail(
        shukoDetailData.juchuHeadId,
        shukoDetailData.juchuKizaiHeadKbn,
        shukoDetailData.nyushukoBashoId,
        shukoDetailData.nyushukoDat,
        SAGYO_KBN_ID.shukoPicking,
        connection
      )
    );
    if (
      pickingTableData.some(
        (d) =>
          unfixedJuchuKizaiHeadIds.includes(d.juchuKizaiHeadId) &&
          d.juchuMeisaiDelFlg === 1 &&
          (d.resultQty ?? 0) + (d.resultAdjQty ?? 0) > 0
      )
    ) {
      throw new NyushukoFixError(
        NYUSHUKO_FIX_ERROR.pickingDeleted,
        '[updShukoDetail] ピッキングに受注削除の行があります'
      );
    }
  }

  // 未出発のヘッダーの行だけを対象にする
  // ※読取数は DB から取り直した明細を使う（画面を開いた後に HT・ゲートから送信された分も確定に含めるため）
  const targetTableData = currentTableData.filter((d) => unfixedJuchuKizaiHeadIds.includes(d.juchuKizaiHeadId));

  return { unfixedJuchuKizaiHeadIds, targetTableData };
};

/**
 * [出発2] 読取数＋補正数が0のコンテナを、その場所の出庫伝票・実績・受注コンテナ明細ごと削除する（入庫伝票も作らない）
 * キープは対象外（何も削除しない）
 * @param shukoDetailData 出庫データ
 * @param allCtnData 出発するコンテナの行
 * @param userNam ユーザー名
 * @param connection
 * @returns 削除しなかったコンテナ（予定数を確定するもの）
 */
const deleteZeroShukoCtn = async (
  shukoDetailData: ShukoDetailValues,
  allCtnData: ShukoDetailTableValues[],
  userNam: string,
  connection: PoolClient
) => {
  const zeroCtnData =
    shukoDetailData.juchuKizaiHeadKbn !== JUCHU_KIZAI_HEAD_KBN.keep
      ? allCtnData.filter((d) => (d.resultQty ?? 0) + (d.resultAdjQty ?? 0) === 0)
      : [];
  for (const d of zeroCtnData) {
    await deleteShukoCtnDen(d, shukoDetailData.nyushukoBashoId, connection);
    await deleteShukoCtnResult(
      d.juchuHeadId,
      d.juchuKizaiHeadId,
      d.kizaiId,
      shukoDetailData.nyushukoBashoId,
      connection
    );
    await deleteJuchuContainerMeisaiShozoku(d, shukoDetailData.nyushukoBashoId, connection);
  }
  await syncNyukoCtnAfterDelete(zeroCtnData, shukoDetailData.nyushukoBashoId, userNam, connection);
  return allCtnData.filter((d) => !zeroCtnData.includes(d));
};

/**
 * [出発3] コンテナの予定数を確定し（受注コンテナ明細・出庫伝票）、受注機材ヘッダーごとに入庫伝票を作る
 * @param shukoDetailData 出庫データ
 * @param ctnData 予定数を確定するコンテナの行
 * @param unfixedJuchuKizaiHeadIds 出発する（未出発の）受注機材ヘッダー
 * @param userNam ユーザー名
 * @param connection
 */
const confirmShukoCtn = async (
  shukoDetailData: ShukoDetailValues,
  ctnData: ShukoDetailTableValues[],
  unfixedJuchuKizaiHeadIds: number[],
  userNam: string,
  connection: PoolClient
) => {
  // コンテナ明細の予定数を確定（読取数＋補正数）
  await upsJuchuCtnMeisai(ctnData, userNam, connection);

  // コンテナ出庫伝票追加更新
  await upsShukoDen(ctnData, userNam, connection);

  for (const juchuKizaiHeadId of unfixedJuchuKizaiHeadIds) {
    // 対象のコンテナデータ
    const targetCtnData = ctnData.filter((d) => d.juchuKizaiHeadId === juchuKizaiHeadId);
    if (targetCtnData.length === 0) {
      continue;
    }
    await syncCtnNyukoDenForHead(shukoDetailData, juchuKizaiHeadId, targetCtnData, userNam, connection);
  }
};

/**
 * [出発3の中] 1つの受注機材ヘッダーについて、出発するコンテナの入庫伝票を作る
 * 入庫場所と数量は、そのヘッダーの出庫・入庫の場所の組み合わせで決まる
 * - 入庫場所が2つ：出庫した場所と同じ場所に入庫する
 * - 入庫場所が1つ・出庫場所が2つ：その入庫場所に、もう一方の出庫場所が出発済みならその数量も足して入庫する
 * - 入庫場所が1つ・出庫場所が1つ：その入庫場所に入庫する
 * @param shukoDetailData 出庫データ
 * @param juchuKizaiHeadId 受注機材ヘッダーid
 * @param targetCtnData そのヘッダーの出発するコンテナの行
 * @param userNam ユーザー名
 * @param connection
 */
const syncCtnNyukoDenForHead = async (
  shukoDetailData: ShukoDetailValues,
  juchuKizaiHeadId: number,
  targetCtnData: ShukoDetailTableValues[],
  userNam: string,
  connection: PoolClient
) => {
  // 出庫日・入庫日（トランザクション内で読む）
  const shukoDat = await selectJuchuKizaiNyushukoConfirmListTx(
    shukoDetailData.juchuHeadId,
    juchuKizaiHeadId,
    NYUSHUKO_SHUBETU_ID.shuko,
    connection
  );
  const nyukoDat = await selectJuchuKizaiNyushukoConfirmListTx(
    shukoDetailData.juchuHeadId,
    juchuKizaiHeadId,
    NYUSHUKO_SHUBETU_ID.nyuko,
    connection
  );

  if (nyukoDat.length === 2) {
    const nyushukoDat = nyukoDat.find((d) => d.nyushuko_basho_id === shukoDetailData.nyushukoBashoId);
    if (nyushukoDat) {
      await upsNyukoDen(
        targetCtnData,
        null,
        nyushukoDat.nyushuko_dat,
        nyushukoDat.nyushuko_basho_id,
        userNam,
        connection
      );
    }
  } else if (nyukoDat.length === 1 && shukoDat.length === 2) {
    const otherShukoDat = shukoDat.find((d) => d.nyushuko_basho_id !== shukoDetailData.nyushukoBashoId);
    // ここで return するとトランザクションを開いたまま接続を返してしまうため、例外にして ROLLBACK させる
    if (!otherShukoDat) {
      throw new Error('[syncCtnNyukoDenForHead] もう一方の出庫場所の出庫日が見つかりません');
    }

    // もう一方の出庫場所の数量を足すのは、その場所が出発済みのときだけ（確定した数量だけを入庫予定にする）
    // 未出発の場所の分は、その場所の出発時に（こちらの確定値と合わせて）入庫伝票に入る
    const departedBashoIds = await selectFixedSagyoIdsTx(
      shukoDetailData.juchuHeadId,
      juchuKizaiHeadId,
      SAGYO_KBN_ID.shukoConfirmed,
      connection
    );
    // （同じヘッダーの出発は lockJuchuKizaiHeadsTx で順番に処理されるので、もう一方が同時に出発していても、その確定後に読める）
    const otherShukoData = departedBashoIds.includes(otherShukoDat.nyushuko_basho_id)
      ? await selectCtnNyushukoDetailTx(
          shukoDetailData.juchuHeadId,
          juchuKizaiHeadId,
          shukoDetailData.juchuKizaiHeadKbn,
          otherShukoDat.nyushuko_basho_id,
          otherShukoDat.nyushuko_dat,
          shukoDetailData.sagyoKbnId,
          connection
        )
      : [];

    await upsNyukoDen(
      targetCtnData,
      otherShukoData,
      nyukoDat[0].nyushuko_dat,
      nyukoDat[0].nyushuko_basho_id,
      userNam,
      connection
    );
  } else if (nyukoDat.length === 1 && shukoDat.length === 1) {
    await upsNyukoDen(
      targetCtnData,
      null,
      nyukoDat[0].nyushuko_dat,
      nyukoDat[0].nyushuko_basho_id,
      userNam,
      connection
    );
  }
};

/**
 * 出発
 * 合体している受注機材ヘッダーの一部が出発済みでも出発できる。未出発のヘッダーの分だけ処理し、
 * 出発済みのヘッダーのコンテナ明細・伝票・確定には触らない
 * @param shukoDetailData 出庫データ
 * @param shukoDetailTableData 出庫テーブルデータ
 * @param userNam ユーザー名
 * @returns 失敗したときは理由（画面で文言を出し分ける）
 */
export const updShukoDetail = async (
  shukoDetailData: ShukoDetailValues,
  shukoDetailTableData: ShukoDetailTableValues[]
): Promise<NyushukoFixResult> => {
  const { name: userNam } = await requirePermission('nyushuko', permission.nyushuko_upd);

  if (shukoDetailTableData.length === 0) {
    return { ok: false, reason: NYUSHUKO_FIX_ERROR.other };
  }

  const connection = await pool.connect();

  try {
    await connection.query('BEGIN');

    // 0. 同じ受注機材ヘッダーの出発・出発解除・機材明細削除と同時に走らないよう、ヘッダーの行をロックする
    //    （確認より前に取り、待ったときも確認は相手の確定後の状態でやり直す）
    await lockJuchuKizaiHeadsTx(
      shukoDetailData.juchuHeadId,
      collectJuchuKizaiHeadIds(shukoDetailData, shukoDetailTableData),
      connection
    );

    // 1. 出発できるかを確かめ、出発するヘッダーと行を取り直す
    const { unfixedJuchuKizaiHeadIds, targetTableData } = await checkShukoDeparture(
      shukoDetailData,
      shukoDetailTableData,
      connection
    );
    // コンテナデータ
    const allCtnData = targetTableData.filter((data) => data.ctnFlg);

    // 2. 読取数＋補正数が0のコンテナを削除する
    const ctnData = await deleteZeroShukoCtn(shukoDetailData, allCtnData, userNam, connection);

    // 3. キープ以外はコンテナの予定数を確定し、入庫伝票を作る
    if (shukoDetailData.juchuKizaiHeadKbn !== JUCHU_KIZAI_HEAD_KBN.keep && ctnData && ctnData.length > 0) {
      await confirmShukoCtn(shukoDetailData, ctnData, unfixedJuchuKizaiHeadIds, userNam, connection);
    }

    // 4. 入出庫確定追加（未出発のヘッダーのみ）
    await addShukoFix(shukoDetailData, unfixedJuchuKizaiHeadIds, userNam, connection);

    await connection.query('COMMIT');

    await revalidatePath('/shuko-list');
    await revalidatePath('/nyuko-list');

    return { ok: true };
  } catch (e) {
    logError(e);
    await connection.query('ROLLBACK');
    return { ok: false, reason: toNyushukoFixErrorReason(e) };
  } finally {
    refreshVRfid().catch((err) => {
      console.error('バックグラウンドでのマテビュー更新に失敗:', err);
    });
    connection.release();
  }
};

/**
 * 受注コンテナ明細の予定数確定（出発時）
 * 既にある行は予定数（読取数＋補正数）だけを更新し、表示順・メモは変えない。
 * 行が無いとき（改修前の予定外コンテナなど）だけ追加する。表示順は伝票の表示順（K と Y でそろえた値）を使う
 * @param shukoDetailTableData 出庫テーブルデータ
 * @param userNam ユーザー名
 * @param connection
 */
const upsJuchuCtnMeisai = async (
  shukoDetailTableData: ShukoDetailTableValues[],
  userNam: string,
  connection: PoolClient
) => {
  const upsertCtnData: JuchuCtnMeisai[] = shukoDetailTableData.map((d) => ({
    juchu_head_id: d.juchuHeadId,
    juchu_kizai_head_id: d.juchuKizaiHeadId,
    juchu_kizai_meisai_id: d.juchuKizaiMeisaiId,
    kizai_id: d.kizaiId,
    plan_kizai_qty: (d.resultQty ?? 0) + (d.resultAdjQty ?? 0),
    shozoku_id: d.nyushukoBashoId,
    dsp_ord_num: d.dspOrdNumMeisai,
    indent_num: d.indentNum,
    add_dat: new Date().toISOString(),
    add_user: userNam,
  }));
  try {
    await upsertJuchuContainerMeisaiColumns(upsertCtnData, ['plan_kizai_qty'], connection);

    return true;
  } catch (e) {
    throw e;
  }
};

/**
 * 出庫伝票追加更新
 * @param shukoDetailTableData
 * @param userNam
 * @param connection
 * @returns
 */
const upsShukoDen = async (shukoDetailTableData: ShukoDetailTableValues[], userNam: string, connection: PoolClient) => {
  const upsCtnShukoCheckData: NyushukoDen[] = shukoDetailTableData.map((d) => ({
    juchu_head_id: d.juchuHeadId,
    juchu_kizai_head_id: d.juchuKizaiHeadId,
    juchu_kizai_meisai_id: d.juchuKizaiMeisaiId,
    kizai_id: d.kizaiId,
    plan_qty: (d.resultQty ?? 0) + (d.resultAdjQty ?? 0),
    sagyo_den_dat: d.nyushukoDat,
    sagyo_id: d.nyushukoBashoId,
    sagyo_kbn_id: SAGYO_KBN_ID.shukoConfirmation,
    dsp_ord_num: d.dspOrdNumMeisai,
    indent_num: d.indentNum,
    add_dat: new Date().toISOString(),
    add_user: userNam,
    upd_dat: null,
    upd_user: null,
  }));

  try {
    await upsertNyushukoDen(upsCtnShukoCheckData, connection);

    return true;
  } catch (e) {
    logError(e);
    throw e;
  }
};

const upsNyukoDen = async (
  shukoDetailTableData: ShukoDetailTableValues[],
  otherShukoData: { juchu_kizai_head_id: number | null; kizai_id: number | null; plan_qty: number | null }[] | null,
  nyukoDat: string,
  nyushukoBashoId: number,
  userNam: string,
  connection: PoolClient
) => {
  const upsCtnNyukoCheckData: NyushukoDen[] = shukoDetailTableData.map((d) => ({
    juchu_head_id: d.juchuHeadId,
    juchu_kizai_head_id: d.juchuKizaiHeadId,
    juchu_kizai_meisai_id: d.juchuKizaiMeisaiId,
    kizai_id: d.kizaiId,
    plan_qty: otherShukoData
      ? (d.resultQty ?? 0) +
        (d.resultAdjQty ?? 0) +
        (otherShukoData.find((data) => data.juchu_kizai_head_id === d.juchuKizaiHeadId && data.kizai_id === d.kizaiId)
          ?.plan_qty ?? 0)
      : (d.resultQty ?? 0) + (d.resultAdjQty ?? 0),
    sagyo_den_dat: nyukoDat,
    sagyo_id: nyushukoBashoId,
    sagyo_kbn_id: SAGYO_KBN_ID.nyukoCount,
    dsp_ord_num: d.dspOrdNumMeisai,
    indent_num: d.indentNum,
    add_dat: new Date().toISOString(),
    add_user: userNam,
    upd_dat: null,
    upd_user: null,
  }));

  try {
    await upsertNyushukoDen(upsCtnNyukoCheckData, connection);

    return true;
  } catch (e) {
    logError(e);
    throw e;
  }
};

/**
 * 出庫確定新規追加
 * 確定は受注機材ヘッダー単位。合体した明細で出発済みのヘッダーまで追加すると主キー違反になるため、
 * 呼び出し元で未出発のヘッダーに絞って渡す
 * @param shukoDetailData 出庫データ
 * @param juchuKizaiHeadIds 確定を追加する受注機材ヘッダーid（未出発のもの）
 * @param userNam ユーザー名
 * @param connection
 */
const addShukoFix = async (
  shukoDetailData: ShukoDetailValues,
  juchuKizaiHeadIds: number[],
  userNam: string,
  connection: PoolClient
) => {
  const targetIds = [...new Set(juchuKizaiHeadIds.filter((id) => id !== null))];
  if (targetIds.length === 0) {
    return true;
  }

  const newFixData: NyushukoFix[] = targetIds.map((id) => ({
    juchu_head_id: shukoDetailData.juchuHeadId,
    juchu_kizai_head_id: id,
    sagyo_kbn_id: SAGYO_KBN_ID.shukoConfirmed,
    sagyo_den_dat: shukoDetailData.nyushukoDat,
    sagyo_id: shukoDetailData.nyushukoBashoId,
    sagyo_fix_flg: 1,
    upd_dat: new Date().toISOString(),
    upd_user: userNam,
  }));

  try {
    await insertNyushukoFix(newFixData, connection);
    return true;
  } catch (e) {
    throw e;
  }
};

/**
 * 出発解除
 * @param shukoDetailData 出庫データ
 * @param shukoDetailTableData 出庫テーブルデータ
 * @param userNam ユーザー名
 * @returns 失敗したときは理由（画面で文言を出し分ける）
 */
export const delShukoFix = async (
  shukoDetailData: ShukoDetailValues,
  shukoDetailTableData: ShukoDetailTableValues[]
): Promise<NyushukoFixResult> => {
  await requirePermission('nyushuko', permission.nyushuko_upd);

  // 接続を取る前に判定する（取った後に return すると接続が返らない）
  if (shukoDetailTableData.length === 0) {
    return { ok: false, reason: NYUSHUKO_FIX_ERROR.other };
  }

  const connection = await pool.connect();

  const juchuKizaiHeadIds = collectJuchuKizaiHeadIds(shukoDetailData, shukoDetailTableData);

  const deleteFixData = juchuKizaiHeadIds.map((d) => ({
    juchu_head_id: shukoDetailData.juchuHeadId,
    juchu_kizai_head_id: d,
    sagyo_kbn_id: SAGYO_KBN_ID.shukoConfirmed,
    sagyo_id: shukoDetailData.nyushukoBashoId,
  }));

  try {
    await connection.query('BEGIN');

    // 同じ受注機材ヘッダーの出発・出発解除・機材明細削除と同時に走らないよう、ヘッダーの行をロックする
    await lockJuchuKizaiHeadsTx(shukoDetailData.juchuHeadId, juchuKizaiHeadIds, connection);

    // ほかの人が先に出発解除していないか、トランザクション内で確定済みのヘッダーを取り直す
    const fixedJuchuKizaiHeadIds = await selectFixedJuchuKizaiHeadIdsTx(
      shukoDetailData.juchuHeadId,
      juchuKizaiHeadIds,
      SAGYO_KBN_ID.shukoConfirmed,
      shukoDetailData.nyushukoDat,
      shukoDetailData.nyushukoBashoId,
      connection
    );
    if (fixedJuchuKizaiHeadIds.length === 0) {
      throw new NyushukoFixError(NYUSHUKO_FIX_ERROR.noneFixed, '[delShukoFix] すでに出発解除されています');
    }

    // 子伝票（返却・キープ）があると解除できない（画面では確認せず、ここで理由 hasChild を返す）
    const childCount = await selectChildJuchuKizaiHeadCountTx(
      shukoDetailData.juchuHeadId,
      juchuKizaiHeadIds,
      connection
    );
    if (childCount > 0) {
      throw new NyushukoFixError(NYUSHUKO_FIX_ERROR.hasChild, '[delShukoFix] 子伝票があるため出発解除できません');
    }

    for (const data of deleteFixData) {
      await deleteNyushukoFix(data, connection);
    }

    await connection.query('COMMIT');

    await revalidatePath('/shuko-list');

    return { ok: true };
  } catch (e) {
    logError(e);
    await connection.query('ROLLBACK');
    return { ok: false, reason: toNyushukoFixErrorReason(e) };
  } finally {
    connection.release();
  }
};

export const updShukoAdjust = async (adjustData: ShukoDetailTableValues[]) => {
  const { name: userNam } = await requirePermission('nyushuko', permission.nyushuko_upd);

  // 事前（80/90）は本番の補正も上書きする。本番が出発済みなら補正しない
  if (adjustData.length > 0 && isJizenSagyoKbn(adjustData[0].sagyoKbnId ?? 0)) {
    if (!(await updJizenAdjust(adjustData, userNam))) {
      throw new Error('[updShukoAdjust] 本番の出庫が出発済みのため、事前の補正はできません');
    }
    return;
  }
  const connection = await pool.connect();
  try {
    await connection.query('BEGIN');

    // 補正は画面に出ている予定数までにとどめ、予定数は書かない（書くと開いたあとに受注側で変えた予定数が戻ってしまう。
    // 予定数が変わっていれば、補正後の再表示で数量変更の強調と差が出る）
    for (const d of adjustData) {
      await updateNyushukoDenAdjustToPlan(
        {
          juchu_head_id: d.juchuHeadId,
          juchu_kizai_head_id: d.juchuKizaiHeadId,
          juchu_kizai_meisai_id: d.juchuKizaiMeisaiId,
          sagyo_kbn_id: d.sagyoKbnId ?? 0,
          sagyo_den_dat: d.nyushukoDat,
          sagyo_id: d.nyushukoBashoId,
          kizai_id: d.kizaiId,
        },
        d.planQty ?? 0,
        userNam,
        connection
      );
    }

    await connection.query('COMMIT');
  } catch (e) {
    logError(e);
    await connection.query('ROLLBACK');
    throw e;
  } finally {
    refreshVRfid().catch((err) => {
      console.error('バックグラウンドでのマテビュー更新に失敗:', err);
    });
    connection.release();
  }
};

/**
 * コンテナ保存で、画面に出す理由がある失敗
 */
class ShukoCtnSaveError extends Error {}

/**
 * コンテナ選択ダイアログの選択肢（有効なコンテナ）
 * @returns
 */
export const getShukoCtnSelection = async (): Promise<ShukoCtnSelectionValues[]> => {
  await requirePermission('nyushuko', permission.nyushuko_ref);

  try {
    const data = await selectActiveEqpts('');
    return data.rows
      .filter((d) => d.ctnFlg === 1)
      .map((d) => ({ kizaiId: d.kizaiId as number, kizaiNam: (d.kizaiNam as string) ?? '' }));
  } catch (e) {
    logError(e);
    throw e;
  }
};

/**
 * コンテナ保存（出庫明細・最終確認）
 * 追加：出庫チェック伝票（sagyo_kbn_id = 20）とその場所の受注コンテナ明細を作る
 * 更新：予定数（伝票・受注コンテナ明細）とメモ（受注コンテナ明細）。出発済みのヘッダーはメモだけ
 * 削除：その場所の出庫伝票（ピッキング・最終確認）・コンテナ実績・受注コンテナ明細
 * 採番は HT・ゲートの送信RPC（nyushuko_send_20261009_1）と同じ規則（K と Y で明細ID・表示順をそろえる。
 * 同じコンテナが無ければ受注機材ヘッダー内のコンテナの最大値 + 1）
 * @param shukoDetailData 出庫データ
 * @param ctnRows 保存するコンテナの行（追加・削除・変更があった行だけ）
 * @param userNam ユーザー名
 * @returns 成功したときは取り直した出庫明細テーブルデータ（取り直しだけ失敗したら null）、失敗したときは画面に出す文言
 */
export const saveShukoCtn = async (
  shukoDetailData: ShukoDetailValues,
  ctnRows: ShukoDetailTableValues[]
): Promise<ShukoCtnSaveResult> => {
  const { name: userNam } = await requirePermission('nyushuko', permission.nyushuko_upd);

  if (
    shukoDetailData.sagyoKbnId !== SAGYO_KBN_ID.shukoConfirmation ||
    shukoDetailData.juchuKizaiHeadKbn === JUCHU_KIZAI_HEAD_KBN.keep
  ) {
    return { ok: false, message: 'この画面ではコンテナを編集できません' };
  }

  const juchuHeadId = shukoDetailData.juchuHeadId;
  const bashoId = shukoDetailData.nyushukoBashoId;
  const nyushukoDat = shukoDetailData.nyushukoDat;

  const targets = ctnRows.filter((d) => d.ctnFlg === 1);
  const addRows = targets.filter((d) => !d.saveFlag && !d.delFlag);
  const delRows = targets.filter((d) => d.saveFlag && d.delFlag);
  const updRows = targets.filter((d) => d.saveFlag && !d.delFlag);

  if ([...addRows, ...updRows].some((d) => d.planQty === null || !Number.isInteger(d.planQty) || d.planQty < 0)) {
    return { ok: false, message: '予定数は0以上の整数で入力してください' };
  }

  const connection = await pool.connect();
  /** COMMIT 済みか（確定後の失敗を保存の失敗として返さないため） */
  let committed = false;

  try {
    await connection.query('BEGIN');

    // 追加があるときは、送信RPCと同時に明細idを採番しないよう、確認・採番の前に伝票テーブルをロックする
    if (addRows.length > 0) {
      await lockNyushukoDenForNumberingTx(connection);
    }

    const juchuKizaiHeadIds = [...new Set(targets.map((d) => d.juchuKizaiHeadId))];
    if (juchuKizaiHeadIds.some((id) => !shukoDetailData.juchuKizaiHeadIds.includes(id))) {
      throw new ShukoCtnSaveError('この出庫明細に無い受注明細が含まれています。開き直してください');
    }

    // 画面を開いた後にメイン明細で出庫日時・出庫場所が変えられていないか
    const matchedJuchuKizaiHeadIds = await selectJuchuKizaiNyushukoMatchTx(
      juchuHeadId,
      juchuKizaiHeadIds,
      NYUSHUKO_SHUBETU_ID.shuko,
      bashoId,
      nyushukoDat,
      connection
    );
    if (juchuKizaiHeadIds.some((id) => !matchedJuchuKizaiHeadIds.includes(id))) {
      throw new ShukoCtnSaveError('出庫日時・場所が変更されています。開き直してください');
    }

    // 出発済みのヘッダーは、追加・削除・予定数の変更ができない（メモは変更できる）
    const fixedJuchuKizaiHeadIds = await selectFixedJuchuKizaiHeadIdsTx(
      juchuHeadId,
      juchuKizaiHeadIds,
      SAGYO_KBN_ID.shukoConfirmed,
      nyushukoDat,
      bashoId,
      connection
    );
    if ([...addRows, ...delRows].some((d) => fixedJuchuKizaiHeadIds.includes(d.juchuKizaiHeadId))) {
      throw new ShukoCtnSaveError('出発済みのため、コンテナの追加・削除はできません。開き直してください');
    }

    const now = new Date().toISOString();

    // 追加
    for (const juchuKizaiHeadId of [...new Set(addRows.map((d) => d.juchuKizaiHeadId))]) {
      const rows = addRows.filter((d) => d.juchuKizaiHeadId === juchuKizaiHeadId);
      const ctnMeisaiRows = await selectJuchuContainerMeisaiRowsTx(juchuHeadId, juchuKizaiHeadId, connection);
      const ctnDenRows = await selectShukoCtnDenRowsTx(juchuHeadId, juchuKizaiHeadId, connection);

      // 画面を開いた後に HT・ゲートや別の人が同じコンテナを付けていたら、予定数を上書きしないよう中止する
      if (rows.some((r) => ctnDenRows.some((d) => d.sagyo_id === bashoId && d.kizai_id === r.kizaiId))) {
        throw new ShukoCtnSaveError('既に追加されているコンテナがあります。開き直してください');
      }

      // 明細idは受注機材ヘッダー内のコンテナ（受注コンテナ明細・全場所のコンテナの伝票）の最大値 + 1
      // （場所内の最大値だと、別の場所の別のコンテナと明細idが重なるため。機材とは重なってよい）
      let maxMeisaiId = await selectCtnMaxMeisaiIdTx(juchuHeadId, juchuKizaiHeadId, connection);
      let maxDspOrdNum = await selectMeisaiMaxDspOrdNumTx(juchuHeadId, juchuKizaiHeadId, connection);

      const newDen: NyushukoDen[] = [];
      const newCtnMeisai: JuchuCtnMeisai[] = [];
      for (const r of rows) {
        // 同じコンテナが別の場所（受注コンテナ明細・出庫チェック伝票）にあれば、明細ID・表示順をそろえる
        const sameKizai = [
          ...ctnMeisaiRows
            .filter((c) => c.kizai_id === r.kizaiId)
            .map((c) => ({ meisaiId: c.juchu_kizai_meisai_id, dspOrdNum: c.dsp_ord_num })),
          ...ctnDenRows
            .filter((d) => d.sagyo_id !== bashoId && d.kizai_id === r.kizaiId)
            .map((d) => ({ meisaiId: d.juchu_kizai_meisai_id, dspOrdNum: d.dsp_ord_num })),
        ];
        const meisaiId = sameKizai.length > 0 ? Math.min(...sameKizai.map((s) => s.meisaiId)) : ++maxMeisaiId;
        const sameDspOrdNums = sameKizai.map((s) => s.dspOrdNum).filter((n): n is number => n !== null);
        const dspOrdNum = sameDspOrdNums.length > 0 ? Math.min(...sameDspOrdNums) : ++maxDspOrdNum;

        newDen.push({
          juchu_head_id: juchuHeadId,
          juchu_kizai_head_id: juchuKizaiHeadId,
          juchu_kizai_meisai_id: meisaiId,
          kizai_id: r.kizaiId,
          plan_qty: r.planQty ?? 0,
          sagyo_den_dat: nyushukoDat,
          sagyo_id: bashoId,
          sagyo_kbn_id: SAGYO_KBN_ID.shukoConfirmation,
          dsp_ord_num: dspOrdNum,
          indent_num: 0,
          add_dat: now,
          add_user: userNam,
        });
        newCtnMeisai.push({
          juchu_head_id: juchuHeadId,
          juchu_kizai_head_id: juchuKizaiHeadId,
          juchu_kizai_meisai_id: meisaiId,
          kizai_id: r.kizaiId,
          shozoku_id: bashoId,
          plan_kizai_qty: r.planQty ?? 0,
          mem: r.mem2 ? r.mem2 : null,
          dsp_ord_num: dspOrdNum,
          indent_num: 0,
          add_dat: now,
          add_user: userNam,
        });
      }

      await upsertNyushukoDen(newDen, connection);
      await upsertJuchuContainerMeisaiColumns(newCtnMeisai, ['plan_kizai_qty', 'mem'], connection);
    }

    // 更新
    for (const r of updRows) {
      if (fixedJuchuKizaiHeadIds.includes(r.juchuKizaiHeadId)) {
        // 出発済みはメモだけ
        await updateJuchuContainerMeisaiMem(
          {
            juchuHeadId: r.juchuHeadId,
            juchuKizaiHeadId: r.juchuKizaiHeadId,
            juchuKizaiMeisaiId: r.juchuKizaiMeisaiId,
            kizaiId: r.kizaiId,
            shozokuId: bashoId,
            mem: r.mem2 ? r.mem2 : null,
          },
          userNam,
          connection
        );
        continue;
      }

      await updateNyushukoDen(
        {
          juchu_head_id: r.juchuHeadId,
          juchu_kizai_head_id: r.juchuKizaiHeadId,
          juchu_kizai_meisai_id: r.juchuKizaiMeisaiId,
          kizai_id: r.kizaiId,
          sagyo_kbn_id: SAGYO_KBN_ID.shukoConfirmation,
          sagyo_id: bashoId,
          sagyo_den_dat: nyushukoDat,
          plan_qty: r.planQty ?? 0,
          upd_dat: now,
          upd_user: userNam,
        },
        connection
      );
      // 受注コンテナ明細は更新だけ（作らない）。画面を開いた後にほかの人が削除していれば0件で何もしない
      // （upsert だと、伝票の無い受注コンテナ明細だけが作り直され、在庫を引き当ててしまうため）
      await updateJuchuContainerMeisaiPlanMem(
        {
          juchuHeadId: r.juchuHeadId,
          juchuKizaiHeadId: r.juchuKizaiHeadId,
          juchuKizaiMeisaiId: r.juchuKizaiMeisaiId,
          kizaiId: r.kizaiId,
          shozokuId: bashoId,
          planKizaiQty: r.planQty ?? 0,
          mem: r.mem2 ? r.mem2 : null,
        },
        userNam,
        connection
      );
    }

    // 削除
    for (const r of delRows) {
      await deleteShukoCtnDen(r, bashoId, connection);
      await deleteShukoCtnResult(r.juchuHeadId, r.juchuKizaiHeadId, r.kizaiId, bashoId, connection);
      await deleteJuchuContainerMeisaiShozoku(r, bashoId, connection);
    }
    await syncNyukoCtnAfterDelete(delRows, bashoId, userNam, connection);

    await connection.query('COMMIT');
    committed = true;

    await revalidatePath('/shuko-list');

    const data = await getShukoDetailTable(
      juchuHeadId,
      shukoDetailData.juchuKizaiHeadKbn,
      bashoId,
      nyushukoDat,
      shukoDetailData.sagyoKbnId
    );

    return { ok: true, data };
  } catch (e) {
    logError(e);
    // 確定後（明細の取り直しなど）の失敗は、保存の失敗ではない。失敗と返すと利用者がもう一度保存してしまう
    if (committed) return { ok: true, data: null };
    await connection.query('ROLLBACK');
    return { ok: false, message: e instanceof ShukoCtnSaveError ? e.message : '保存に失敗しました' };
  } finally {
    if (delRows.length > 0) {
      refreshVRfid().catch((err) => {
        console.error('バックグラウンドでのマテビュー更新に失敗:', err);
      });
    }
    connection.release();
  }
};
