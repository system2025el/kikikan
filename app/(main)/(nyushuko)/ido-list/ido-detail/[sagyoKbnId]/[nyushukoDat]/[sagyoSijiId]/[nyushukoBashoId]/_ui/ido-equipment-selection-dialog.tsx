'use client';

import {
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogTitle,
  Divider,
  Paper,
  Snackbar,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
} from '@mui/material';
import React, { useState } from 'react';

import { EqptSelection } from '@/app/(main)/_lib/eqpt-selection-types';
import { EqptSearchPanel } from '@/app/(main)/_ui/eqpt-selection/eqpt-search-panel';
import { Loading } from '@/app/(main)/_ui/loading';

import { checkSetoptions, getIdoSelectedEqpts } from '../_lib/funcs';
import { SelectedIdoEqptsValues } from '../_lib/types';

/**
 * 移動明細の機材選択ダイアログ
 * 検索・選択は共通の EqptSearchPanel（コンテナも出す）。確定後のセットオプションの選び方と返すデータ（場所ごとの在庫数）は移動のもの
 * @param setEqpts 選んだ機材を明細へ渡す
 * @param handleCloseDialog ダイアログを閉じる
 */
export const IdoEqptSelectionDialog = ({
  setEqpts,
  handleCloseDialog,
}: {
  setEqpts: (data: SelectedIdoEqptsValues[]) => void;
  handleCloseDialog: () => void;
}) => {
  /* 選ばれている機材の配列 */
  const [selectedEqptIds, setSelectedEqptIds] = useState<number[]>([]);
  /* セットオプションのダイアログ開閉 */
  const [bundleDialogOpen, setBundleDialogOpen] = useState(false);
  /* 確定の処理中 */
  const [isLoading, setIsLoading] = useState<boolean>(false);
  /* セットオプションのデータ配列 */
  const [bundles, setBundles] = useState<EqptSelection[]>([]);
  // スナックバー
  const [snackBarOpen, setSnackBarOpen] = useState(false);
  const [snackBarMessage, setSnackBarMessage] = useState('');

  /* 確定ボタン押下時 */
  const handleClickConfirm = async () => {
    setIsLoading(true);
    try {
      const setList = await checkSetoptions(selectedEqptIds);
      if (setList.length !== 0) {
        setBundles(setList);
        setBundleDialogOpen(true);
      } else {
        // selectedEqptIdsが今回選んだ全機材であるので、idをもとに機材情報を取得しダイアログを閉じる
        const data = await getIdoSelectedEqpts(selectedEqptIds);
        setEqpts(data!);
        handleCloseDialog();
      }
    } catch (e) {
      setSnackBarMessage('データ取得に失敗しました');
      setSnackBarOpen(true);
    } finally {
      setIsLoading(false);
    }
  };

  /* セットオプションダイアログを閉じる */
  const handleCloseBundle = () => {
    setBundles([]);
    setBundleDialogOpen(false);
    handleCloseDialog();
  };

  return (
    <>
      <EqptSearchPanel
        selectedIds={selectedEqptIds}
        onSelectedIdsChange={setSelectedEqptIds}
        onConfirm={handleClickConfirm}
        confirming={isLoading}
        onBack={handleCloseDialog}
        includeCtn
      >
        <Dialog
          open={bundleDialogOpen}
          onClose={() => setBundleDialogOpen(false)}
          slotProps={{ paper: { sx: { height: 330 } } }}
        >
          <IdoBundleDialog
            handleClose={handleCloseBundle}
            bundles={bundles}
            isLoading={isLoading}
            selectedEqpts={selectedEqptIds}
            setEqpts={setEqpts}
          />
        </Dialog>
      </EqptSearchPanel>
      <Snackbar
        open={snackBarOpen}
        autoHideDuration={6000}
        onClose={() => setSnackBarOpen(false)}
        message={snackBarMessage}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      />
    </>
  );
};

/**
 * 機材のセットオプションを選ぶダイアログ
 * @param param0
 * @returns 機材のセットオプションを選ぶダイアログコンポーネント
 */
