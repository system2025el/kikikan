'use client';

import { DialogTitle, lighten, Stack, Toolbar, Typography, useTheme } from '@mui/material';

import { CloseMasterDialogButton, DeleteButton, MakeEditModeButton, SubmitButton } from '../../_ui/buttons';
import { MasterDialogAction } from '../_lib/use-master-dialog';

/**
 * マスタ系統一の詳細ダイアログタイトル
 * @param canEdit 編集・保存・無効化ができる権限があるか（担当者マスタはログイン設定、他はマスタの更新権限）
 * @returns {JSX.Element} マスタ系統一の詳細ダイアログタイトル
 */
export const MasterDialogTitle = ({
  canEdit,
  editable,
  isNew,
  dialogTitle,
  isDirty,
  isDeleted,
  push,
  handleClose,
  handleEditable,
  setAction,
}: {
  canEdit: boolean;
  editable: boolean;
  isNew: boolean;
  isDirty: boolean;
  dialogTitle: string;
  isDeleted: boolean;
  push: boolean;
  handleEditable: () => void;
  handleClose: () => void;
  setAction: React.Dispatch<React.SetStateAction<MasterDialogAction>>;
}) => {
  /* useTheme */
  const theme = useTheme();
  const colorOfThis = lighten(theme.palette.primary.main, 0.5);
  /* 閉じるボタン押下 */
  const handleCloseDialog = () => {
    handleClose();
  };

  return (
    <>
      <DialogTitle
        display={'flex'}
        justifyContent={'space-between'}
        alignItems={'center'}
        bgcolor={colorOfThis}
        position={'fixed'}
        top={0}
        width={'100%'}
        zIndex={1200}
      >
        {dialogTitle}
        {editable && !isNew && <Typography>編集モード</Typography>}
        {isNew && <Typography>新規登録</Typography>}
        <Stack>
          <SubmitButton type="submit" disabled={!isDirty || !canEdit} onClick={() => setAction('save')} push={push} />
          {!isNew && (
            <>
              <MakeEditModeButton handleEditable={handleEditable} disabled={editable || !canEdit} />
              <DeleteButton
                disabled={!canEdit}
                type="submit"
                onClick={isDeleted ? () => setAction('restore') : () => setAction('delete')}
                isDeleted={isDeleted}
                push={push}
              />
            </>
          )}
          <CloseMasterDialogButton handleCloseDialog={handleCloseDialog} />
        </Stack>
      </DialogTitle>
      <Toolbar sx={{ bgcolor: 'white', zIndex: 1150 }} />
    </>
  );
};
