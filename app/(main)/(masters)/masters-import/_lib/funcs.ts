'use server';

import pool, { refreshVRfid } from '@/app/_lib/db/postgres';
import {
  checkBumon,
  checkDaibumon,
  checkKizai,
  checkRfid,
  checkShukeibumon,
  checkTanaban,
} from '@/app/_lib/db/tables/masters-import';
import { logError } from '@/app/_lib/log-error';
import { requirePermission } from '@/app/(main)/_lib/auth';
import { permission } from '@/app/(main)/_lib/permission';

import { EqptImportType, KizaiImportTypes, RfidImportTypes, TanabanImportTypes } from './types';

/**
 * 機材RFIDマスタ表インポート
 */

/**
 * エクセルインポートしたものをDBに収納する処理
 *
 * 画面は1000件ごとに分けて呼ぶ（1回の呼び出しが1トランザクション）。v_rfid の更新はここでは行わず、
 * 画面が全部を送り終えてから refreshRfidAfterImport を1回呼ぶ。
 * @param data エクセルから取得したデータの配列
 */
export const ImportEqptRfidData = async (data: EqptImportType[]) => {
  const { name: user } = await requirePermission('masters', permission.mst_upd);

  // 現在時刻
  const now = new Date().toISOString();

  /* 重複のない棚番用データ */
  const tanabanList: TanabanImportTypes[] = Array.from(
    new Map(
      data
        .filter(({ bld_cod, del_flg }) => bld_cod && bld_cod.trim() !== '' && del_flg === 0)
        .map(({ bld_cod, tana_cod, eda_cod }) => ({ bld_cod, tana_cod, eda_cod }))
        .map((d) => [`${d.bld_cod}-${d.tana_cod}-${d.eda_cod}`, d])
    ).values()
  );
  /* 重複のない大部門用データ */
  const daibumonNamList = [
    ...new Set(
      data
        .filter((d) => d.dai_bumon_nam && d.dai_bumon_nam.trim() !== '' && d.del_flg === 0)
        .map((d) => d.dai_bumon_nam!)
    ),
  ];
  /* 重複のない集計部門用データ */
  const shukeibumonNamList = [
    ...new Set(
      data
        .filter((d) => d.shukei_bumon_nam && d.shukei_bumon_nam.trim() !== '' && d.del_flg === 0)
        .map((d) => d.shukei_bumon_nam!)
    ),
  ];
  /* 重複のない部門用データ */
  const bumonNamList = Array.from(
    new Map(
      data
        .filter((d) => d.bumon_nam && d.bumon_nam.trim() !== '' && d.del_flg === 0)
        .map((d) => ({
          bumon_nam: d.bumon_nam!,
          dai_bumon_nam: d.dai_bumon_nam!,
          shukei_bumon_nam: d.shukei_bumon_nam!,
        }))
        .map((v) => [v.bumon_nam, v])
    ).values()
  );
  /* 重複のない機材マスタ用データ */
  const kizaiMasterList: KizaiImportTypes[] = Array.from(
    new Map(
      data
        .filter((d) => d.kizai_nam && d.kizai_nam.trim() !== '' && d.del_flg === 0)
        .map((d) => ({
          kizai_nam: d.kizai_nam,
          section_nam: d.section_nam,
          shozoku_id: d.shozoku_id,
          bld_cod: d.bld_cod,
          tana_cod: d.tana_cod,
          eda_cod: d.eda_cod,
          kizai_grp_cod: d.kizai_grp_cod,
          dsp_ord_num: d.dsp_ord_num,
          mem: d.mem,
          bumon_nam: d.bumon_nam,
          shukei_bumon_nam: d.shukei_bumon_nam,
          dsp_flg: d.dsp_flg,
          ctn_flg: d.ctn_flg,
          def_dat_qty: d.def_dat_qty,
          reg_amt: d.reg_amt,
          // rank_amt_1: d.rank_amt_1,
          // rank_amt_2: d.rank_amt_2,
          // rank_amt_3: d.rank_amt_3,
          // rank_amt_4: d.rank_amt_4,
          // rank_amt_5: d.rank_amt_5,
        }))
        .map((v) => [v.kizai_nam, v])
    ).values()
  );
  /* 重複のないRFID用データ */
  const rfidList: RfidImportTypes[] = Array.from(
    new Map(
      data
        .map((d) => ({
          rfid_tag_id: d.rfid_tag_id,
          kizai_nam: d.kizai_nam,
          rfid_kizai_sts: d.rfid_kizai_sts,
          del_flg: d.del_flg,
          shozoku_id: d.shozoku_id,
          el_num: d.el_num,
          mem: d.mem,
        }))
        .filter((d) => d.rfid_tag_id && d.rfid_tag_id.trim() !== '')
        .map((v) => [v.rfid_tag_id, v])
    ).values()
  );

  /* トランザクション */
  const connection = await pool.connect();

  try {
    // トランザクション開始
    await connection.query('BEGIN');

    await checkTanaban(tanabanList, connection, user, now);

    await checkDaibumon(daibumonNamList, connection, user, now);

    await checkShukeibumon(shukeibumonNamList, connection, user, now);

    await checkBumon(bumonNamList, connection, user, now);

    await checkKizai(kizaiMasterList, connection, user, now);

    await checkRfid(rfidList, connection, user, now);
    // すべて成功でコミット
    await connection.query('COMMIT');
  } catch (e) {
    // エラーでロールバック
    await connection.query('ROLLBACK');
    logError(e);
    throw e;
  } finally {
    // なんにしてもpool解放
    connection.release();
  }
};

/**
 * インポートの後に v_rfid を更新する
 *
 * 1000件ごとの登録のたびに更新すると重いので、画面が最後に1回だけ呼ぶ。
 * refreshVRfid は失敗してもログを出すだけで例外にしない。
 */
export const refreshRfidAfterImport = async () => {
  await requirePermission('masters', permission.mst_upd);

  await refreshVRfid();
};
