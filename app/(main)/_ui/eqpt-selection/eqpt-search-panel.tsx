'use client';

import SearchIcon from '@mui/icons-material/Search';
import { Box, Button, Container, Divider, Grid2, Paper, Snackbar, Stack, Typography } from '@mui/material';
import React, { ReactNode, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { TextFieldElement } from 'react-hook-form-mui';

import { getEqptSelectionDialogData, getEqptsForEqptSelection } from '@/app/(main)/_lib/eqpt-selection-funcs';
import { EqptBumon, EqptSelection } from '@/app/(main)/_lib/eqpt-selection-types';

import { EqptBumonsTable } from './eqpt-bumons-table';
import { EqptTable } from './eqpt-table';

/**
 * 機材選択ダイアログの「検索・選択」部分（受注機材明細・見積・移動明細で共通）
 * 機材名の検索・部門での絞り込み・機材の複数選択と確定ボタンまでを持つ。
 * 確定した後の処理（セットオプションの選び方・返すデータ）は画面ごとに違うので、呼び出し元が onConfirm で行う
 * @param selectedIds 選ばれている機材id（呼び出し元が持つ）
 * @param onSelectedIdsChange 選択が変わったとき
 * @param onConfirm 確定ボタン押下時
 * @param confirming 確定の処理中（確定ボタンと機材の表を読み込み中にする）
 * @param onBack 戻るボタン押下時
 * @param beforeSearch 検索の前に確かめる処理（false なら検索しない。受注機材明細はロックの確認）
 * @param includeCtn コンテナも出すか
 * @param children 確定ボタンの横に置く要素（確定後に開くダイアログなど）
 */
export const EqptSearchPanel = ({
  selectedIds,
  onSelectedIdsChange,
  onConfirm,
  confirming,
  onBack,
  beforeSearch,
  includeCtn = false,
  children,
}: {
  selectedIds: number[];
  onSelectedIdsChange: (ids: number[]) => void;
  onConfirm: () => void;
  confirming: boolean;
  onBack: () => void;
  beforeSearch?: () => Promise<boolean>;
  includeCtn?: boolean;
  children?: ReactNode;
}) => {
  /* 選択されている部門 */
  const [selectedBumon, setSelectedBumon] = useState(-100);
  /* 機材リスト全体 */
  const [theEqpts, setTheEqpts] = useState<EqptSelection[]>([]);
  /* 部門一覧（null は取得中） */
  const [bumons, setBumons] = useState<EqptBumon[] | null>(null);
  /* 検索中かどうか */
  const [searching, setSearching] = useState<boolean>(false);
  /* Loadingかどうか */
  const [isLoading, setIsLoading] = useState<boolean>(false);
  // スナックバー
  const [snackBarOpen, setSnackBarOpen] = useState(false);
  const [snackBarMessage, setSnackBarMessage] = useState('');

  const { handleSubmit, control } = useForm({ defaultValues: { query: '' } });

  /** 機材を選択する処理（選んでいれば外し、選んでいなければ足す） */
  const handleClick = (event: React.MouseEvent<unknown>, id: number) => {
    onSelectedIdsChange(selectedIds.includes(id) ? selectedIds.filter((d) => d !== id) : [...selectedIds, id]);
  };

  /** 部門の行を押下時処理 */
  const handleClickBumon = (id: number) => {
    setSelectedBumon(id);
    setSearching(false);
  };

  /** 検索ボタン押下時処理 */
  const onSubmit = async (data: { query: string }) => {
    setIsLoading(true);
    setSearching(true);
    setSelectedBumon(-100);

    try {
      if (!beforeSearch || (await beforeSearch())) {
        setTheEqpts(await getEqptsForEqptSelection(data.query.trim(), includeCtn));
      }
    } catch (e) {
      setSnackBarMessage('サーバー接続エラー');
      setSnackBarOpen(true);
    }
    setIsLoading(false);
  };

  useEffect(() => {
    setIsLoading(true);
    setSearching(false);
    const getEqpts = async () => {
      try {
        // 機材一覧と部門一覧を1回の Server Action で取る
        const { eqpts, bumons } = await getEqptSelectionDialogData(includeCtn);
        setTheEqpts(eqpts);
        setBumons(bumons);
      } catch (e) {
        setBumons([]);
        setSnackBarMessage('サーバー接続エラー');
        setSnackBarOpen(true);
      }
      // 取得が終わってから解除する（外で解除すると、結果が届くまで「該当なし」が出る）
      setIsLoading(false);
    };
    getEqpts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <Container disableGutters sx={{ pt: 1, px: 2, maxHeight: '100vh' }} maxWidth={'xl'}>
        <Box justifySelf={'end'} mb={0.5}>
          <Button onClick={() => onBack()}>戻る</Button>
        </Box>
        <Paper variant="outlined">
          <Box width={'100%'} display={'flex'} px={2}>
            <Typography>機材選択</Typography>
          </Box>
          <Divider />
          <Box
            width={'100%'}
            px={2}
            pb={1}
            component={'form'}
            onSubmit={(e) => {
              // MUIのDialogはPortalでDOM上は親フォームの外に出るが、submitイベントはReactツリーに沿ってバブリングするため、
              // 何もしないと親画面（見積本体など）のonSubmit（保存処理）まで伝播してしまう
              e.stopPropagation();
              handleSubmit(onSubmit)(e);
            }}
          >
            <Stack justifyContent={'space-between'} alignItems={'start'} mt={1}>
              <Stack alignItems={'baseline'}>
                <Typography>機材名キーワード</Typography>
                <TextFieldElement name="query" control={control} />
              </Stack>
              <Box alignSelf={'end'}>
                <Button type="submit" loading={isLoading || confirming}>
                  <SearchIcon />
                  検索
                </Button>
              </Box>
            </Stack>
          </Box>
        </Paper>
        <Box display={'flex'} p={0.5} justifyContent={'end'}>
          <Button onClick={() => onConfirm()} disabled={selectedIds.length === 0} loading={isLoading || confirming}>
            確定
          </Button>
          {children}
        </Box>
        <Grid2 container display={'flex'} pb={2} spacing={1} justifyContent={'space-between'}>
          <Grid2 size={5}>
            <EqptBumonsTable bumons={bumons} selected={selectedBumon} handleClick={handleClickBumon} />
          </Grid2>
          <Grid2 size={7}>
            <EqptTable
              selectedEqpt={selectedIds}
              datas={theEqpts}
              handleSelect={handleClick}
              bumonId={selectedBumon}
              searching={searching}
              isLoading={isLoading || confirming}
            />
          </Grid2>
        </Grid2>
      </Container>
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
