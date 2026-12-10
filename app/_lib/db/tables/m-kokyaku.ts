import 'server-only';

import { PoolClient } from 'pg';

import { escapeOrLikeString } from '@/app/(main)/_lib/escape-string';
import { CustomersMasterDialogValues } from '@/app/(main)/(masters)/customers-master/_lib/types';

import pool from '../postgres';
import { SCHEMA } from '../schema';
import { createClient } from '../supabase-server';
import { MKokyakuDBValues } from '../types/m-kokyaku-type';

/**
 * 受注ヘッダー用顧客データ取得
 * @param kokyaku_id 顧客id
 * @returns
 */
export const selectKokyaku = async (kokyaku_id: number) => {
  const supabase = await createClient();
  try {
    return await supabase
      .schema(SCHEMA)
      .from('m_kokyaku')
      .select('kokyaku_nam, nebiki_rat')
      .eq('kokyaku_id', kokyaku_id)
      .single();
  } catch (e) {
    throw new Error('[selectKokyaku] DBエラー:', { cause: e });
  }
};

/**
 * 顧客名が一致する顧客のidを取得する（見積の保存で、入力された顧客名から顧客idを引く）
 * @param kokyakuNam 顧客名
 * @param connection トランザクションの接続
 * @returns 一致した顧客のid（無ければ空配列）
 */
export const selectKokyakuIdByNam = async (kokyakuNam: string | null | undefined, connection: PoolClient) => {
  try {
    const result = await connection.query<{ kokyaku_id: number }>(
      `SELECT kokyaku_id FROM ${SCHEMA}.m_kokyaku WHERE kokyaku_nam = $1`,
      [kokyakuNam]
    );
    return result.rows;
  } catch (e) {
    throw new Error('[selectKokyakuIdByNam] DBエラー:', { cause: e });
  }
};

/**
 * 顧客マスタから有効な顧客リストを取得する関数
 * @returns 有効な顧客のリスト
 */
export const selectActiveCustomers = async () => {
  const supabase = await createClient();
  try {
    return await supabase
      .schema(SCHEMA)
      .from('m_kokyaku')
      .select('kokyaku_id, kokyaku_nam')
      .neq('dsp_flg', 0)
      .neq('del_flg', 1)
      .order('kana');
  } catch (e) {
    throw new Error('[selectActiveCustomers] DBエラー:', { cause: e });
  }
};

/**
 * 顧客マスタテーブルのデータを取得する関数
 * @param query 検索キーワード
 * @returns {Promise<CustomersDialogValues[]>} 顧客マスタテーブルに表示するデータ（ 検索キーワードが空の場合は全て ）
 */
export const selectFilteredCustomers = async (query: string) => {
  const supabase = await createClient();
  const builder = supabase
    .schema(SCHEMA)
    .from('m_kokyaku')
    .select('kokyaku_id, kokyaku_nam, adr_shozai, adr_tatemono, adr_sonota, tel, fax, mem, dsp_flg, del_flg')
    .order('kana');

  // queryが存在する場合のみあいまい検索、顧客名、顧客名かな、住所、電話番号、fax番号
  if (query && query.trim() !== '') {
    const escapedQuery = escapeOrLikeString(query);
    builder.or(
      `kokyaku_nam.ilike."%${escapedQuery}%", kana.ilike."%${escapedQuery}%", adr_shozai.ilike."%${escapedQuery}%", adr_tatemono.ilike."%${escapedQuery}%", adr_sonota.ilike."%${escapedQuery}%", tel.ilike."%${escapedQuery}%", fax.ilike."%${escapedQuery}%"`
    );
  }

  try {
    return await builder;
  } catch (e) {
    throw new Error('[selectFilteredCustomers] DBエラー:', { cause: e });
  }
};

/**
 * kokyaku_idが一致する顧客を取得する関数
 * @param id 探すkokyaku_id
 * @returns 顧客IDが一致する顧客情報
 */
export const selectOneCustomer = async (id: number) => {
  const supabase = await createClient();
  try {
    return await supabase
      .schema(SCHEMA)
      .from('m_kokyaku')
      .select(
        'kokyaku_id, kokyaku_nam, kana, keisho, nebiki_rat, del_flg, adr_post, adr_shozai, adr_tatemono, adr_sonota, tel, tel_mobile, fax, mail, mem, dsp_flg'
      )
      .eq('kokyaku_id', id)
      .single();
  } catch (e) {
    throw new Error('[selectOneCustomer] DBエラー:', { cause: e });
  }
};

/**
 * 顧客マスタに新規挿入する関数
 * @param data 挿入するデータ
 */
export const insertNewCustomer = async (data: CustomersMasterDialogValues, user: string) => {
  const query = `
  INSERT INTO ${SCHEMA}.m_kokyaku (
    kokyaku_id, kokyaku_nam, kana, kokyaku_rank, del_flg, dsp_ord_num, keisho,
    adr_post, adr_shozai, adr_tatemono, adr_sonota,
    tel, tel_mobile, fax, mail,
    mem, dsp_flg, add_dat, add_user
  )
  VALUES (
    (SELECT coalesce(max(kokyaku_id),0) + 1 FROM ${SCHEMA}.m_kokyaku),
    $1, $2, $3, $4,
    (SELECT coalesce(max(dsp_ord_num),0) + 1 FROM ${SCHEMA}.m_kokyaku),
    $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17
  );
`;
  const date = new Date().toISOString();
  const values = [
    data.kokyakuNam,
    data.kana,
    0,
    Number(data.delFlg),
    data.keisho,
    data.adrPost,
    data.adrShozai,
    data.adrTatemono,
    data.adrSonota,
    data.tel,
    data.telMobile,
    data.fax,
    data.mail,
    data.mem,
    Number(data.dspFlg),
    date,
    user,
  ];
  try {
    await pool.query(query, values);
  } catch (e) {
    throw new Error('[insertNewCustomer] DBエラー:', { cause: e });
  }
};

/**
 * 顧客マスタを更新する関数
 * @param data 更新するデータ
 * @param id 更新する顧客のkokyaku_id
 */
export const upDateCustomerDB = async (data: MKokyakuDBValues) => {
  const supabase = await createClient();
  try {
    return await supabase
      .schema(SCHEMA)
      .from('m_kokyaku')
      .update({ ...data })
      .eq('kokyaku_id', data.kokyaku_id);
  } catch (e) {
    throw new Error('[upDateCustomerDB] DBエラー:', { cause: e });
  }
};
