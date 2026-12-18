'use server';

import { revalidatePath } from 'next/cache';

import pool from '@/app/_lib/db/postgres';
import { createAdminClient } from '@/app/_lib/db/supabase-admin';
// import { supabase /*supabaseAdmin*/ } from '@/app/_lib/db/supabase';
// import { supabaseAdmin } from '@/app/_lib/db/supabase-admin';
import {
  checkMailAdr,
  checkShainCod,
  insertNewUser,
  selectFilteredUsers,
  selectOneUser,
  upDateUserDB,
  updMUserDelFlg,
  updMUserDelFlgAndShainCod,
} from '@/app/_lib/db/tables/m-user';
import { MUserDBValues } from '@/app/_lib/db/types/m-use-type';
import { logError } from '@/app/_lib/log-error';
import { getUrl } from '@/app/_lib/url';
import { requirePermission } from '@/app/(main)/_lib/auth';
import { toJapanTimeString } from '@/app/(main)/_lib/date-conversion';
import { permission, splitPermission } from '@/app/(main)/_lib/permission';

import { UsersMasterDialogValues, UsersMasterTableValues } from './types';

/**
 * 担当者マスタテーブルのデータを取得する関数
 * @param query 検索キーワード モック修正が必要、IDの部分
 * @returns {Promise<UsersMasterTableValues[]>} 担当者マスタテーブルに表示するデータ（ 検索キーワードが空の場合は全て ）
 */
export const getFilteredUsers = async (query: string = '') => {
  await requirePermission('loginSetting', permission.login);

  try {
    const { rows } = await selectFilteredUsers(query);
    if (!rows || rows.length === 0) {
      return [];
    }
    const filteredUsers: UsersMasterTableValues[] = rows.map((d, index) => ({
      tantouNam: d.user_nam,
      mailAdr: d.mail_adr,
      shainCod: d.shain_cod,
      mem: d.mem,
      lastLogin: !d.last_sign_in_at ? null : toJapanTimeString(d.last_sign_in_at),
      tblDspId: index + 1,
      delFlg: Boolean(d.del_flg),
    }));
    return filteredUsers;
  } catch (e) {
    logError(e);
    throw e;
  }
};

/**
 * 選択された担当者のデータを取得する関数
 * @param id 担当者マスタID
 * @returns {Promise<UsersMasterDialogValues>} - 担当者の詳細情報。取得失敗時は空オブジェクトを返します。
 */
export const getChosenUser = async (mailAdr: string) => {
  await requirePermission('loginSetting', permission.login);

  try {
    const { rows } = await selectOneUser(mailAdr);

    if (!rows || rows.length === 0) {
      console.error('ユーザが見つかりません');
      return null;
    }
    // permissionを２進数に戻す
    //const biString = rows[0].permission.toString(2).padStart(8, 0);

    const UserDetails: UsersMasterDialogValues = {
      mailAdr: rows[0].mail_adr,
      tantouNam: rows[0].user_nam,
      delFlg: Boolean(rows[0].del_flg),
      shainCod: rows[0].shain_cod,
      // psermission:
      //   rows[0].permission === 65535
      //     ? {
      //         juchu: '11',
      //         nyushuko: '11',
      //         masters: '11',
      //         ht: '1',
      //         loginSetting: '1',
      //       }
      //     : {
      //         juchu: biString.slice(0, 2),
      //         nyushuko: biString.slice(2, 4),
      //         masters: biString.slice(4, 6),
      //         ht: biString.slice(6, 7),
      //         loginSetting: biString.slice(7, 8),
      //       },
      permission: splitPermission(rows[0].permission),
      mem: rows[0].mem,
      lastLoginAt: !rows[0].last_sign_in_at ? null : toJapanTimeString(rows[0].last_sign_in_at),
    };
    return UserDetails;
  } catch (e) {
    logError(e);
    throw e;
  }
};

/**
 * メールアドレスが既に使われているかを確認する関数（無効の担当者も含める）
 * @param mailAdr メールアドレス
 * @returns {Promise<boolean>} 使われていれば true
 */
export const getMailAdrExists = async (mailAdr: string) => {
  await requirePermission('loginSetting', permission.login);

  try {
    const { data, error } = await checkMailAdr(mailAdr);
    if (error) {
      throw new Error('[getMailAdrExists] DBエラー:', { cause: error });
    }
    return !!data;
  } catch (e) {
    logError(e);
    throw e;
  }
};

/**
 * 社員コードが既に使われているかを確認する関数（有効な担当者のみ）
 * @param shainCod 社員コード
 * @returns {Promise<boolean>} 使われていれば true
 */
