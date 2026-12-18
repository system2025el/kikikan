'use client';

import WarningIcon from '@mui/icons-material/Warning';
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContentText,
  DialogTitle,
  Divider,
  Grid2,
  Paper,
  Snackbar,
  TextField,
  Typography,
} from '@mui/material';
import { useState } from 'react';

import { BASHO_ID, FIX_STS, FixSts, JUCHU_KIZAI_HEAD_KBN } from '@/app/_lib/constants';
import { dispColors, sagyoKbnColors } from '@/app/(main)/_lib/colors';
import {
  getNyushukoFixErrorMessage,
  NyushukoFixAction,
  NyushukoFixErrorReason,
  NyushukoFixResult,
} from '@/app/(main)/_lib/nyushuko-fix-error';
import { permission } from '@/app/(main)/_lib/permission';
import { User } from '@/app/(main)/_lib/types';
import { AlertDialog } from '@/app/(main)/_ui/alert-dialog';
import { DateTime } from '@/app/(main)/_ui/date';
import { DetailInfoRow, DiffLegend, FixStsLabel } from '@/app/(main)/(nyushuko)/_ui/nyushuko-detail-parts';

import { delNyukoFix, updNyukoDetail } from '../_lib/funcs';
import { NyukoDetailTableValues, NyukoDetailValues } from '../_lib/types';
import { NyukoDetailTable } from './nyuko-detail-table';

