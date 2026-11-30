'use client';

import { Grid2, Snackbar } from '@mui/material';
import { ReactNode } from 'react';

import { permission } from '../../_lib/permission';
import { User } from '../../_lib/types';
import { IsDirtyAlertDialog } from '../../_ui/dirty-context';
import { Loading } from '../../_ui/loading';
import { MasterDialogState } from '../_lib/use-master-dialog';
import { MasterDialogTitle } from './dialog-title';
import { WillDeleteAlertDialog } from './dialogs';

/**
 * マスタ詳細ダイアログの外枠
 *
 * タイトル（保存・編集・無効化・閉じるボタン）、読み込み中の表示、未保存・無効化の確認ダイアログ、
 * 失敗を知らせるスナックバーを持つ。children には入力欄だけを渡す。
 * @param md useMasterDialog の戻り値
 * @param deleteName 無効化の確認ダイアログに出す名前
 */
export const MasterDialogFrame = ({
  md,
  user,
  title,
  deleteName,
  children,
}: {
  md: MasterDialogState;
  user: User;
  title: string;
  deleteName: string;
  children: ReactNode;
}) => (
  <>
    <form onSubmit={md.submit}>
      <MasterDialogTitle
        canEdit={!!((user?.permission.masters ?? 0) & permission.mst_upd)}
        editable={md.editable}
        handleEditable={() => md.setEditable(true)}
        handleClose={md.handleClickClose}
        dialogTitle={title}
        isNew={md.isNew}
        isDirty={md.isDirty}
        isDeleted={md.isDeleted}
        push={md.isLoading}
        setAction={md.setAction}
      />
      {md.isLoading ? (
        <Loading />
      ) : (
        <>
          <Grid2 container spacing={1} p={5} direction={'column'} justifyContent={'center'} width={'100%'}>
            {children}
          </Grid2>
          <IsDirtyAlertDialog
            open={md.dirtyOpen}
            onClick={(result) => (result ? md.closeDialog() : md.setDirtyOpen(false))}
          />
          <WillDeleteAlertDialog
            open={md.deleteOpen}
            data={deleteName}
            push={md.isLoading}
            handleCloseDelete={() => md.setDeleteOpen(false)}
            handleConfirmDelete={md.handleConfirmDelete}
          />
        </>
      )}
    </form>
    <Snackbar
      open={md.snackBarOpen}
      autoHideDuration={6000}
      onClose={() => md.setSnackBarOpen(false)}
      message={md.snackBarMessage}
      anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      sx={{ marginTop: '65px' }}
    />
  </>
);