export const getShainCodExists = async (shainCod: string) => {
  await requirePermission('loginSetting', permission.login);

  try {
    const { data, error } = await checkShainCod(shainCod);
    if (error) {
      throw new Error('[getShainCodExists] DBエラー:', { cause: error });
    }
    return !!data;
  } catch (e) {
    logError(e);
    throw e;
  }
};

/**
 * 担当者マスタに新規登録する関数
 * @param data フォームで取得した担当者情報
 */
export const addNewUser = async (data: UsersMasterDialogValues) => {
  const me = await requirePermission('loginSetting', permission.login);
  const p = data.permission;
  //const permissionNum = parseInt(p.juchu + p.nyushuko + p.masters + p.ht + p.loginSetting, 2);
  const permissionNum = p.juchu | p.nyushuko | p.masters | p.ht | p.loginSetting | p.schedule;
  const insertData: MUserDBValues = {
    user_nam: data.tantouNam,
    shain_cod: data.shainCod ?? null,
    mail_adr: data.mailAdr.toLowerCase(),
    permission: permissionNum,
    del_flg: Number(data.delFlg),
    mem: data.mem ?? null,
    add_dat: new Date().toISOString(),
    add_user: me.name,
  };
  const connection = await pool.connect();
  //const supabase = await createClient();

  try {
    await connection.query('BEGIN');
    // 担当者マスタ更新
    await insertNewUser(insertData, connection);

    // const { error } = await supabase.auth.signUp({
    //   email: data.mailAdr,
    //   password: 'password',
    //   // 開発用
    //   // options: { emailRedirectTo: /*`${getUrl()}login`*/ `${getUrl()}signup` },
    //   options: { emailRedirectTo: /*`${getUrl()}login`*/ `${getUrl()}auth/callback` },

    //   // 本番用
    //   // options: { emailRedirectTo: /*`${getUrl()}login`*/ `https://kikikan-psi.vercel.app/signup` },
    //   // options: { emailRedirectTo: /*`${getUrl()}login`*/ `https://kikikan-psi.vercel.app/auth/callback` },
    // });

    // 認証メール送信
    const supabaseAdmin = await createAdminClient();

    const { error } = await supabaseAdmin.auth.admin.inviteUserByEmail(data.mailAdr, {
      redirectTo: `${getUrl()}auth/callback`,
      data: { setup_completed: false },
    });

    // const { error } = await supabase.auth.signInWithOtp({
    //   email: data.mailAdr,
    //   options: {
    //     emailRedirectTo: `${getUrl()}`,
    //   },
    // });

    await revalidatePath('/users-master');
    if (error) {
      await connection.query('ROLLBACK');
      throw error;
    }
    await connection.query('COMMIT');
  } catch (e) {
    logError(e);
    await connection.query('ROLLBACK');
    throw e;
  } finally {
    connection.release();
  }
};

/**
 * 担当者マスタの情報を更新する関数
 * @param data フォームに入力されている情報
 * @param id 更新する担当者マスタID
 */
export const updateUser = async (currentEmail: string, data: UsersMasterDialogValues) => {
  const me = await requirePermission('loginSetting', permission.login);
  const date = new Date().toISOString();
  // permissionを10進数に変換する
  const p = data.permission;
  //const permissionNum = parseInt(p.juchu + p.nyushuko + p.masters + p.ht + p.loginSetting , 2);
  const permissionNum = p.juchu | p.nyushuko | p.masters | p.ht | p.loginSetting | p.schedule;

  // 更新データ
  const updateData: MUserDBValues = {
    user_nam: data.tantouNam,
    shain_cod: data.shainCod ?? null,
    mail_adr: currentEmail,
    permission: permissionNum,
    del_flg: Number(data.delFlg),
    mem: data.mem ?? null,
    upd_dat: date,
    upd_user: me.name,
  };
  const connection = await pool.connect();
  try {
    await connection.query('BEGIN');
    // マスタ更新する
    await upDateUserDB(updateData, connection);
    await connection.query('COMMIT');
  } catch (e) {
    logError(e);
    await connection.query('ROLLBACK');
    throw e;
  } finally {
    connection.release();
  }
};

/**
 * 条件の担当者マスタを無効化し、authの認証削除する関数
 * @param data
 */
export const deleteUsers = async (mailAdr: string) => {
  const me = await requirePermission('loginSetting', permission.login);
  const connection = await pool.connect();
  const supabaseAdmin = await createAdminClient();
  try {
    const { data: users, error: listError } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (listError) {
      throw new Error('[deleteUsers] DBエラー（supabaseAdmin.auth.admin.listUsers）:', { cause: listError });
    }
    const targetUser = users.users.find((u) => u.email === mailAdr);
    if (!targetUser) {
      throw new Error('指定されたメールアドレスのユーザーが見つかりません。');
    }

    const userId = targetUser.id;
    const delData = {
      mail_adr: mailAdr,
      del_flg: 1,
      upd_dat: new Date().toISOString(),
      upd_user: me.name,
    };

    await connection.query('BEGIN');

    await updMUserDelFlg(delData, connection);

    const { error: deleteError } = await supabaseAdmin.auth.admin.deleteUser(userId);
    if (deleteError) {
      throw new Error('[deleteUsers] DBエラー（supabaseAdmin.auth.admin.deleteUser）:', { cause: deleteError });
    }
    await connection.query('COMMIT');
  } catch (e) {
    await connection.query('ROLLBACK');
    console.error('削除失敗', e);
    throw e;
  } finally {
    connection.release();
  }
};

