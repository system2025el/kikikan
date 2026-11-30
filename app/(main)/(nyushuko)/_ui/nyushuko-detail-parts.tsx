'use client';

import { Box, BoxProps, Typography } from '@mui/material';
import { ReactNode } from 'react';

import { FIX_STS, FixSts } from '@/app/_lib/constants';
import { fixStsColors, statusColors } from '@/app/(main)/_lib/colors';

/**
 * 入出庫明細・移動明細の凡例（済・不足・過剰・コンテナ、未保存は画面による）
 * @param unsaved 「未保存」も出すか（画面で行を編集できるとき）
 */
export const DiffLegend = ({ unsaved = false }: { unsaved?: boolean }) => (
  <Box display={'flex'} alignItems={'center'}>
    <Typography minWidth={50} textAlign={'center'} sx={{ backgroundColor: statusColors.completed }}>
      済
    </Typography>
    <Typography minWidth={50} textAlign={'center'} sx={{ backgroundColor: statusColors.lack }}>
      不足
    </Typography>
    <Typography minWidth={50} textAlign={'center'} sx={{ backgroundColor: statusColors.excess }}>
      過剰
    </Typography>
    <Typography minWidth={50} textAlign={'center'} sx={{ backgroundColor: statusColors.ctn }}>
      コンテナ
    </Typography>
    {unsaved && (
      <Typography minWidth={50} textAlign={'center'} sx={{ backgroundColor: statusColors.unsaved }}>
        未保存
      </Typography>
    )}
  </Box>
);

/**
 * 出庫・入庫明細の確定状況（全部済／一部済）。未確定のときは何も出さない
 * @param fixSts 確定状況
 * @param label 「出発」または「到着」
 */
export const FixStsLabel = ({ fixSts, label }: { fixSts: FixSts; label: '出発' | '到着' }) => {
  if (fixSts === FIX_STS.all) {
    return (
      <Typography px={1} sx={{ backgroundColor: fixStsColors.all }}>
        {label}済
      </Typography>
    );
  }
  if (fixSts === FIX_STS.partial) {
    return (
      <Typography px={1} sx={{ backgroundColor: fixStsColors.partial }}>
        一部{label}済
      </Typography>
    );
  }
  return null;
};

/**
 * 出庫・入庫明細のヘッダー情報の1行（項目名＋表示欄）
 * 項目名は6文字分の幅にそろえる（以前は文字数に合わせて右の余白を変えていた。見た目の位置は同じ）
 * @param label 項目名
 * @param children 表示欄
 */
export const DetailInfoRow = ({ label, children, ...boxProps }: { label: string; children: ReactNode } & BoxProps) => (
  <Box display={'flex'} alignItems={'center'} {...boxProps}>
    <Typography width={'6em'} flexShrink={0}>
      {label}
    </Typography>
    {children}
  </Box>
);
