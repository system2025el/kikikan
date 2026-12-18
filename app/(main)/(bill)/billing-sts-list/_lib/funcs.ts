'use server';

import { revalidatePath } from 'next/cache';

import pool from '@/app/_lib/db/postgres';
import { deleteSeikyuDat, upsertSeikyuDat } from '@/app/_lib/db/tables/t-seikyu-date-juchu-kizai';
import { selectFilteredBillingSituations, selectUnbilledCusts } from '@/app/_lib/db/tables/v-seikyu-date-lst';
import { logError } from '@/app/_lib/log-error';
import { requirePermission } from '@/app/(main)/_lib/auth';
import { toJapanYMDString } from '@/app/(main)/_lib/date-conversion';
import { permission } from '@/app/(main)/_lib/permission';
import { FAKE_NEW_ID } from '@/app/(main)/(masters)/_lib/constants';

import { BillingStsSearchValues, BillingStsTableValues, UnbilledCustsSearchValues } from './types';

/**
 * 受注請求状況一覧テーブルに表示する配列を取得・成形
 * @param queries 検索条件
 * @returns 受注請求状況一覧テーブルに表示する配列
 */
export const getFilteredBillingSituations = async (
  queries: BillingStsSearchValues = {
    kokyaku: '',
    radioKokyaku: 'single',
    unbilledCusts: [],
    radio: 'shuko',
    selectedDate: { value: '4', range: { from: null, to: null } },
    kokyakuTantoNam: null,
    sts: ['1'],
  }
): Promise<BillingStsTableValues[]> => {
  await requirePermission('juchu', permission.juchu_ref);

  if (!queries.sts.includes('1') && !queries.sts.includes('2')) {
    return []; // 空配列を返す
  }
  try {
    const { data, error } = await selectFilteredBillingSituations({ ...queries, kokyaku: queries.kokyaku });
    if (error) {
      throw new Error('[selectFilteredBillingSituations] DBエラー:', { cause: error });
    }
    if (!data || data.length === 0) {
      return [];
    }

    const heads = data.map((d) => ({
      juchuId: d.juchu_head_id ?? FAKE_NEW_ID,
      kziHeadId: d.juchu_kizai_head_id ?? FAKE_NEW_ID,
      headNam: d.head_nam ?? '',
      shukoDat: d.shuko_dat ? toJapanYMDString(d.shuko_dat) : '',
      nyukoDat: d.nyuko_dat ? toJapanYMDString(d.nyuko_dat) : '',
      seikyuDat: d.seikyu_dat ? toJapanYMDString(d.seikyu_dat) : null,
    }));
    const uniqueData = Array.from(new Map(data.map((d) => [JSON.stringify(d.juchu_head_id), d])).values());
    return uniqueData.map((d, index) => ({
      juchuId: d.juchu_head_id ?? FAKE_NEW_ID,
      kokyakuNam: d.kokyaku_nam ?? '',
      kokyakuTantoNam: d.kokyaku_tanto_nam ?? '',
      koenNam: d.koen_nam ?? '',
      sts: d.seikyu_jokyo_total_sts_nam ?? '',
      ordNum: index + 1,
      heads: heads.filter((h) => d.juchu_head_id === h.juchuId).map((h, i) => ({ ...h, ordNum: i + 1 })),
    }));
  } catch (e) {
    logError(e);
    throw e;
  }
};

/**
 * 請求状況一覧で請求済み期間を変更する関数
 * @param param0
 * @param user ログインユーザー
 */
export const changeSeikyuDat = async ({
  juchuId,
  kziHeadId,
  newDat,
}: {
  juchuId: number;
  kziHeadId: number;
  newDat: Date | null;
}) => {
  const { name: user } = await requirePermission('juchu', permission.juchu_upd);

  try {
    if (newDat) {
      // 削除→追加の2文なので、片方だけ確定しないよう1トランザクションで行う
      const connection = await pool.connect();
      try {
        await connection.query('BEGIN');
        await upsertSeikyuDat(
          {
            juchu_head_id: juchuId,
            juchu_kizai_head_id: kziHeadId,
            seikyu_dat: toJapanYMDString(newDat, '-'),
            add_dat: new Date().toISOString(),
            add_user: user,
          },
          connection
        );
        await connection.query('COMMIT');
      } catch (e) {
        await connection.query('ROLLBACK');
        throw e;
      } finally {
        connection.release();
      }
    } else {
      // 未請求に戻す（該当行を削除）
      const { error } = await deleteSeikyuDat({ juchu_head_id: juchuId, juchu_kizai_head_id: kziHeadId });
      if (error) {
        throw new Error('[changeSeikyuDat] DBエラー:', { cause: error });
      }
    }
    await revalidatePath('/billing-sts-list');
  } catch (e) {
    logError(e);
    throw e;
  }
};

export const getUnbilledCusts = async (
  queries: UnbilledCustsSearchValues = {
    kokyaku: '',
    radio: 'shuko',
    selectedDate: { value: '4', range: { from: null, to: null } },
  }
) => {
  await requirePermission('juchu', permission.juchu_ref);

  try {
    const { data, error } = await selectUnbilledCusts(queries);
    if (error) {
      throw new Error('[selectUnbilledCusts] DBエラー:', { cause: error });
    }
    if (!data || data.length === 0) {
      return [];
    }

    const uniqueCusts = [...new Set(data.map((d) => d.kokyaku_nam ?? ''))];

    return uniqueCusts;
  } catch (e) {
    logError(e);
    throw e;
  }
};
