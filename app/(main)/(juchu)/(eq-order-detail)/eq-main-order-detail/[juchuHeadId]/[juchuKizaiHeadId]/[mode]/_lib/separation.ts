import { IdoJuchuKizaiMeisaiValues, JuchuKizaiMeisaiValues } from './types';

/**
 * コピー・分離の画面側の計算（画面の state には触らない）
 */

/**
 * コピー・分離で新しい受注機材ヘッダーに付ける移動明細を求める
 * 選んだ機材の移動明細（移動日のあるもの）を、選んだ機材の機材ごとの合計数量にする。合計の無い機材は delFlag を立てる
 * @param selectEq 選んだ機材（コピー・分離する数量）
 * @param idoList 移動明細（画面のもの）
 * @returns idoData 選んだ機材の元の移動明細、newIdoList 新しいヘッダーに付ける移動明細
 */
export const buildNewHeadIdoList = (selectEq: JuchuKizaiMeisaiValues[], idoList: IdoJuchuKizaiMeisaiValues[]) => {
  // 機材id
  const ids = [...new Set(selectEq.map((d) => d.kizaiId))];
  // 移動対象機材
  const idoData = idoList.filter((d) => ids.includes(d.kizaiId) && !d.delFlag && d.sagyoDenDat);

  const sum = selectEq
    .filter((d) => !d.delFlag)
    .reduce((acc, current) => {
      const key = current.kizaiId;
      const currentTotals = acc.get(key) ?? { planKizaiQty: 0, planYobiQty: 0, planQty: 0 };
      currentTotals.planKizaiQty += current.planKizaiQty;
      currentTotals.planYobiQty += current.planYobiQty;
      currentTotals.planQty += current.planQty;

      acc.set(key, currentTotals);

      return acc;
    }, new Map<number, { planKizaiQty: number; planYobiQty: number; planQty: number }>());

  // 移動データの数値更新
  const newIdoList = idoData.map((d) => {
    const total = sum.get(d.kizaiId);
    return total
      ? { ...d, planKizaiQty: total.planKizaiQty, planYobiQty: total.planYobiQty, planQty: total.planQty }
      : { ...d, planKizaiQty: 0, planYobiQty: 0, planQty: 0, delFlag: true };
  });

  return { idoData, newIdoList };
};

/**
 * 分離前の警告で実績・補正数を確かめる明細を求める
 * 一部の分離は分離元の予定数が減り（出庫明細に数量変更として出る）、全数の分離は分離元の伝票・実績が削除される
 * @param selectEq 分離する機材（分離する数量）
 * @param meisaiList 受注機材明細（画面のもの。分離前）
 * @returns partialTargets 一部の分離で予定数が変わる伝票、allTargets 全数を分離する機材
 */
export const getSeparationWarningTargets = (
  selectEq: JuchuKizaiMeisaiValues[],
  meisaiList: JuchuKizaiMeisaiValues[]
) => {
  const separateRows = selectEq
    .filter((eq) => eq.planKizaiQty !== 0 || eq.planYobiQty !== 0)
    .flatMap((eq) => {
      const moto = meisaiList.find((d) => d.dspOrdNum === eq.dspOrdNum);
      return moto ? [{ eq, moto, remainQty: moto.planQty - eq.planQty }] : [];
    });
  // 全数の分離：分離元の伝票（全作業区分・全場所）と実績がまとめて削除されるので、場所を問わず数える
  const allTargets = separateRows
    .filter((r) => r.moto.planKizaiQty - r.eq.planKizaiQty === 0 && r.moto.planYobiQty - r.eq.planYobiQty === 0)
    .map((r) => r.eq);
  // 一部の分離：予定数が変わるのは今の出庫場所の本番の伝票と、事前数を合計数まで下げる場合の事前の伝票だけ
  const partialTargets = separateRows
    .filter((r) => !allTargets.includes(r.eq))
    .flatMap(({ moto, remainQty }) => {
      const target = {
        juchuKizaiMeisaiId: moto.juchuKizaiMeisaiId,
        kizaiId: moto.kizaiId,
        shozokuId: moto.shozokuId,
      };
      return [
        { ...target, jizen: false },
        ...(moto.jizenDat && (moto.jizenQty ?? 0) > remainQty ? [{ ...target, jizen: true }] : []),
      ];
    });

  return { partialTargets, allTargets };
};

