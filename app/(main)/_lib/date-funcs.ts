import { toJapanYMDString } from './date-conversion';

export const getShukoDate = (kicsShukoDat: Date | null, yardShukoDat: Date | null) => {
  if (kicsShukoDat && yardShukoDat) {
    return kicsShukoDat <= yardShukoDat ? kicsShukoDat : yardShukoDat;
  }

  if (kicsShukoDat && !yardShukoDat) {
    return kicsShukoDat;
  }

  if (!kicsShukoDat && yardShukoDat) {
    return yardShukoDat;
  }
  return null;
  //return new Date();
};

export const getNyukoDate = (kicsNyukoDat: Date | null, yardNyukoDat: Date | null) => {
  if (kicsNyukoDat && yardNyukoDat) {
    return kicsNyukoDat <= yardNyukoDat ? yardNyukoDat : kicsNyukoDat;
  }

  if (kicsNyukoDat && !yardNyukoDat) {
    return kicsNyukoDat;
  }

  if (!kicsNyukoDat && yardNyukoDat) {
    return yardNyukoDat;
  }
  return null;
  //return new Date();
};

// 開始日から終了日までの日付配列の作成
export const getRange = (start: Date | null, end: Date | null): string[] => {
  if (start !== null && end !== null) {
    const range: string[] = [];
    let current = toJapanYMDString(start);
    const endStr = toJapanYMDString(end);

    while (current <= endStr) {
      const dateStr = toJapanYMDString(current);
      range.push(dateStr);
      const d = new Date(dateStr);
      d.setDate(d.getDate() + 1);
      const next = toJapanYMDString(d);
      current = next;
    }

    return range;
  }
  return [];
};

/**
 * 返却受注機材ヘッダーの使用日（種別1）の範囲：返却日の翌日〜親の入庫日
 *
 * メインの入庫日はその日まで使用中で翌日から在庫が戻るのに合わせ、返却分も翌日から在庫を戻す。
 * 返却ヘッダーの本番日数（請求の参考値）もこの範囲で数える。
 * 返却日が親の入庫日と同じなら空配列（在庫は動かず、本番日数は0）。
 * @param returnNyukoDate 返却日
 * @param oyaNyukoDate 親の入庫日
 * @returns 日付配列（YYYY/MM/DD）
 */
export const getReturnUseRange = (returnNyukoDate: Date | null, oyaNyukoDate: Date | null): string[] =>
  getRange(returnNyukoDate, oyaNyukoDate).slice(1);
