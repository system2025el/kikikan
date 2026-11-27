import { JUCHU_KIZAI_HEAD_KBN } from '@/app/_lib/constants';
import type { selectNyushukoDetail } from '@/app/_lib/db/tables/v-nyushuko-den2-lst';

import { ShukoDetailTableValues } from './types';

/**
 * 出庫明細の差異（読取 + 補正 − 予定）
 * @param planQty 予定数
 * @param resultQty 読取数
 * @param resultAdjQty 補正数
 * @returns
 */
export const calcShukoDiff = (planQty: number | null, resultQty: number | null, resultAdjQty: number | null) =>
  (resultQty ?? 0) + (resultAdjQty ?? 0) - (planQty ?? 0);

/**
 * 出発を止める不足・過剰がある行か
 * メイン・返却は機材だけ（コンテナは見ない）、キープはコンテナも見る
 * @param row 出庫明細の行
 * @returns
 */
export const hasShukoDiff = (row: { juchuKizaiHeadKbn: number; ctnFlg: number | null; diff: number }) =>
  row.juchuKizaiHeadKbn === JUCHU_KIZAI_HEAD_KBN.keep ? row.diff !== 0 : !row.ctnFlg && row.diff !== 0;

/**
 * 出庫明細の行（DB）を画面の形にする（本番・事前で共通）
 * funcs.ts / jizen-funcs.ts は 'use server' で、そこで export すると Server Action になるためここに置く
 * @param data selectNyushukoDetail / selectJizenNyushukoDetail の結果（列は同じ）
 * @returns
 */
export const toShukoDetailTableValues = (data: Awaited<ReturnType<typeof selectNyushukoDetail>>) =>
  data.map(
    (d): ShukoDetailTableValues => ({
      juchuHeadId: d.juchu_head_id ?? 0,
      juchuKizaiHeadId: d.juchu_kizai_head_id ?? 0,
      juchuKizaiMeisaiId: d.juchu_kizai_meisai_id ?? 0,
      juchuKizaiHeadKbn: d.juchu_kizai_head_kbnv ? parseInt(d.juchu_kizai_head_kbnv) : 0,
      headNamv: d.head_namv,
      kizaiId: d.kizai_id ?? 0,
      kizaiNam: d.kizai_nam,
      koenNam: d.koen_nam,
      koenbashoNam: d.koenbasho_nam,
      kokyakuNam: d.kokyaku_nam,
      nyushukoBashoId: d.nyushuko_basho_id ?? 0,
      nyushukoDat: d.nyushuko_dat ?? '',
      nyushukoShubetuId: d.nyushuko_shubetu_id,
      planQty: d.plan_qty,
      planKizaiQty: d.plan_kizai_qty,
      planYobiQty: d.plan_yobi_qty,
      resultAdjQty: d.result_adj_qty,
      resultQty: d.result_qty,
      sagyoKbnId: d.sagyo_kbn_id,
      diff: calcShukoDiff(d.plan_qty, d.result_qty, d.result_adj_qty),
      ctnFlg: d.ctn_flg,
      dspOrdNumMeisai: d.dsp_ord_num_meisai,
      indentNum: d.indent_num ?? 0,
      mem2: d.mem2 ?? '',
      juchuMeisaiDelFlg: d.juchu_meisai_del_flg ?? 0,
      planChgFlg: d.plan_chg_flg ?? 0,
      sectionNum: d.section_num,
      saveFlag: true,
      delFlag: false,
    })
  );