/**
 * 分離元の明細から分離する数量を引く。受注数・予備数が両方0になった明細は delFlag を立てる（全数の分離）
 * @param meisaiList 受注機材明細（画面のもの。分離前）
 * @param selectEq 分離する機材（分離する数量）
 * @returns 分離後の分離元の明細（並びは meisaiList と同じ）
 */
export const subtractSeparatedMeisai = (meisaiList: JuchuKizaiMeisaiValues[], selectEq: JuchuKizaiMeisaiValues[]) =>
  meisaiList.map((data) => {
    const eq = selectEq.find((d) => d.dspOrdNum === data.dspOrdNum);
    if (!eq) return data;

    const planKizaiQty = data.planKizaiQty - eq.planKizaiQty;
    const planYobiQty = data.planYobiQty - eq.planYobiQty;

    return {
      ...data,
      planKizaiQty,
      planYobiQty,
      planQty: data.planQty - eq.planQty,
      // 受注数、予備数が両方0になった場合は削除
      delFlag: planKizaiQty === 0 && planYobiQty === 0,
    };
  });

/**
 * 分離元の移動明細から分離する数量を引く。受注数・予備数が両方0になった移動明細は delFlag を立てる
 * @param idoData 分離する機材の元の移動明細
 * @param newIdoList 分離先に付ける移動明細
 * @returns 分離後の分離元の移動明細
 */
export const subtractSeparatedIdo = (idoData: IdoJuchuKizaiMeisaiValues[], newIdoList: IdoJuchuKizaiMeisaiValues[]) =>
  idoData.map((data) => {
    const ido = newIdoList.find((d) => d.kizaiId === data.kizaiId);
    if (!ido) return data;

    const planKizaiQty = data.planKizaiQty - ido.planKizaiQty;
    const planYobiQty = data.planYobiQty - ido.planYobiQty;

    return {
      ...data,
      planKizaiQty,
      planYobiQty,
      planQty: data.planQty - ido.planQty,
      // 受注数、予備数が両方0になった場合は削除
      delFlag: planKizaiQty === 0 && planYobiQty === 0,
    };
  });

/**
 * 分離が済んだ後に画面に残す分離元の明細・移動明細と、在庫テーブルから除く行を求める
 * @param meisaiList 受注機材明細（画面のもの。分離前）
 * @param motoMeisaiList 分離後の分離元の明細（subtractSeparatedMeisai の結果）
 * @param idoList 移動明細（画面のもの。分離前）
 * @param motoIdoList 分離後の分離元の移動明細（subtractSeparatedIdo の結果）
 */
export const getRemainAfterSeparation = (
  meisaiList: JuchuKizaiMeisaiValues[],
  motoMeisaiList: JuchuKizaiMeisaiValues[],
  idoList: IdoJuchuKizaiMeisaiValues[],
  motoIdoList: IdoJuchuKizaiMeisaiValues[]
) => {
  // 削除された明細を除いた状態に更新
  // 準備数が分離後の合計数を超えた明細は、サーバー側で合計数まで下げているので画面も合わせる
  const beforeRemainMeisai = motoMeisaiList.filter((data) => !data.delFlag);
  const remainMeisai = beforeRemainMeisai.map((data) =>
    data.jizenDat && (data.jizenQty ?? 0) > data.planQty ? { ...data, jizenQty: data.planQty } : data
  );
  // 分離対象外の移動明細を残したまま、分離対象の移動明細のみ差し替える
  const motoIdoMap = new Map(motoIdoList.map((data) => [data.kizaiId, data]));
  const remainIdo = idoList.map((data) => motoIdoMap.get(data.kizaiId) ?? data).filter((data) => !data.delFlag);
  // 在庫テーブルは表示中の機材明細と同じ並びのため、削除された明細のindexを除く
  let visibleIndex = 0;
  const deleteStockIndexes: number[] = [];
  meisaiList.forEach((data, i) => {
    if (data.delFlag) return;
    if (motoMeisaiList[i].delFlag) {
      deleteStockIndexes.push(visibleIndex);
    }
    visibleIndex++;
  });

  return { beforeRemainMeisai, remainMeisai, remainIdo, deleteStockIndexes };
};
