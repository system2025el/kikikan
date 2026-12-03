'use server';

import { selectOneEqpt } from '@/app/_lib/db/tables/m-kizai';
import { selectBundledEqptIds, selectSetOptions } from '@/app/_lib/db/tables/m-kizai-set';
import { selectActiveBumons } from '@/app/_lib/db/tables/v_bumon_lst';
import { selectChosenEqptsDetails } from '@/app/_lib/db/tables/v-kizai-list';
import { selectActiveEqpts } from '@/app/_lib/db/tables/v-kizai-lst-sel';
import { logError } from '@/app/_lib/log-error';
import { requireLogin } from '@/app/(main)/_lib/auth';

import { EqptBumon, EqptSelection, SelectedEqptsValues } from './eqpt-selection-types';

/*
 * 機材選択ダイアログ（受注機材明細・見積・移動明細）と機材マスタ系の選択で共通のサーバー処理
 */

/**
 * 機材選択で使う部門リストを取得する
 * @returns 無効化フラグなし、表示順の部門の配列
 */
const getBumonsForEqptSelection = async (): Promise<EqptBumon[]> => {
  try {
    const { data, error } = await selectActiveBumons();
    if (error) {
      throw new Error('[selectActiveBumons] DBエラー:', { cause: error });
    }
    if (!data || data.length === 0) {
      return [];
    }
    return data.map((d, index) => ({
      id: d.bumon_id!,
      label: d.bumon_nam ?? '',
      tblDspNum: index,
    }));
  } catch (e) {
    logError(e);
    throw e;
  }
};

/**
 * 機材選択に表示するための機材リスト
 * @param query 検索キーワード
 * @param includeCtn コンテナも出すか（受注機材明細はコンテナを出庫明細で追加するので出さない。見積・移動は出す）
 * @returns
 */
export const getEqptsForEqptSelection = async (
  query: string = '',
  includeCtn: boolean = false
): Promise<EqptSelection[]> => {
  await requireLogin();

  try {
    const data = await selectActiveEqpts(query);
    if (!data || data.rowCount === 0) {
      return [];
    }
    return includeCtn ? data.rows : data.rows.filter((d) => d.ctnFlg !== 1);
  } catch (e) {
    logError(e);
    throw e;
  }
};

/**
 * 機材選択ダイアログを開いたときのデータ（機材一覧・部門一覧）を取得する
 * Server Action は1本ずつ順番に処理されるので、画面からは1回の呼び出しで済ませ、サーバー側で2つを同時に取る
 * （エラーの記録は中で呼ぶ各取得関数が行う）
 * @param includeCtn コンテナも出すか（getEqptsForEqptSelection と同じ）
 * @returns eqpts 機材一覧（検索キーワードなし）、bumons 部門一覧
 */
export const getEqptSelectionDialogData = async (includeCtn: boolean = false) => {
  await requireLogin();

  const [eqpts, bumons] = await Promise.all([getEqptsForEqptSelection('', includeCtn), getBumonsForEqptSelection()]);
  return { eqpts, bumons };
};

/**
 * セットオプションを持つ機材のIDの配列を取得する
 * @param idList 選ばれた機材たちの機材IDリスト
 * @returns セットオプション付きの機材のID配列、なかった場合は空配列
 */
export const checkSetoptions = async (idList: number[]): Promise<number[]> => {
  await requireLogin();

  try {
    const { rows: setIdList } = await selectBundledEqptIds(idList);
    if (!setIdList || setIdList.length === 0) return [];
    return Array.from(new Set(setIdList.map((d) => d.kizai_id)));
  } catch (e) {
    logError(e);
    throw e;
  }
};

/**
 * 最終的に選ばれたすべての機材IDから、機材の配列を取得する
 * @param idList 最終的に選ばれたすべての機材IDの配列
 * @returns {SelectedEqptsValues[]} 明細に渡す機材の配列
 */
export const getSelectedEqpts = async (idList: number[]) => {
  await requireLogin();

  try {
    const { data, error } = await selectChosenEqptsDetails(idList);
    if (error) {
      throw new Error('[selectChosenEqptsDetails] DBエラー:', { cause: error });
    }
    if (!data) return [];
    const selectedEqpts: SelectedEqptsValues[] = data.map((d) => ({
      kizaiId: d.kizai_id ?? 0,
      kizaiNam: d.kizai_nam ?? '',
      shozokuId: d.shozoku_id ?? 0,
      shozokuNam: d.shozoku_nam ?? '',
      kizaiGrpCod: d.kizai_grp_cod ?? '',
      dspOrdNum: d.dsp_ord_num ?? 0,
      regAmt: d.reg_amt ?? 0,
      kizaiQty: d.kizai_qty ?? 0,
      ctnFlg: d.ctn_flg === 1 ? true : false,
      indentNum: 0,
    }));
    return selectedEqpts;
  } catch (e) {
    logError(e);
    throw e;
  }
};

/**
 * セットオプション選択画面に表示する配列
 * @param {number} kizaiId 親機材のID
 * @returns setList セットオプションの配列、eqptNam 親機材名
 */
const getSetOptions = async (kizaiId: number) => {
  try {
    const [setOptions, eqptNam] = await Promise.all([selectSetOptions(kizaiId), selectOneEqpt(kizaiId)]);
    if (!setOptions || eqptNam.error) {
      throw new Error('セットオプション取得時エラー');
    }
    const setList: EqptSelection[] = (setOptions.rows ?? []).map((d) => ({
      kizaiId: d.set_kizai_id,
      kizaiNam: d.kizai_nam,
      shozokuNam: d.shozoku_nam,
      bumonId: d.bumon_id,
      kizaiGrpCod: d.kizai_grp_cod,
      ctnFlg: d.ctn_flg,
    }));

    return { setList: setList, eqptNam: eqptNam.data.kizai_nam ?? '' };
  } catch (e) {
    logError(e);
    throw e;
  }
};

/**
 * セットオプション選択ダイアログで、1つのセット有機材を表示するときのデータを取得する
 * （親機材の詳細・セットオプション一覧。開いたときはセットの無い単独機材の詳細も）
 * Server Action は1本ずつ順番に処理されるので、画面からは1回の呼び出しで済ませ、サーバー側で同時に取る
 * @param oyaKizaiId 表示するセット有機材の機材id
 * @param soloKizaiIds セットの無い単独機材の機材id（開いたときだけ渡す。null なら取らない）
 * @returns oya 親機材の詳細、sets セットオプション一覧と親機材名、solo 単独機材の詳細（取らないときは空配列）
 */
export const getSetOptionDialogData = async (oyaKizaiId: number, soloKizaiIds: number[] | null) => {
  await requireLogin();

  const [oya, sets, solo] = await Promise.all([
    getSelectedEqpts([oyaKizaiId]),
    getSetOptions(oyaKizaiId),
    soloKizaiIds ? getSelectedEqpts(soloKizaiIds) : [],
  ]);
  return { oya, sets, solo };
};

/**
 * セットオプション選択ダイアログの「別セット選択」で、選んだセット機材と次の親機材の詳細をまとめて取得する
 * @param setKizaiIds 選んだセット機材の機材id
 * @param oyaKizaiId 親機材の機材id
 * @returns sets 選んだセット機材の詳細、oya 親機材の詳細
 */
export const getSetAndOyaEqpts = async (setKizaiIds: number[], oyaKizaiId: number) => {
  await requireLogin();

  const [sets, oya] = await Promise.all([getSelectedEqpts(setKizaiIds), getSelectedEqpts([oyaKizaiId])]);
  return { sets, oya };
};
