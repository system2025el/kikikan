'use client';

import {
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Paper,
  Snackbar,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { green } from '@mui/material/colors';
import React, { SetStateAction, useEffect, useRef, useState } from 'react';

import {
  checkSetoptions,
  getSelectedEqpts,
  getSetAndOyaEqpts,
  getSetOptionDialogData,
} from '@/app/(main)/_lib/eqpt-selection-funcs';
import { EqptGroup, EqptSelection, SelectedEqptsValues } from '@/app/(main)/_lib/eqpt-selection-types';
import { Loading } from '@/app/(main)/_ui/loading';

import { EqptSearchPanel } from './eqpt-search-panel';

/** 重複の確認に使う、明細にすでにある機材 */
type ExistingEqpt = { kizaiId: number; kizaiNam: string; delFlag: boolean };

/**
 * 機材選択ダイアログ（受注機材明細・見積で共通）
 * 検索・選択は EqptSearchPanel。確定後、セット機材があれば親ごとにセットオプションを選ばせ、
 * 選んだ機材（親子・表示順を並べ替えたもの）を onSelect で返す。
 * セットオプションが無いときは onSelect だけを呼ぶ（閉じるのは呼び出し元）。セットオプションを選んだときは onSelect の後に閉じる
 * @param onSelect 選んだ機材を明細へ渡す
 * @param handleCloseDialog ダイアログを閉じる
 * @param beforeSearch 検索の前に確かめる処理（受注機材明細はロックの確認）
 * @param existingEqpts 明細にすでにある機材（渡すと、同じ機材を選んだときに追加してよいか確認する）
 * @param includeCtn 機材の一覧にコンテナも出すか
 */
export const EqptSelectionDialog = ({
  onSelect,
  handleCloseDialog,
  beforeSearch,
  existingEqpts,
  includeCtn = false,
}: {
  onSelect: (data: SelectedEqptsValues[]) => void;
  handleCloseDialog: () => void;
  beforeSearch?: () => Promise<boolean>;
  existingEqpts?: ExistingEqpt[];
  includeCtn?: boolean;
}) => {
  /* 選ばれている機材の配列 */
  const [selectedEqptIds, setSelectedEqptIds] = useState<number[]>([]);
  /* 確定の処理中 */
  const [confirming, setConfirming] = useState(false);
  /* 明細に重複のある機材配列 */
  const [duplicateEqpts, setDuplicateEqpts] = useState<ExistingEqpt[]>([]);
  /* セットオプション有機材のデータ配列 */
  const [eqptsWSet, setEqptsWSet] = useState<number[]>([]);
  /* セットオプションのダイアログ開閉 */
  const [bundleDialogOpen, setBundleDialogOpen] = useState(false);
  /* 重複機材のダイアログ開閉 */
  const [duplicateDialogOpen, setDuplicateDialogOpen] = useState(false);
  // スナックバー
  const [snackBarOpen, setSnackBarOpen] = useState(false);
  const [snackBarMessage, setSnackBarMessage] = useState('');

  /* 確定ボタン押下時 */
  const handleClickConfirm = async () => {
    setConfirming(true);

    // 明細にすでにある機材（削除した行・同じ機材の2行目以降は除く）のうち、今回選ばれたもの
    const uniqueIds = new Set<number>();
    const duplicates = (existingEqpts ?? []).filter((d) => {
      if (uniqueIds.has(d.kizaiId) || d.delFlag) return false;
      uniqueIds.add(d.kizaiId);
      return selectedEqptIds.includes(d.kizaiId);
    });

    if (duplicates.length > 0) {
      setDuplicateEqpts(duplicates);
      setDuplicateDialogOpen(true);
    } else {
      // 選ばれた機材IDの配列からセットオプションの存在確認
      try {
        const setList = await checkSetoptions(selectedEqptIds);
        if (setList.length !== 0) {
          // セットオプション付きの機材があるとき
          setEqptsWSet(setList);
          setBundleDialogOpen(true);
        } else {
          onSelect(await getSelectedEqpts(selectedEqptIds));
        }
      } catch (e) {
        setSnackBarMessage('サーバー接続エラー');
        setSnackBarOpen(true);
      }
    }
    setConfirming(false);
  };

  /** セットオプションダイアログを閉じる */
  const handleCloseBundle = () => {
    setEqptsWSet([]);
    setBundleDialogOpen(false);
  };

  return (
    <>
      <EqptSearchPanel
        selectedIds={selectedEqptIds}
        onSelectedIdsChange={setSelectedEqptIds}
        onConfirm={handleClickConfirm}
        confirming={confirming}
        onBack={handleCloseDialog}
        beforeSearch={beforeSearch}
        includeCtn={includeCtn}
      >
        <DuplicateDialog
          open={duplicateDialogOpen}
          selectedEqptIds={selectedEqptIds}
          duplicateEqpts={duplicateEqpts}
          setSelectedEqptIds={setSelectedEqptIds}
          setEqptsWSet={setEqptsWSet}
          setBundleDialogOpen={setBundleDialogOpen}
          setEqpts={onSelect}
          handleCloseDialog={() => setDuplicateDialogOpen(false)}
          setSnackBarOpen={setSnackBarOpen}
          setSnackBarMessage={setSnackBarMessage}
        />
        {eqptsWSet.length > 0 && (
          <BundleDialog
            open={bundleDialogOpen}
            handleConfirmAll={(selected: SelectedEqptsValues[]) => {
              onSelect(selected);
              handleCloseBundle();
              handleCloseDialog();
            }}
            handleCloseDialog={handleCloseBundle}
            eqptsWSet={eqptsWSet}
            eqptsAll={selectedEqptIds}
          />
        )}
      </EqptSearchPanel>
      <Snackbar
        open={snackBarOpen}
        autoHideDuration={6000}
        onClose={() => setSnackBarOpen(false)}
        message={snackBarMessage}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
        sx={{ marginTop: '65px' }}
      />
    </>
  );
};

/**
 * 機材のセットオプションを選ぶダイアログ
 * @param param0
 * @returns 機材のセットオプションを選ぶダイアログコンポーネント
 */
const BundleDialog = ({
  open,
  eqptsWSet,
  eqptsAll,
  handleConfirmAll,
  handleCloseDialog,
}: {
  open: boolean;
  /** セット有機材のID配列 */
  eqptsWSet: number[];
  eqptsAll: number[];
  /** 選んだ機材配列を画面に渡してダイアログをすべて閉じる */
  handleConfirmAll: (selected: SelectedEqptsValues[]) => void;
  /** セットオプションダイアログを閉じる */
  handleCloseDialog: () => void;
}) => {
  /** セット全体の機材配列 */
  const selectedEqptListRef = useRef<SelectedEqptsValues[]>([]);
  /** 開いたときの取得を1回だけにするための印 */
  const hasRun = useRef(false);
  /* useState ------------------------------------------ */
  /** セットダイアログに表示する機材名 */
  const [oyaKizaiNam, setOyakizaiNam] = useState<string>('');
  /* 選択される機材のidのリスト */
  const [selected, setSelected] = useState<number[]>([]);
  /* 今開いてる機材ID配列のインデックス */
  const [currentIndex, setCurrentIndex] = useState(0);
  /* 表示するセットオプションの配列 */
  const [bundles, setBundles] = useState<EqptSelection[]>([]);
  /* ローディング */
  const [isLoading, setIsLoading] = useState<boolean>(true);
  // スナックバー制御
  const [snackBarOpen, setSnackBarOpen] = useState(false);
  // スナックバーメッセージ
  const [snackBarMessage, setSnackBarMessage] = useState('');

  /* methods -------------------------------------------------------- */
  /** 行押下時（選択時）の処理 */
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

  /** 確定ボタン押下時 */
  const handleClickConfirm = async () => {
    setIsLoading(true);
    // 今機材が選択されてたら配列にpush
    if (selected && selected.length > 0) {
      try {
        const sets = await getSelectedEqpts(selected);
        // セットなので、indentNumを1にする
        const setList = sets!.map((d) => ({ ...d, indentNum: 1 }));
        selectedEqptListRef.current.push(...setList);
      } catch (e) {
        setSnackBarMessage('サーバー接続エラー');
        setSnackBarOpen(true);
      }
    }
    // 選択リセット
    setSelected([]);

    // セットあり機材IDリストの長さでダイアログ続けるか判断
    if (currentIndex + 1 < eqptsWSet.length) {
      setIsLoading(true);
      setCurrentIndex(currentIndex + 1);
    } else {
      const currentList = [...selectedEqptListRef.current];

      const groups: EqptGroup[] = [];
      let currentGroup: EqptGroup | null = null;

      for (const item of currentList) {
        if (item.indentNum === 0) {
          // 親機材の場合：新しいグループを作成
          currentGroup = { parent: item, children: [] };
          groups.push(currentGroup);
        } else {
          // オプション機材の場合：直近の親グループに追加
          if (currentGroup) {
            currentGroup.children.push(item);
          } else {
            // 万が一、最初の要素がオプションだった場合のセーフティ
            groups.push({ parent: item, children: [] });
          }
        }
      }

      groups.sort((a, b) => {
        if (a.parent.kizaiGrpCod < b.parent.kizaiGrpCod) return -1;
        if (a.parent.kizaiGrpCod > b.parent.kizaiGrpCod) return 1;

        return a.parent.dspOrdNum - b.parent.dspOrdNum;
      });

      // グループをバラして一つの平坦な配列に戻す
      const sortedList = groups.flatMap((group) => [group.parent, ...group.children]);

      selectedEqptListRef.current = sortedList;
      handleConfirmAll(selectedEqptListRef.current);
    }
  };

  /** 別セット選択ボタン押下時 */
  const handleClickAnother = async () => {
    setIsLoading(true);
    try {
      const { sets, oya } = await getSetAndOyaEqpts(selected, eqptsWSet[currentIndex]);
      // セットなので、indentNumを1にする
      const setList = sets!.map((d) => ({ ...d, indentNum: 1 }));
      selectedEqptListRef.current.push(...setList);
      selectedEqptListRef.current.push(...oya);
      setSelected([]);
    } catch (e) {
      setSnackBarMessage('サーバー接続エラー');
      setSnackBarOpen(true);
    }
    setIsLoading(false);
  };

  /* useEffect */
  /* 画面初期表示 */
  useEffect(() => {
    if (!hasRun.current) {
      hasRun.current = true;
      if (open) {
        // ダイアログが開いた時、最初のデータ（index: 0）を取得
        setIsLoading(true);
        const getSet = async () => {
          try {
            // セット有機材詳細と表示するセット機材、セットがない単独の機材を取得（1回の Server Action で取る）
            const { oya, sets, solo } = await getSetOptionDialogData(
              eqptsWSet[0], // 0番目を決め打ちで取得
              eqptsAll.filter((d) => !eqptsWSet.includes(d))
            );
            setBundles(sets.setList);
            setOyakizaiNam(sets.eqptNam);

            // 配列をリセットしてから親機材と単独機材をpush
            selectedEqptListRef.current = [];

            selectedEqptListRef.current.push(...solo);
            selectedEqptListRef.current.push(...oya);
          } catch (e) {
            setSnackBarMessage('サーバー接続エラー');
            setSnackBarOpen(true);
          }
          setIsLoading(false);
        };
        getSet();
      } else {
        // ダイアログが閉じたら、すべての状態をリセット
        setCurrentIndex(0);
        setSelected([]);
        setOyakizaiNam('');
        setBundles([]);
        selectedEqptListRef.current = [];
      }
    }
  }, [open, eqptsAll, eqptsWSet]);

  /* インデックスが進んだとき */
  useEffect(() => {
    // 0 は上記の初期化で処理済みなので、1以上の場合のみ実行
    if (currentIndex > 0) {
      setIsLoading(true);
      const getSet = async () => {
        try {
          const { oya, sets } = await getSetOptionDialogData(
            eqptsWSet[currentIndex], // 変更後の currentIndex を使用
            null
          );
          setBundles(sets.setList);
          setOyakizaiNam(sets.eqptNam);
          // 選択された機材配列に親機材をpush
          selectedEqptListRef.current.push(...oya);
        } catch (e) {
          setSnackBarMessage('サーバー接続エラー');
          setSnackBarOpen(true);
        }
        setIsLoading(false);
      };
      getSet();
    }
  }, [eqptsWSet, currentIndex]);

  return (
    <Dialog open={open} onClose={() => handleCloseDialog()} slotProps={{ paper: { sx: { height: 330 } } }}>
      <DialogTitle>
        <Box display={'flex'} justifyContent={'space-between'} alignItems={'center'} width={'100%'} py={1}>
          <Typography variant="h6">セットオプション</Typography>
          <Stack spacing={2} direction={'row'} justifyContent={'end'} alignItems={'center'}>
            <Box>
              <Button sx={{ bgcolor: green[500] }} onClick={() => handleClickAnother()} loading={isLoading}>
                別セット選択
              </Button>
            </Box>
            <Box>
              <Button onClick={() => handleClickConfirm()} loading={isLoading}>
                確定
              </Button>
            </Box>
          </Stack>
        </Box>
        {isLoading ? (
          <></>
        ) : (
          <Typography variant="h6" sx={{ wordBreak: 'break-all' }}>
            {oyaKizaiNam}
          </Typography>
        )}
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
        sx={{ marginTop: '65px' }}
      />
    </Dialog>
  );
};

/* 重複機材確認ダイアログ */
const DuplicateDialog = ({
  open,
  selectedEqptIds,
  duplicateEqpts,
  setSelectedEqptIds,
  setEqptsWSet,
  setBundleDialogOpen,
  setEqpts,
  handleCloseDialog,
  setSnackBarOpen,
  setSnackBarMessage,
}: {
  open: boolean;
  selectedEqptIds: number[];
  duplicateEqpts: ExistingEqpt[];
  setSelectedEqptIds: React.Dispatch<SetStateAction<number[]>>;
  setEqptsWSet: (data: number[]) => void;
  setBundleDialogOpen: React.Dispatch<SetStateAction<boolean>>;
  setEqpts: (data: SelectedEqptsValues[]) => void;
  handleCloseDialog: () => void;
  setSnackBarOpen: React.Dispatch<SetStateAction<boolean>>;
  setSnackBarMessage: React.Dispatch<SetStateAction<string>>;
}) => {
  /* 今開いてる機材ID配列のインデックス */
  const [currentIndex, setCurrentIndex] = useState(0);
  /* ローディング */
  const [isLoading, setIsLoading] = useState<boolean>(false);

  useEffect(() => {
    if (!open) {
      setCurrentIndex(0);
      //setIsLoading(false);
    }
  }, [open]);

  /* はい・いいえボタン押下時 */
  const handleClick = async (result: boolean) => {
    setIsLoading(true);

    try {
      let updatedSelectedEqptIds = [...selectedEqptIds];
      if (!result) {
        updatedSelectedEqptIds = selectedEqptIds.filter((id) => id !== duplicateEqpts[currentIndex].kizaiId);
        setSelectedEqptIds(updatedSelectedEqptIds);
      }

      if (currentIndex + 1 < duplicateEqpts.length) {
        setCurrentIndex((prev) => prev + 1);
      } else if (updatedSelectedEqptIds.length > 0) {
        // 選ばれた機材IDの配列からセットオプションの存在確認
        const setList = await checkSetoptions(updatedSelectedEqptIds);
        if (setList.length !== 0) {
          // セットオプション付きの機材があるとき
          // セット有機材IDリスト
          setEqptsWSet(setList);
          handleCloseDialog();
          setBundleDialogOpen(true);
        } else {
          // セットオプションがない時
          const data = await getSelectedEqpts(updatedSelectedEqptIds);
          handleCloseDialog();
          setEqpts(data!);
        }
      } else {
        handleCloseDialog();
      }
    } catch (e) {
      setSnackBarMessage('サーバー接続エラー');
      setSnackBarOpen(true);
    } finally {
      setIsLoading(false);
    }
  };
  return (
    <Dialog open={open}>
      <DialogTitle>{duplicateEqpts[currentIndex]?.kizaiNam ?? ''}</DialogTitle>
      <DialogContent>
        <Typography>重複機材を追加してもよろしいでしょうか？</Typography>
      </DialogContent>
      <DialogActions>
        <Button onClick={() => handleClick(true)} loading={isLoading}>
          はい
        </Button>
        <Button onClick={() => handleClick(false)} loading={isLoading}>
          いいえ
        </Button>
      </DialogActions>
    </Dialog>
  );
};
