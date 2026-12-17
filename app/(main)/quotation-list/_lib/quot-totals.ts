import { QuotHeadValues } from './types';

/**
 * DB から取った見積に、画面で持つ計の初期値（機材中計・中計・税抜合計）を足す
 * どれも DB には無く、明細ヘッドの値引後金額から求める。編集画面を開くときと、保存後に取り直すときに使う
 * @param quot DB から取った見積
 * @returns 計を足した見積
 */
export const withQuotTotals = (quot: QuotHeadValues): QuotHeadValues => {
  const sumNebikiAft = (heads: { nebikiAftAmt?: number | null }[] | null | undefined) =>
    (heads ?? []).reduce((acc, item) => acc + (item.nebikiAftAmt ?? 0), 0);

  const kizaiChukeiAmt = sumNebikiAft(quot.meisaiHeads?.kizai);
  const chukeiAmt = kizaiChukeiAmt + sumNebikiAft(quot.meisaiHeads?.labor) + sumNebikiAft(quot.meisaiHeads?.other);

  return {
    ...quot,
    kizaiChukeiAmt,
    chukeiAmt,
    preTaxGokeiAmt: chukeiAmt - (quot.tokuNebikiAmt ?? 0),
  };
};
