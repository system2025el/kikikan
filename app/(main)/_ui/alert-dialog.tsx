'use client';

import WarningIcon from '@mui/icons-material/Warning';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle } from '@mui/material';

/**
 * 警告ダイアログ（確認ボタンだけ）
 * 受注・受注機材明細・入出庫明細で共通
 */
export const AlertDialog = ({
  open,
  title,
  message,
  onClick,
}: {
  open: boolean;
  title: string;
  message: string;
  onClick: () => void;
}) => {
  return (
    <Dialog open={open}>
      <DialogTitle alignContent={'center'} display={'flex'} alignItems={'center'}>
        <WarningIcon color="error" />
        <Box>{title}</Box>
      </DialogTitle>
      {/* 複数のエラーを改行で区切って渡せるよう、改行をそのまま表示する。
          件数が多くても見出しと確認ボタンが隠れないよう、メッセージの部分だけをスクロールさせる */}
      <DialogContent sx={{ p: 0 }}>
        <DialogContentText m={2} p={2} sx={{ whiteSpace: 'pre-line' }}>
          {message}
        </DialogContentText>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClick}>確認</Button>
      </DialogActions>
    </Dialog>
  );
};
