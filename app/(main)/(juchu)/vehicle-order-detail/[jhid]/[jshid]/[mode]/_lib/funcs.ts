'use server';

import { MEMO_MAX_LENGTH } from '@/app/_lib/constants';
import pool from '@/app/_lib/db/postgres';
import { selectActiveVehs } from '@/app/_lib/db/tables/m-sharyou';
import {
  deleteJuchuSharyoHead,
  insertJuchuSharyoHead,
  selectJuchuSharyoMeisai,
  updJuchuSharyoHeadDB,
} from '@/app/_lib/db/tables/t-juchu-sharyo-head';
import {
  deleteJuchuSharyoMeisais,
  insertJuchuSharyoMeisai,
  upsertJuchuSharyoMeisai,
} from '@/app/_lib/db/tables/t-juchu-sharyo-meisai';
import { JuchuSharyoHeadDBValues } from '@/app/_lib/db/types/t-juchu-sharyo-head-type';
import { JuchuSharyoMeisaiDBValues } from '@/app/_lib/db/types/t-juchu-sharyo-meisai-type';
import { logError } from '@/app/_lib/log-error';
import { requirePermission } from '@/app/(main)/_lib/auth';
import { permission } from '@/app/(main)/_lib/permission';
import { SelectTypes } from '@/app/(main)/_ui/form-box';
import { getDetailJuchuHead } from '@/app/(main)/(juchu)/(eq-order-detail)/_lib/funcs';
import { FAKE_NEW_ID } from '@/app/(main)/(masters)/_lib/constants';
import { fakeToNull, nullToFake } from '@/app/(main)/(masters)/_lib/value-converters';
import { getBasesSelections } from '@/app/(main)/(masters)/bases-master/_lib/funcs';

import { JuchuSharyoHeadValues } from './types';

/**
 * 車両の選択肢を取得する関数
 * @returns {SelectTypes[]} 選択肢配列
 */
const getVehsSelections = async (): Promise<SelectTypes[]> => {
  try {
    const { data, error } = await selectActiveVehs();
    if (error) {
      throw new Error('[selectActiveVehs] DBエラー:', { cause: error });
    }
    if (!data || data.length === 0) {
      return [];
    }
    return data.map((d) => ({ id: d.sharyo_id, label: d.sharyo_nam }));
  } catch (e) {
    logError(e);
    throw e;
  }
};

/**
 * 選択された受注車両明細を取得、成型する関数
 * @param {number} juchuHeadId
 * @param {number} sharyoHeadId
 * @returns {Promise<JuchuSharyoHeadValues>} フォーム型のデータ
 */
export const getChosenJuchuSharyoMeisais = async (
  juchuHeadId: number,
  sharyoHeadId: number
): Promise<JuchuSharyoHeadValues> => {
  await requirePermission('juchu', permission.juchu_ref);

  try {
    const { rows } = await selectJuchuSharyoMeisai(juchuHeadId, sharyoHeadId);

    const meisaiList =
      rows.length === 2
        ? rows.map((r) => ({
            sharyoId: nullToFake(r.sharyo_id),
            sharyoQty: r.daisu,
            sharyoMem: r.sharyo_mem,
          }))
        : rows.length === 1
          ? [
              { sharyoId: nullToFake(rows[0].sharyo_id), sharyoQty: rows[0].daisu, sharyoMem: rows[0].sharyo_mem },
              { sharyoId: FAKE_NEW_ID, sharyoQty: null, sharyoMem: null },
            ]
          : [
              { sharyoId: FAKE_NEW_ID, sharyoQty: null, sharyoMem: null },
              { sharyoId: FAKE_NEW_ID, sharyoQty: null, sharyoMem: null },
            ];

    const sharyoData: JuchuSharyoHeadValues = {
      juchuHeadId: juchuHeadId,
      juchuShryoHeadId: sharyoHeadId,
      headNam: rows[0].head_nam,
      headMem: rows[0].head_mem,
      nyushukoDat: new Date(rows[0].nyushuko_dat),
      nyushukoBashoId: rows[0].nyushuko_basho_id,
      nyushukoKbn: nullToFake(rows[0].nyushuko_shubetu_id),
      meisai: meisaiList,
    };

    return sharyoData;
  } catch (e) {
    throw e;
  }
};

