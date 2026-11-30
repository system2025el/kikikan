import { useCallback, useState } from 'react';

import { LOCK_SHUBETU } from '@/app/_lib/constants';
import { lockCheck, lockRelease } from '@/app/(main)/_lib/lock';
import { LockValues, User } from '@/app/(main)/_lib/types';

/**
 * 受注ヘッダーのロック（受注・受注機材明細（メイン・返却・キープ）・受注車両明細の5画面で共通）
 *
 * ロックの状態（他の人が編集中ならその情報）を持ち、取る・離すを提供する。
 * 他の人が持っていたときの画面の戻し方（データの取り直し・ダイアログを閉じる）は画面ごとに違うので、各画面で行う
 * @param user ログインユーザー
 * @returns lockData 他の人が編集中ならその情報（自分が持っている・誰も持っていないなら null）
 *          acquire(受注ヘッダーid) ロックを取る（自分が持っていれば10分延長）。他の人が持っていればその情報を返す
 *          release(受注ヘッダーid) ロックを離す。失敗したら false
 */
export const useJuchuLock = (user: User | null) => {
  const [lockData, setLockData] = useState<LockValues | null>(null);

  const acquire = useCallback(
    async (juchuHeadId: number) => {
      if (!user) throw new Error('[useJuchuLock] ユーザー情報がありません');
      const data = await lockCheck(LOCK_SHUBETU.juchuHead, juchuHeadId, user.name, user.email);
      setLockData(data);
      return data;
    },
    [user]
  );

  const release = useCallback(
    async (juchuHeadId: number) => {
      if (!user) return false;
      try {
        await lockRelease(LOCK_SHUBETU.juchuHead, juchuHeadId, user.name, user.email);
        return true;
      } catch {
        return false;
      }
    },
    [user]
  );

  return { lockData, setLockData, acquire, release };
};
