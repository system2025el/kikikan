import { getJizenChangedRows, withoutJizen } from './jizen';
import { IdoJuchuKizaiMeisaiValues, JuchuKizaiMeisaiValues } from './types';

/**
 * メイン受注機材明細の保存で何が変わったか（saveJuchuKizai に渡し、どの段を動かすかを決める）
 */
export type SaveChanges = {
  /** 受注機材ヘッダー（フォームのどれか）が変わったか */
  head: boolean;
  /** KICS出庫日時が変わったか */
  kicsShukoDat: boolean;
  /** KICS入庫日時が変わったか */
  kicsNyukoDat: boolean;
  /** YARD出庫日時が変わったか */
  yardShukoDat: boolean;
  /** YARD入庫日時が変わったか */
  yardNyukoDat: boolean;
  /** 受注機材明細が変わったか（事前準備の項目を除く） */
  meisai: boolean;
  /** 事前準備が変わったか */
  jizen: boolean;
  /** 移動明細が変わったか */
  ido: boolean;
};

/** 出庫場所・数量の変更を確かめる明細のキー（伝票の場所は shozokuId） */
type MeisaiTarget = { juchuKizaiMeisaiId: number; kizaiId: number; shozokuId: number };

/**
 * 保存前に、作業中確認・数量変更の警告で実績を確かめる明細
 */
export type WorkingCheckTargets = {
  /** 出庫場所を変えた明細（shozokuId は変更前の場所） */
  shozokuChangedRows: MeisaiTarget[];
  /** 事前日時を設定・変更・解除した明細 */
  jizenDatChangedRows: JuchuKizaiMeisaiValues[];
  /** 数量を変えた明細（jizen=true は事前数、false は合計数） */
  planChangedTargets: (MeisaiTarget & { jizen: boolean })[];
};

/** 明細の突き合わせに使うキー */
const meisaiKey = (d: { juchuKizaiMeisaiId: number; kizaiId: number }) => `${d.juchuKizaiMeisaiId}_${d.kizaiId}`;

/**
 * 保存で何が変わったかと、作業中確認・数量変更の警告で確かめる明細を求める
 * 画面の state には触らない（元のリストと編集中のリストを比べるだけ）
 * @param isDirty フォーム（受注機材ヘッダー）が変わったか
 * @param dirtyFields フォームの変わった項目
 * @param originMeisai 受注機材明細（元データ）
 * @param meisai 受注機材明細（編集中。削除した明細を含む）
 * @param originIdo 移動明細（元データ）
 * @param ido 移動明細（編集中）
 */
export const detectSaveChanges = ({
  isDirty,
  dirtyFields,
  originMeisai,
  meisai,
  originIdo,
  ido,
}: {
  isDirty: boolean;
  dirtyFields: { kicsShukoDat?: unknown; kicsNyukoDat?: unknown; yardShukoDat?: unknown; yardNyukoDat?: unknown };
  originMeisai: JuchuKizaiMeisaiValues[];
  meisai: JuchuKizaiMeisaiValues[];
  originIdo: IdoJuchuKizaiMeisaiValues[];
  ido: IdoJuchuKizaiMeisaiValues[];
}): { changes: SaveChanges; targets: WorkingCheckTargets } => {
  // 事前準備が変わった明細（保存済みの明細のみ。追加・削除した明細は明細の変更として扱う）
  const jizenChangedRows = getJizenChangedRows(originMeisai, meisai);

  const changes: SaveChanges = {
    head: isDirty,
    kicsShukoDat: !!dirtyFields.kicsShukoDat,
    kicsNyukoDat: !!dirtyFields.kicsNyukoDat,
    yardShukoDat: !!dirtyFields.yardShukoDat,
    yardNyukoDat: !!dirtyFields.yardNyukoDat,
    // 明細の変更は事前準備の項目を除いて比べる（事前準備だけの変更で明細・本番の伝票の処理まで走らせないため）
    meisai:
      JSON.stringify(withoutJizen(originMeisai)) !== JSON.stringify(withoutJizen(meisai.filter((d) => !d.delFlag))),
    jizen: jizenChangedRows.length > 0,
    ido: JSON.stringify(originIdo) !== JSON.stringify(ido.filter((d) => !d.delFlag)),
  };

  // 出庫場所が変わった明細（保存済みの明細のみ）。移動日の入力・解除では出庫日時が変わらずに場所だけ変わるため、
  // 変更前の場所に実績があれば出庫日時の変更と同じく作業中の確認を出す
  const originMeisaiMap = new Map(originMeisai.map((d) => [meisaiKey(d), d]));
  const shozokuChangedRows = meisai.flatMap((d) => {
    const origin = d.saveFlag && !d.delFlag ? originMeisaiMap.get(meisaiKey(d)) : undefined;
    return origin && origin.shozokuId !== d.shozokuId
      ? [{ juchuKizaiMeisaiId: d.juchuKizaiMeisaiId, kizaiId: d.kizaiId, shozokuId: origin.shozokuId }]
      : [];
  });

  // 事前日時を設定・変更・解除した明細。事前数だけの変更は実績が消えないので作業中確認には含めず、
  // 受注数・予備数の変更と同じく下の数量変更の警告（planChangedTargets）で見る
  const jizenDatChangedRows = jizenChangedRows.filter(
    (d) => (originMeisaiMap.get(meisaiKey(d))?.jizenDat?.getTime() ?? null) !== (d.jizenDat?.getTime() ?? null)
  );

  // 数量を変えた明細（保存済みで出庫場所を変えていない明細のみ。出庫場所を変えた明細は上の作業中チェックで見る）
  // 本番：受注数・予備数を変えた明細はピッキング・最終確認、事前：事前日時はそのままで事前数を変えた明細は事前の伝票を見る
  // （事前日時を変えた明細は上の作業中チェックで見る）。実績があれば出庫明細の数量が変わる（数量変更）ので警告する
  const planChangedTargets = meisai.flatMap((d) => {
    const origin = d.saveFlag && !d.delFlag ? originMeisaiMap.get(meisaiKey(d)) : undefined;
    if (!origin || origin.shozokuId !== d.shozokuId) return [];
    const target = { juchuKizaiMeisaiId: d.juchuKizaiMeisaiId, kizaiId: d.kizaiId, shozokuId: d.shozokuId };
    // 伝票の予定数は合計数（受注数＋予備数）なので、合計が変わったときだけ（受注5・予備1 → 4・2 は変わらない）
    const honbanChanged = origin.planKizaiQty + origin.planYobiQty !== d.planKizaiQty + d.planYobiQty;
    const jizenQtyChanged =
      !!origin.jizenDat &&
      !!d.jizenDat &&
      origin.jizenDat.getTime() === d.jizenDat.getTime() &&
      (origin.jizenQty ?? 0) !== (d.jizenQty ?? 0);
    return [
      ...(honbanChanged ? [{ ...target, jizen: false }] : []),
      ...(jizenQtyChanged ? [{ ...target, jizen: true }] : []),
    ];
  });

  return { changes, targets: { shozokuChangedRows, jizenDatChangedRows, planChangedTargets } };
};

/**
 * 作業中確認（実績が消える・数量が変わる）が要る変更か
 * 出庫日時の変更、事前日時の変更、出庫場所の変更、数量の変更のどれかがあれば、実績を確かめる
 */
export const needsWorkingCheck = (changes: SaveChanges, targets: WorkingCheckTargets) =>
  changes.kicsShukoDat ||
  changes.yardShukoDat ||
  targets.jizenDatChangedRows.length > 0 ||
  targets.shozokuChangedRows.length > 0 ||
  targets.planChangedTargets.length > 0;