/**
 * 車両明細画面の選択肢（車両・入出庫場所）をまとめて取得する
 * page.tsx（サーバー側）から呼び、画面には props で渡す
 * （エラーの記録は中で呼ぶ各取得関数が行う）
 * @returns vehs 車両の選択肢、basho 入出庫場所の選択肢
 */
export const getVehicleOrderOptions = async () => {
  await requirePermission('juchu', permission.juchu_ref);

  const [vehs, basho] = await Promise.all([getVehsSelections(), getBasesSelections()]);
  return { vehs, basho };
};

/**
 * ほかの人が編集中で編集に入れなかったときに、車両明細画面を最新の内容に読み直すためのデータを取得する
 * （受注ヘッダー・受注車両明細）
 * Server Action は1本ずつ順番に処理されるので、画面からは1回の呼び出しで済ませ、サーバー側で同時に取る
 * @param juchuHeadId 受注ヘッダーid
 * @param sharyoHeadId 受注車両ヘッダーid（0 以下は新規なので、受注車両明細は取らない）
 * @returns juchuHead 受注ヘッダー、meisais 受注車両明細（新規のときは null）
 */
export const getVehicleLockReloadData = async (juchuHeadId: number, sharyoHeadId: number) => {
  await requirePermission('juchu', permission.juchu_ref);

  const [juchuHead, meisais] = await Promise.all([
    getDetailJuchuHead(juchuHeadId),
    sharyoHeadId > 0 ? getChosenJuchuSharyoMeisais(juchuHeadId, sharyoHeadId) : null,
  ]);
  return { juchuHead, meisais };
};

/**
 * 受注車両明細ヘッダの新規登録関数
 * @param {JuchuSharyoHeadValues} data フォームの情報
 * @param {string} user ログインユーザ名
 */
export const addNewJuchuSharyoHead = async (data: JuchuSharyoHeadValues): Promise<number> => {
  const { name: user } = await requirePermission('juchu', permission.juchu_upd);

  /**現在時刻の文字列 */
  const now = new Date().toISOString();
  /** 車両明細ヘッダのデータ */
  const sharyoHead: JuchuSharyoHeadDBValues = {
    juchu_head_id: data.juchuHeadId,
    juchu_sharyo_head_id: FAKE_NEW_ID,
    mem: data.headMem,
    head_nam: data.headNam,
    dsp_ord_num: FAKE_NEW_ID,
    add_dat: now,
    add_user: user,
  };

  /** 車両情報が抜けていれば除いた明細配列 */
  const correctMeisai = data.meisai.filter(
    (d) => d.sharyoId && d.sharyoId !== FAKE_NEW_ID && d.sharyoQty && Number(d.sharyoQty) !== 0
  );
  /** 同じ車両ならばまとめた明細配列 */
  const newMeisai =
    correctMeisai.length === 2 && correctMeisai[0].sharyoId === correctMeisai[1].sharyoId
      ? [
          {
            sharyoId: correctMeisai[0].sharyoId,
            sharyoQty: Number(correctMeisai[0].sharyoQty) + Number(correctMeisai[1].sharyoQty),
            // 連結するとカラムの上限を超えることがあるため切り詰める
            sharyoMem: `${correctMeisai[0].sharyoMem ?? ''} ${correctMeisai[1].sharyoMem ?? ''}`.slice(
              0,
              MEMO_MAX_LENGTH
            ),
          },
        ]
      : correctMeisai;

  const connection = await pool.connect();

  try {
    // トランザクション開始
    await connection.query('BEGIN');

    if (!sharyoHead) {
      connection.query('ROLLBACK');
      throw new Error('正しくない情報');
    }
    /** 車両明細ヘッダ登録して新規取得したヘッダID */
    const sharyoHeadId = (await insertJuchuSharyoHead(sharyoHead, connection)).rows[0].juchu_sharyo_head_id;

    /** 車両明細のデータ、台数無は登録しない */
    const sharyoMeisai: JuchuSharyoMeisaiDBValues[] = newMeisai.map((d, index) => ({
      juchu_head_id: data.juchuHeadId,
      juchu_sharyo_head_id: Number(sharyoHeadId),
      juchu_sharyo_meisai_id: index + 1,
      sharyo_id: d.sharyoId,
      nyushuko_shubetu_id: fakeToNull(data.nyushukoKbn),
      nyushuko_basho_id: data.nyushukoBashoId,
      nyushuko_dat: data.nyushukoDat?.toISOString() ?? '',
      daisu: d.sharyoQty,
      mem: d.sharyoMem,
      add_dat: now,
      add_user: user,
    }));

    if (sharyoMeisai && sharyoMeisai.length > 0) {
      await insertJuchuSharyoMeisai(sharyoMeisai, connection);
    }
    await connection.query('COMMIT');
    return sharyoHeadId;
  } catch (e) {
    await connection.query('ROLLBACK');
    throw e;
  } finally {
    connection.release();
  }
};

