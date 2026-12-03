'use client';

import { Grid2, Typography } from '@mui/material';

import { toJapanTimeString } from '@/app/(main)/_lib/date-conversion';
import { LockValues } from '@/app/(main)/_lib/types';

/**
 * 他の人が編集中のときに出す「日時 担当者 編集中」の表示（受注ヘッダーのロックを使う5画面で共通）
 * @param lockData useJuchuLock の lockData（null なら何も出さない）
 * @param px 左右の余白
 */
export const LockHolderLabel = ({ lockData, px }: { lockData: LockValues | null; px?: number }) => {
  if (!lockData) return null;
  return (
    <Grid2 container alignItems={'center'} spacing={2} px={px}>
      <Typography>{lockData.addDat && toJapanTimeString(new Date(lockData.addDat))}</Typography>
      <Typography>{lockData.addUser}</Typography>
      <Typography>編集中</Typography>
    </Grid2>
  );
};
