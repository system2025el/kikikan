import { KeepJuchuContainerMeisaiValues, KeepJuchuKizaiMeisaiValues } from './types';

/**
 * キープ受注機材明細の保存で何が変わったか（saveKeepJuchuKizai に渡し、どの段を動かすかを決める）
 */
export type KeepSaveChanges = {
  /** キープ受注機材ヘッダー（フォームのどれか）が変わったか */
  head: boolean;
  /** KICS出庫日時が変わったか */
  kicsShukoDat: boolean;
  /** KICS入庫日時が変わったか */
  kicsNyukoDat: boolean;
  /** YARD出庫日時が変わったか */
  yardShukoDat: boolean;
  /** YARD入庫日時が変わったか */
  yardNyukoDat: boolean;
  /** キープ受注機材明細が変わったか */
  meisai: boolean;
  /** キープ受注コンテナ明細が変わったか */
  ctn: boolean;
};

/** キープ数を変えた明細（数量変更の警告で実績を確かめる。キープに事前準備は無いので jizen は常に false） */
export type KeepPlanChangedTarget = {
  juchuKizaiMeisaiId: number;
  kizaiId: number;
  shozokuId: number;
  jizen: false;
};

/** 明細の突き合わせに使うキー */
const meisaiKey = (d: { juchuKizaiMeisaiId: number; kizaiId: number }) => `${d.juchuKizaiMeisaiId}_${d.kizaiId}`;

/**
 * 保存で何が変わったかと、数量変更の警告で確かめる明細を求める
 * 画面の state には触らない（元のリストと編集中のリストを比べるだけ）
 * @param isDirty フォーム（キープ受注機材ヘッダー）が変わったか
 * @param dirtyFields フォームの変わった項目
 * @param originMeisai キープ受注機材明細（元データ）
 * @param meisai キープ受注機材明細（編集中。削除した明細を含む）
 * @param originCtn キープ受注コンテナ明細（元データ）
 * @param ctn キープ受注コンテナ明細（編集中。削除したコンテナを含む）
 */
export const detectKeepSaveChanges = ({
  isDirty,
  dirtyFields,
  originMeisai,
  meisai,
  originCtn,
  ctn,
}: {
  isDirty: boolean;
  dirtyFields: { kicsShukoDat?: unknown; kicsNyukoDat?: unknown; yardShukoDat?: unknown; yardNyukoDat?: unknown };
  originMeisai: KeepJuchuKizaiMeisaiValues[];
  meisai: KeepJuchuKizaiMeisaiValues[];
  originCtn: KeepJuchuContainerMeisaiValues[];
  ctn: KeepJuchuContainerMeisaiValues[];
}): { changes: KeepSaveChanges; planChangedTargets: KeepPlanChangedTarget[] } => {
  const changes: KeepSaveChanges = {
    head: isDirty,
    kicsShukoDat: !!dirtyFields.kicsShukoDat,
    kicsNyukoDat: !!dirtyFields.kicsNyukoDat,
    yardShukoDat: !!dirtyFields.yardShukoDat,
    yardNyukoDat: !!dirtyFields.yardNyukoDat,
    meisai: JSON.stringify(originMeisai) !== JSON.stringify(meisai.filter((d) => !d.delFlag)),
    ctn: JSON.stringify(originCtn) !== JSON.stringify(ctn.filter((d) => !d.delFlag)),
  };

  // キープ数を変えた明細（保存済みで出庫場所を変えていない明細のみ。出庫場所を変えた明細は元の伝票・実績を削除して作り直す）
  // 出庫の伝票の予定数はキープ数なので、実績があれば出庫明細の数量が変わる（数量変更）ので警告する
  const originMeisaiMap = new Map(originMeisai.map((d) => [meisaiKey(d), d]));
  const planChangedTargets = meisai.flatMap((d): KeepPlanChangedTarget[] => {
    const origin = d.saveFlag && !d.delFlag ? originMeisaiMap.get(meisaiKey(d)) : undefined;
    return origin && origin.shozokuId === d.shozokuId && origin.keepQty !== d.keepQty
      ? [{ juchuKizaiMeisaiId: d.juchuKizaiMeisaiId, kizaiId: d.kizaiId, shozokuId: d.shozokuId, jizen: false }]
      : [];
  });

  return { changes, planChangedTargets };
};