export const NyukoDetail = (props: {
  user: User;
  nyukoDetailData: NyukoDetailValues;
  nyukoDetailTableData: NyukoDetailTableValues[];
  /** 合体している受注機材ヘッダーの到着状況（なし／一部／全部） */
  fixSts: FixSts;
}) => {
  const { nyukoDetailData, nyukoDetailTableData } = props;

  // user情報
  const user = props.user;

  const [fixSts, setFixSts] = useState<FixSts>(props.fixSts);
  // 処理中制御
  const [isProcessing, setIsProcessing] = useState(false);

  // 到着確認ダイアログ制御
  const [arrivalOpen, setArrivalOpen] = useState(false);
  // 到着解除確認ダイアログ制御
  const [releaseOpen, setReleaseOpen] = useState(false);
  // 到着メッセージ
  const [arrivalMessage, setArrivalMessage] = useState('');
  // スナックバー制御
  const [snackBarOpen, setSnackBarOpen] = useState(false);
  // スナックバーメッセージ
  const [snackBarMessage, setSnackBarMessage] = useState('');
  // 警告ダイアログ制御
  const [alertOpen, setAlertOpen] = useState(false);
  // 警告ダイアログタイトル
  const [alertTitle, setAlertTitle] = useState('');
  // 警告ダイアログ用メッセージ
  const [alertMessage, setAlertMessage] = useState('');

  /**
   * 到着処理
   * @returns
   */
  const executeArrival = async () => {
    if (!user || isProcessing) return;

    setIsProcessing(true);

    if (nyukoDetailTableData.length === 0) {
      setIsProcessing(false);
      return;
    }

    // 例外（セッション切れ・通信断など）は失敗として扱う。受けないと処理中の解除まで進まず画面が固まる
    const updateResult = await updNyukoDetail(nyukoDetailData, nyukoDetailTableData).catch(
      (): NyushukoFixResult => ({ ok: false, reason: 'other' })
    );

    if (updateResult.ok) {
      setArrivalOpen(false);
      setFixSts(FIX_STS.all);
      setSnackBarMessage('到着しました');
      setSnackBarOpen(true);
      setIsProcessing(false);
      window.close();
    } else {
      setArrivalOpen(false);
      showFailure('arrival', updateResult.reason, '到着に失敗しました');
      setIsProcessing(false);
    }
  };

  /**
   * 失敗の表示（理由があるときは警告ダイアログ、それ以外はスナックバー）
   * @param action 操作
   * @param reason 理由
   * @param defaultMessage 理由がないときの文言
   */
  const showFailure = (action: NyushukoFixAction, reason: NyushukoFixErrorReason, defaultMessage: string) => {
    const message = getNyushukoFixErrorMessage(action, reason);
    if (message) {
      setAlertTitle(message.title);
      setAlertMessage(message.message);
      setAlertOpen(true);
    } else {
      setSnackBarMessage(defaultMessage);
      setSnackBarOpen(true);
    }
  };

  /**
   * 到着解除処理
   * @returns
   */
  const executeRelease = async () => {
    if (!user || isProcessing) return;

    setIsProcessing(true);

    // 一覧が空でも解除する（返却を読取・補正0で到着すると予定数が0になり一覧に出なくなるが、
    // 解除できないと返却明細を二度と編集できなくなるため。対象のヘッダーは画面のヘッダー情報から取る）
    // 例外（セッション切れ・通信断など）は失敗として扱う。受けないと処理中の解除まで進まず画面が固まる
    const releaseResult = await delNyukoFix(nyukoDetailData, nyukoDetailTableData).catch(
      (): NyushukoFixResult => ({ ok: false, reason: 'other' })
    );

    if (releaseResult.ok) {
      setFixSts(FIX_STS.none);
      setReleaseOpen(false);
      setSnackBarMessage('到着解除しました');
      setSnackBarOpen(true);
      setIsProcessing(false);
      window.close();
    } else {
      setReleaseOpen(false);
      showFailure('arrivalRelease', releaseResult.reason, '到着解除に失敗しました');
      setIsProcessing(false);
    }
  };

  const handleArrivalOpen = () => {
    // 一部到着済みのときは、未到着の明細だけを到着にする
    const partialMessage = fixSts === FIX_STS.partial ? '到着済みの明細があります。未到着の明細を到着にします。\n' : '';
    if (
      nyukoDetailData.juchuKizaiHeadKbn !== JUCHU_KIZAI_HEAD_KBN.normal &&
      nyukoDetailTableData.filter((d) => d.resultQty === 0 && d.resultAdjQty === 0).length > 0
    ) {
      setArrivalMessage(
        `${partialMessage}読み取りも補正もない状態で到着すると\n入庫予定から削除されますがよろしいですか？`
      );
      setArrivalOpen(true);
    } else {
      setArrivalMessage(`${partialMessage}到着済みにしてよろしいですか？`);
      setArrivalOpen(true);
    }
  };

  return (
    <Box>
      <Box display={'flex'} justifyContent={'end'} mb={1}>
        <Button onClick={() => window.close()}>閉じる</Button>
      </Box>
      <Paper variant="outlined">
        <Box display={'flex'} justifyContent={'space-between'} alignItems="center" px={2}>
          {/* 到着・到着解除は「閉じる」と離すため、タイトルの右隣に置く（誤タップ対策） */}
          <Box display={'flex'} alignItems={'center'} gap={2}>
            <Typography fontSize={'large'} px={1} sx={{ backgroundColor: sagyoKbnColors.nyukoCount }}>
              入庫明細(カウント)
            </Typography>
            <Button
              onClick={handleArrivalOpen}
              disabled={
                fixSts === FIX_STS.all ||
                user?.permission.nyushuko === permission.nyushuko_ref ||
                nyukoDetailTableData.length === 0
              }
              sx={{ backgroundColor: 'yellow', color: 'black' }}
            >
              到着
            </Button>
            <Button
              color="error"
              onClick={() => setReleaseOpen(true)}
              disabled={fixSts === FIX_STS.none || user?.permission.nyushuko === permission.nyushuko_ref}
            >
              到着解除
            </Button>
          </Box>
          <Grid2 container alignItems={'center'} spacing={2}>
            {nyukoDetailData.juchuKizaiHeadKbn === JUCHU_KIZAI_HEAD_KBN.return && (
              <Typography color="red">※返却時は到着ボタンで親の入庫明細の数量に反映されます。</Typography>
            )}
            <FixStsLabel fixSts={fixSts} label="到着" />
          </Grid2>
        </Box>
        <Divider />
        <Grid2 container spacing={1} p={1}>
          <Grid2 container size={{ xs: 12, sm: 12, md: 6 }} direction={'column'} p={{ sx: 1, sm: 1, md: 1 }}>
            <DetailInfoRow label="受注番号">
              <TextField value={nyukoDetailData.juchuHeadId} sx={{ width: 100 }} disabled />
            </DetailInfoRow>
            <DetailInfoRow label="入庫日時">
              <DateTime value={nyukoDetailData.nyushukoDat ? new Date(nyukoDetailData.nyushukoDat) : null} disabled />
            </DetailInfoRow>
            <DetailInfoRow label="入庫場所">
              <TextField
                value={nyukoDetailData.nyushukoBashoId === BASHO_ID.kics ? 'KICS' : 'YARD'}
                disabled
                sx={{ width: 100 }}
              />
            </DetailInfoRow>
          </Grid2>
          <Grid2 container size={{ xs: 12, sm: 12, md: 6 }} direction={'column'} p={{ sx: 1, sm: 1, md: 1 }}>
            <DetailInfoRow label="公演名">
              <TextField value={nyukoDetailData.koenNam ?? ''} fullWidth disabled />
            </DetailInfoRow>
            <DetailInfoRow label="公演場所">
              <TextField value={nyukoDetailData.koenbashoNam ?? ''} fullWidth disabled />
            </DetailInfoRow>
            <DetailInfoRow label="顧客名">
              <TextField value={nyukoDetailData.kokyakuNam ?? ''} fullWidth disabled />
            </DetailInfoRow>
          </Grid2>
        </Grid2>
        <DetailInfoRow label="受注明細名" px={2} pb={2}>
          <TextField
            value={nyukoDetailData.headNamv ?? ''}
            fullWidth
            disabled
            sx={{
              '.MuiOutlinedInput-input.Mui-disabled': {
                WebkitTextFillColor:
                  nyukoDetailData.juchuKizaiHeadKbn === JUCHU_KIZAI_HEAD_KBN.return
                    ? dispColors.return
                    : nyukoDetailData.juchuKizaiHeadKbn === JUCHU_KIZAI_HEAD_KBN.keep
                      ? dispColors.keep
                      : 'inherit',
              },
            }}
          />
        </DetailInfoRow>
        <DetailInfoRow label="明細メモ" px={2} pb={1}>
          <TextField multiline rows={3} fullWidth disabled value={nyukoDetailData.memv ?? ''} />
        </DetailInfoRow>
        <Divider />
        <Box width={'100%'}>
          <Box display={'flex'} justifyContent={'space-between'} alignItems={'center'} width={'65vw'} p={1}>
            <Typography>全{nyukoDetailTableData ? nyukoDetailTableData.length : 0}件</Typography>
            <DiffLegend />
          </Box>
        </Box>
        {nyukoDetailTableData.length > 0 && <NyukoDetailTable datas={nyukoDetailTableData} />}
      </Paper>
      <Dialog open={arrivalOpen}>
        <DialogTitle alignContent={'center'} display={'flex'} alignItems={'center'}>
          <WarningIcon color="warning" />
          <Box>到着確認</Box>
        </DialogTitle>
        <DialogContentText m={2} p={2} sx={{ whiteSpace: 'pre-line' }}>
          {arrivalMessage}
        </DialogContentText>
        <DialogActions>
          <Button
            onClick={executeArrival}
            loading={isProcessing}
            sx={{
              backgroundColor:
                nyukoDetailData.juchuKizaiHeadKbn !== JUCHU_KIZAI_HEAD_KBN.normal &&
                nyukoDetailTableData.filter((d) => d.resultQty === 0 && d.resultAdjQty === 0).length > 0
                  ? 'red'
                  : 'yellow',
              color:
                nyukoDetailData.juchuKizaiHeadKbn !== JUCHU_KIZAI_HEAD_KBN.normal &&
                nyukoDetailTableData.filter((d) => d.resultQty === 0 && d.resultAdjQty === 0).length > 0
                  ? 'white'
                  : 'black',
            }}
          >
            到着
          </Button>
          <Button onClick={() => setArrivalOpen(false)} loading={isProcessing}>
            戻る
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog open={releaseOpen}>
        <DialogTitle alignContent={'center'} display={'flex'} alignItems={'center'}>
          <WarningIcon color="warning" />
          <Box>到着解除確認</Box>
        </DialogTitle>
        <DialogContentText m={2} p={2}>
          到着解除してよろしいですか？
        </DialogContentText>
        <DialogActions>
          <Button onClick={executeRelease} loading={isProcessing} color="error">
            到着解除
          </Button>
          <Button onClick={() => setReleaseOpen(false)} loading={isProcessing}>
            戻る
          </Button>
        </DialogActions>
      </Dialog>
      <AlertDialog open={alertOpen} title={alertTitle} message={alertMessage} onClick={() => setAlertOpen(false)} />
      <Snackbar
        open={snackBarOpen}
        autoHideDuration={6000}
        onClose={() => setSnackBarOpen(false)}
        message={snackBarMessage}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
        sx={{ marginTop: '65px' }}
      />
    </Box>
  );
};