const IdoBundleDialog = ({
  bundles,
  isLoading,
  selectedEqpts,
  handleClose,
  setEqpts,
}: {
  bundles: EqptSelection[];
  isLoading: boolean;
  selectedEqpts: number[];
  handleClose: () => void;
  setEqpts: (data: SelectedIdoEqptsValues[]) => void;
}) => {
  /* useState ------------------------------------------ */
  /* 選択される機材のidのリスト */
  const [selected, setSelected] = useState<number[]>([]);
  // スナックバー制御
  const [snackBarOpen, setSnackBarOpen] = useState(false);
  // スナックバーメッセージ
  const [snackBarMessage, setSnackBarMessage] = useState('');

  /* methods -------------------------------------------------------- */
  /* 行押下時（選択時）の処理 */
  const handleSelectBundles = (event: React.MouseEvent<unknown>, id: number) => {
    const selectedIndex = selected.indexOf(id);
    let newSelected: number[] = [];

    if (selectedIndex === -1) {
      newSelected = newSelected.concat(selected, id);
    } else if (selectedIndex === 0) {
      newSelected = newSelected.concat(selected.slice(1));
    } else if (selectedIndex === selected.length - 1) {
      newSelected = newSelected.concat(selected.slice(0, -1));
    } else if (selectedIndex > 0) {
      newSelected = newSelected.concat(selected.slice(0, selectedIndex), selected.slice(selectedIndex + 1));
    }
    setSelected(newSelected);
  };

  /* 確定ボタン押下時 */
  const handleClickConfirm = async () => {
    try {
      const data = await getIdoSelectedEqpts([...selectedEqpts, ...selected]);
      setEqpts(data!);
      handleClose();
    } catch (e) {
      setSnackBarMessage('データ取得に失敗しました');
      setSnackBarOpen(true);
    }
  };

  return (
    <>
      <DialogTitle justifyContent={'space-between'} display={'flex'}>
        セットオプション
        <Box>
          <Button onClick={() => handleClickConfirm()}>確定</Button>
        </Box>
      </DialogTitle>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <TableContainer component={Paper} sx={{ width: 500, flex: 1, minHeight: 0, overflowY: 'auto' }}>
          {isLoading ? (
            <Loading />
          ) : (
            <Table stickyHeader padding="none">
              <TableHead>
                <TableRow>
                  <TableCell padding="checkbox" />
                  <TableCell>機材名</TableCell>
                  <TableCell>在庫場所</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {bundles!.map((row, index) => {
                  const isItemSelected = selected.includes(row.kizaiId);
                  const labelId = `enhanced-table-checkbox-${index}`;
                  const nextRow = bundles![index + 1];
                  const rows = [];
                  rows.push(
                    <TableRow
                      hover
                      onClick={(event) => handleSelectBundles(event, row.kizaiId)}
                      role="checkbox"
                      aria-checked={isItemSelected}
                      tabIndex={-1}
                      key={row.kizaiId}
                      selected={isItemSelected}
                      sx={{ cursor: 'pointer' }}
                    >
                      <TableCell padding="checkbox">
                        <Checkbox color="primary" checked={isItemSelected} />
                      </TableCell>
                      <TableCell component="th" id={labelId} scope="row" padding="none">
                        {row.kizaiNam}
                      </TableCell>
                      <TableCell>{row.shozokuNam}</TableCell>
                    </TableRow>
                  );
                  // 次のkizaiGrpCodが異なるなら区切り行を追加
                  if (!nextRow || row.kizaiGrpCod !== nextRow.kizaiGrpCod) {
                    rows.push(
                      <TableRow key={`divider-${index}`}>
                        <TableCell colSpan={3}>
                          <Box height={10} width={'100%'} alignContent={'center'}>
                            <Divider sx={{ borderStyle: 'dashed', borderColor: 'CaptionText', borderBottomWidth: 2 }} />
                          </Box>
                        </TableCell>
                      </TableRow>
                    );
                  }
                  return rows;
                })}
              </TableBody>
            </Table>
          )}
        </TableContainer>
      </DialogContent>
      <Snackbar
        open={snackBarOpen}
        autoHideDuration={6000}
        onClose={() => setSnackBarOpen(false)}
        message={snackBarMessage}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      />
    </>
  );
};
