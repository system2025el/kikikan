export type LoanKizai = {
  kizaiId: number;
  kizaiNam: string;
  regAmt: number;
  kizaiQty: number;
  ngQty: number;
};

export type LoanJuchu = {
  juchuHeadId: number;
  juchuKizaiHeadId: number;
  juchuKizaiHeadKbn: number | null;
  kizaiId: number;
  koenNam: string;
  headNam: string;
  shukoDat: Date | null;
  nyukoDat: Date | null;
  oyaJuchuKizaiHeadId: number | null;
};

export type LoanUseTableValues = {
  juchuHeadId: number;
  juchuKizaiHeadId: number;
  calDat: Date;
  kizaiId: number;
  kizaiQty: number;
  zaikoQty: number;
  planQty: number;
  juchuHonbanbiColor: string;
  /** 翌日に使用数が減る日（返却日）。親子合体の取得（selectMergeUseListBulk）だけが返す */
  decreaseFlg?: boolean;
};

export type LoanStockTableValues = {
  calDat: Date;
  kizaiId: number;
  zaikoQty: number;
};

export type HonbanbiColorValues = {
  colorId: number;
  colorNam: string;
};
