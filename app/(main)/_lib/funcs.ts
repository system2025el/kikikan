'use server';

import { createClient } from '@/app/_lib/db/supabase-server';
import { selectDic } from '@/app/_lib/db/tables/m-dic';
import { selectOneCustomer } from '@/app/_lib/db/tables/m-kokyaku';
import { logError } from '@/app/_lib/log-error';
import { requireLogin } from '@/app/(main)/_lib/auth';

/**
 * インデント文字取得
 * @param dicId 辞書id
 * @returns
 */
export const getDic = async (dicId: number) => {
  await requireLogin();

  try {
    const { data, error } = await selectDic(dicId);

    if (error) {
      if (error.code === 'PGRST116') {
        return '';
      }
      throw new Error('[selectDic] DBエラー:', { cause: error });
    }

    return data.dic_val as string;
  } catch (e) {
    logError(e);
    throw e;
  }
};

/**
 * PDF出力の際に、顧客（請求先）の敬称を取得する
 * 出庫・入庫・請求のPDFで使う（請求の画面からは Server Action として直接呼ぶ）
 * @param kokyakuId 顧客id
 * @returns 敬称（未設定なら空文字）
 */
export const getKeisho = async (kokyakuId: number) => {
  await requireLogin();

  try {
    const { data, error } = await selectOneCustomer(kokyakuId);
    if (error) {
      throw new Error('[selectOneCustomer] DBエラー:', { cause: error });
    }
    return data.keisho ?? '';
  } catch (e) {
    logError(e);
    throw e;
  }
};

/**
 * ログアウト処理
 */
export const logout = async () => {
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut();
  if (error) {
    console.error(error);
    throw new Error('[supabase.auth.signOut] DBエラー:', { cause: error });
  }
};