/**
 * 車両明細を更新する関数
 * @param newData
 * @param currentData
 * @param user
 */
export const updateJuchuSharyoHead = async (
  /** 編集後データ */
  newData: JuchuSharyoHeadValues,
  /** 編集前データ */
  currentData: JuchuSharyoHeadValues,
  /** ログインユーザ */
  user: string
) => {
  await requirePermission('juchu', permission.juchu_upd);

  const now = new Date().toISOString();

  /** 車両情報が抜けていれば除いた明細配列 */
  const correctMeisai = newData.meisai.filter(
    (d) => d.sharyoId && d.sharyoId !== FAKE_NEW_ID && d.sharyoQty && Number(d.sharyoQty) !== 0
  );
  /** 同じ車両ならばまとめた明細配列 */
  const newMeisaiData =
    correctMeisai.length === 2 && correctMeisai[0].sharyoId === correctMeisai[1].sharyoId
      ? [
          {
            sharyoId: correctMeisai[0].sharyoId,
            sharyoQty: Number(correctMeisai[0].sharyoQty) + Number(correctMeisai[1].sharyoQty),
            // 連結するとカラムの上限を超えることがあるため切り詰める
            sharyoMem: `${correctMeisai[0].sharyoMem ?? ''} ${correctMeisai[1].sharyoMem ?? ''}`.slice(
              0,
              MEMO_MAX_LENGTH
            ),
          },
        ]
      : correctMeisai;
  const currentMeisaiData = currentData.meisai.filter(
    (m) => m.sharyoId && m.sharyoId !== FAKE_NEW_ID && m.sharyoQty && m.sharyoQty !== 0
  );

  /** 車両ヘッダの差異 */
  const headDiff: boolean = newData.headNam !== currentData.headNam || newData.headMem !== currentData.headMem;
  /** 車両明細の差異 */
  const meisaiDiff: boolean =
    newData.nyushukoBashoId !== currentData.nyushukoBashoId ||
    newData.nyushukoDat?.toISOString() !== currentData.nyushukoDat?.toISOString() ||
    newData.nyushukoKbn !== currentData.nyushukoKbn ||
    newMeisaiData.map((m) => `${m.sharyoId}-${m.sharyoMem}-${m.sharyoQty}`).join(',') !==
      currentMeisaiData.map((m) => `${m.sharyoId}-${m.sharyoMem}-${m.sharyoQty}`).join(',');

  /** トランザクション用 */
  const connection = await pool.connect();
  try {
    await connection.query('BEGIN');

    // ヘッダに差異があれば更新
    if (headDiff) {
      await updJuchuSharyoHeadDB(
        {
          juchu_head_id: newData.juchuHeadId,
          juchu_sharyo_head_id: newData.juchuShryoHeadId,
          head_nam: newData.headNam,
          mem: newData.headMem,
          upd_dat: now,
          upd_user: user,
        },
        connection
      );
    }

    // 明細に差異があるとき
    if (meisaiDiff) {
      /** 明細の行数差 (元 - 新) */
      const meisaiLengthDiff = currentMeisaiData.length - newMeisaiData.length;

      // 明細の行数が減っているとき削除処理
      if (meisaiLengthDiff > 0) {
        /** 削除する行のID作成 */
        const delMeisais: { juchu_head_id: number; juchu_sharyo_head_id: number; juchu_sharyo_meisai_id: number }[] =
          [];
        Array.from({ length: meisaiLengthDiff }, (_, i) => meisaiLengthDiff + 1 - i).forEach((n) => {
          delMeisais.push({
            juchu_head_id: newData.juchuHeadId,
            juchu_sharyo_head_id: newData.juchuShryoHeadId,
            juchu_sharyo_meisai_id: n,
          });
        });

        if (delMeisais && delMeisais.length > 0)
          // 削除実行
          await deleteJuchuSharyoMeisais(delMeisais, connection);
      }

      /** 新しいデータ */
      const newMeisaiList: JuchuSharyoMeisaiDBValues[] = newMeisaiData.map((d, index) => ({
        juchu_head_id: newData.juchuHeadId,
        juchu_sharyo_head_id: newData.juchuShryoHeadId,
        juchu_sharyo_meisai_id: index + 1,
        nyushuko_basho_id: newData.nyushukoBashoId,
        nyushuko_dat: newData.nyushukoDat?.toISOString() ?? '',
        nyushuko_shubetu_id: newData.nyushukoKbn,
        sharyo_id: d.sharyoId,
        mem: d.sharyoMem,
        daisu: d.sharyoQty,
        add_dat: now,
        add_user: user,
        upd_dat: now,
        upd_user: user,
      }));

      /** もともとそんざいする明細ID配列 */
      const currentIds = new Set<number>(currentMeisaiData.map((_, i) => i + 1));

      /** 挿入用データ配列 */
      const insertList = newMeisaiList.filter((p) => !currentIds.has(p.juchu_sharyo_meisai_id));
      /** 更新用データ配列 */
      const updList = newMeisaiList.filter((p) => currentIds.has(p.juchu_sharyo_meisai_id));

      // insertListあれば挿入
      if (insertList && insertList.length > 0) {
        await insertJuchuSharyoMeisai(
          insertList.map(({ upd_dat, upd_user, ...rest }) => rest),
          connection
        );
      }

      // updListあれば更新
      if (updList && updList.length > 0) {
        await upsertJuchuSharyoMeisai(
          updList.map(({ add_dat, add_user, ...rest }) => rest),
          connection
        );
      }
    }
    await connection.query('COMMIT');
  } catch (e) {
    await connection.query('ROLLBACK');
    throw e;
  } finally {
    connection.release();
  }
};

/**
 * 選ばれた車両の明細ヘッダと明細を削除する関数 orderのfuncsに後で移動move
 * @param {{ juchuHeadId: number; sharyoHeadId: number }[]} ids 選択された車両明細のIDのペアの配列
 */
export const delJuchuSharyoMeisais = async (ids: { juchuHeadId: number; sharyoHeadId: number }[]) => {
  await requirePermission('juchu', permission.juchu_upd);

  const delList = ids.map((d) => ({ juchu_head_id: d.juchuHeadId, juchu_sharyo_head_id: d.sharyoHeadId }));

  const connection = await pool.connect();
  try {
    await connection.query('BEGIN');
    await deleteJuchuSharyoHead(delList, connection);
    await deleteJuchuSharyoMeisais(delList, connection);
    await connection.query('COMMIT');
  } catch (e) {
    connection.query('ROLLBACK');
    throw e;
  } finally {
    connection.release();
  }
};
