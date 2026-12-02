'use server';

import { insertLock, selectLock, updateLock } from '@/app/_lib/db/tables/t-lock';
import { logError } from '@/app/_lib/log-error';

import { requirePermission } from './auth';
import { permission } from './permission';
import { LockValues } from './types';

/**
 * ロック情報取得
 * @param lockShubetu ロック種別
 * @param headId ヘッダーid
 * @returns ロックデータ（無ければ null）
 */
const getLock = async (lockShubetu: number, headId: number) => {
  const { data, error } = await selectLock(lockShubetu, headId);

  if (error) {
    if (error.code === 'PGRST116') {
      return null;
    }
    throw new Error('[selectLock] DBエラー:', { cause: error });
  }
  const lockData: LockValues = {
    lockShubetu: data.lock_shubetu,
    headId: data.head_id,
    addDat: data.add_dat ?? '',
    addUser: data.add_user ?? '',
    mail_adr: data.mail_adr ?? '',
  };
  return lockData;
};

/**
 * ロック情報追加
 * @param lockShubetu ロック種別
 * @param headId ヘッダーid
 * @param date 有効期限
 * @param userNam ユーザー名
 * @param mailAdr メールアドレス
 */
const addLock = async (lockShubetu: number, headId: number, date: string, userNam: string, mailAdr: string) => {
  const { error } = await insertLock({
    lock_shubetu: lockShubetu,
    head_id: headId,
    add_dat: date,
    add_user: userNam,
    mail_adr: mailAdr,
  });
  if (error) {
    throw new Error('[insertLock] DBエラー:', { cause: error });
  }
};

/**
 * ロック情報更新
 * @param lockShubetu ロック種別
 * @param headId ヘッダーid
 * @param date 有効期限
 * @param userNam ユーザー名
 * @param mailAdr メールアドレス
 */
const updLock = async (lockShubetu: number, headId: number, date: string, userNam: string, mailAdr: string) => {
  const { error } = await updateLock({
    lock_shubetu: lockShubetu,
    head_id: headId,
    add_dat: date,
    add_user: userNam,
    mail_adr: mailAdr,
  });
  if (error) {
    throw new Error('[updateLock] DBエラー:', { cause: error });
  }
};

/**
 * ロックを取る（自分が持っていれば10分延長）
 * ロック種別は受注ヘッダーだけなので、受注の更新権限を求める。
 * 誰のロックかは画面から受け取らず、ログイン中のユーザーで決める。
 * @param lockShubetu ロック種別
 * @param headId ヘッダーid
 * @returns 他の人が有効なロックを持っていればその情報、取れたら null
 */
export const lockCheck = async (lockShubetu: number, headId: number) => {
  const user = await requirePermission('juchu', permission.juchu_upd);

  try {
    const lockData = await getLock(lockShubetu, headId);
    const now = new Date();
    const date = new Date(now.getTime() + 10 * 60 * 1000).toISOString();

    // ロックデータがない場合は新規追加
    if (lockData === null) {
      await addLock(lockShubetu, headId, date, user.name, user.email);
      return null;
    }
    // ロックデータがありユーザーが同じなら時間の更新
    if (lockData.mail_adr === user.email) {
      await updLock(lockShubetu, headId, date, user.name, user.email);
      return null;
    }
    // ユーザーが別：有効期限が切れていれば上書き、有効ならロックデータを返す
    if (now > new Date(lockData.addDat)) {
      await updLock(lockShubetu, headId, date, user.name, user.email);
      return null;
    }
    return lockData;
  } catch (e) {
    logError(e);
    throw e;
  }
};

/**
 * ロックを離す（自分が持っているときだけ、有効期限を今にする）
 * @param lockShubetu ロック種別
 * @param headId ヘッダーid
 */
export const lockRelease = async (lockShubetu: number, headId: number) => {
  const user = await requirePermission('juchu', permission.juchu_upd);

  try {
    const lockData = await getLock(lockShubetu, headId);

    if (lockData && lockData.mail_adr === user.email) {
      await updLock(lockShubetu, headId, new Date().toISOString(), user.name, user.email);
    }
  } catch (e) {
    logError(e);
    throw e;
  }
};
