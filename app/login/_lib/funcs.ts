'use server';

import { createClient } from '@/app/_lib/db/supabase-server';
import { selectOneUser } from '@/app/_lib/db/tables/m-user';
import { logError } from '@/app/_lib/log-error';

import { UserValues } from './types';

/**
 * supabase ログイン処理
 *
 * 担当者マスタに登録があるかもここで確かめる。ログイン後に別の Server Action を呼ぶと、
 * middleware が「ログイン済みで /login」を /dashboard へ転送してしまうため。
 * セッション（トークン）は httpOnly の cookie にだけ書き、画面には成否だけを返す。
 * @param {UserValues} data
 * @returns ok: 認証に成功したか、registered: 担当者マスタに登録があるか
 */
export const login = async (data: UserValues): Promise<{ ok: boolean; registered: boolean }> => {
  try {
    const supabase = await createClient();
    const { data: auth, error } = await supabase.auth.signInWithPassword({
      email: data.email,
      password: data.password,
    });
    if (error || !auth.user?.email) return { ok: false, registered: false };

    const { rows } = await selectOneUser(auth.user.email);
    return { ok: true, registered: rows.length > 0 };
  } catch (e) {
    logError(e);
    throw e;
  }
};
