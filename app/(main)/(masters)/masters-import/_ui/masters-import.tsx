'use client';

import { Container, Snackbar, Stack } from '@mui/material';
import { useState } from 'react';
import { read, utils } from 'xlsx';

import { useUnsavedChangesWarning } from '@/app/(main)/_lib/hook';
import { User } from '@/app/(main)/_lib/types';
import { useDirty } from '@/app/(main)/_ui/dirty-context';
import { LoadingOverlay } from '@/app/(main)/_ui/loading';

import { ImportEqptRfidData, refreshRfidAfterImport } from '../_lib/funcs';
import { EqptImportRowType, EqptImportType, eqptSchema, parseNumber } from '../_lib/types';
import { Section } from './section';

/**
 * マスタインポート画面
 * @returns {JSX.Element} マスタインポート画面のコンポーネント
 */
/** ファイル未選択のときに出すファイル名 */
const NO_FILE_NAME = 'ファイルが選択されていません';
/** エラーの行番号をメッセージに並べる上限 */
const MAX_ERROR_ROWS_IN_MESSAGE = 20;

export const ImportMaster = ({ user }: { user: User }) => {
  /* useState ----------------------------------------------------- */
  /** インポートした機材RFIDマスタファイル名 */
  const [eqptFileName, setEqptFileName] = useState<string>(NO_FILE_NAME);
  /** インポートした顧客マスタファイル名 */
  const [, setCustomerFileName] = useState<string>('ファイルが選択されていません');
  /** 機材RFIDデータ */
  const [eqptData, setEqptData] = useState<EqptImportType[]>([]);
  /** 顧客データ */
  // const [customerData, setCustomerData] = useState<RFIDImportType[]>([]);
  /** スナックバーの表示するかしないか */
  const [snackBarOpen, setSnackBarOpen] = useState(false);
  /** スナックバーのメッセージ */
  const [snackBarMessage, setSnackBarMessage] = useState('ファイルが選択されていません');
  /** 連打制御 */
  const [push, setPush] = useState<boolean>(false);
  /** 登録中か。登録中は画面全体をローディングで覆う */
  const [isImporting, setIsImporting] = useState(false);
  /** 登録中はサイドバーからの遷移・ログアウトにも確認を挟む */
  const { setIsDirty } = useDirty();

  // 登録中にタブを閉じる・再読み込みすると途中までの登録になるので、ブラウザの警告を出す
  useUnsavedChangesWarning(isImporting);

  /* methods ----------------------------------------------------- */
  /** メッセージを出して、ボタンを押せる状態に戻す */
  const finishWithMessage = (message: string) => {
    setSnackBarMessage(message);
    setSnackBarOpen(true);
    setPush(false);
  };

  /** 読み込み済みの機材RFIDデータを捨てる（前に読んだファイルの内容が登録されないように） */
  const clearEqptData = () => {
    setEqptData([]);
    setEqptFileName(NO_FILE_NAME);
  };

  /** ファイルを選んでデータをオブジェクト化 */
  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>, type: 'eqpt' | 'customer' | '') => {
    setPush(true);
    const file = event.target.files?.[0];
    if (!file) {
      finishWithMessage('ファイルが選択されていません。');
      return;
    }
    // ファイル読み込み
    const reader = new FileReader();
    reader.onerror = () => {
      if (type === 'eqpt') clearEqptData();
      finishWithMessage('ファイルの読み込みに失敗しました。');
    };
    reader.onload = (e) => {
      try {
        const arrayBuffer = e.target?.result;
        if (!arrayBuffer || typeof arrayBuffer === 'string') {
          if (type === 'eqpt') clearEqptData();
          finishWithMessage('ファイルの読み込みに失敗しました。');
          return;
        }
        const workbook = read(arrayBuffer, { type: 'array' });
        const sheetName = 'Sheet1';
        const worksheet = workbook.Sheets[sheetName];
        if (!worksheet) {
          if (type === 'eqpt') clearEqptData();
          finishWithMessage(`指定されたシート(${sheetName})が見つかりませんでした`);
          return;
        }
        const jsonData: EqptImportRowType[] = utils.sheet_to_json(worksheet, { header: 1 });
        const dataRows = jsonData.slice(1);

        if (type === 'eqpt') {
          const parsedEqptData: EqptImportType[] = [];
          /** エラーのある行（Excel の行番号） */
          const errorRows: number[] = [];
          dataRows.forEach((row, index) => {
            // rfid_tag_idの部分が空ならそもそも取得しない（数値のセルは数値で来るので文字列にしてから見る）
            if (String(row[0] ?? '').trim() === '') {
              return;
            }
            // 置き換え
            const rowObject = {
              rfid_tag_id: String(row[0]),
              rfid_kizai_sts: parseNumber(row[1]),
              del_flg: parseNumber(row[2]),
              section_nam: String(row[3] ?? ''),
              kizai_nam: row[4] ? String(row[4]) : undefined,
              el_num: parseNumber(row[5]),
              shozoku_id: parseNumber(row[6]),
              bld_cod: String(row[7] ?? ''),
              tana_cod: String(row[8] ?? ''),
              eda_cod: String(row[9] ?? ''),
              kizai_grp_cod: String(row[10] ?? ''),
              dsp_ord_num: parseNumber(row[11]),
              mem: String(row[12] ?? ''),
              dai_bumon_nam: String(row[13] ?? ''),
              bumon_nam: String(row[14] ?? ''),
              shukei_bumon_nam: String(row[15] ?? ''),
              dsp_flg: parseNumber(row[16]),
              ctn_flg: Number(row[17] ?? 0),
              def_dat_qty: parseNumber(row[18]),
              reg_amt: parseNumber(row[19]),
            };
            const result = eqptSchema.safeParse(rowObject);
            if (result.success) {
              parsedEqptData.push(result.data);
            } else {
              // dataRows は見出し行を除いた0始まりなので、Excel の行番号は +2
              errorRows.push(index + 2);
            }
          });

          if (errorRows.length === 0) {
            setEqptData(parsedEqptData);
            setEqptFileName(file.name);
            finishWithMessage(`${file.name}を読み込みました。`);
          } else {
            // エラーのあるファイルは登録させない。前に読んだファイルの内容も捨てる
            clearEqptData();
            const shown = errorRows.slice(0, MAX_ERROR_ROWS_IN_MESSAGE).join(', ');
            const rest = errorRows.length - MAX_ERROR_ROWS_IN_MESSAGE;
            finishWithMessage(`${file.name}の ${shown}行目${rest > 0 ? ` ほか${rest}行` : ''} にエラーがあります`);
          }
        } else {
          // // type === 'customer'
          setCustomerFileName(file.name);
          setPush(false);
        }
      } catch (err) {
        // 壊れたファイルなどで読み取りが例外になったとき
        if (type === 'eqpt') clearEqptData();
        finishWithMessage('ファイルの読み込みに失敗しました。');
      }
    };
    reader.readAsArrayBuffer(file);
    event.target.value = '';
  };

  /* 機材インポートの登録ボタン押下時 */
  const handleImportEqpt = async () => {
    if (eqptData.length === 0) {
      // データがない時
      finishWithMessage('登録するデータがありません。');
      return;
    }
    setPush(true);
    setIsImporting(true);
    setIsDirty(true);
    /** 登録が済んだ件数。1000件ごとに確定するので、途中で失敗するとここまでは登録済み */
    let doneCount = 0;
    try {
      const CHUNK_SIZE = 1000;
      for (let i = 0; i < eqptData.length; i += CHUNK_SIZE) {
        // 今回処理する分だけ切り出す
        const chunk = eqptData.slice(i, i + CHUNK_SIZE);
        await ImportEqptRfidData(chunk);
        doneCount += chunk.length;
      }
      setSnackBarMessage(`${eqptFileName}を登録しました`);
      clearEqptData();
    } catch (error) {
      // 読み込んだデータは残す（同じ内容をもう一度登録しても、登録済みの分は二重に入らない）
      setSnackBarMessage(
        doneCount > 0
          ? `データの登録中にエラーが発生しました。${eqptData.length}件のうち先頭の${doneCount}件は登録済みです。もう一度「登録」を押すと残りを登録します。`
          : 'データの登録中にエラーが発生しました。'
      );
    }
    // 1件でも登録できていたら、RFIDの状態の集計を1回だけ更新する
    if (doneCount > 0) {
      try {
        await refreshRfidAfterImport();
      } catch (error) {
        // 更新の失敗は登録の結果に影響させない
      }
    }
    setIsImporting(false);
    setIsDirty(false);
    setSnackBarOpen(true);
    setPush(false);
  };

  return (
    <Container disableGutters sx={{ minWidth: '100%' }} maxWidth={'xl'}>
      <Stack direction={'column'} spacing={5} sx={{ minWidth: '100%' }}>
        <Section
          masterName={'機材RFID'}
          fileName={eqptFileName}
          handleFileUpload={handleFileUpload}
          handleImport={handleImportEqpt}
          fileInputId="eqpts-excel-file"
          push={push}
        />
      </Stack>
      {/* 登録中は画面全体をローディングで覆う（途中で別の画面へ移ると結果が表示されないため） */}
      {isImporting && <LoadingOverlay />}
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
