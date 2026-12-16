'use client';
import AddIcon from '@mui/icons-material/Add';
import SearchIcon from '@mui/icons-material/Search';
import {
  Box,
  Button,
  Container,
  Dialog,
  Divider,
  Grid2,
  Paper,
  Stack,
  TableContainer,
  Typography,
} from '@mui/material';
import { useEffect, useRef, useState } from 'react';
import { TextFieldElement, useForm } from 'react-hook-form-mui';

import { User } from '@/app/(main)/_lib/types';
import { Loading } from '@/app/(main)/_ui/loading';
import { MuiTablePagination } from '@/app/(main)/_ui/table-pagination';

import { FAKE_NEW_ID, ROWS_PER_MASTER_TABLE_PAGE } from '../../_lib/constants';
import { MasterTable } from '../../_ui/tables';
import { sectionsMHeader } from '../_lib/datas';
import { getFilteredSections } from '../_lib/funcs';
import { SectionsMasterTableValues } from '../_lib/types';
import { SectionsMasterDialog } from './sections-master-dialog';

/**
 * 課マスタ画面
 * @param {sections} 課リスト
 * @param {user} 現在のユーザー
 * @returns {JSX.Element} 課マスタコンポーネント
 */
export const SectionsMaster = ({ user }: { user: User }) => {
  /** 1ページごとの表示数 */
  const rowsPerPage = ROWS_PER_MASTER_TABLE_PAGE;

  /* useState -------------------------------------- */
  /** 表示する課の配列 */
  const [sections, setSections] = useState<SectionsMasterTableValues[]>([]);
  /** 今開いてるテーブルのページ数 */
  const [page, setPage] = useState(1);
  /** ローディング */
  const [isLoading, setIsLoading] = useState(true);
  // エラーハンドリング（ほかのマスタと同じく、取得の失敗はエラー画面に任せる）
  const [error, setError] = useState<Error | null>(null);
  /** ダイアログ開く課のID、閉じるとき、未選択でFAKE_NEW_IDとする */
  const [openId, setOpenID] = useState<number>(FAKE_NEW_ID);
  /** 詳細ダイアログの開閉状態 */
  const [dialogOpen, setDialogOpen] = useState(false);
  /** テーブルのスクロールコンテナ */
  const tableContainerRef = useRef<HTMLDivElement>(null);

  /* useForm ---------------------------------------- */
  const { control, handleSubmit, getValues } = useForm({
    mode: 'onSubmit',
    defaultValues: { query: '' },
  });

  /* methods ---------------------------------------- */
  /** 検索ボタン押下 */
  const onSubmit = async (data: { query: string | undefined }) => {
    setIsLoading(true);
    try {
      const newList = await getFilteredSections(data.query);
      setPage(1);
      setSections(newList);
    } catch (e) {
      setError(e instanceof Error ? e : new Error(String(e)));
    }
    setIsLoading(false);
  };
  /** 選んだ課ダイアログを開く関数 */
  const handleOpenDialog = (id: number) => {
    setOpenID(id);
    setDialogOpen(true);
  };
  /** ダイアログを閉じる関数 */
  const handleCloseDialog = () => {
    setDialogOpen(false);
  };
  /** 情報が変わったときに更新される */
  const refetchSections = async () => {
    setIsLoading(true);
    try {
      const updated = await getFilteredSections(getValues().query);
      setSections(updated);
    } catch (e) {
      setError(e instanceof Error ? e : new Error(String(e)));
    }
    setIsLoading(false);
  };

  /* useEffect ----------------------------------- */
  /** 初期表示 */
  useEffect(() => {
    const getList = async () => {
      setIsLoading(true);
      try {
        const dataList = await getFilteredSections();
        setSections(dataList);
      } catch (e) {
        setError(e instanceof Error ? e : new Error(String(e)));
      }
      setIsLoading(false);
    };
    getList();
  }, []);

  // ページ切り替え時にスクロール位置をトップに戻す
  useEffect(() => {
    tableContainerRef.current?.scrollTo(0, 0);
  }, [page]);

  if (error) throw error;

  return (
    <Container disableGutters sx={{ minWidth: '100%' }} maxWidth={'xl'}>
      <Paper variant="outlined">
        <Box width={'100%'} display={'flex'} px={2} sx={{ minHeight: '30px', maxHeight: '30px' }} alignItems={'center'}>
          <Typography>課マスタ検索</Typography>
        </Box>
        <Divider />
        <Box width={'100%'} px={2} py={1}>
          <form onSubmit={handleSubmit(onSubmit)}>
            <Stack justifyContent={'space-between'} alignItems={'start'}>
              <Stack spacing={1}>
                <Typography noWrap width={140}>
                  課名キーワード
                </Typography>
                <TextFieldElement name="query" control={control} />
              </Stack>
              <Box alignSelf={'end'}>
                <Button type="submit">
                  <SearchIcon />
                  検索
                </Button>
              </Box>
            </Stack>
          </form>
        </Box>
      </Paper>
      <Box>
        <Typography pt={1} pl={2}>
          一覧
        </Typography>
        <Divider />
        <Grid2 container mt={0.5} mx={0.5} justifyContent={'space-between'} alignItems={'center'}>
          <Grid2 spacing={1}>
            <MuiTablePagination arrayList={sections ?? []} rowsPerPage={rowsPerPage} page={page} setPage={setPage} />
          </Grid2>
          <Grid2 container spacing={3}>
            <Grid2 alignContent={'center'}>
              <Typography color="error" variant="body2">
                ※マスタは削除できません。登録画面で無効化してください
              </Typography>
            </Grid2>
            <Grid2>
              <Button onClick={() => handleOpenDialog(FAKE_NEW_ID)}>
                <AddIcon fontSize="small" />
                新規
              </Button>
            </Grid2>
          </Grid2>
        </Grid2>
        {isLoading ? (
          <Loading />
        ) : !sections || sections.length === 0 ? (
          <Typography>該当するデータがありません</Typography>
        ) : (
          <TableContainer ref={tableContainerRef} component={Paper} square sx={{ maxHeight: '86vh', mt: 0.5 }}>
            <MasterTable
              headers={sectionsMHeader}
              datas={sections.map((l) => ({ ...l, id: l.sectionId, name: l.sectionNam }))}
              handleOpenDialog={handleOpenDialog}
              page={page}
              rowsPerPage={rowsPerPage}
            />
          </TableContainer>
        )}
        <Dialog open={dialogOpen} fullScreen>
          <SectionsMasterDialog
            user={user}
            handleClose={handleCloseDialog}
            sectionId={openId}
            refetchSections={refetchSections}
          />
        </Dialog>
      </Box>
    </Container>
  );
};
