/*
 * 機材選択ダイアログ（受注機材明細・見積・移動明細）と機材マスタ系の選択で共通の型
 */

/** 機材選択の一覧・セットオプションの1行 */
export type EqptSelection = {
  kizaiId: number;
  kizaiNam: string;
  shozokuNam: string;
  bumonId: number;
  kizaiGrpCod: string;
  ctnFlg: boolean;
};

/** 機材選択で選ばれた機材の詳細（受注機材明細・見積の明細に入れる形） */
export type SelectedEqptsValues = {
  kizaiId: number;
  kizaiNam: string;
  shozokuId: number;
  shozokuNam: string;
  kizaiGrpCod: string;
  dspOrdNum: number;
  regAmt: number;
  kizaiQty: number;
  ctnFlg: boolean;
  /** 0：親（単独機材を含む）、1：セットオプション */
  indentNum: number;
};

/** セット親とそのオプションのまとまり（並べ替え用） */
export type EqptGroup = {
  parent: SelectedEqptsValues;
  children: SelectedEqptsValues[];
};

/** 機材選択の部門一覧の1行 */
export type EqptBumon = {
  tblDspNum: number;
  id: number;
  label: string;
};
