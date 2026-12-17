'use client';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import SaveAsIcon from '@mui/icons-material/SaveAs';
import {
  Box,
  Button,
  Checkbox,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Divider,
  Grid2,
  MenuItem,
  Paper,
  Select,
  Snackbar,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { grey } from '@mui/material/colors';
import { useEffect, useMemo, useState } from 'react';

import { toJapanTimeString } from '@/app/(main)/_lib/date-conversion';
import { useUnsavedChangesWarning } from '@/app/(main)/_lib/hook';
import { permission } from '@/app/(main)/_lib/permission';
import { User } from '@/app/(main)/_lib/types';
import { useDirty } from '@/app/(main)/_ui/dirty-context';
import { selectNone, SelectTypes } from '@/app/(main)/_ui/form-box';
import { Loading } from '@/app/(main)/_ui/loading';

import { FAKE_NEW_ID } from '../../../_lib/constants';
import { LightTooltipWithText } from '../../../_ui/tables';
import { getRfidsOfTheKizai, updateRfidTagSts } from '../_lib/funcs';
import { RfidsMasterTableValues } from '../_lib/types';
import { RfidDeleteDialog } from './rfid-delete-dialog';
import { RfidMasterDialog } from './rfid-master-dialog';

export const RfidMaster = ({
  user,
  kizaiId,
  kizaiNam,
  options,
}: {
  user: User;
  kizaiId: number;
  /** 機材名（page.tsx で取得） */
  kizaiNam: string;
  /** 選択肢（状態・所属。page.tsx で取得。所属は登録・編集ダイアログで使う） */
  options: { sts: SelectTypes[]; shozoku: SelectTypes[] };
}) => {
  /** useState ------------------------------------------------- */
  /** 表示されるRFIDリスト */
  const [theRfids, setTheRfids] = useState<RfidsMasterTableValues[] | undefined>([]);
  /** 初期表示のRFIDリスト（一括変更に利用） */
  const [currentRfids, setCurrentRfids] = useState<RfidsMasterTableValues[] | undefined>([]);
  /** 状態の選択肢 */
  const stsOption = options.sts;
  /** DBのローディング */
  const [isLoading, setIsLoading] = useState(true);
  /** 選択された機材のidのリスト */
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  /** 選ばれた機材ステータス */
  const [selectedSts, setSelectedSts] = useState<SelectTypes>();
  /** ソート対象の機材ステータス */
  const [sortSts, setSortSts] = useState<SelectTypes>(selectNone);
  /** スナックバーの表示するかしないか */
  const [snackBarOpen, setSnackBarOpen] = useState(false);
  /** スナックバーのメッセージ */
  const [snackBarMessage, setSnackBarMessage] = useState('');
  /** 保存されたあとのフラグ */
  const [saved, setSaved] = useState<boolean>(true);
  /* ダイアログ開く機材のID、閉じるとき、未選択でFAKE_NEW_IDとする */
  const [openId, setOpenID] = useState<string>(String(FAKE_NEW_ID));
  /* 詳細ダイアログの開閉状態 */
  const [dialogOpen, setDialogOpen] = useState(false);
  /* 物理削除ダイアログの開閉状態 */
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  /** NGメモ必須ダイアログの開閉状態 */
  const [memOpen, setMemOpen] = useState(false);
  /** NGメモ */
  const [ngMem, setNgMem] = useState<string>('');
  /** NGメモエラーメッセージ */
  const [errorMsg, setErrorMsg] = useState<string>('');

  /** 一括変更を適用したまま保存していない（閉じる・再読み込み・遷移で警告する） */
  const hasUnsaved = useMemo(
    () => !saved && JSON.stringify(currentRfids) !== JSON.stringify(theRfids),
    [saved, currentRfids, theRfids]
  );
  const { setIsDirty } = useDirty();
  useUnsavedChangesWarning(hasUnsaved);
  useEffect(() => {
    setIsDirty(hasUnsaved);
  }, [hasUnsaved, setIsDirty]);

  /* methods ------------------------------------------- */
  /**
   * 未保存の一括変更があれば止める。
   * 登録・編集・削除は一覧を取り直すので、そのまま進めると適用した変更が黙って元に戻る
   */
  const blockIfUnsaved = () => {
    if (!hasUnsaved) return false;
    setSnackBarMessage('未保存のステータス変更があります。先に保存してください');
    setSnackBarOpen(true);
    return true;
  };
  /** 詳細ダイアログを開く関数 */
  const handleOpenDialog = (id: string) => {
    if (blockIfUnsaved()) return;
    setOpenID(id);
    setDialogOpen(true);
  };
  /** ダイアログを閉じる関数 */
  const handleCloseDialog = () => {
    setDialogOpen(false);
  };
  /** 情報が変わったときに更新される */
  const refetchRfids = async () => {
    setIsLoading(true);
    try {
      const updated = await getRfidsOfTheKizai(kizaiId);
      setTheRfids(updated);
      setCurrentRfids(updated);
    } catch (e) {
      // 例外を受けないとローディングが消えず画面が固まる
      setSnackBarMessage('一覧の再取得に失敗しました');
      setSnackBarOpen(true);
    }
    setIsLoading(false);
  };

  /** チェックボックス押下（選択時）の処理 */
  const handleSelectRfidTags = (event: React.MouseEvent<unknown>, id: string) => {
    const selectedIndex = selectedTags.indexOf(id);
    let newSelected: string[] = [];

    if (selectedIndex === -1) {
      newSelected = newSelected.concat(selectedTags, id);
    } else if (selectedIndex === 0) {
      newSelected = newSelected.concat(selectedTags.slice(1));
    } else if (selectedIndex === selectedTags.length - 1) {
      newSelected = newSelected.concat(selectedTags.slice(0, -1));
    } else if (selectedIndex > 0) {
      newSelected = newSelected.concat(selectedTags.slice(0, selectedIndex), selectedTags.slice(selectedIndex + 1));
    }
    setSelectedTags(newSelected);
  };
  /** 全選択チャックボックス押下時の処理 */
  const handleSelectAllClick = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.checked && theRfids) {
      const newSelected = theRfids.map((r) => r.rfidTagId);
      setSelectedTags(newSelected);
      return;
    }
    setSelectedTags([]);
  };

  /* useMemo ------------------------------------------------- */
  /** 表示するRFIDタグリスト */
  // const list = useMemo(
  //   () => (theRfids && rowsPerPage > 0 ? theRfids.slice((page - 1) * rowsPerPage, page * rowsPerPage) : theRfids),
  //   [page, rowsPerPage, theRfids]
  // );
  // /** テーブル最後のページ用の空データの長さ */
  // const emptyRows = theRfids && page > 1 ? Math.max(0, page * rowsPerPage - theRfids.length) : 0;

  /** ソート対象ステータスを先頭にまとめたRFIDタグリスト */
  const sortedRfids = useMemo(() => {
    if (!theRfids || sortSts.id === FAKE_NEW_ID) return theRfids;
    return [...theRfids].sort((a, b) => {
      const aMatch = a.stsId === sortSts.id ? 0 : 1;
      const bMatch = b.stsId === sortSts.id ? 0 : 1;
      return aMatch - bMatch;
    });
  }, [theRfids, sortSts]);

  /* methods ------------------------------------------ */
  /**
   * 適用ボタン押下時の処理
   * @param {string[]} tagList 選ばれているRFID
   * @param {SelectTypes} selectedSts 選ばれている作業ステータス
   */
  const handleClickAdapt = (tagList: string[], selectedSts: SelectTypes) => {
    if (Number(selectedSts.id) < 100 || Number(selectedSts.id) === 200) {
      const newList = theRfids
        ? theRfids.map((r) => {
            if (tagList.includes(r.rfidTagId)) {
              return {
                ...r,
                stsId: Number(selectedSts.id),
                stsNam: selectedSts.label,
              };
            }
            return r;
          })
        : [];
      // 表示する配列を更新
      setTheRfids(newList);
      setSaved(false);
    } else {
      setMemOpen(true);
    }
  };

  /**
   * NG系
   * @param tagList
   * @param selectedSts
   */
  const handleNgMem = (tagList: string[], selectedSts: SelectTypes) => {
    if (!ngMem || ngMem.trim() === '') {
      setErrorMsg('必須です');
      return;
    }
    setMemOpen(false);
    const newList = theRfids
      ? theRfids.map((r) => {
          if (tagList.includes(r.rfidTagId)) {
            return {
              ...r,
              stsId: Number(selectedSts.id),
              stsNam: selectedSts.label,
              mem: !r.mem || r.mem.trim() === '' ? ngMem.substring(0, 200) : `${ngMem}，${r.mem}`.substring(0, 200),
            };
          }
          return r;
        })
      : [];
    // 表示する配列を更新
    setTheRfids(newList);
    setSaved(false);
    setErrorMsg('');
    setNgMem('');
  };

  /**
   * 保存ボタン押下時の処理
   */
  const handleClickSave = async () => {
    if (!theRfids) return;
    setIsLoading(true);
    // 更新される予定のRFIDマスタリスト
    const updateList = theRfids.filter((newItem) => {
      const currentItem = currentRfids?.find((current) => current.rfidTagId === newItem.rfidTagId);
      if (!currentItem) {
        return true;
      }
      return (
        currentItem.stsId !== newItem.stsId || currentItem.stsNam !== newItem.stsNam || currentItem.mem !== newItem.mem
      );
    });
    if (updateList.length <= 0) {
      setSnackBarMessage('保存済みの内容です。');
      setIsLoading(false);
    } else {
      // 無効化フラグを変化させるタグ配列
      const changeDelFlgList: { rfidTagId: string; delFlg: number; mem: string | null }[] = updateList.reduce(
        (acc, l) => {
          const current = currentRfids?.find((c) => c.rfidTagId === l.rfidTagId);
          if (!current) {
            return acc;
          }
          if (current.stsId === null || current.stsId === undefined || l.stsId === null || l.stsId === undefined) {
            return acc;
          }
          // 無効化 : 元が101（NG） 以下 AND 新が101より大きい
          if (current.stsId <= 101 && l.stsId > 101) {
            acc.push({ rfidTagId: l.rfidTagId, delFlg: 1, mem: l.mem });
          }
          // 有効化 : 元が101（NG）より大きい AND 新が101以下
          else if (current.stsId > 101 && l.stsId <= 101) {
            acc.push({ rfidTagId: l.rfidTagId, delFlg: 0, mem: l.mem });
          } else if (l.stsId >= 100) {
            acc.push({ rfidTagId: l.rfidTagId, delFlg: Number(l.delFlg), mem: l.mem });
          }
          // 他は除外
          return acc;
        },
        [] as { rfidTagId: string; delFlg: number; mem: string | null }[]
      );

      try {
        await updateRfidTagSts(
          updateList.map((d) => ({ tagId: d.rfidTagId, sts: d.stsId ?? 0, shozokuId: d.shozokuId })),
          changeDelFlgList
        );
        setSnackBarMessage('保存しました');
        // 表更新
        refetchRfids();
      } catch (e) {
        setSnackBarMessage('保存に失敗しました');
        setSnackBarOpen(true);
        setIsLoading(false);
        return;
      }
    }
    setSnackBarOpen(true);
    setSaved(true);
    setIsLoading(true);
  };

  /* useEffect -------------------------------------------------------------- */
  /** 初期表示 */
  useEffect(() => {
    const getList = async () => {
      setIsLoading(true);
      // 機材名と状態の選択肢は page.tsx で取得済みなので、RFID一覧だけ取る
      try {
        const rfids = await getRfidsOfTheKizai(Number(kizaiId));
        setTheRfids(rfids);
        setCurrentRfids(rfids);
      } catch (e) {
        setSnackBarMessage('一覧の取得に失敗しました');
        setSnackBarOpen(true);
      }
      setIsLoading(false);
    };
    getList();
  }, [kizaiId]);

  return (
    <Container disableGutters sx={{ minWidth: '100%' }} maxWidth={'xl'}>
      <Grid2 container display={'flex'} justifyContent={'end'} mb={0.5}>
        <Button onClick={() => window.close()}>閉じる</Button>
      </Grid2>
      <Paper variant="outlined">
        <Box
          width={'100%'}
          display={'flex'}
          px={2}
          justifyContent={'space-between'}
          alignItems={'center'}
          sx={{ minHeight: '30px', maxHeight: '30px' }}
        >
          <Typography>機材詳細</Typography>
          <Box>
            <Button
              onClick={() => handleClickSave()}
              sx={{ alignItems: 'center' }}
              loading={isLoading}
              disabled={
                !theRfids ||
                JSON.stringify(currentRfids) === JSON.stringify(theRfids) ||
                saved /*|| isAllSame*/ ||
                !((user?.permission.masters ?? 0) & permission.mst_upd)
              }
            >
              <SaveAsIcon fontSize="small" sx={{ mr: 0.5 }} />
              保存
            </Button>
          </Box>
        </Box>
        <Divider />
        <Box width={'100%'} pb={0.5}>
          <Box sx={styles.container}>
            <Typography mr={3}>機材名</Typography>
            <TextField value={kizaiNam} sx={{ width: 400 }} disabled />
            <Typography ml={3} mr={1}>
              ステータスでソート
            </Typography>
            <Select
              value={sortSts.id}
              onChange={(event) => {
                const selectedId = Number(event.target.value);
                const selectedObj = [selectNone, ...stsOption].find((s) => Number(s.id) === selectedId);
                setSortSts(selectedObj ?? selectNone);
              }}
              sx={{ width: 200 }}
            >
              {[selectNone, ...stsOption].map((s) => (
                <MenuItem key={s.id} value={Number(s.id)} sx={s.id === FAKE_NEW_ID ? { color: grey[600] } : undefined}>
                  {s.label}
                </MenuItem>
              ))}
            </Select>
          </Box>
          <Box sx={styles.container}>
            <Typography mr={3}>機材ステータス一括変更</Typography>
            <Select
              value={selectedSts?.id ?? ''}
              onChange={(event) => {
                const selectedId = Number(event.target.value);
                const selectedObj = stsOption?.find((s) => Number(s.id) === selectedId);
                setSelectedSts(selectedObj ?? undefined);
              }}
              sx={{ width: 200 }}
            >
              {stsOption?.map((s) => (
                <MenuItem key={s.id} value={Number(s.id)}>
                  {s.label}
                </MenuItem>
              ))}
            </Select>
            <Button
              sx={{ ml: 1 }}
              onClick={() => handleClickAdapt(selectedTags, selectedSts!)}
              disabled={
                typeof selectedSts?.id !== 'number' ||
                selectedTags.length === 0 ||
                !((user?.permission.masters ?? 0) & permission.mst_upd)
              }
            >
              適用
            </Button>
          </Box>
        </Box>
      </Paper>
      <Box>
        <Typography pt={1} pl={2}>
          RFID一覧
        </Typography>
        <Divider />
        {/* <Grid2 container mt={0.5} mx={0.5} justifyContent={'space-between'} alignItems={'center'}> */}
        {/* <Grid2 spacing={1}>
              <MuiTablePagination arrayList={theRfids ?? []} rowsPerPage={rowsPerPage} page={page} setPage={setPage} />
            </Grid2> */}
        <Grid2 container mt={0.5} justifyContent={'end'} spacing={2}>
          <Button
            color="error"
            variant="contained"
            onClick={() => {
              if (blockIfUnsaved()) return;
              setDeleteDialogOpen(true);
            }}
            disabled={!((user?.permission.masters ?? 0) & permission.mst_upd)}
          >
            <DeleteIcon fontSize="small" />
            削除管理
          </Button>
          <Button
            onClick={() => handleOpenDialog(String(FAKE_NEW_ID))}
            disabled={!((user?.permission.masters ?? 0) & permission.mst_upd)}
          >
            <AddIcon fontSize="small" />
            新規
          </Button>
        </Grid2>
        {/* </Grid2> */}
        {isLoading ? (
          <Loading />
        ) : !theRfids || theRfids!.length === 0 ? (
          <Typography>該当するRFIDタグがありません</Typography>
        ) : (
          <TableContainer component={Paper} square sx={{ maxHeight: '86vh', mt: 0.5 }}>
            {isLoading ? (
              <Loading />
            ) : /*!list || list.length === 0*/ !theRfids || theRfids.length === 0 ? (
              <Typography justifySelf={'center'}>該当する見積がありません</Typography>
            ) : (
              <Table stickyHeader size="small" padding="none">
                <TableHead>
                  <TableRow sx={{ whiteSpace: 'nowrap' }}>
                    <TableCell padding="checkbox">
                      <Checkbox
                        color="primary"
                        onChange={handleSelectAllClick}
                        indeterminate={selectedTags.length > 0 && selectedTags.length < theRfids.length}
                        checked={theRfids.length > 0 && selectedTags.length === theRfids.length}
                        sx={{
                          '& .MuiSvgIcon-root': {
                            backgroundColor: '#fff',
                            borderRadius: '4px',
                            transition: 'background-color 0.3s',
                          },
                        }}
                      />
                    </TableCell>
                    <TableCell padding="checkbox" />
                    <TableCell align="right">EL No.</TableCell>
                    <TableCell>RFIDタグID</TableCell>
                    <TableCell>ステータス</TableCell>
                    <TableCell>メモ</TableCell>
                    <TableCell>最終在庫場所</TableCell>
                    <TableCell>更新日時</TableCell>
                    <TableCell>担当者</TableCell>
                    <TableCell>無効</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {
                    /*list!*/ (sortedRfids ?? theRfids).map((row) => {
                      const isItemSelected = selectedTags.includes(row.rfidTagId);

                      return (
                        <TableRow key={row.rfidTagId} hover selected={isItemSelected}>
                          <TableCell
                            padding="checkbox"
                            onClick={(event) => handleSelectRfidTags(event, row.rfidTagId)}
                            tabIndex={-1}
                            sx={{
                              cursor: 'pointer',
                              bgcolor: row.delFlg ? grey[300] : undefined,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            <Checkbox
                              color="primary"
                              checked={isItemSelected}
                              sx={{
                                '& .MuiSvgIcon-root': {
                                  backgroundColor: '#fff',
                                  borderRadius: '4px',
                                  transition: 'background-color 0.3s',
                                },
                              }}
                            />
                          </TableCell>
                          <TableCell
                            align="right"
                            sx={{ bgcolor: row.delFlg ? grey[300] : undefined, whiteSpace: 'nowrap' }}
                          >
                            {row.tblDspId}
                          </TableCell>
                          <TableCell
                            align="right"
                            sx={{ bgcolor: row.delFlg ? grey[300] : undefined, whiteSpace: 'nowrap', width: 100 }}
                          >
                            {row.elNum}
                          </TableCell>
                          <TableCell
                            sx={{ bgcolor: row.delFlg ? grey[300] : undefined, whiteSpace: 'nowrap', width: 250 }}
                          >
                            <Button
                              variant="text"
                              sx={{ p: 0, paddingLeft: 1, m: 0, minWidth: 1, justifyContent: 'left' }}
                              onClick={() => handleOpenDialog(row.rfidTagId)}
                            >
                              <Box minWidth={60}>{row.rfidTagId}</Box>
                            </Button>
                          </TableCell>
                          <TableCell
                            sx={{ bgcolor: row.delFlg ? grey[300] : undefined, whiteSpace: 'nowrap', width: 250 }}
                          >
                            {row.stsNam}
                          </TableCell>
                          <TableCell sx={{ bgcolor: row.delFlg ? grey[300] : undefined, whiteSpace: 'nowrap' }}>
                            <LightTooltipWithText variant={'body2'} maxWidth={400}>
                              {row.mem}
                            </LightTooltipWithText>
                          </TableCell>
                          <TableCell sx={{ bgcolor: row.delFlg ? grey[300] : undefined, whiteSpace: 'nowrap' }}>
                            <LightTooltipWithText variant={'body2'} maxWidth={400}>
                              {row.shozokuNam}
                            </LightTooltipWithText>
                          </TableCell>
                          <TableCell sx={{ bgcolor: row.delFlg ? grey[300] : undefined, whiteSpace: 'nowrap' }}>
                            <LightTooltipWithText variant={'body2'} maxWidth={400}>
                              {row.updDat
                                ? toJapanTimeString(row.updDat)
                                : row.addDat
                                  ? toJapanTimeString(row.addDat)
                                  : ''}
                            </LightTooltipWithText>
                          </TableCell>
                          <TableCell sx={{ bgcolor: row.delFlg ? grey[300] : undefined, whiteSpace: 'nowrap' }}>
                            <LightTooltipWithText variant={'body2'} maxWidth={400}>
                              {row.updUser ?? row.addUser}
                            </LightTooltipWithText>
                          </TableCell>
                          <TableCell
                            sx={{ bgcolor: row.delFlg ? grey[300] : undefined, whiteSpace: 'nowrap', width: 50 }}
                          >
                            {row.delFlg ? '無効' : ''}
                          </TableCell>
                        </TableRow>
                      );
                    })
                  }
                  {/* {emptyRows > 0 && (
                      <TableRow style={{ height: 30 * emptyRows }}>
                        <TableCell colSpan={7} />
                      </TableRow>
                    )} */}
                </TableBody>
              </Table>
            )}
          </TableContainer>
        )}

        <Dialog open={dialogOpen} fullScreen>
          <RfidMasterDialog
            user={user}
            handleClose={handleCloseDialog}
            rfidId={openId}
            refetchRfids={refetchRfids}
            kizaiId={kizaiId}
            selectOptions={options}
          />
        </Dialog>
        <Dialog open={deleteDialogOpen} fullScreen>
          <RfidDeleteDialog
            user={user}
            kizaiId={kizaiId}
            handleClose={() => setDeleteDialogOpen(false)}
            refetchRfids={refetchRfids}
          />
        </Dialog>
        <Dialog open={memOpen} onClose={() => setMemOpen(false)}>
          <DialogTitle alignContent={'center'} display={'flex'} alignItems={'center'}>
            <Box>メモを記入してください</Box>
          </DialogTitle>
          <DialogContentText m={2} mb={0}>
            機材ステータスで 「{selectedSts?.label}」を選択時はメモを入力してください。
            <br />
            先頭に追加されます。
            <br />
            全体で200文字を超えた文字は削除されます。
          </DialogContentText>
          <DialogContent sx={{ display: 'flex', justifyContent: 'center' }}>
            <Box>
              <TextField
                value={ngMem}
                sx={{ width: 400 }}
                onChange={(e) => {
                  setNgMem(e.target.value);
                  if (e.target.value.trim().length === 0) {
                    setErrorMsg('必須です');
                  } else if (e.target.value.trim().length > 200) {
                    setErrorMsg('200文字までで入力してください');
                  } else {
                    setErrorMsg('');
                  }
                }}
                error={errorMsg.trim().length > 0}
              />
              {errorMsg.trim().length > 0 && (
                <>
                  <br />
                  <Typography variant="caption" color="error">
                    {errorMsg}
                  </Typography>
                </>
              )}
            </Box>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => handleNgMem(selectedTags, selectedSts!)}>適用</Button>
          </DialogActions>
        </Dialog>
      </Box>
      <Snackbar
        open={snackBarOpen}
        autoHideDuration={6000}
        onClose={() => setSnackBarOpen(false)}
        message={snackBarMessage}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
        sx={{ marginTop: '65px' }}
      />
    </Container>
  );
};

/* style
---------------------------------------------------------------------------------------------------- */
/** @type {{ [key: string]: React.CSSProperties }} style */
const styles: { [key: string]: React.CSSProperties } = {
  // コンテナ
  container: {
    display: 'flex',
    alignItems: 'center',
    marginLeft: 2,
    marginRight: 2,
    marginTop: 0.5,
  },
};