/**
 * 条件の担当者マスタを有効化し、authの認証メールを送信する関数
 * @param data
 */
export const restoreUsers = async (mailAdr: string) => {
  const me = await requirePermission('loginSetting', permission.login);
  const delData = {
    mail_adr: mailAdr,
    del_flg: 0,
    upd_dat: new Date().toISOString(),
    upd_user: me.name,
  };

  const connection = await pool.connect();
  //const supabase = await createClient();
  try {
    await connection.query('BEGIN');
    // 担当者マスタ更新
    await updMUserDelFlg(delData, connection);

    // const { error } = await supabase.auth.signUp({
    //   email: mailAdr,
    //   password: 'password',
    //   // 開発用
    //   // options: { emailRedirectTo: /*`${getUrl()}login`*/ `${getUrl()}signup` },
    //   options: { emailRedirectTo: /*`${getUrl()}login`*/ `${getUrl()}auth/callback` },

    //   // 本番用
    //   // options: { emailRedirectTo: /*`${getUrl()}login`*/ `https://kikikan-psi.vercel.app/signup` },
    //   // options: { emailRedirectTo: /*`${getUrl()}login`*/ `https://kikikan-psi.vercel.app/auth/callback` },
    // });

    // 認証メール送信
    const supabaseAdmin = await createAdminClient();
    // const { error } = await supabaseAdmin.auth.admin.inviteUserByEmail(mailAdr, {
    //   redirectTo: `${getUrl()}signup`,
    // });
    const { error } = await supabaseAdmin.auth.admin.inviteUserByEmail(mailAdr, {
      redirectTo: `${getUrl()}auth/callback`,
      data: { setup_completed: false },
    });

    if (error) {
      throw new Error('[restoreUsers] DBエラー（supabase.auth.signUp）:', { cause: error });
    }
    await connection.query('COMMIT');
  } catch (e) {
    await connection.query('ROLLBACK');
    console.error('登録失敗', e);
    throw e;
  } finally {
    connection.release();
  }
};

/**
 * 条件の担当者マスタを有効化し社員コードを変更、authの認証メールを送信する関数
 * @param data
 */
export const restoreUsersAndShainCod = async (mailAdr: string, shainCod: string | null) => {
  const me = await requirePermission('loginSetting', permission.login);
  const delData = {
    mail_adr: mailAdr,
    del_flg: 0,
    upd_dat: new Date().toISOString(),
    upd_user: me.name,
    shain_cod: shainCod,
  };

  const connection = await pool.connect();
  //const supabase = await createClient();

  try {
    await connection.query('BEGIN');
    // 担当者マスタ更新
    await updMUserDelFlgAndShainCod(delData, connection);

    // const { error } = await supabase.auth.signUp({
    //   email: mailAdr,
    //   password: 'password',
    //   // 開発用
    //   // options: { emailRedirectTo: /*`${getUrl()}login`*/ `${getUrl()}signup` },
    //   options: { emailRedirectTo: /*`${getUrl()}login`*/ `${getUrl()}auth/callback` },

    //   // 本番用
    //   // options: { emailRedirectTo: /*`${getUrl()}login`*/ `https://kikikan-psi.vercel.app/signup` },
    //   // options: { emailRedirectTo: /*`${getUrl()}login`*/ `https://kikikan-psi.vercel.app/auth/callback` },
    // });

    // 認証メール送信
    const supabaseAdmin = await createAdminClient();
    // const { error } = await supabaseAdmin.auth.admin.inviteUserByEmail(mailAdr, {
    //   redirectTo: `${getUrl()}signup`,
    // });
    const { error } = await supabaseAdmin.auth.admin.inviteUserByEmail(mailAdr, {
      redirectTo: `${getUrl()}auth/callback`,
      data: { setup_completed: false },
    });

    if (error) {
      throw new Error('[restoreUsersAndShainCod] DBエラー（supabase.auth.signUp）:', { cause: error });
    }
    await connection.query('COMMIT');
  } catch (e) {
    await connection.query('ROLLBACK');
    console.error('登録失敗', e);
    throw e;
  } finally {
    connection.release();
  }
};
