import 'server-only';

import { cache } from 'react';

import { createClient } from '@/app/_lib/db/supabase-server';
import { selectOneUser } from '@/app/_lib/db/tables/m-user';
import { logError } from '@/app/_lib/log-error';

import { splitPermission } from './permission';
import { User } from './types';

/**
 * 現在ログインしているユーザーを取得する（リクエスト単位でメモ化）
 * cookie のトークンを Supabase の認証サーバーで確かめ、そのメールアドレスで m_user を引く。
 * リダイレクトはしない（未ログイン・m_user に無いときは null。/login へ飛ばすのは呼び出し側）。
 * @returns ユーザー。未ログインまたは m_user に無ければ null
 */
export const getCurrentUser = cache(async (): Promise<User | null> => {
  const supabase = await createClient();
  const {
    data: { user: authUser },
  } = await supabase.auth.getUser();

  if (!authUser?.email) return null;

  const { rows } = await selectOneUser(authUser.email);
  if (!rows || rows.length === 0) return null;

  return {
    id: rows[0].shain_cod ?? '',
    name: rows[0].user_nam,
    email: rows[0].mail_adr,
    permission: splitPermission(rows[0].permission),
  };
});

/** 権限の区分（User.permission のキー） */
export type PermissionKind = keyof User['permission'];

/**
 * ログインしていることを確かめる（Server Action の先頭で呼ぶ）
 * 画面のボタンを押せなくしても Server Action は直接呼べるので、サーバー側で確かめる。
 * 失敗はログに出してから例外を投げるので、呼び出し側は try の外（関数の先頭）で呼ぶ。
 * @returns ログイン中のユーザー（更新者名は引数ではなくここから取る）
 */
export const requireLogin = async (): Promise<User> => {
  const user = await getCurrentUser();
  if (!user) {
    const e = new Error('[requireLogin] ログインしていません');
    logError(e);
    throw e;
  }
  return user;
};

/**
 * 権限を確かめる（Server Action の先頭で呼ぶ）
 * 判定は page.tsx・画面のボタンと同じビットAND。失敗はログに出してから例外を投げる。
 * @param kind 権限の区分
 * @param required 必要なビット（permission.juchu_upd など）
 * @returns ログイン中のユーザー（更新者名は引数ではなくここから取る）
 */
export const requirePermission = async (kind: PermissionKind, required: number): Promise<User> => {
  const user = await requireLogin();
  if (!(user.permission[kind] & required)) {
    const e = new Error(`[requirePermission] 権限がありません（${kind} & ${required}、${user.email}）`);
    logError(e);
    throw e;
  }
  return user;
};
