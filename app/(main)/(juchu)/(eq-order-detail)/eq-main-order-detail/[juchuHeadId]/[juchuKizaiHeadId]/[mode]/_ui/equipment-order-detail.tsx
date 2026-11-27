'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import AddIcon from '@mui/icons-material/Add';
import AltRouteIcon from '@mui/icons-material/AltRoute';
import ArrowBackIosNewIcon from '@mui/icons-material/ArrowBackIosNew';
import ArrowForwardIosIcon from '@mui/icons-material/ArrowForwardIos';
import ArrowLeftIcon from '@mui/icons-material/ArrowLeft';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import Delete from '@mui/icons-material/Delete';
import EventNoteIcon from '@mui/icons-material/EventNote';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import SaveAsIcon from '@mui/icons-material/SaveAs';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Button,
  ClickAwayListener,
  Container,
  Dialog,
  Divider,
  Fab,
  FormControl,
  Grid2,
  MenuItem,
  Paper,
  Popper,
  Select,
  Snackbar,
  TextField,
  Typography,
} from '@mui/material';
import { addDays, subDays } from 'date-fns';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import React from 'react';
import { Controller, SubmitErrorHandler, useForm } from 'react-hook-form';
import { TextFieldElement } from 'react-hook-form-mui';

import {
  BASHO_ID,
  DIC_ID,
  HONBANBI_SHUBETU_ID,
  JUCHU_KIZAI_HEAD_KBN,
  LOCK_SHUBETU,
  SAGYO_KBN_ID,
  SAGYO_SIJI_ID,
} from '@/app/_lib/constants';
import { toJapanTimeString, toJapanYMDString } from '@/app/(main)/_lib/date-conversion';
import { getNyukoDate, getRange, getShukoDate } from '@/app/(main)/_lib/date-funcs';
import { getDic } from '@/app/(main)/_lib/funcs';
import { useStableCallback, useSyncScroll, useUnsavedChangesWarning } from '@/app/(main)/_lib/hook';
import { lockCheck, lockRelease } from '@/app/(main)/_lib/lock';
import { useNyushukoFixChanged } from '@/app/(main)/_lib/nyushuko-fix-notify';
import { permission } from '@/app/(main)/_lib/permission';
import { openOrFocusTab } from '@/app/(main)/_lib/tab-focus';
import { LockValues, User } from '@/app/(main)/_lib/types';
import { AlertDialog } from '@/app/(main)/_ui/alert-dialog';
import { Calendar, CalendarView, DateTime, FormDateX } from '@/app/(main)/_ui/date';
import { IsDirtyAlertDialog, useDirty } from '@/app/(main)/_ui/dirty-context';
import { HonbanbiCalendar } from '@/app/(main)/_ui/honbanbi-calendar';
import { Loading, LoadingOverlay } from '@/app/(main)/_ui/loading';
import { STOCK_TABLE_DAYS } from '@/app/(main)/(juchu)/(eq-order-detail)/_lib/constants';
import {
  checkShukoStatus,
  getALLStockList,
  getJuchuContainerMeisai,
  getNyushukoFixFlags,
  getPlanChangedResultCount,
} from '@/app/(main)/(juchu)/(eq-order-detail)/_lib/funcs';
import { DetailOerValues } from '@/app/(main)/(juchu)/(eq-order-detail)/_lib/types';
import { HonbanbiColorValues } from '@/app/(main)/(juchu)/(eq-order-detail)/eq-keep-order-detail/[juchuHeadId]/[juchuKizaiHeadId]/[oyaJuchuKizaiHeadId]/[mode]/_lib/types';

import {
  DeleteAlertDialog,
  MoveAlertDialog,
  SeparationConfirmDialog,
  WORKING_DELETE_ITEMS_MAIN,
  WorkingConfirmDialog,
} from '../../../../../_ui/caveat-dialog';
import {
  getHonbanbi,
  getJizenResultExists,
  getJuchuKizaiDetailData,
  getJuchuKizaiLockReloadData,
  getShozokuChangedResultExists,
  getShukoResultKizaiCount,
  juchuMeisaiCopy,
  juchuMeisaiSeparation,
  saveJuchuKizai,
  saveNewJuchuKizaiHead,
} from '../_lib/funcs';
import {
  getJizenChangedRows,
  getJizenMaxDat,
  getJizenRange,
  getJizenStockDiff,
  getStockAnchorDate,
  SavedJizenMap,
  validateJizen,
  withJizen,
  withoutJizen,
} from '../_lib/jizen';
import { toEqStockList } from '../_lib/stock-list';
import {
  IdoJuchuKizaiMeisaiValues,
  JuchuContainerMeisaiValues,
  JuchuKizaiHeadSchema,
  JuchuKizaiHeadValues,
  JuchuKizaiHonbanbiValues,
  JuchuKizaiMeisaiValues,
  SelectedEqptsValues,
  StockTableValues,
} from '../_lib/types';
import { CopyDialog } from './copy-dialog';
import { ContainerTable, EqTable, IdoEqTable, StockTable } from './equipment-order-detail-table';
import { EqptSelectionDialog } from './equipment-selection-dailog';
import { JizenDialog } from './jizen-dialog';
import { SeparationDialog } from './separation-dialog';
import { SortDialog } from './sort-dialog';

/**
 * 入出庫日時の4項目
 * 出庫日時と入庫日時の前後関係を所属の組と全体の両方で検証しており、1つ変えると
 * 他の3つのエラー状態も変わり得るため、再検証は常にこの4項目をまとめて行う
 */
const NYUSHUKO_DATE_FIELDS = ['kicsShukoDat', 'kicsNyukoDat', 'yardShukoDat', 'yardNyukoDat'] as const;

/**
 * 機材明細の単価×受注数の合計を算出する（削除された明細は除く）
 * @param meisaiList 受注機材明細リスト
 */
const calcPriceBase = (meisaiList: JuchuKizaiMeisaiValues[]) =>
  meisaiList.filter((d) => !d.delFlag).reduce((sum, row) => sum + row.kizaiTankaAmt * row.planKizaiQty, 0);

/**
 * 機材明細から割引金額（確定）を算出する
 * @param meisaiList 受注機材明細リスト
 * @param juchuHonbanbiQty 本番日数
 * @param nebikiRat 割引率
 */
const calcNebikiAmt = (
  meisaiList: JuchuKizaiMeisaiValues[],
  juchuHonbanbiQty: number | null | undefined,
  nebikiRat: number | null | undefined
) => calcPriceBase(meisaiList) * (juchuHonbanbiQty ?? 0) * ((nebikiRat ?? 0) / 100);

const EquipmentOrderDetail = (props: {
  user: User;
  juchuHeadData: DetailOerValues;
  juchuKizaiHeadData: JuchuKizaiHeadValues;
  juchuHonbanbiData: JuchuKizaiHonbanbiValues[] | undefined;
  edit: boolean;
  shukoFixFlag: boolean;
  nyukoFixFlag: boolean;
  honbanbiColor: HonbanbiColorValues[];
}) => {
  const router = useRouter();
  /** ダイアログ上部に戻るためのref */
  // user情報
  const user = props.user;
  // 受注機材ヘッダー保存フラグ
  const saveKizaiHead = props.juchuKizaiHeadData.juchuKizaiHeadId !== 0 ? true : false;

  // 受注機材ヘッダー以外の編集フラグ
  const [otherDirty, setOtherDirty] = useState(false);

  // 全体ローディング
  const [isLoading, setIsLoading] = useState(true);
  // 機材明細ローディング
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  // 処理中
  const [isProcessing, setIsProcessing] = useState(false);
  // エラーハンドリング
  const [isError, setIsError] = useState<Error | null>(null);
  // 編集モード(true:編集、false:閲覧)
  const [edit, setEdit] = useState(props.edit);
  // 遷移先path
  const [path, setPath] = useState<string | null>(null);

  // ロックデータ
  const [lockData, setLockData] = useState<LockValues | null>(null);
  // 出発フラグ
  const [shukoFixFlag, setShukoFixFlag] = useState(props.shukoFixFlag);
  // 到着フラグ
  const [nyukoFixFlag, setNyukoFixFlag] = useState(props.nyukoFixFlag);
  // 受注ヘッダーデータ
  const [juchuHeadData, setJuchuHeadData] = useState(props.juchuHeadData);
  // 受注機材明細元データ
  const [originJuchuKizaiMeisaiList, setOriginJuchuKizaiMeisaiList] = useState<JuchuKizaiMeisaiValues[]>(
    /*props.juchuKizaiMeisaiData ??*/ []
  );
  // 受注機材明細リスト
  const [juchuKizaiMeisaiList, setJuchuKizaiMeisaiList] = useState<JuchuKizaiMeisaiValues[]>(
    /*props.juchuKizaiMeisaiData ??*/ []
  );
  // 移動受注機材明細元データ
  const [originIdoJuchuKizaiMeisaiList, setOriginIdoJuchuKizaiMeisaiList] = useState<IdoJuchuKizaiMeisaiValues[]>(
    /*props.idoJuchuKizaiMeisaiData ??*/ []
  );
  // 移動受注機材明細リスト
  const [idoJuchuKizaiMeisaiList, setIdoJuchuKizaiMeisaiList] = useState<IdoJuchuKizaiMeisaiValues[]>(
    /*props.idoJuchuKizaiMeisaiData ??*/ []
  );
  // 受注コンテナ明細元データ
  const [originJuchuContainerMeisaiList, setOriginJuchuContainerMeisaiList] = useState<JuchuContainerMeisaiValues[]>(
    /*props.juchuContainerMeisaiData ??*/ []
  );
  // 受注コンテナ明細リスト
  const [juchuContainerMeisaiList, setJuchuContainerMeisaiList] = useState<JuchuContainerMeisaiValues[]>(
    /*props.juchuContainerMeisaiData ??*/ []
  );
  // 機材在庫元データ
  const [originEqStockList, setOriginEqStockList] = useState<StockTableValues[][]>(/*props.eqStockData ??*/ []);
  // 機材在庫リスト
  const [eqStockList, setEqStockList] = useState<StockTableValues[][]>(/*props.eqStockData ??*/ []);
  // 受注本番日リスト（この画面では閲覧のみ。編集は伝票画面）
  const [juchuHonbanbiList, setJuchuHonbanbiList] = useState<JuchuKizaiHonbanbiValues[]>(props.juchuHonbanbiData ?? []);

  // 出庫日
  const [shukoDate, setShukoDate] = useState<Date | null>(/*props.shukoDate*/ null);
  // 入庫日
  const [nyukoDate, setNyukoDate] = useState<Date | null>(/*props.nyukoDate*/ null);
  // 出庫日から入庫日
  const [dateRange, setDateRange] = useState<string[]>(/*props.dateRange*/ []);
  // カレンダー選択日
  const [selectDate, setSelectDate] = useState<Date>(/*props.shukoDate ? props.shukoDate :*/ new Date());
  // 移動日
  const [idoDat, setIdoDat] = useState<Date | null>(null);

  // 警告ダイアログ制御
  const [alertOpen, setAlertOpen] = useState(false);
  // 警告ダイアログタイトル
  const [alertTitle, setAlertTitle] = useState('');
  // 警告ダイアログ用メッセージ
  const [alertMessage, setAlertMessage] = useState('');
  // 編集内容が未保存ダイアログ制御
  const [dirtyOpen, setDirtyOpen] = useState(false);
  // 移動日更新ダイアログ制御
  const [moveOpen, setMoveOpen] = useState(false);
  // 機材追加ダイアログ制御
  const [EqSelectionDialogOpen, setEqSelectionDialogOpen] = useState(false);
  // コピーダイアログ制御
  const [copyDialogOpen, setCopyDialogOpen] = useState(false);
  // 分離ダイアログ制御
  const [separationDialogOpen, setSeparationDialogOpen] = useState(false);
  // 並び替えダイアログ制御
  const [sortDialogOpen, setSortDialogOpen] = useState(false);
  // 事前準備ダイアログ制御
  const [jizenDialogOpen, setJizenDialogOpen] = useState(false);
  // 明細テーブルの事前日時・事前数の列の表示（初期は非表示）
  const [showJizen, setShowJizen] = useState(false);
  // 削除ダイアログ制御
  const [deleteOpen, setDeleteOpen] = useState(false);
  // 削除対象のうちピッキング済みの機材件数
  const [deleteShukoResultCount, setDeleteShukoResultCount] = useState(0);
  // 出庫作業中警告ダイアログ制御
  // isWorking: 日時・場所の変更で実績が消える、planChangedCount: 実績のある機材の数量を変えた件数
  const [workingConfirmState, setWorkingConfirmState] = useState<{
    isOpen: boolean;
    isWorking: boolean;
    planChangedCount: number;
    resolve: (value: boolean) => void;
  } | null>(null);
  // 分離前の確認ダイアログ制御（分離する機材のうち実績・補正数がある件数。一部分離・全数分離）
  const [separationConfirmState, setSeparationConfirmState] = useState<{
    isOpen: boolean;
    partialCount: number;
    allCount: number;
    resolve: (value: boolean) => void;
  } | null>(null);

  // スナックバー制御
  const [snackBarOpen, setSnackBarOpen] = useState(false);
  // スナックバーメッセージ
  const [snackBarMessage, setSnackBarMessage] = useState('');

  // 受注ヘッダーアコーディオン制御
  const [juchuHeadExpanded, setJuchuHeadExpanded] = useState(false);
  // 受注機材ヘッダーアコーディオン制御
  const [juchuKizaiHeadExpanded, setJuchuKizaiHeadExpanded] = useState(!saveKizaiHead);
  // 移動機材アコーディオン制御
  const [idoEqTableExpanded, setIdoEqTableExpanded] = useState(false);
  // 本番日アコーディオン制御
  const [honbanbiExpanded, setHonbanbiExpanded] = useState(true);
  // ポッパー制御
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const open = Boolean(anchorEl);

  // 編集中かどうか
  const [isNebikiRatEditing, setIsNebikiRatEditing] = useState(false);
  // 編集中かどうか
  const [isNebikiAmtEditing, setIsNebikiAmtEditing] = useState(false);

  // 受注機材明細元合計数
  const originPlanQty = useMemo(() => {
    return originJuchuKizaiMeisaiList.reduce((acc, current) => {
      const key = current.kizaiId;
      const total = acc.get(key);
      if (total) {
        const currentTotal = total + current.planQty;
        acc.set(key, currentTotal);
      } else {
        acc.set(key, current.planQty);
      }
      return acc;
    }, new Map<number, number>());
  }, [originJuchuKizaiMeisaiList]);

  // 本番日種別Map
  const shubetuColorMap = useMemo(() => {
    const map = new Map<number, string>();
    props.honbanbiColor.forEach((d) => {
      map.set(d.colorId, d.colorNam);
    });
    return map;
  }, [props.honbanbiColor]);

  // 在庫テーブル背景色
  const juchuColorMap = useMemo(() => {
    const map = new Map<string, string>();

    const sorted = [...juchuHonbanbiList].sort((a, b) => a.juchuHonbanbiShubetuId - b.juchuHonbanbiShubetuId);

    sorted.forEach((item) => {
      const dateKey = toJapanYMDString(item.juchuHonbanbiDat);

      const color = shubetuColorMap.get(item.juchuHonbanbiShubetuId) || 'white';

      if (color !== 'white') {
        map.set(dateKey, color);
      }
    });

    return map;
  }, [juchuHonbanbiList, shubetuColorMap]);

  // context
  const { setIsDirty /*setLock*/ } = useDirty();

  // ref
  const eqStockListRef = useRef(eqStockList);
  // 在庫テーブルを取得した基準日（テーブルの左端はこの前日）。カレンダー選択日と異なり、実際に表示中の日付軸を表す
  const tableAnchorDateRef = useRef<Date | null>(null);
  const leftRef = useRef<HTMLDivElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);
  // 割引率・本番日数・機材数量を一度でも編集したか。
  // trueの間は割引金額（確定）を自動計算値に追従させ、保存済みデータを読み直す（reset）際にfalseへ戻す
  const nebikiSyncedRef = useRef(false);

  /* useForm ------------------------- */
  const {
    watch,
    control,
    handleSubmit,
    reset,
    getValues,
    setValue,
    setError,
    trigger,
    clearErrors,
    formState: { isDirty, dirtyFields, defaultValues },
  } = useForm({
    mode: 'onChange',
    reValidateMode: 'onChange',
    defaultValues: {
      juchuHeadId: props.juchuKizaiHeadData.juchuHeadId,
      juchuKizaiHeadId: props.juchuKizaiHeadData.juchuKizaiHeadId,
      juchuKizaiHeadKbn: props.juchuKizaiHeadData.juchuKizaiHeadKbn,
      juchuHonbanbiQty: props.juchuKizaiHeadData.juchuHonbanbiQty,
      nebikiAmt: props.juchuKizaiHeadData.nebikiAmt,
      nebikiRat: props.juchuKizaiHeadData.nebikiRat ?? props.juchuHeadData.nebikiRat,
      mem: props.juchuKizaiHeadData.mem,
      headNam: props.juchuKizaiHeadData.headNam,
      kicsShukoDat: props.juchuKizaiHeadData.kicsShukoDat ? new Date(props.juchuKizaiHeadData.kicsShukoDat) : null,
      kicsNyukoDat: props.juchuKizaiHeadData.kicsNyukoDat ? new Date(props.juchuKizaiHeadData.kicsNyukoDat) : null,
      yardShukoDat: props.juchuKizaiHeadData.yardShukoDat ? new Date(props.juchuKizaiHeadData.yardShukoDat) : null,
      yardNyukoDat: props.juchuKizaiHeadData.yardNyukoDat ? new Date(props.juchuKizaiHeadData.yardNyukoDat) : null,
    },
    resolver: zodResolver(JuchuKizaiHeadSchema),
  });
  /** 本番日数の監視 */
  const juchuHonbanbiQty = watch('juchuHonbanbiQty');
  /** 割引率の監視 */
  const nebikiRat = watch('nebikiRat');
  /** 割引金額の監視 */
  const nebikiAmt = watch('nebikiAmt');
  // 入力中の出庫日時（事前日時の入力範囲に使う。保存前に出庫日時を変えても範囲と赤枠が追従するように）
  const inputKicsShukoDat = watch('kicsShukoDat');
  const inputYardShukoDat = watch('yardShukoDat');
  // KICS出庫日時（出庫明細ボタンの表示制御用。編集中のリアルタイム変化を反映したくないため、
  // watchではなく初期表示時・保存時のみ更新するstateにしている）
  const [kicsShukoDat, setKicsShukoDat] = useState(
    props.juchuKizaiHeadData.kicsShukoDat ? new Date(props.juchuKizaiHeadData.kicsShukoDat) : null
  );
  // YARD出庫日時（出庫明細ボタンの表示制御用。kicsShukoDatと同様の理由でstate管理）
  const [yardShukoDat, setYardShukoDat] = useState(
    props.juchuKizaiHeadData.yardShukoDat ? new Date(props.juchuKizaiHeadData.yardShukoDat) : null
  );

  // 出庫明細の閲覧権限
  const canRefNyushuko = !!(user && user.permission.nyushuko & permission.nyushuko_ref);

  // 事前準備の期間（準備日〜出庫日の前日）と準備数。保存済みの明細・出庫日時で計算し、保存したときだけ変わる
  // （通常の出庫の使用期間 dateRange と同じく、期間の色と在庫を減らす日は保存時に反映する）
  const savedJizenMap = useMemo(() => {
    const map: SavedJizenMap = new Map();
    for (const row of originJuchuKizaiMeisaiList) {
      const range = getJizenRange(row, kicsShukoDat, yardShukoDat);
      if (range.length > 0) map.set(`${row.juchuKizaiMeisaiId}_${row.kizaiId}`, { range, qty: row.jizenQty ?? 0 });
    }
    return map;
  }, [originJuchuKizaiMeisaiList, kicsShukoDat, yardShukoDat]);

  // 在庫テーブルの行（削除されていない明細）と同じ並びにした事前準備の期間。未保存の行は期間なし
  const jizenRanges = useMemo(
    () =>
      savedJizenMap.size === 0
        ? []
        : juchuKizaiMeisaiList
            .filter((d) => !d.delFlag)
            .map((row) => savedJizenMap.get(`${row.juchuKizaiMeisaiId}_${row.kizaiId}`)?.range ?? []),
    [juchuKizaiMeisaiList, savedJizenMap]
  );

  // 金額算出の元になる単価×受注数の合計（現在値・保存済み）。削除された明細は除く。
  // メモ等の金額に無関係な項目は含まれないため、それらを編集してもこの値は変化しない
  const priceBase = useMemo(() => calcPriceBase(juchuKizaiMeisaiList), [juchuKizaiMeisaiList]);
  const originPriceBase = useMemo(() => calcPriceBase(originJuchuKizaiMeisaiList), [originJuchuKizaiMeisaiList]);

  // 合計金額
  const priceTotal = priceBase * (juchuHonbanbiQty ?? 0);

  // 割引率（金額）
  const waribikiRatAmt = priceTotal * ((nebikiRat ?? 0) / 100);

  // 割引後金額（割引金額）
  const nebikiAftAmt = priceTotal - (nebikiAmt ?? 0);

  // ブラウザバック、F5、×ボタンでページを離れた際のhook
  useUnsavedChangesWarning(isDirty || otherDirty ? true : false);

  // 別タブの出庫明細画面で出発・出発解除が行われた際に、出発・到着フラグだけを取り直す。
  // これらの処理はt_nyushuko_fixの追加・削除しか行わないため、明細やフォームの再読込は不要で、
  // 編集中の内容にも影響しない。
  useNyushukoFixChanged(async ({ juchuHeadId, juchuKizaiHeadIds }) => {
    const currentJuchuKizaiHeadId = getValues('juchuKizaiHeadId');
    if (juchuHeadId !== getValues('juchuHeadId') || !juchuKizaiHeadIds.includes(currentJuchuKizaiHeadId)) return;

    try {
      const { shukoFixFlag, nyukoFixFlag } = await getNyushukoFixFlags(juchuHeadId, currentJuchuKizaiHeadId);
      setShukoFixFlag(shukoFixFlag);
      setNyukoFixFlag(nyukoFixFlag);
    } catch (e) {
      setSnackBarMessage('出発状況の再取得に失敗しました');
      setSnackBarOpen(true);
    }
  });

  // ロック制御
  const lock = async () => {
    if (!user) return;

    try {
      const lockData = await lockCheck(LOCK_SHUBETU.juchuHead, getValues('juchuHeadId'), user.name, user.email);
      setLockData(lockData);

      if (!lockData) return true;

      setEdit(false);

      setAlertOpen(false);
      setDirtyOpen(false);
      setMoveOpen(false);
      setEqSelectionDialogOpen(false);
      setSeparationDialogOpen(false);
      setSortDialogOpen(false);
      setDeleteOpen(false);

      setAlertTitle('編集中');
      setAlertMessage(`${lockData.addUser}が編集中です`);
      setAlertOpen(true);

      if (getValues('juchuKizaiHeadId') !== 0) setIsDetailLoading(true);
      // 受注ヘッダーデータ、出発フラグ、受注機材ヘッダーデータ、受注本番日データ、明細一式（1回の Server Action で取る）
      const { juchuHeadData, shukoFixFlag, nyukoFixFlag, kizai } = await getJuchuKizaiLockReloadData(
        getValues('juchuHeadId'),
        getValues('juchuKizaiHeadId')
      );
      if (!juchuHeadData) {
        setIsDetailLoading(false);
        return false;
      }
      setJuchuHeadData(juchuHeadData);
      setShukoFixFlag(shukoFixFlag);
      setNyukoFixFlag(nyukoFixFlag);

      if (getValues('juchuKizaiHeadId') === 0) {
        const newJuchuKizaiHeadData: JuchuKizaiHeadValues = {
          juchuHeadId: juchuHeadData.juchuHeadId,
          juchuKizaiHeadId: 0,
          juchuKizaiHeadKbn: JUCHU_KIZAI_HEAD_KBN.normal,
          juchuHonbanbiQty: null,
          nebikiAmt: null,
          nebikiRat: null,
          mem: null,
          headNam: juchuHeadData.koenNam,
          kicsShukoDat: null,
          kicsNyukoDat: null,
          yardShukoDat: juchuHeadData.juchuRange ? juchuHeadData.juchuRange[0] : null,
          yardNyukoDat: juchuHeadData.juchuRange ? juchuHeadData.juchuRange[1] : null,
        };
        // 割引金額（確定）の自動追従を解除
        nebikiSyncedRef.current = false;
        reset(newJuchuKizaiHeadData);
      } else {
        if (!kizai) {
          setIsDetailLoading(false);
          return false;
        }
        const {
          juchuKizaiHeadData,
          juchuHonbanbiData,
          juchuKizaiMeisaiData,
          idoJuchuKizaiMeisaiData,
          juchuContainerMeisaiData,
          stockList: updatedEqStockData,
          stockAnchorDate,
        } = kizai;

        // 出庫日
        const shukoDate = getShukoDate(
          juchuKizaiHeadData.kicsShukoDat && new Date(juchuKizaiHeadData.kicsShukoDat),
          juchuKizaiHeadData.yardShukoDat && new Date(juchuKizaiHeadData.yardShukoDat)
        );
        // 入庫日
        const nyukoDate = getNyukoDate(
          juchuKizaiHeadData.kicsNyukoDat && new Date(juchuKizaiHeadData.kicsNyukoDat),
          juchuKizaiHeadData.yardNyukoDat && new Date(juchuKizaiHeadData.yardNyukoDat)
        );

        // 出庫日から入庫日
        const dateRange = getRange(shukoDate, nyukoDate);

        // 在庫を取得したときは、在庫テーブルの基準日も合わせる（fetchDetailData と同じ）
        if (updatedEqStockData.length > 0) {
          tableAnchorDateRef.current = stockAnchorDate;
        }

        // 割引金額（確定）の自動追従を解除
        nebikiSyncedRef.current = false;
        reset(juchuKizaiHeadData);
        setOriginJuchuKizaiMeisaiList(juchuKizaiMeisaiData ?? []);
        setJuchuKizaiMeisaiList(juchuKizaiMeisaiData ?? []);
        setOriginIdoJuchuKizaiMeisaiList(idoJuchuKizaiMeisaiData);
        setIdoJuchuKizaiMeisaiList(idoJuchuKizaiMeisaiData);
        setOriginJuchuContainerMeisaiList(juchuContainerMeisaiData);
        setJuchuContainerMeisaiList(juchuContainerMeisaiData);
        setShukoDate(shukoDate);
        setNyukoDate(nyukoDate);
        setSelectDate(shukoDate ?? new Date());
        setDateRange(dateRange);
        setOriginEqStockList(updatedEqStockData);
        setEqStockList(updatedEqStockData);
        setJuchuHonbanbiList(juchuHonbanbiData ?? []);
        setIsDetailLoading(false);
      }
      return false;
    } catch (e) {
      // 読み直しに失敗したときに明細の読み込み表示が残らないようにする
      setIsDetailLoading(false);
      throw e;
    }
  };

  /**
   * 編集モード変更
   */
  const handleEdit = async () => {
    if (!user) return;
    // 編集→閲覧
    if (edit) {
      const filterJuchuKizaiMeisaiList = juchuKizaiMeisaiList.filter((data) => !data.delFlag);
      if (
        isDirty ||
        JSON.stringify(originJuchuContainerMeisaiList) !== JSON.stringify(juchuContainerMeisaiList) ||
        JSON.stringify(originJuchuKizaiMeisaiList) !== JSON.stringify(filterJuchuKizaiMeisaiList)
      ) {
        setDirtyOpen(true);
        return;
      }

      try {
        await lockRelease(LOCK_SHUBETU.juchuHead, juchuHeadData.juchuHeadId, user.name, user.email);
      } catch (e) {
        setSnackBarMessage('ロック解除に失敗しました');
        setSnackBarOpen(true);
      }
      setEdit(false);
      // 閲覧→編集
    } else {
      try {
        const lockResult = await lock();

        if (lockResult) {
          setEdit(true);
        }
      } catch (e) {
        setSnackBarMessage('サーバー接続エラー');
        setSnackBarOpen(true);
      }
    }
  };

  /**
   * 出庫明細（最終確認）を別タブで開く
   * @param nyushukoBashoId 出庫場所id
   * @param shukoDat 出庫日時
   */
  const openShukoDetail = (nyushukoBashoId: number, shukoDat: Date) => {
    // 未保存の出庫日時にはDBに該当する出庫伝票が無く画面を開けないため、コピーと同様に保存を促す
    if (otherDirty || isDirty) {
      setAlertTitle('保存されていません');
      setAlertMessage('1度保存をしてください');
      setAlertOpen(true);
      return;
    }

    openOrFocusTab(
      `/shuko-list/shuko-detail/${juchuHeadData.juchuHeadId}/${JUCHU_KIZAI_HEAD_KBN.normal}/${nyushukoBashoId}/${shukoDat.toISOString()}/${SAGYO_KBN_ID.shukoConfirmation}`
    );
  };

  /**
   * 戻るボタン押下
   */
  const back = () => {
    const mode = edit ? 'edit' : 'view';
    const path = `/order/${juchuHeadData.juchuHeadId}/${mode}`;
    if (!isDirty && !otherDirty) {
      setIsLoading(true);
      router.push(path);
    } else {
      setPath(path);
      setDirtyOpen(true);
    }
  };

  /**
   * 出庫作業中警告ダイアログ開
   * @param isWorking 日時・場所の変更で実績が消えるか
   * @param planChangedCount 実績のある機材の数量を変えた件数
   * @returns
   */
  const handleWorkingConfirmOpen = (isWorking: boolean, planChangedCount: number) => {
    return new Promise<boolean>((resolve) => {
      setWorkingConfirmState({ isOpen: true, isWorking, planChangedCount, resolve });
    });
  };

  /**
   * 分離前の確認ダイアログ開
   * @param partialCount 一部を分離する機材のうち実績・補正数がある件数
   * @param allCount 全数を分離する機材のうち実績・補正数がある件数
   * @returns
   */
  const handleSeparationConfirmOpen = (partialCount: number, allCount: number) => {
    return new Promise<boolean>((resolve) => {
      setSeparationConfirmState({ isOpen: true, partialCount, allCount, resolve });
    });
  };

  /**
   * 分離前の確認ダイアログ閉
   * @param isConfirmed
   */
  const handleSeparationConfirmClose = (isConfirmed: boolean) => {
    separationConfirmState?.resolve(isConfirmed);
    // null にせず isOpen だけ落とす（閉じるアニメーションの間に件数が0の文言が見えないように）
    setSeparationConfirmState((prev) => (prev ? { ...prev, isOpen: false } : null));
  };

  /**
   * 出庫作業中警告ダイアログ閉
   * @param isConfirmed
   */
  const handleWorkingConfirmClose = (isConfirmed: boolean) => {
    if (workingConfirmState) {
      // awaitの待機を解除し、結果を返す
      workingConfirmState.resolve(isConfirmed);
    }
    // null にせず isOpen だけ落とす（閉じるアニメーションの間も同じ文言のまま消えるように。
    // null にすると isWorking・件数が既定値に戻り、別の文言が一瞬見える）
    setWorkingConfirmState((prev) => (prev ? { ...prev, isOpen: false } : null));
  };

  /**
   * バリデーションエラーで保存が中断された時
   * このフォームの入力項目（入出庫日時・受注明細名・割引率・割引金額・メモ）は
   * すべて受注機材ヘッダーのアコーディオン内にあり、保存済みヘッダーでは既定で閉じている。
   * 閉じたまま保存を押すとエラーの赤枠が見えず無反応に見えるため、開いて見せる
   * @param formErrors 入力エラー
   */
  const onInvalid: SubmitErrorHandler<JuchuKizaiHeadValues> = (formErrors) => {
    if (Object.keys(formErrors).length > 0) {
      setJuchuKizaiHeadExpanded(true);
    }
  };

  /**
   * 保存ボタン押下時
   * @param data 受注機材ヘッダーデータ
   * @returns
   */
  const onSubmit = async (data: JuchuKizaiHeadValues) => {
    if (!user || isProcessing) return;
    // 移動確認は機材明細・移動明細を書き換えるため、未処理のまま保存すると
    // 「保存後にダイアログが出て、その結果だけ未保存で残る」という取りこぼしになる。
    // 通常はモーダルがクリックを遮るため到達しないが、念のため保存させない
    if (moveOpen) return;
    setIsProcessing(true);
    setIsLoading(true);

    try {
      const lockResult = await lock();
      if (!lockResult) {
        setIsProcessing(false);
        setIsLoading(false);
        return;
      }
    } catch (e) {
      setIsProcessing(false);
      setIsLoading(false);
      setSnackBarMessage('サーバー接続エラー');
      setSnackBarOpen(true);
      return;
    }

    // ユーザー名
    const userNam = user.name;

    // 出庫日
    const updateShukoDate = getShukoDate(
      data.kicsShukoDat && new Date(data.kicsShukoDat),
      data.yardShukoDat && new Date(data.yardShukoDat)
    );
    // 入庫日
    const updateNyukoDate = getNyukoDate(
      data.kicsNyukoDat && new Date(data.kicsNyukoDat),
      data.yardNyukoDat && new Date(data.yardNyukoDat)
    );
    // 出庫日から入庫日
    const updateDateRange = getRange(updateShukoDate, updateNyukoDate);

    if (!updateShukoDate || !updateNyukoDate) {
      setIsLoading(false);
      setIsProcessing(false);
      return;
    }

    // 新規
    if (data.juchuKizaiHeadId === 0) {
      // 新規受注機材ヘッダー追加
      try {
        const newJuchuKizaiHeadId = await saveNewJuchuKizaiHead(
          data,
          updateShukoDate,
          updateNyukoDate,
          updateDateRange,
          userNam
        );
        router.replace(`/eq-main-order-detail/${data.juchuHeadId}/${newJuchuKizaiHeadId}/edit`);
      } catch (e) {
        setIsLoading(false);
        setSnackBarMessage('保存に失敗しました');
        setSnackBarOpen(true);
      }

      // 更新
    } else {
      // コンテナは出庫明細で管理する（出庫場所をなくすと、その場所のコンテナは保存時に削除される）ため、ここでは見ない
      const kicsMeisai = juchuKizaiMeisaiList.filter((d) => d.shozokuId === BASHO_ID.kics && !d.delFlag);
      const yardMeisai = juchuKizaiMeisaiList.filter((d) => d.shozokuId === BASHO_ID.yard && !d.delFlag);

      if ((kicsMeisai.length > 0 && !data.kicsShukoDat) || (yardMeisai.length > 0 && !data.yardShukoDat)) {
        if (kicsMeisai.length > 0 && !data.kicsShukoDat) {
          setError('kicsShukoDat', {
            type: 'manual',
            message: '',
          });
        }
        if (yardMeisai.length > 0 && !data.yardShukoDat) {
          setError('yardShukoDat', {
            type: 'manual',
            message: '',
          });
        }
        // どの所属の出庫日時が問題かは上の赤枠でしか伝わらないため、閉じていたら開いて見せる
        setJuchuKizaiHeadExpanded(true);
        setAlertTitle('入出庫日時が入力されていません');
        setAlertMessage('入出庫日時を入力してください');
        setAlertOpen(true);
        setIsLoading(false);
        setIsProcessing(false);
        return;
      }

      // 事前準備のチェック（出庫日時は入力中の値と比べる）
      const jizenErrors = validateJizen(
        juchuKizaiMeisaiList,
        data.kicsShukoDat ? new Date(data.kicsShukoDat) : null,
        data.yardShukoDat ? new Date(data.yardShukoDat) : null
      );
      if (jizenErrors.length > 0) {
        // 直す場所（赤枠の欄）が見えるよう事前の列を開く
        setShowJizen(true);
        setAlertTitle('事前準備の入力に誤りがあります');
        setAlertMessage(jizenErrors.join('\n'));
        setAlertOpen(true);
        setIsLoading(false);
        setIsProcessing(false);
        return;
      }

      // 更新判定
      const checkJuchuKizaiHead = isDirty;
      const checkKicsShukoDat = dirtyFields.kicsShukoDat ? true : false;
      const checkKicsNyukoDat = dirtyFields.kicsNyukoDat ? true : false;
      const checkYardShukoDat = dirtyFields.yardShukoDat ? true : false;
      const checkYardNyukoDat = dirtyFields.yardNyukoDat ? true : false;
      // 明細の変更は事前準備の項目を除いて比べる（事前準備だけの変更で明細・本番の伝票の処理まで走らせないため）
      const checkJuchuKizaiMeisai =
        JSON.stringify(withoutJizen(originJuchuKizaiMeisaiList)) !==
        JSON.stringify(withoutJizen(juchuKizaiMeisaiList.filter((data) => !data.delFlag)));
      // 事前準備が変わった明細（保存済みの明細のみ。追加・削除した明細は明細の変更として扱う）
      const jizenChangedRows = getJizenChangedRows(originJuchuKizaiMeisaiList, juchuKizaiMeisaiList);
      const checkJuchuKizaiJizen = jizenChangedRows.length > 0;
      const checkIdoJuchuKizaiMeisai =
        JSON.stringify(originIdoJuchuKizaiMeisaiList) !==
        JSON.stringify(idoJuchuKizaiMeisaiList.filter((data) => !data.delFlag));

      // 出庫場所が変わった明細（保存済みの明細のみ）。移動日の入力・解除では出庫日時が変わらずに場所だけ変わるため、
      // 変更前の場所に実績があれば出庫日時の変更と同じく作業中の確認を出す
      const originMeisaiMap = new Map(
        originJuchuKizaiMeisaiList.map((d) => [`${d.juchuKizaiMeisaiId}_${d.kizaiId}`, d])
      );
      const shozokuChangedRows = juchuKizaiMeisaiList.flatMap((d) => {
        const origin =
          d.saveFlag && !d.delFlag ? originMeisaiMap.get(`${d.juchuKizaiMeisaiId}_${d.kizaiId}`) : undefined;
        return origin && origin.shozokuId !== d.shozokuId
          ? [{ juchuKizaiMeisaiId: d.juchuKizaiMeisaiId, kizaiId: d.kizaiId, shozokuId: origin.shozokuId }]
          : [];
      });
      const checkShozokuChanged = shozokuChangedRows.length > 0;

      // 事前日時を設定・変更・解除した明細。事前数だけの変更は実績が消えないので作業中確認には含めず、
      // 受注数・予備数の変更と同じく下の数量変更の警告（planChangedTargets）で見る
      const jizenDatChangedRows = jizenChangedRows.filter(
        (d) =>
          (originMeisaiMap.get(`${d.juchuKizaiMeisaiId}_${d.kizaiId}`)?.jizenDat?.getTime() ?? null) !==
          (d.jizenDat?.getTime() ?? null)
      );

      // 数量を変えた明細（保存済みで出庫場所を変えていない明細のみ。出庫場所を変えた明細は上の作業中チェックで見る）
      // 本番：受注数・予備数を変えた明細はピッキング・最終確認、事前：事前日時はそのままで事前数を変えた明細は事前の伝票を見る
      // （事前日時を変えた明細は上の作業中チェックで見る）。実績があれば出庫明細の数量が変わる（数量変更）ので警告する
      const planChangedTargets = juchuKizaiMeisaiList.flatMap((d) => {
        const origin =
          d.saveFlag && !d.delFlag ? originMeisaiMap.get(`${d.juchuKizaiMeisaiId}_${d.kizaiId}`) : undefined;
        if (!origin || origin.shozokuId !== d.shozokuId) return [];
        const target = { juchuKizaiMeisaiId: d.juchuKizaiMeisaiId, kizaiId: d.kizaiId, shozokuId: d.shozokuId };
        // 伝票の予定数は合計数（受注数＋予備数）なので、合計が変わったときだけ（受注5・予備1 → 4・2 は変わらない）
        const honbanChanged = origin.planKizaiQty + origin.planYobiQty !== d.planKizaiQty + d.planYobiQty;
        const jizenQtyChanged =
          !!origin.jizenDat &&
          !!d.jizenDat &&
          origin.jizenDat.getTime() === d.jizenDat.getTime() &&
          (origin.jizenQty ?? 0) !== (d.jizenQty ?? 0);
        return [
          ...(honbanChanged ? [{ ...target, jizen: false }] : []),
          ...(jizenQtyChanged ? [{ ...target, jizen: true }] : []),
        ];
      });

      // 出庫時間に変更があった場合、事前の実績がある明細の事前日時を変えた場合、
      // または実績がある明細の出庫場所を変えた場合は作業中チェック
      // 実績がある明細の数量を変えた場合も、同じダイアログで警告する
      if (
        checkKicsShukoDat ||
        checkYardShukoDat ||
        jizenDatChangedRows.length > 0 ||
        checkShozokuChanged ||
        planChangedTargets.length > 0
      ) {
        try {
          const isWorking =
            ((checkKicsShukoDat || checkYardShukoDat) &&
              (await checkShukoStatus(data.juchuHeadId, data.juchuKizaiHeadId))) ||
            (jizenDatChangedRows.length > 0 &&
              (await getJizenResultExists(
                data.juchuHeadId,
                data.juchuKizaiHeadId,
                jizenDatChangedRows.map((d) => ({ juchuKizaiMeisaiId: d.juchuKizaiMeisaiId, kizaiId: d.kizaiId }))
              ))) ||
            (checkShozokuChanged &&
              (await getShozokuChangedResultExists(data.juchuHeadId, data.juchuKizaiHeadId, shozokuChangedRows)));
          const planChangedCount = await getPlanChangedResultCount(
            data.juchuHeadId,
            data.juchuKizaiHeadId,
            planChangedTargets
          );

          if (isWorking || planChangedCount > 0) {
            // ダイアログを表示し、ユーザーが「保存」か「キャンセル」を押すまでここで待機する
            const isConfirmed = await handleWorkingConfirmOpen(isWorking, planChangedCount);

            if (!isConfirmed) {
              setIsLoading(false);
              setIsProcessing(false);
              return;
            }
          }
        } catch (e) {
          setIsLoading(false);
          setIsProcessing(false);
          setSnackBarMessage('作業確認に失敗しました');
          setSnackBarOpen(true);
          return;
        }
      }

      try {
        await saveJuchuKizai(
          checkJuchuKizaiHead,
          checkKicsShukoDat,
          checkKicsNyukoDat,
          checkYardShukoDat,
          checkYardNyukoDat,
          checkJuchuKizaiMeisai,
          checkJuchuKizaiJizen,
          checkIdoJuchuKizaiMeisai,
          data,
          updateShukoDate,
          updateNyukoDate,
          updateDateRange,
          originJuchuKizaiMeisaiList,
          juchuKizaiMeisaiList,
          idoJuchuKizaiMeisaiList,
          userNam
        );

        // 保存した内容が新たな基準になるため、割引金額（確定）の自動追従を解除
        nebikiSyncedRef.current = false;

        // 画面情報更新
        try {
          if (checkKicsShukoDat || checkKicsNyukoDat || checkYardShukoDat || checkYardNyukoDat) {
            // 入出庫日の変更で本番日の適用範囲が変わるため取り直す
            const juchuHonbanbiData = (await getHonbanbi(data.juchuHeadId, data.juchuKizaiHeadId)) ?? [];
            setJuchuHonbanbiList(juchuHonbanbiData);

            // 本番日数もサーバー側で更新されているため画面とフォームに反映する
            // （この後の reset(data) で戻らないよう data 自体にも入れておく）
            const honbanbiQty = juchuHonbanbiData.filter(
              (d) => d.juchuHonbanbiShubetuId === HONBANBI_SHUBETU_ID.honban
            ).length;
            const addHonbanbiQty = juchuHonbanbiData.reduce((sum, d) => sum + (d.juchuHonbanbiAddQty ?? 0), 0);
            data.juchuHonbanbiQty = honbanbiQty + addHonbanbiQty;
            setValue('juchuHonbanbiQty', data.juchuHonbanbiQty);
          }
          if (checkJuchuKizaiHead && checkJuchuKizaiMeisai) {
            // 受注機材ヘッダー状態管理更新
            reset(data);
            // 出庫日更新
            setShukoDate(updateShukoDate);
            // 入庫日更新
            setNyukoDate(updateNyukoDate);
            // カレンダー選択日更新
            setSelectDate(updateShukoDate ? updateShukoDate : new Date());
            // 出庫日から入庫日更新
            setDateRange(updateDateRange);
            // 出庫明細ボタンの表示制御用の値を保存内容に更新
            setKicsShukoDat(data.kicsShukoDat ? new Date(data.kicsShukoDat) : null);
            setYardShukoDat(data.yardShukoDat ? new Date(data.yardShukoDat) : null);

            // 受注機材明細データ、移動受注機材明細データ、受注コンテナ明細データ、機材在庫データ（1回の Server Action で取る。
            // 在庫テーブルの基準日は保存後の出庫日と事前準備日で決まる）
            const {
              juchuKizaiMeisaiData,
              idoJuchuKizaiMeisaiData,
              juchuContainerMeisaiData: juchuCtnMeisaiData,
              eqStockData: updatedEqStockData,
            } = await fetchDetailData(data.juchuHeadId, data.juchuKizaiHeadId, updateShukoDate);
            setJuchuKizaiMeisaiList(juchuKizaiMeisaiData);
            setOriginJuchuKizaiMeisaiList(juchuKizaiMeisaiData);
            setOriginEqStockList(updatedEqStockData);
            setEqStockList(updatedEqStockData);
            // 移動受注機材明細更新
            setIdoJuchuKizaiMeisaiList(idoJuchuKizaiMeisaiData);
            setOriginIdoJuchuKizaiMeisaiList(idoJuchuKizaiMeisaiData);

            // 受注コンテナ明細更新
            setJuchuContainerMeisaiList(juchuCtnMeisaiData);
            setOriginJuchuContainerMeisaiList(juchuCtnMeisaiData);
          } else if (checkJuchuKizaiHead) {
            // 受注機材ヘッダー状態管理更新
            reset(data);
            // 出庫日更新
            setShukoDate(updateShukoDate);
            // 入庫日更新
            setNyukoDate(updateNyukoDate);
            // カレンダー選択日更新
            setSelectDate(updateShukoDate ? updateShukoDate : new Date());
            // 出庫日から入庫日更新
            setDateRange(updateDateRange);
            // 出庫明細ボタンの表示制御用の値を保存内容に更新
            setKicsShukoDat(data.kicsShukoDat ? new Date(data.kicsShukoDat) : null);
            setYardShukoDat(data.yardShukoDat ? new Date(data.yardShukoDat) : null);

            // 出庫場所をなくした場合はその場所のコンテナが削除されるため、受注コンテナ明細を取り直す
            if (checkKicsShukoDat || checkYardShukoDat) {
              const juchuCtnMeisaiData = await getJuchuContainerMeisai(data.juchuHeadId, data.juchuKizaiHeadId);
              setJuchuContainerMeisaiList(juchuCtnMeisaiData);
              setOriginJuchuContainerMeisaiList(juchuCtnMeisaiData);
            }

            // 機材在庫テーブル更新（出庫日が変わると事前準備の期間も変わる）
            const stockData = await updateEqStock(
              data.juchuHeadId,
              data.juchuKizaiHeadId,
              getStockAnchorDate(updateShukoDate, juchuKizaiMeisaiList),
              juchuKizaiMeisaiList
            );
            setOriginEqStockList(stockData);
            setEqStockList(stockData);
            // 事前準備も保存したので、元データを今の明細にそろえる（明細は変わっていないので取り直さない）
            if (checkJuchuKizaiJizen) {
              setOriginJuchuKizaiMeisaiList(juchuKizaiMeisaiList.filter((d) => !d.delFlag));
            }
          } else if (checkJuchuKizaiMeisai) {
            // 受注機材明細データ、移動受注機材明細データ、受注コンテナ明細データ、機材在庫データ（1回の Server Action で取る）
            const {
              juchuKizaiMeisaiData,
              idoJuchuKizaiMeisaiData,
              juchuContainerMeisaiData: juchuCtnMeisaiData,
              eqStockData: updatedEqStockData,
            } = await fetchDetailData(data.juchuHeadId, data.juchuKizaiHeadId, updateShukoDate);
            setJuchuKizaiMeisaiList(juchuKizaiMeisaiData);
            setOriginJuchuKizaiMeisaiList(juchuKizaiMeisaiData);
            setOriginEqStockList(updatedEqStockData);
            setEqStockList(updatedEqStockData);
            // カレンダー選択日更新（在庫テーブルの起点とずれると機材追加時の在庫が別の日付で取得される）
            setSelectDate(updateShukoDate ? updateShukoDate : new Date());
            // 移動受注機材明細更新
            setIdoJuchuKizaiMeisaiList(idoJuchuKizaiMeisaiData);
            setOriginIdoJuchuKizaiMeisaiList(idoJuchuKizaiMeisaiData);

            // 受注コンテナ明細更新
            setOriginJuchuContainerMeisaiList(juchuCtnMeisaiData);
            setJuchuContainerMeisaiList(juchuCtnMeisaiData);
          } else if (checkJuchuKizaiJizen) {
            // 事前準備だけの保存：明細・移動明細・コンテナ明細は変わっていないので取り直さず、在庫表だけ取り直す
            // （在庫は準備日〜出庫日の前日に準備数を引き当てる。在庫表の左端も最も過去の準備日に合わせて変わる）
            const savedMeisaiData = juchuKizaiMeisaiList.filter((d) => !d.delFlag);
            const updatedEqStockData = await reloadEqStockAfterSave(data, updateShukoDate, savedMeisaiData);
            setOriginEqStockList(updatedEqStockData);
            setEqStockList(updatedEqStockData);
          }
          if (checkIdoJuchuKizaiMeisai) {
            setOriginIdoJuchuKizaiMeisaiList(idoJuchuKizaiMeisaiList);
          }
          setOtherDirty(false);
          setIsLoading(false);
          setSnackBarMessage('保存しました');
          setSnackBarOpen(true);
        } catch (e) {
          setIsLoading(false);
          setSnackBarMessage('データの再取得に失敗しました');
          setSnackBarOpen(true);
        }
      } catch (e) {
        setIsLoading(false);
        setSnackBarMessage('保存に失敗しました');
        setSnackBarOpen(true);
      }
    }
    setIsProcessing(false);
  };

  /**
   * 保存後に読み直した明細を画面に反映し、在庫データを取り直す
   * 事前準備の期間と在庫表の左端（最も過去の準備日の前日）は、ここで保存後の内容に合わせて変わる
   * @param data 保存した受注機材ヘッダー
   * @param updateShukoDate 保存後の出庫日
   * @param savedMeisaiData 保存後の受注機材明細
   * @returns 在庫データ
   */
  const reloadEqStockAfterSave = async (
    data: JuchuKizaiHeadValues,
    updateShukoDate: Date | null,
    savedMeisaiData: JuchuKizaiMeisaiValues[]
  ) => {
    setJuchuKizaiMeisaiList(savedMeisaiData);
    setOriginJuchuKizaiMeisaiList(savedMeisaiData);

    const stockData = await updateEqStock(
      data.juchuHeadId,
      data.juchuKizaiHeadId,
      getStockAnchorDate(updateShukoDate, savedMeisaiData),
      savedMeisaiData
    );
    return stockData;
  };

  /**
   * 機材在庫テーブル更新
   * @param juchuHeadId 受注ヘッダーid
   * @param juchuKizaiHeadId 受注機材ヘッダーid
   * @param shukoDate 出庫日
   * @param juchuKizaiMeisaiData 受注機材明細データ
   */
  const updateEqStock = async (
    juchuHeadId: number,
    juchuKizaiHeadId: number,
    shukoDate: Date | null,
    juchuKizaiMeisaiData: JuchuKizaiMeisaiValues[]
  ) => {
    // 受注機材idリスト
    const ids = juchuKizaiMeisaiData.filter((d) => !d.delFlag).map((data) => data.kizaiId);
    // 機材在庫データ
    let updatedEqStockData: StockTableValues[][] = [];

    const uniqueIds = Array.from(new Set(juchuKizaiMeisaiData.filter((d) => !d.delFlag).map((data) => data.kizaiId)));
    try {
      if (uniqueIds.length > 0 && shukoDate) {
        const allStockData: StockTableValues[] = await getALLStockList(
          juchuHeadId,
          juchuKizaiHeadId,
          uniqueIds,
          subDays(shukoDate, 1)
        );
        tableAnchorDateRef.current = shukoDate;

        updatedEqStockData = toEqStockList(ids, allStockData);
      }
      return updatedEqStockData;
    } catch (e) {
      throw e;
    }
  };

  /**
   * 明細一式（受注機材明細・移動受注機材明細・受注コンテナ明細・機材在庫）を1回の Server Action で取得する
   * 在庫を取得したときは、在庫テーブルの基準日も合わせる（updateEqStock と同じ）
   * @param juchuHeadId 受注ヘッダーid
   * @param juchuKizaiHeadId 受注機材ヘッダーid
   * @param shukoDate 出庫日
   */
  const fetchDetailData = async (juchuHeadId: number, juchuKizaiHeadId: number, shukoDate: Date | null) => {
    const { stockList, stockAnchorDate, ...meisaiData } = await getJuchuKizaiDetailData(
      juchuHeadId,
      juchuKizaiHeadId,
      shukoDate
    );
    if (stockList.length > 0) {
      tableAnchorDateRef.current = stockAnchorDate;
    }
    return { ...meisaiData, eqStockData: stockList };
  };

  /**
   * 日付選択カレンダー選択時
   * @param date カレンダー選択日付
   */
  const handleDateChange = async (date: Date | null, view: CalendarView) => {
    if (!date) return;
    setSelectDate(date);

    if (view === 'day') {
      setIsDetailLoading(true);
      const filterJuchuKizaiMeisaiList = juchuKizaiMeisaiList.filter((data) => !data.delFlag);
      const filterIdoJuchuKizaiMeisaiList = idoJuchuKizaiMeisaiList.filter((data) => !data.delFlag);
      try {
        const updatedEqStockData = await updateEqStock(
          getValues('juchuHeadId'),
          getValues('juchuKizaiHeadId'),
          date,
          filterJuchuKizaiMeisaiList
        );

        if (
          juchuKizaiMeisaiList &&
          juchuKizaiMeisaiList.length > 0 &&
          updatedEqStockData &&
          updatedEqStockData.length > 0
        ) {
          const targetIndex = updatedEqStockData[0]
            .map((d, index) => (dateRange.includes(toJapanYMDString(d.calDat)) ? index : -1))
            .filter((index) => index !== -1);

          const subUpdatedEqStockData = updatedEqStockData.map((data) =>
            data.map((d, i) =>
              targetIndex.includes(i)
                ? {
                    ...d,
                    zaikoQty:
                      Number(d.zaikoQty) +
                      (originPlanQty.get(d.kizaiId) ?? 0) -
                      (filterIdoJuchuKizaiMeisaiList.find((data) => data.kizaiId === d.kizaiId)?.planQty ?? 0),
                  }
                : d
            )
          );

          setEqStockList(subUpdatedEqStockData);
        }
      } catch (e) {
        setSnackBarMessage('データの取得に失敗しました');
        setSnackBarOpen(true);
      }
      setIsDetailLoading(false);
      setAnchorEl(null);
    }
  };
  // 表示日数分前（前の表示期間とすき間なくつながる）
  const handleBackDateChange = () => {
    const date = subDays(new Date(tableAnchorDateRef.current ?? selectDate), STOCK_TABLE_DAYS);
    handleDateChange(date, 'day');
  };
  // 表示日数分後
  const handleForwardDateChange = () => {
    const date = addDays(new Date(tableAnchorDateRef.current ?? selectDate), STOCK_TABLE_DAYS);
    handleDateChange(date, 'day');
  };

  /**
   * ポッパー開閉
   * @param event マウスイベント
   */
  const handleClick = (event: React.MouseEvent<HTMLElement>) => {
    setAnchorEl(anchorEl ? null : event.currentTarget);
  };
  const handleClickAway = () => {
    setAnchorEl(null);
  };

  /**
   * 削除ボタン押下時
   * @returns
   */
  const handleDelete = async () => {
    if (isProcessing) return;
    setIsProcessing(true);

    try {
      const lockResult = await lock();

      if (lockResult) {
        // 既に出庫実績・補正数がある機材が含まれていれば、削除確認ダイアログで警告する
        // （コンテナは出庫明細で管理するため、この画面では削除しない）
        const deleteEqTargets = juchuKizaiMeisaiList.filter((data) => !data.delFlag && data.selected && data.saveFlag);
        setDeleteShukoResultCount(await getShukoResultKizaiCount(deleteEqTargets));

        setDeleteOpen(true);
      }
    } catch (e) {
      setSnackBarMessage('サーバー接続エラー');
      setSnackBarOpen(true);
    } finally {
      setIsProcessing(false);
    }
  };

  /**
   * 明細削除処理
   * @param result
   * @returns
   */
  const handleDeleteExecute = async (result: boolean) => {
    if (isProcessing) return;
    setIsProcessing(true);

    try {
      const lockResult = await lock();

      if (lockResult) {
        if (result) {
          const map = new Map<number, number>();

          // 機材明細から選択されているindex取得
          const indexes = juchuKizaiMeisaiList
            .filter((data) => !data.delFlag)
            .map((data, index) => (data.selected ? index : null))
            .filter((index) => index !== null) as number[];

          // 機材idをキーとして削除機材の合計数をmap化
          const selectEqList = juchuKizaiMeisaiList.filter((data) => data.selected && !data.delFlag);
          for (const eq of selectEqList) {
            if (!map.has(eq.kizaiId)) {
              map.set(eq.kizaiId, eq.planQty);
            } else {
              const currentQty = map.get(eq.kizaiId) ?? 0;
              map.set(eq.kizaiId, currentQty + eq.planQty);
            }
          }

          // 選択されたindexと一致するデータを削除し、同じ機材idがあれば在庫数を削除された合計数分増やす
          const updatedEqStockData = eqStockListRef.current[0];
          const targetIndex =
            updatedEqStockData
              ?.map((d, index) => (dateRange.includes(toJapanYMDString(d.calDat)) ? index : -1))
              .filter((index) => index !== -1) ?? [];
          setEqStockList((prev) =>
            prev
              .filter((_, index) => !indexes.includes(index))
              .map((data) =>
                map.get(data[0].kizaiId)
                  ? data.map((d, i) =>
                      targetIndex.includes(i) ? { ...d, zaikoQty: d.zaikoQty + (map.get(data[0].kizaiId) || 0) } : d
                    )
                  : data
              )
          );

          // 選択された明細のdelFlagをtrueに変更
          setJuchuKizaiMeisaiList((prev) =>
            prev.map((data) => (data.selected ? { ...data, selected: false, delFlag: true } : data))
          );
        }
      }
    } catch (e) {
      setSnackBarMessage('サーバー接続エラー');
      setSnackBarOpen(true);
    } finally {
      setIsProcessing(false);
      setDeleteOpen(false);
    }
  };

  /**
   * 機材メモ入力時
   * @param kizaiId 機材id
   * @param memo メモ内容
   */
  const handleMemoChange = useStableCallback(async (rowIndex: number, memo: string) => {
    if (isProcessing) return;
    setIsProcessing(true);

    try {
      const lockResult = await lock();

      if (lockResult) {
        setJuchuKizaiMeisaiList((prev) => {
          const visibleIndex = prev
            .map((data, index) => (!data.delFlag ? index : null))
            .filter((index) => index !== null) as number[];

          const index = visibleIndex[rowIndex];
          if (index === undefined) return prev;

          return prev.map((data, i) => (i === index ? { ...data, mem: memo } : data));
        });
      }
    } catch (e) {
      setSnackBarMessage('サーバー接続エラー');
      setSnackBarOpen(true);
    } finally {
      setIsProcessing(false);
    }
  });

  /**
   * 機材連絡メモ入力時
   * @param kizaiId 機材id
   * @param memo メモ内容
   */
  const handleMemo2Change = useStableCallback(async (rowIndex: number, memo: string) => {
    if (isProcessing) return;
    setIsProcessing(true);

    try {
      const lockResult = await lock();

      if (lockResult) {
        setJuchuKizaiMeisaiList((prev) => {
          const visibleIndex = prev
            .map((data, index) => (!data.delFlag ? index : null))
            .filter((index) => index !== null) as number[];

          const index = visibleIndex[rowIndex];
          if (index === undefined) return prev;

          return prev.map((data, i) => (i === index ? { ...data, mem2: memo } : data));
        });
      }
    } catch (e) {
      setSnackBarMessage('サーバー接続エラー');
      setSnackBarOpen(true);
    } finally {
      setIsProcessing(false);
    }
  });

  /**
   * 機材テーブルの受注数、予備数入力時
   * @param kizaiId 機材id
   * @param planKizaiQty 受注数
   * @param planYobiQty 予備数
   * @param planQty 合計
   */
  const handleCellChange = useStableCallback(
    (rowIndex: number, kizaiId: number, planKizaiQty: number, planYobiQty: number, planQty: number) => {
      const updatedEqStockData = eqStockListRef.current[rowIndex];
      const targetIndex = updatedEqStockData
        .map((d, index) => (dateRange.includes(toJapanYMDString(d.calDat)) ? index : -1))
        .filter((index) => index !== -1);

      setEqStockList((prev) =>
        prev.map((data) =>
          data[0].kizaiId === kizaiId
            ? data.map((d, i) =>
                targetIndex.includes(i)
                  ? { ...d, zaikoQty: Number(d.zaikoQty) + planQty - planKizaiQty - planYobiQty }
                  : d
              )
            : data
        )
      );

      setJuchuKizaiMeisaiList((prev) => {
        const visibleIndex = prev
          .map((data, index) => (!data.delFlag ? index : null))
          .filter((index) => index !== null) as number[];

        const index = visibleIndex[rowIndex];
        if (index === undefined) return prev;

        return prev.map((data, i) =>
          i === index
            ? { ...data, planKizaiQty: planKizaiQty, planYobiQty: planYobiQty, planQty: planKizaiQty + planYobiQty }
            : data
        );
      });
    }
  );

  /**
   * 準備数の変更を在庫表に反映する（保存前の画面上の補正。保存すると在庫データを取り直す）
   * 同じ機材の在庫行すべてを、保存済みの準備期間で増減する（受注数の変更 handleCellChange と同じ扱い）
   * 準備日時の設定・変更・解除による期間の変化は、通常の出庫の日付変更と同じく保存時に反映する
   * 在庫表に出ていない日（左端より前）は補正できないが、保存後に取り直すと反映される
   * @param afterRows 変更後の明細
   * @param beforeRows 変更前の明細
   * @param saved 保存済みの変更（分離など）なら true。元データの在庫（originEqStockList）にも反映する
   */
  const applyJizenStockDiff = (
    afterRows: JuchuKizaiMeisaiValues[],
    beforeRows: JuchuKizaiMeisaiValues[],
    saved = false
  ) => {
    const diff = getJizenStockDiff(afterRows, beforeRows, savedJizenMap);
    if ([...diff.values()].every((qty) => qty === 0)) return;
    const apply = (prev: StockTableValues[][]) =>
      prev.map((row) =>
        row.map((d) => {
          const qty = diff.get(`${d.kizaiId}_${toJapanYMDString(d.calDat)}`);
          return qty ? { ...d, zaikoQty: Number(d.zaikoQty) - qty } : d;
        })
      );
    setEqStockList(apply);
    if (saved) setOriginEqStockList(apply);
  };

  /**
   * 機材テーブルの準備日時・準備数入力時
   * 在庫表は準備数の変更だけを保存済みの準備期間にその場で反映し、期間の変化は保存時に反映する
   * 準備数が未入力なら合計数を入れる。日時を消した場合は準備数も外す
   * @param rowIndex 表示上の行番号
   * @param jizenDat 準備日時
   * @param jizenQty 準備数（undefined なら入力済みの値のまま）
   */
  const updateJizenRow = (rowIndex: number, jizenDat: Date | null, jizenQty?: number) => {
    // 在庫表をその場で補正する（保存済みの準備期間で、変更前の準備数を戻し変更後の準備数を引く）
    const before = juchuKizaiMeisaiList.filter((d) => !d.delFlag)[rowIndex];
    if (before) {
      const after = withJizen(before, jizenDat, jizenQty ?? before.jizenQty ?? null);
      applyJizenStockDiff([after], [before]);
    }
    setJuchuKizaiMeisaiList((prev) => {
      const visibleIndex = prev
        .map((data, index) => (!data.delFlag ? index : null))
        .filter((index) => index !== null) as number[];

      const index = visibleIndex[rowIndex];
      if (index === undefined) return prev;

      return prev.map((data, i) => (i === index ? withJizen(data, jizenDat, jizenQty ?? data.jizenQty ?? null) : data));
    });
  };

  /**
   * 機材テーブルの準備日時入力時
   * @param rowIndex 表示上の行番号
   * @param jizenDat 準備日時
   */
  const handleJizenDatChange = useStableCallback((rowIndex: number, jizenDat: Date | null) => {
    updateJizenRow(rowIndex, jizenDat);
  });

  /**
   * 機材テーブルの準備数入力時
   * @param rowIndex 表示上の行番号
   * @param jizenQty 準備数
   */
  const handleJizenQtyChange = useStableCallback((rowIndex: number, jizenQty: number) => {
    const row = juchuKizaiMeisaiList.filter((d) => !d.delFlag)[rowIndex];
    if (!row) return;
    updateJizenRow(rowIndex, row.jizenDat ?? null, jizenQty);
  });

  // 事前準備ダイアログ開
  const handleOpenJizenDialog = async () => {
    if (isProcessing) return;
    setIsProcessing(true);

    try {
      const lockResult = await lock();

      if (lockResult) {
        setJizenDialogOpen(true);
        // 設定・解除した結果が見えるよう事前の列も開く
        setShowJizen(true);
      }
    } catch (e) {
      setSnackBarMessage('サーバー接続エラー');
      setSnackBarOpen(true);
    } finally {
      setIsProcessing(false);
    }
  };

  /**
   * 事前準備ダイアログで設定・解除した時
   * 選択した明細に反映し、選択を外す
   * @param jizenDat 準備日時（null で解除）
   */
  const handleJizenConfirmed = (jizenDat: Date | null) => {
    setJizenDialogOpen(false);
    const targets = juchuKizaiMeisaiList.filter((row) => !row.delFlag && row.selected);
    applyJizenStockDiff(
      targets.map((row) => withJizen(row, jizenDat, row.jizenQty ?? null)),
      targets
    );
    setJuchuKizaiMeisaiList((prev) =>
      prev.map((row) =>
        !row.delFlag && row.selected ? { ...withJizen(row, jizenDat, row.jizenQty ?? null), selected: false } : row
      )
    );
  };

  /**
   * 機材テーブルのチェックボックス押下時
   * @param row
   */
  const handleEqSelect = useStableCallback((row: JuchuKizaiMeisaiValues) => {
    setJuchuKizaiMeisaiList((prev) =>
      prev.map((data) => (data === row ? { ...data, selected: !data.selected } : data))
    );
  });

  /**
   * 機材テーブルの全選択チェックボックス押下時
   * @returns
   */
  const handleEqAllSelect = useStableCallback(() => {
    setJuchuKizaiMeisaiList((prev) => {
      const selectEq = prev.filter((data) => !data.delFlag && data.selected);

      if (selectEq.length === prev.filter((data) => !data.delFlag).length) {
        return prev.map((data) => ({ ...data, selected: false }));
      } else {
        return prev.map((data) => ({ ...data, selected: true }));
      }
    });
  });

  /**
   * 移動機材テーブルの移動日時の×ボタン押下時
   * @param kizaiId 機材id
   */
  const handleCellDateClear = (kizaiId: number) => {
    setIdoJuchuKizaiMeisaiList((prev) =>
      prev.map((row) =>
        row.kizaiId === kizaiId && !row.delFlag
          ? { ...row, sagyoDenDat: null, sagyoSijiId: null, shozokuId: row.mShozokuId }
          : row
      )
    );

    setJuchuKizaiMeisaiList((prev) =>
      prev.map((row) => (row.kizaiId === kizaiId && !row.delFlag ? { ...row, shozokuId: row.mShozokuId } : row))
    );
  };

  /**
   * 移動機材テーブルの移動日変更時
   * @param kizaiId 機材id
   * @param date 日付
   */
  const handleCellDateChange = (kizaiId: number, date: Date | null) => {
    if (date !== null) {
      // 移動機材明細、所属変更
      setIdoJuchuKizaiMeisaiList((prev) =>
        prev.map((row) =>
          row.kizaiId === kizaiId && !row.delFlag
            ? {
                ...row,
                sagyoDenDat: date,
                sagyoSijiId: row.mShozokuId === BASHO_ID.kics ? SAGYO_SIJI_ID.ky : SAGYO_SIJI_ID.yk,
                shozokuId: row.mShozokuId === BASHO_ID.kics ? BASHO_ID.yard : BASHO_ID.kics,
              }
            : row
        )
      );

      // 受注機材明細、所属変更
      setJuchuKizaiMeisaiList((prev) =>
        prev.map((row) =>
          row.kizaiId === kizaiId && !row.delFlag
            ? { ...row, shozokuId: row.mShozokuId === BASHO_ID.kics ? BASHO_ID.yard : BASHO_ID.kics }
            : row
        )
      );
    }
  };

  /**
   * KICS出庫日変更時
   * @param newDate KICS出庫日
   */
  const handleKicsShukoChange = (newDate: Date | null) => {
    if (newDate === null) return;
    setValue('kicsShukoDat', newDate, { shouldDirty: true });
  };

  /**
   * KICS出庫日の入力完了時
   * @param newDate KICS出庫日
   * @returns
   */
  const handleKicsShukoCommit = (newDate: Date | null) => {
    if (newDate === null) return;
    trigger(NYUSHUKO_DATE_FIELDS);

    if (juchuKizaiMeisaiList.length === 0) return;

    const yardShukoDat = getValues('yardShukoDat');

    const hours = newDate.getHours();
    const minutes = newDate.getMinutes();

    const totalMinutes = hours * 60 + minutes;

    if (yardShukoDat === null) {
      if (totalMinutes === 0) {
        setIdoDat(newDate);
        setMoveOpen(true);
      } else {
        setIdoDat(subDays(newDate, 1));
        setMoveOpen(true);
      }
    } else {
      setIdoDat(null);
      setMoveOpen(true);
    }
  };

  /**
   * YARD出庫日変更時
   * @param newDate YARD出庫日
   */
  const handleYardShukoChange = async (newDate: Date | null) => {
    if (newDate === null) return;
    setValue('yardShukoDat', newDate, { shouldDirty: true });
  };

  /**
   * YARD出庫日の入力完了時
   * @param newDate YARD出庫日
   */
  const handleYardShukoCommit = (newDate: Date | null) => {
    if (newDate === null) return;
    trigger(NYUSHUKO_DATE_FIELDS);

    if (juchuKizaiMeisaiList.length === 0) return;

    const kicsShukoDat = getValues('kicsShukoDat');

    const hours = newDate.getHours();
    const minutes = newDate.getMinutes();

    const totalMinutes = hours * 60 + minutes;

    if (kicsShukoDat === null && hours < 12 && totalMinutes !== 0) {
      setIdoDat(subDays(newDate, 1));
      setMoveOpen(true);
    } else if (kicsShukoDat === null && (hours >= 12 || totalMinutes === 0)) {
      setIdoDat(newDate);
      setMoveOpen(true);
    } else if (kicsShukoDat !== null) {
      setIdoDat(null);
      setMoveOpen(true);
    }
  };

  /**
   * KICS入庫日変更時
   * @param newDate KICS入庫日
   */
  const handleKicsNyukoChange = async (newDate: Date | null) => {
    if (newDate === null) return;
    setValue('kicsNyukoDat', newDate, { shouldDirty: true });
  };

  /**
   * KICS入庫日の入力完了時
   * @param newDate KICS入庫日
   */
  const handleKicsNyukoCommit = (newDate: Date | null) => {
    if (newDate === null) return;
    trigger(NYUSHUKO_DATE_FIELDS);

    const yardNyukoDat = getValues('yardNyukoDat');

    if (yardNyukoDat === null) {
      clearErrors('yardNyukoDat');
    }
  };

  /**
   * YARD入庫日時変更時
   * @param newDate YARD入庫日
   */
  const handleYardNyukoChange = (newDate: Date | null) => {
    if (newDate === null) return;
    setValue('yardNyukoDat', newDate, { shouldDirty: true });
  };

  /**
   * YARD入庫日時の入力完了時
   * @param newDate YARD入庫日
   */
  const handleYardNyukoCommit = (newDate: Date | null) => {
    if (newDate === null) return;
    trigger(NYUSHUKO_DATE_FIELDS);

    const kicsNyukoDat = getValues('kicsNyukoDat');

    if (kicsNyukoDat === null) {
      clearErrors('kicsNyukoDat');
    }
  };

  /**
   * KICS出庫日時クリアボタン押下時
   */
  const handleKicsClear = () => {
    setValue('kicsShukoDat', null, { shouldDirty: true });
    trigger(NYUSHUKO_DATE_FIELDS);

    if (juchuKizaiMeisaiList.length === 0) return;

    const yardDat = getValues('yardShukoDat');

    if (yardDat !== null) {
      const hours = yardDat.getHours();
      const minutes = yardDat.getMinutes();

      const totalMinutes = hours * 60 + minutes;

      if (hours < 12 && totalMinutes !== 0) {
        setIdoDat(subDays(yardDat, 1));
        setMoveOpen(true);
      } else if (hours >= 12 || totalMinutes === 0) {
        setIdoDat(yardDat);
        setMoveOpen(true);
      }
    } else {
      setIdoDat(null);
      setMoveOpen(true);
    }
  };

  /**
   * YARD出庫日時クリアボタン押下時
   */
  const handleYardClear = () => {
    setValue('yardShukoDat', null, { shouldDirty: true });
    trigger(NYUSHUKO_DATE_FIELDS);

    if (juchuKizaiMeisaiList.length === 0) return;

    const kicsDat = getValues('kicsShukoDat');

    if (kicsDat !== null) {
      const hours = kicsDat.getHours();
      const minutes = kicsDat.getMinutes();

      const totalMinutes = hours * 60 + minutes;

      if (totalMinutes !== 0) {
        setIdoDat(subDays(kicsDat, 1));
        setMoveOpen(true);
      } else {
        setIdoDat(kicsDat);
        setMoveOpen(true);
      }
    } else {
      setIdoDat(null);
      setMoveOpen(true);
    }
  };

  /**
   * MoveAlertDialogの更新、戻るボタン押下
   * @param result 結果(true: 更新、false: 戻る)
   */
  const handleMoveDialog = (result: boolean) => {
    if (result) {
      if (idoDat !== null && getValues('yardShukoDat') === null) {
        setIdoJuchuKizaiMeisaiList((prev) =>
          prev.map((row) =>
            row.mShozokuId === BASHO_ID.yard && !row.delFlag
              ? {
                  ...row,
                  sagyoDenDat: idoDat,
                  sagyoSijiId: SAGYO_SIJI_ID.yk,
                  shozokuId: BASHO_ID.kics,
                }
              : row
          )
        );

        setJuchuKizaiMeisaiList((prev) =>
          prev.map((row) =>
            row.mShozokuId === BASHO_ID.yard && !row.delFlag ? { ...row, shozokuId: BASHO_ID.kics } : row
          )
        );

        setIdoDat(null);
        setMoveOpen(false);
      } else if (idoDat !== null && getValues('kicsShukoDat') === null) {
        setIdoJuchuKizaiMeisaiList((prev) =>
          prev.map((row) =>
            row.mShozokuId === BASHO_ID.kics && !row.delFlag
              ? {
                  ...row,
                  sagyoDenDat: idoDat,
                  sagyoSijiId: SAGYO_SIJI_ID.ky,
                  shozokuId: BASHO_ID.yard,
                }
              : row
          )
        );

        setJuchuKizaiMeisaiList((prev) =>
          prev.map((row) =>
            row.mShozokuId === BASHO_ID.kics && !row.delFlag ? { ...row, shozokuId: BASHO_ID.yard } : row
          )
        );

        setIdoDat(null);
        setMoveOpen(false);
      } else {
        setIdoJuchuKizaiMeisaiList((prev) =>
          prev.map((row) =>
            row.sagyoDenDat ? { ...row, sagyoDenDat: idoDat, sagyoSijiId: null, shozokuId: row.mShozokuId } : row
          )
        );

        setJuchuKizaiMeisaiList((prev) =>
          prev.map((row) => (!row.delFlag ? { ...row, shozokuId: row.mShozokuId } : row))
        );

        setIdoDat(null);
        setMoveOpen(false);
      }
    } else {
      setIdoDat(null);
      setMoveOpen(false);
    }
  };

  /**
   * 警告ダイアログの押下ボタンによる処理
   * @param result 結果
   */
  const handleResultDialog = async (result: boolean) => {
    if (!user || isProcessing) return;
    setIsProcessing(true);

    if (result && path) {
      setIsLoading(true);
      router.push(path);
      setPath(null);
    } else if (result && !path) {
      try {
        await lockRelease(LOCK_SHUBETU.juchuHead, juchuHeadData.juchuHeadId, user.name, user.email);
      } catch (e) {
        setSnackBarMessage('ロック解除に失敗しました');
        setSnackBarOpen(true);
      }
      setEdit(false);
      // 割引金額（確定）の自動追従を解除
      nebikiSyncedRef.current = false;
      reset();
      setSelectDate(shukoDate ? shukoDate : new Date());
      setJuchuKizaiMeisaiList(originJuchuKizaiMeisaiList);
      setIdoJuchuKizaiMeisaiList(originIdoJuchuKizaiMeisaiList);
      setJuchuContainerMeisaiList(originJuchuContainerMeisaiList);
      setEqStockList(originEqStockList);
      setDirtyOpen(false);
    } else {
      setDirtyOpen(false);
      setPath(null);
    }
    setIsProcessing(false);
  };

  // ぺージトップへ戻る

  // // アコーディオン開閉
  // const handleExpansion = () => {
  //   setJuchuHeadExpanded((prevExpanded) => !prevExpanded);
  // };

  /**
   * 機材追加時
   * @param data 選択された機材データ
   */
  const setEqpts = async (data: SelectedEqptsValues[]) => {
    if (isProcessing) return;
    setIsProcessing(true);

    setIsDetailLoading(true);
    setEqSelectionDialogOpen(false);

    try {
      const lockResult = await lock();

      if (lockResult) {
        const indentChara = await getDic(DIC_ID.indentChara);

        const kicsDat = getValues('kicsShukoDat');
        const kicsHours = kicsDat ? kicsDat.getHours() : 0;
        const kicsminutes = kicsDat ? kicsDat.getMinutes() : 0;
        const kicsTotalMinutes = kicsHours * 60 + kicsminutes;

        const yardDat = getValues('yardShukoDat');
        const yardHours = yardDat ? yardDat.getHours() : 0;
        const yardminutes = yardDat ? yardDat.getMinutes() : 0;
        const yardTotalMinutes = yardHours * 60 + yardminutes;

        // KICS→YARD
        const kicsIdoDat =
          kicsDat === null && yardDat !== null && yardDat.getHours() < 12 && yardTotalMinutes !== 0
            ? subDays(yardDat, 1)
            : kicsDat === null && yardDat !== null && (yardDat.getHours() >= 12 || yardTotalMinutes === 0)
              ? yardDat
              : null;
        // YARD→KICS
        const yardIdoDat =
          yardDat === null && kicsDat !== null && kicsTotalMinutes !== 0
            ? subDays(kicsDat, 1)
            : yardDat === null && kicsDat !== null && kicsTotalMinutes === 0
              ? kicsDat
              : null;

        const kizaiData = data.filter((d) => !d.ctnFlg);
        const uniqueIds = new Set();
        const uniqueEqList = kizaiData.filter((d) => {
          if (uniqueIds.has(d.kizaiId)) {
            return false;
          }
          uniqueIds.add(d.kizaiId);
          return true;
        });
        const kizaiIds = new Set(juchuKizaiMeisaiList.filter((data) => !data.delFlag).map((data) => data.kizaiId));
        const filterKizaiData = uniqueEqList.filter((d) => !kizaiIds.has(d.kizaiId));
        const selectEq: JuchuKizaiMeisaiValues[] = kizaiData.map((d) => ({
          juchuHeadId: getValues('juchuHeadId'),
          juchuKizaiHeadId: getValues('juchuKizaiHeadId'),
          juchuKizaiMeisaiId: 0,
          mShozokuId: d.shozokuId,
          shozokuId:
            d.shozokuId === BASHO_ID.kics && kicsIdoDat !== null
              ? BASHO_ID.yard
              : d.shozokuId === BASHO_ID.yard && yardIdoDat !== null
                ? BASHO_ID.kics
                : d.shozokuId,
          mem: '',
          mem2: '',
          kizaiId: d.kizaiId,
          kizaiTankaAmt: d.regAmt,
          kizaiNam: `${indentChara.repeat(d.indentNum)}${d.kizaiNam}`,
          planKizaiQty: 0,
          planYobiQty: 0,
          planQty: 0,
          dspOrdNum: 0,
          indentNum: d.indentNum,
          delFlag: false,
          saveFlag: false,
          selected: false,
        }));

        const newIds = selectEq.map((data) => data.kizaiId);

        const fetchTargetIds = Array.from(new Set(newIds.filter((id) => !kizaiIds.has(id))));

        let bulkStockData: StockTableValues[] = [];
        if (fetchTargetIds.length > 0) {
          // 既存行と日付軸を揃える必要があるため、表示中の在庫テーブルと同じ基準日で取得する
          bulkStockData = await getALLStockList(
            getValues('juchuHeadId'),
            getValues('juchuKizaiHeadId'),
            fetchTargetIds,
            subDays(tableAnchorDateRef.current ?? selectDate, 1)
          );
        }

        const bulkStockMap = new Map<number, StockTableValues[]>();
        for (const row of bulkStockData) {
          if (!bulkStockMap.has(row.kizaiId)) bulkStockMap.set(row.kizaiId, []);
          bulkStockMap.get(row.kizaiId)!.push(row);
        }

        const selectEqStockData: StockTableValues[][] = newIds.map((id) => {
          let stock: StockTableValues[];

          if (kizaiIds.has(id)) {
            const refStock = eqStockListRef.current.find((d) => d[0]?.kizaiId === id);
            stock = refStock ? [...refStock] : [];
          } else {
            stock = bulkStockMap.get(id) || [];
          }

          return stock;
        });

        const selectIdoEq: IdoJuchuKizaiMeisaiValues[] = filterKizaiData.map((d) => ({
          juchuHeadId: getValues('juchuHeadId'),
          juchuKizaiHeadId: getValues('juchuKizaiHeadId'),
          idoDenId: null,
          sagyoDenDat:
            d.shozokuId === BASHO_ID.kics && kicsIdoDat !== null
              ? kicsIdoDat
              : d.shozokuId === BASHO_ID.yard && yardIdoDat !== null
                ? yardIdoDat
                : null,
          sagyoSijiId:
            d.shozokuId === BASHO_ID.kics && kicsIdoDat !== null
              ? SAGYO_SIJI_ID.ky
              : d.shozokuId === BASHO_ID.yard && yardIdoDat !== null
                ? SAGYO_SIJI_ID.yk
                : null,
          mShozokuId: d.shozokuId,
          shozokuId:
            d.shozokuId === BASHO_ID.kics && kicsIdoDat !== null
              ? BASHO_ID.yard
              : d.shozokuId === BASHO_ID.yard && yardIdoDat !== null
                ? BASHO_ID.kics
                : d.shozokuId,
          shozokuNam:
            d.shozokuId === BASHO_ID.kics && kicsIdoDat !== null
              ? 'YARD'
              : d.shozokuId === BASHO_ID.yard && yardIdoDat !== null
                ? 'KICS'
                : d.shozokuNam,
          kizaiId: d.kizaiId,
          kizaiNam: d.kizaiNam,
          kizaiQty: d.kizaiQty,
          planKizaiQty: 0,
          planYobiQty: 0,
          planQty: 0,
          delFlag: false,
          saveFlag: false,
        }));

        // コンテナは出庫明細（最終確認）で追加するため、ここでは追加しない

        setJuchuKizaiMeisaiList((prev) => [...prev, ...selectEq]);
        setIdoJuchuKizaiMeisaiList((prev) => [...prev, ...selectIdoEq]);
        setEqStockList((prev) => [...prev, ...selectEqStockData]);
      }
    } catch (e) {
      setSnackBarMessage('サーバー接続エラー');
      setSnackBarOpen(true);
    } finally {
      setIsDetailLoading(false);
      setIsProcessing(false);
    }
  };

  // 機材入力ダイアログ開
  const handleOpenEqDialog = async () => {
    if (isProcessing) return;
    setIsProcessing(true);

    try {
      const lockResult = await lock();

      if (lockResult) {
        setEqSelectionDialogOpen(true);
      }
    } catch (e) {
      setSnackBarMessage('サーバー接続エラー');
      setSnackBarOpen(true);
    } finally {
      setIsProcessing(false);
    }
  };

  // 機材入力ダイアログ閉
  const handleCloseEqDialog = async () => {
    if (isProcessing) return;
    setIsProcessing(true);

    setEqSelectionDialogOpen(false);
    setIsProcessing(false);
  };

  // コピーダイアログ開
  const handleOpenCopyDialog = async () => {
    if (!user || isProcessing) return;
    setIsProcessing(true);

    if (edit) {
      try {
        await lockCheck(LOCK_SHUBETU.juchuHead, getValues('juchuHeadId'), user.name, user.email);
      } catch (e) {
        setIsProcessing(false);
        setSnackBarMessage('サーバー接続エラー');
        setSnackBarOpen(true);
        return;
      }
    }

    if (otherDirty || isDirty) {
      setAlertTitle('保存されていません');
      setAlertMessage('1度保存をしてください');
      setIsProcessing(false);
      setAlertOpen(true);
      return;
    }
    setCopyDialogOpen(true);

    setIsProcessing(false);
  };

  // コピーダイアログ閉
  const handleCloseCopyDialog = async () => {
    if (!user || isProcessing) return;
    setIsProcessing(true);
    setCopyDialogOpen(false);
    setIsProcessing(false);
  };

  // コピー処理
  const handleCopyConfirmed = async (
    headNam: string | null,
    selectEq: JuchuKizaiMeisaiValues[],
    selectCtn: JuchuContainerMeisaiValues[]
  ) => {
    if (!user || !shukoDate || !nyukoDate || isProcessing) return;
    setIsProcessing(true);

    if (edit) {
      try {
        await lockCheck(LOCK_SHUBETU.juchuHead, getValues('juchuHeadId'), user.name, user.email);
      } catch (e) {
        setIsProcessing(false);
        setSnackBarMessage('サーバー接続エラー');
        setSnackBarOpen(true);
        return;
      }
    }

    // ユーザー名
    const userNam = user.name;

    // 受注機材ヘッダー
    const newJuchuKizaiHead = { ...getValues(), headNam: headNam };

    // 機材id
    const ids = [...new Set(selectEq.map((d) => d.kizaiId))];
    // 選択された機材に対する移動データ
    const selectIdoList = idoJuchuKizaiMeisaiList
      .filter((d) => ids.includes(d.kizaiId) && !d.delFlag && d.sagyoDenDat)
      .map((d) => ({ ...d, planKizaiQty: 0, planYobiQty: 0, planQty: 0 }));

    const sum = selectEq
      .filter((d) => !d.delFlag)
      .reduce((acc, current) => {
        const key = current.kizaiId;
        const currentTotals = acc.get(key) ?? { planKizaiQty: 0, planYobiQty: 0, planQty: 0 };
        currentTotals.planKizaiQty += current.planKizaiQty;
        currentTotals.planYobiQty += current.planYobiQty;
        currentTotals.planQty += current.planQty;

        acc.set(key, currentTotals);

        return acc;
      }, new Map<number, { planKizaiQty: number; planYobiQty: number; planQty: number }>());

    // 移動データの数値更新
    const idoList = selectIdoList.map((d) =>
      sum.get(d.kizaiId)
        ? {
            ...d,
            planKizaiQty: sum.get(d.kizaiId)!.planKizaiQty,
            planYobiQty: sum.get(d.kizaiId)!.planYobiQty,
            planQty: sum.get(d.kizaiId)!.planQty,
          }
        : { ...d, delFlag: true }
    );

    // コピー処理
    const newJuchuKizaiHeadId = await juchuMeisaiCopy(
      newJuchuKizaiHead,
      shukoDate,
      nyukoDate,
      dateRange,
      selectEq,
      selectCtn,
      idoList,
      juchuHonbanbiList,
      userNam
    );

    if (newJuchuKizaiHeadId) {
      setCopyDialogOpen(false);
      setSnackBarMessage('コピーしました');
      setSnackBarOpen(true);
      openOrFocusTab(`/eq-main-order-detail/${juchuHeadData.juchuHeadId}/${newJuchuKizaiHeadId}/view`);
    } else {
      setSnackBarMessage('コピーに失敗しました');
      setSnackBarOpen(true);
    }

    setIsProcessing(false);
  };

  // 分離ダイアログ開
  const handleOpenSeparationDialog = async () => {
    if (isProcessing) return;
    setIsProcessing(true);

    try {
      const lockResult = await lock();

      if (lockResult) {
        if (otherDirty || isDirty) {
          setAlertTitle('保存されていません');
          setAlertMessage('1度保存をしてください');
          setIsProcessing(false);
          setAlertOpen(true);
          return;
        }
        setSeparationDialogOpen(true);
      }
    } catch (e) {
      setIsProcessing(false);
      setSnackBarMessage('サーバー接続エラー');
      setSnackBarOpen(true);
    } finally {
      setIsProcessing(false);
    }
  };

  // 分離ダイアログ閉
  const handleCloseSeparationDialog = async () => {
    if (isProcessing) return;
    setIsProcessing(true);

    setSeparationDialogOpen(false);
    setIsProcessing(false);
  };

  // 分離処理
  const handleSeparationConfirmed = async (
    headNam: string | null,
    selectEq: JuchuKizaiMeisaiValues[],
    selectCtn: JuchuContainerMeisaiValues[]
  ) => {
    if (!user || !shukoDate || !nyukoDate || isProcessing) return;
    setIsProcessing(true);

    try {
      const lockResult = await lock();
      if (!lockResult) {
        setIsProcessing(false);
        return;
      }
    } catch (e) {
      setIsProcessing(false);
      setSnackBarMessage('サーバー接続エラー');
      setSnackBarOpen(true);
      return;
    }

    // 分離する機材に出庫の実績・補正数があれば、分離前に警告する
    // 一部の分離は分離元の予定数が減り（出庫明細に数量変更として出る）、全数の分離は分離元の伝票・実績が削除される
    try {
      const separateRows = selectEq
        .filter((eq) => eq.planKizaiQty !== 0 || eq.planYobiQty !== 0)
        .flatMap((eq) => {
          const moto = juchuKizaiMeisaiList.find((d) => d.dspOrdNum === eq.dspOrdNum);
          return moto ? [{ eq, moto, remainQty: moto.planQty - eq.planQty }] : [];
        });
      // 全数の分離：分離元の伝票（全作業区分・全場所）と実績がまとめて削除されるので、場所を問わず数える
      const allTargets = separateRows
        .filter((r) => r.moto.planKizaiQty - r.eq.planKizaiQty === 0 && r.moto.planYobiQty - r.eq.planYobiQty === 0)
        .map((r) => r.eq);
      // 一部の分離：予定数が変わるのは今の出庫場所の本番の伝票と、事前数を合計数まで下げる場合の事前の伝票だけ
      const partialTargets = separateRows
        .filter((r) => !allTargets.includes(r.eq))
        .flatMap(({ moto, remainQty }) => {
          const target = {
            juchuKizaiMeisaiId: moto.juchuKizaiMeisaiId,
            kizaiId: moto.kizaiId,
            shozokuId: moto.shozokuId,
          };
          return [
            { ...target, jizen: false },
            ...(moto.jizenDat && (moto.jizenQty ?? 0) > remainQty ? [{ ...target, jizen: true }] : []),
          ];
        });
      const [partialCount, allCount] = await Promise.all([
        getPlanChangedResultCount(juchuHeadData.juchuHeadId, getValues('juchuKizaiHeadId'), partialTargets),
        getShukoResultKizaiCount(allTargets),
      ]);

      if (partialCount > 0 || allCount > 0) {
        // ダイアログを表示し、ユーザーが「分離」か「戻る」を押すまでここで待機する
        const isConfirmed = await handleSeparationConfirmOpen(partialCount, allCount);
        if (!isConfirmed) {
          setIsProcessing(false);
          return;
        }
      }
    } catch (e) {
      setIsProcessing(false);
      setSnackBarMessage('作業確認に失敗しました');
      setSnackBarOpen(true);
      return;
    }

    // ユーザー名
    const userNam = user.name;

    // 受注機材ヘッダー（分離先）
    // 分離先は分離する明細のみを持つため、その合計から割引金額（確定）を再計算する
    const newJuchuKizaiHead = {
      ...getValues(),
      headNam: headNam,
      nebikiAmt: calcNebikiAmt(selectEq, getValues('juchuHonbanbiQty'), getValues('nebikiRat')),
    };

    // 機材id
    const ids = [...new Set(selectEq.map((d) => d.kizaiId))];
    // 移動対象機材
    const idoData = idoJuchuKizaiMeisaiList.filter((d) => ids.includes(d.kizaiId) && !d.delFlag && d.sagyoDenDat);
    // 選択された機材に対する移動データ
    const selectIdoList = idoData
      .filter((d) => ids.includes(d.kizaiId))
      .map((d) => ({ ...d, planKizaiQty: 0, planYobiQty: 0, planQty: 0 }));

    const sum = selectEq
      .filter((d) => !d.delFlag)
      .reduce((acc, current) => {
        const key = current.kizaiId;
        const currentTotals = acc.get(key) ?? { planKizaiQty: 0, planYobiQty: 0, planQty: 0 };
        currentTotals.planKizaiQty += current.planKizaiQty;
        currentTotals.planYobiQty += current.planYobiQty;
        currentTotals.planQty += current.planQty;

        acc.set(key, currentTotals);

        return acc;
      }, new Map<number, { planKizaiQty: number; planYobiQty: number; planQty: number }>());

    // 移動データの数値更新
    const idoList = selectIdoList.map((d) =>
      sum.get(d.kizaiId)
        ? {
            ...d,
            planKizaiQty: sum.get(d.kizaiId)!.planKizaiQty,
            planYobiQty: sum.get(d.kizaiId)!.planYobiQty,
            planQty: sum.get(d.kizaiId)!.planQty,
          }
        : { ...d, delFlag: true }
    );

    // 元データ更新
    const updateJuchuKizaiMeisaiList = juchuKizaiMeisaiList.map((data) => {
      const eq = selectEq.find((d) => d.dspOrdNum === data.dspOrdNum);
      if (!eq) return data;

      const planKizaiQty = data.planKizaiQty - eq.planKizaiQty;
      const planYobiQty = data.planYobiQty - eq.planYobiQty;

      return {
        ...data,
        planKizaiQty,
        planYobiQty,
        planQty: data.planQty - eq.planQty,
        // 受注数、予備数が両方0になった場合は削除
        delFlag: planKizaiQty === 0 && planYobiQty === 0,
      };
    });

    // コンテナは出庫明細で管理するため分離の対象にしない（分離元のコンテナはそのまま残す）
    const updateJuchuContainerMeisaiList = juchuContainerMeisaiList;

    const updateIdoJuchuKizaiMeisaiList = idoData.map((data) => {
      const ido = idoList.find((d) => d.kizaiId === data.kizaiId);
      if (!ido) return data;

      const planKizaiQty = data.planKizaiQty - ido.planKizaiQty;
      const planYobiQty = data.planYobiQty - ido.planYobiQty;

      return {
        ...data,
        planKizaiQty,
        planYobiQty,
        planQty: data.planQty - ido.planQty,
        // 受注数、予備数が両方0になった場合は削除
        delFlag: planKizaiQty === 0 && planYobiQty === 0,
      };
    });

    // 受注機材ヘッダー（分離元）
    // 分離元は残った明細の合計から割引金額（確定）を再計算する
    const motoNebikiAmt = calcNebikiAmt(
      updateJuchuKizaiMeisaiList,
      getValues('juchuHonbanbiQty'),
      getValues('nebikiRat')
    );
    const motoJuchuKizaiHead = { ...getValues(), nebikiAmt: motoNebikiAmt };

    // 分離処理
    const newJuchuKizaiHeadId = await juchuMeisaiSeparation(
      newJuchuKizaiHead,
      motoJuchuKizaiHead,
      shukoDate,
      nyukoDate,
      dateRange,
      selectEq,
      selectCtn,
      idoList,
      updateJuchuKizaiMeisaiList,
      updateJuchuContainerMeisaiList,
      updateIdoJuchuKizaiMeisaiList,
      juchuHonbanbiList,
      userNam
    );

    if (newJuchuKizaiHeadId) {
      // 削除された明細を除いた状態に更新
      // 準備数が分離後の合計数を超えた明細は、サーバー側で合計数まで下げているので画面も合わせる
      const beforeRemainList = updateJuchuKizaiMeisaiList.filter((data) => !data.delFlag);
      const remainJuchuKizaiMeisaiList = beforeRemainList.map((data) =>
        data.jizenDat && (data.jizenQty ?? 0) > data.planQty ? { ...data, jizenQty: data.planQty } : data
      );
      // 分離対象外の移動明細を残したまま、分離対象の移動明細のみ差し替える
      const updateIdoMap = new Map(updateIdoJuchuKizaiMeisaiList.map((data) => [data.kizaiId, data]));
      const remainIdoJuchuKizaiMeisaiList = idoJuchuKizaiMeisaiList
        .map((data) => updateIdoMap.get(data.kizaiId) ?? data)
        .filter((data) => !data.delFlag);
      // 在庫テーブルは表示中の機材明細と同じ並びのため、削除された明細のindexを除く
      let visibleIndex = 0;
      const deleteStockIndexes: number[] = [];
      juchuKizaiMeisaiList.forEach((data, i) => {
        if (data.delFlag) return;
        if (updateJuchuKizaiMeisaiList[i].delFlag) {
          deleteStockIndexes.push(visibleIndex);
        }
        visibleIndex++;
      });

      // 分離元の内容はサーバー側で保存済みのため、再計算した割引金額（確定）を新しい基準として反映する
      nebikiSyncedRef.current = false;
      reset(motoJuchuKizaiHead);

      setOriginJuchuKizaiMeisaiList(remainJuchuKizaiMeisaiList);
      setJuchuKizaiMeisaiList(remainJuchuKizaiMeisaiList);
      setOriginJuchuContainerMeisaiList(updateJuchuContainerMeisaiList);
      setJuchuContainerMeisaiList(updateJuchuContainerMeisaiList);
      setOriginIdoJuchuKizaiMeisaiList(remainIdoJuchuKizaiMeisaiList);
      setIdoJuchuKizaiMeisaiList(remainIdoJuchuKizaiMeisaiList);
      if (deleteStockIndexes.length > 0) {
        setOriginEqStockList((prev) => prev.filter((_, index) => !deleteStockIndexes.includes(index)));
        setEqStockList((prev) => prev.filter((_, index) => !deleteStockIndexes.includes(index)));
      }
      // 準備数を下げた分、準備日〜出庫日の前日の在庫を戻す
      applyJizenStockDiff(remainJuchuKizaiMeisaiList, beforeRemainList, true);

      setSeparationDialogOpen(false);
      setSnackBarMessage('分離しました');
      setSnackBarOpen(true);
      openOrFocusTab(`/eq-main-order-detail/${juchuHeadData.juchuHeadId}/${newJuchuKizaiHeadId}/view`);
    } else {
      setSnackBarMessage('分離に失敗しました');
      setSnackBarOpen(true);
    }
    setIsProcessing(false);
  };

  // 並び替えダイアログ開
  const handleOpenSortDialog = async () => {
    if (isProcessing) return;
    setIsProcessing(true);

    try {
      const lockResult = await lock();

      if (lockResult) {
        setSortDialogOpen(true);
      }
    } catch (e) {
      setSnackBarMessage('サーバー接続エラー');
      setSnackBarOpen(true);
    } finally {
      setIsProcessing(false);
    }
  };

  // 並び替えダイアログ閉
  const handleCloseSortDialog = async () => {
    if (isProcessing) return;
    setIsProcessing(true);

    setSortDialogOpen(false);
    setIsProcessing(false);
  };

  /**
   * 並び替え処理
   * @param updatedMeisaiList 並び替え後の明細リスト
   */
  const handleSortConfirmed = async (updatedMeisaiList: JuchuKizaiMeisaiValues[]) => {
    if (isProcessing) return;
    setIsProcessing(true);
    setSortDialogOpen(false);

    try {
      const lockResult = await lock();
      if (lockResult) {
        setJuchuKizaiMeisaiList(updatedMeisaiList);
        setEqStockList((prev) => {
          const map = Object.fromEntries(prev.map((b) => [b[0].kizaiId, b]));
          return updatedMeisaiList.filter((d) => !d.delFlag).map((d) => map[d.kizaiId]);
        });
      }
    } catch (e) {
      setSnackBarMessage('サーバー接続エラー');
      setSnackBarOpen(true);
    } finally {
      setIsProcessing(false);
    }
  };

  // 本番日入力ダイアログ開
  /**
   * useEffect
   */
  useEffect(() => {
    const getData = async () => {
      setIsDetailLoading(true);
      // 受注機材ヘッダーデータ
      const juchuKizaiHeadData = getValues();

      try {
        // 出庫日
        const shukoDate = getShukoDate(
          juchuKizaiHeadData.kicsShukoDat && new Date(juchuKizaiHeadData.kicsShukoDat),
          juchuKizaiHeadData.yardShukoDat && new Date(juchuKizaiHeadData.yardShukoDat)
        );
        // 入庫日
        const nyukoDate = getNyukoDate(
          juchuKizaiHeadData.kicsNyukoDat && new Date(juchuKizaiHeadData.kicsNyukoDat),
          juchuKizaiHeadData.yardNyukoDat && new Date(juchuKizaiHeadData.yardNyukoDat)
        );

        // 出庫日から入庫日
        const dateRange = getRange(shukoDate, nyukoDate);

        // 受注機材明細データ、移動受注機材明細データ、受注コンテナ明細データ、機材在庫データ
        const {
          juchuKizaiMeisaiData,
          idoJuchuKizaiMeisaiData,
          juchuContainerMeisaiData,
          eqStockData: updatedEqStockData,
        } = await fetchDetailData(juchuKizaiHeadData.juchuHeadId, juchuKizaiHeadData.juchuKizaiHeadId, shukoDate);

        setOriginJuchuKizaiMeisaiList(juchuKizaiMeisaiData ?? []);
        setJuchuKizaiMeisaiList(juchuKizaiMeisaiData ?? []);
        setOriginIdoJuchuKizaiMeisaiList(idoJuchuKizaiMeisaiData);
        setIdoJuchuKizaiMeisaiList(idoJuchuKizaiMeisaiData);
        setOriginJuchuContainerMeisaiList(juchuContainerMeisaiData);
        setJuchuContainerMeisaiList(juchuContainerMeisaiData);
        setShukoDate(shukoDate);
        setNyukoDate(nyukoDate);
        setSelectDate(shukoDate ?? new Date());
        setDateRange(dateRange);
        setOriginEqStockList(updatedEqStockData);
        setEqStockList(updatedEqStockData);
      } catch (e) {
        setIsError(e instanceof Error ? e : new Error(String(e)));
      }
      setIsDetailLoading(false);
    };
    if (saveKizaiHead && user && user.permission.juchu !== permission.none) {
      getData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!user) return;
    const asyncProcess = async () => {
      try {
        const lockData = await lockCheck(LOCK_SHUBETU.juchuHead, juchuHeadData.juchuHeadId, user.name, user.email);
        setLockData(lockData);
        if (lockData) {
          setEdit(false);
        }
      } catch (e) {
        setIsError(e instanceof Error ? e : new Error(String(e)));
      }
      setIsLoading(false);
    };

    if (user?.permission.juchu === permission.juchu_ref) setEdit(false);

    if (props.edit && user?.permission.juchu && !!(user?.permission.juchu & permission.juchu_upd)) {
      asyncProcess();
    } else {
      setIsLoading(false);
    }

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  // 割引金額（確定）を、金額の元になる項目（機材数量・割引率・本番日数）の編集に追従させる。
  // useEffectは初期表示でも必ず発火し、明細はクライアント側で非同期取得するためpriceTotalは
  // 「0→実値」と必ず変化する。そのため「値が変化したか」だけでは初期表示とユーザー編集を区別できず、
  // 保存済みの割引金額（率と無関係に手入力された定額割引など）を初期表示時に上書きしてしまう。
  // よって保存済みデータ（originPriceBase・defaultValues）と比較して編集の有無を判定する。
  // 一度でも編集されたらnebikiSyncedRefで追従を有効にし続けることで、割引率を元の値に戻した場合も
  // 手入力値ではなく自動計算値になる（解除は保存済みデータを読み直すresetのタイミング）。
  // ※nebikiAmtは手入力も可能なため依存に含めない（含めると手入力した値が即座に上書きされる）
  useEffect(() => {
    // データ読み込み中はフォーム（defaultValues）と明細（origin）の更新タイミングがずれるため判定しない。
    // 特に保存後の再取得ではreset(data)の後に明細の再取得をawaitしており、その間は
    // 保存前のoriginと比較され「編集あり」と誤判定されてしまう。
    if (isLoading || isDetailLoading) return;

    if (
      priceBase !== originPriceBase ||
      nebikiRat !== defaultValues?.nebikiRat ||
      juchuHonbanbiQty !== defaultValues?.juchuHonbanbiQty
    ) {
      nebikiSyncedRef.current = true;
    }
    if (!nebikiSyncedRef.current) return;

    // 既に一致している場合はsetValueを呼ばない。
    // 呼んでしまうとshouldDirtyにより、何も編集していなくても未保存扱いになってしまう。
    if ((nebikiAmt ?? 0) === waribikiRatAmt) return;
    setValue('nebikiAmt', waribikiRatAmt, { shouldDirty: true, shouldValidate: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    priceBase,
    originPriceBase,
    nebikiRat,
    juchuHonbanbiQty,
    waribikiRatAmt,
    defaultValues,
    isLoading,
    isDetailLoading,
  ]);

  useEffect(() => {
    const dirty = isDirty || otherDirty ? true : false;
    setIsDirty(dirty);
  }, [isDirty, otherDirty, setIsDirty]);

  useEffect(() => {
    const filterJuchuKizaiMeisaiList = juchuKizaiMeisaiList.filter((data) => !data.delFlag);
    const filterJuchuContainerMeisaiList = juchuContainerMeisaiList.filter((data) => !data.delFlag);
    if (
      JSON.stringify(originJuchuKizaiMeisaiList) === JSON.stringify(filterJuchuKizaiMeisaiList) &&
      JSON.stringify(originJuchuContainerMeisaiList) === JSON.stringify(filterJuchuContainerMeisaiList)
    ) {
      setOtherDirty(false);
    } else {
      setOtherDirty(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [juchuKizaiMeisaiList, juchuContainerMeisaiList]);

  useEffect(() => {
    eqStockListRef.current = eqStockList;
  }, [eqStockList]);

  // 同期スクロール
  useSyncScroll(leftRef, rightRef, [juchuKizaiMeisaiList, isLoading, isDetailLoading]);

  useEffect(() => {
    // 機材idをキーとして受注数、予備数、合計数の各合計値算出
    const sum = juchuKizaiMeisaiList
      .filter((d) => !d.delFlag)
      .reduce((acc, current) => {
        const key = current.kizaiId;
        const currentTotals = acc.get(key) ?? { planKizaiQty: 0, planYobiQty: 0, planQty: 0 };
        currentTotals.planKizaiQty += current.planKizaiQty;
        currentTotals.planYobiQty += current.planYobiQty;
        currentTotals.planQty += current.planQty;

        acc.set(key, currentTotals);

        return acc;
      }, new Map<number, { planKizaiQty: number; planYobiQty: number; planQty: number }>());

    setIdoJuchuKizaiMeisaiList((prev) =>
      prev.map((d) => {
        const s = sum.get(d.kizaiId);
        if (s && !d.delFlag) {
          if (d.planKizaiQty === s.planKizaiQty && d.planYobiQty === s.planYobiQty && d.planQty === s.planQty) {
            return d;
          }
          return {
            ...d,
            planKizaiQty: s.planKizaiQty,
            planYobiQty: s.planYobiQty,
            planQty: s.planQty,
          };
        }
        if (!s && !d.delFlag) {
          return { ...d, delFlag: true };
        }
        return d;
      })
    );
  }, [getValues, juchuKizaiMeisaiList]);

  if (isError) throw isError;

  return (
    <>
      {isLoading ? (
        <LoadingOverlay />
      ) : (
        <Container disableGutters sx={{ minWidth: '100%', pb: 10 }} maxWidth={'xl'}>
          <form onSubmit={handleSubmit(onSubmit, onInvalid)}>
            <Box display={'flex'} justifyContent={'space-between'} mb={1}>
              <Grid2 container alignItems={'center'} spacing={2}>
                {shukoFixFlag && nyukoFixFlag ? (
                  <Box display={'flex'} alignItems={'center'}>
                    <Typography>出発、到着済</Typography>
                  </Box>
                ) : shukoFixFlag ? (
                  <Box display={'flex'} alignItems={'center'}>
                    <Typography>出発済</Typography>
                  </Box>
                ) : (
                  <></>
                )}
                {saveKizaiHead && (kicsShukoDat || yardShukoDat) && (
                  <Grid2 container alignItems={'center'} spacing={1}>
                    {yardShukoDat && (
                      <Button onClick={() => openShukoDetail(BASHO_ID.yard, yardShukoDat)} disabled={!canRefNyushuko}>
                        出庫明細Y
                      </Button>
                    )}
                    {kicsShukoDat && (
                      <Button onClick={() => openShukoDetail(BASHO_ID.kics, kicsShukoDat)} disabled={!canRefNyushuko}>
                        出庫明細K
                      </Button>
                    )}
                  </Grid2>
                )}
              </Grid2>
              <Grid2 container spacing={4}>
                {lockData && (
                  <Grid2 container alignItems={'center'} spacing={2}>
                    <Typography>{lockData.addDat && toJapanTimeString(new Date(lockData.addDat))}</Typography>
                    <Typography>{lockData.addUser}</Typography>
                    <Typography>編集中</Typography>
                  </Grid2>
                )}
                <Grid2 container display={saveKizaiHead ? 'flex' : 'none'} alignItems={'center'} spacing={1}>
                  {!edit ? <Typography>閲覧モード</Typography> : <Typography>編集モード</Typography>}
                  <Button disabled={!!lockData || user?.permission.juchu === permission.juchu_ref} onClick={handleEdit}>
                    変更
                  </Button>
                </Grid2>
                <Button onClick={back}>
                  <Box display={'flex'} alignItems={'center'}>
                    <ArrowLeftIcon fontSize="small" />
                    受注
                  </Box>
                </Button>
              </Grid2>
            </Box>
            {/*-------受注ヘッダー-------*/}
            <Accordion
              expanded={juchuHeadExpanded}
              onChange={() => setJuchuHeadExpanded(!juchuHeadExpanded)}
              sx={{
                marginTop: 2,
                borderRadius: 1,
                overflow: 'hidden',
              }}
              variant="outlined"
            >
              <AccordionSummary
                expandIcon={<ExpandMoreIcon />}
                component="div"
                sx={{
                  minHeight: '30px',
                  maxHeight: '30px',
                  '&.Mui-expanded': {
                    minHeight: '30px',
                    maxHeight: '30px',
                  },
                }}
              >
                <Box display="flex" justifyContent="space-between" alignItems="center" width="100%">
                  <Grid2 container display="flex" justifyContent="space-between" spacing={2}>
                    <Typography>受注ヘッダー</Typography>
                    <Grid2 container display={juchuHeadExpanded ? 'none' : 'flex'} spacing={2}>
                      <Typography>公演名</Typography>
                      <Typography>{juchuHeadData.koenNam}</Typography>
                    </Grid2>
                  </Grid2>
                </Box>
              </AccordionSummary>
              <AccordionDetails sx={{ padding: 0 }}>
                <Divider />
                <Grid2 container>
                  <Grid2 size={{ xs: 12, sm: 12, md: 5 }}>
                    <Box sx={styles.container}>
                      <Typography marginRight={8} whiteSpace="nowrap">
                        受注番号
                      </Typography>
                      <TextField value={juchuHeadData.juchuHeadId} disabled sx={{ width: 120 }}></TextField>
                    </Box>
                    <Box sx={styles.container}>
                      <Typography mr={2}>受注ステータス</Typography>
                      <FormControl size="small" sx={{ width: 160 }}>
                        <Select value={juchuHeadData.juchuSts} disabled>
                          <MenuItem value={0}>入力中</MenuItem>
                          <MenuItem value={1}>仮受注</MenuItem>
                          <MenuItem value={2}>処理中</MenuItem>
                          <MenuItem value={3}>確定</MenuItem>
                          <MenuItem value={4}>貸出済み</MenuItem>
                          <MenuItem value={5}>返却済み</MenuItem>
                          <MenuItem value={9}>受注キャンセル</MenuItem>
                        </Select>
                      </FormControl>
                    </Box>
                    <Box sx={styles.container}>
                      <Typography marginRight={10} whiteSpace="nowrap">
                        受注日
                      </Typography>
                      <FormDateX sx={{ width: 160 }} value={juchuHeadData.juchuDat} disabled notClearable />
                    </Box>
                    <Box sx={styles.container}>
                      <Typography marginRight={10} whiteSpace="nowrap">
                        入力者
                      </Typography>
                      <TextField value={juchuHeadData.nyuryokuUser} disabled></TextField>
                    </Box>
                  </Grid2>
                  <Grid2 size={{ xs: 12, sm: 12, md: 7 }}>
                    <Box sx={styles.container}>
                      <Typography marginRight={5} whiteSpace="nowrap">
                        公演名
                      </Typography>
                      <TextField value={juchuHeadData.koenNam} disabled fullWidth></TextField>
                    </Box>
                    <Box sx={styles.container}>
                      <Typography marginRight={3} whiteSpace="nowrap">
                        公演場所
                      </Typography>
                      <TextField
                        value={juchuHeadData.koenbashoNam ? juchuHeadData.koenbashoNam : ''}
                        disabled
                        fullWidth
                      ></TextField>
                    </Box>
                    <Box sx={styles.container}>
                      <Typography marginRight={7} whiteSpace="nowrap">
                        顧客
                      </Typography>
                      <TextField value={juchuHeadData.kokyaku.kokyakuNam} disabled fullWidth></TextField>
                    </Box>
                    <Box sx={styles.container}>
                      <Typography marginRight={5} whiteSpace="nowrap">
                        割引率
                      </Typography>
                      <TextField
                        value={juchuHeadData.nebikiRat ? `${juchuHeadData.nebikiRat} %` : ''}
                        disabled
                        sx={{ width: 120 }}
                      ></TextField>
                    </Box>
                  </Grid2>
                </Grid2>
              </AccordionDetails>
            </Accordion>
            {/*-------受注機材ヘッダー-------*/}
            <Accordion
              expanded={juchuKizaiHeadExpanded}
              onChange={() => setJuchuKizaiHeadExpanded(!juchuKizaiHeadExpanded)}
              sx={{
                marginTop: 2,
                borderRadius: 1,
                overflow: 'hidden',
              }}
              variant="outlined"
            >
              <AccordionSummary
                expandIcon={<ExpandMoreIcon />}
                component="div"
                sx={{
                  minHeight: '30px',
                  maxHeight: '30px',
                  '&.Mui-expanded': {
                    minHeight: '30px',
                    maxHeight: '30px',
                  },
                }}
              >
                <Box display="flex" alignItems={'center'} justifyContent="space-between" width={'100%'}>
                  <Grid2 container display="flex" justifyContent="space-between" spacing={2}>
                    <Typography>受注機材ヘッダー</Typography>
                    <Grid2 container display={juchuKizaiHeadExpanded ? 'none' : 'flex'} spacing={2}>
                      <Typography>受注明細名</Typography>
                      <Typography>{getValues('headNam')}</Typography>
                    </Grid2>
                  </Grid2>
                </Box>
              </AccordionSummary>
              <AccordionDetails sx={{ padding: 0 }}>
                <Divider />
                <Grid2 container alignItems="baseline" spacing={1} py={1} px={2}>
                  <Typography>受注明細名</Typography>
                  <TextFieldElement
                    name="headNam"
                    control={control}
                    disabled={!edit}
                    sx={{ width: 400 }}
                  ></TextFieldElement>
                </Grid2>
                <Grid2 container alignItems="baseline" spacing={2} py={1} px={2}>
                  <Grid2 container direction={'column'} spacing={1}>
                    <Grid2 sx={styles.grid2Row}>
                      <Typography mr={3}>機材合計</Typography>
                      <TextField
                        value={`¥${priceTotal.toLocaleString()}`}
                        type="text"
                        sx={{
                          width: 150,
                          '& .MuiInputBase-input': {
                            textAlign: 'right',
                          },
                        }}
                        disabled
                      />
                      <Typography mx={1}>割引率</Typography>
                      <Controller
                        name="nebikiRat"
                        control={control}
                        render={({ field, fieldState }) => (
                          <TextField
                            {...field}
                            value={
                              isNebikiRatEditing
                                ? (field.value ?? '')
                                : field.value !== null && !isNaN(field.value)
                                  ? `${Number(field.value).toLocaleString()} %`
                                  : ''
                            }
                            type="text"
                            onFocus={(e) => {
                              setIsNebikiRatEditing(true);
                              const rawValue = e.target.value.replace(/[%,]/g, '');
                              e.target.value = rawValue;
                            }}
                            onBlur={(e) => {
                              const rawValue = e.target.value.replace(/[%,]/g, '');
                              const numericValue = Number(rawValue);
                              field.onChange(numericValue);
                              setIsNebikiRatEditing(false);
                            }}
                            onChange={(e) => {
                              const raw = e.target.value.replace(/[^\d]/g, '');
                              if (/^\d*$/.test(raw)) {
                                field.onChange(Number(raw));
                                e.target.value = raw;
                              }
                            }}
                            sx={{
                              width: 80,
                              '.MuiOutlinedInput-notchedOutline': {
                                borderColor: fieldState.error?.message && 'red',
                              },
                              '.Mui-focused .MuiOutlinedInput-notchedOutline': {
                                borderColor: fieldState.error?.message && 'red',
                              },
                              '&:hover .MuiOutlinedInput-notchedOutline': {
                                borderColor: fieldState.error?.message && 'red',
                              },
                              '& .MuiInputBase-input': {
                                textAlign: 'right',
                              },
                              '.MuiFormHelperText-root': {
                                color: 'red',
                              },
                            }}
                            helperText={fieldState.error?.message}
                            disabled={!edit}
                          />
                        )}
                      />
                    </Grid2>
                  </Grid2>

                  <Grid2 container direction={'column'} spacing={1} size={{ sm: 12, md: 'grow' }}>
                    <Grid2 container width={'100%'} spacing={2}>
                      <Grid2 size={'grow'} sx={styles.grid2Row} justifyContent={{ sm: 'start', md: 'end' }}>
                        <Typography>割引率（金額）</Typography>
                        <TextField
                          value={`¥${waribikiRatAmt.toLocaleString()}`}
                          type="text"
                          sx={{
                            width: 150,
                            '& .MuiInputBase-input': {
                              textAlign: 'right',
                            },
                          }}
                          disabled
                        />
                      </Grid2>
                      <Grid2 size={6} sx={styles.grid2Row}>
                        <Typography mr={2}>割引後金額（割引率）</Typography>
                        <TextField
                          value={`¥${(priceTotal - waribikiRatAmt).toLocaleString()}`}
                          type="text"
                          sx={{
                            width: 150,
                            '& .MuiInputBase-input': {
                              textAlign: 'right',
                            },
                          }}
                          disabled
                        />
                      </Grid2>
                    </Grid2>
                    <Grid2 container width={'100%'} spacing={2}>
                      <Grid2 size={'grow'} sx={styles.grid2Row} justifyContent={{ sm: 'start', md: 'end' }}>
                        <Typography>割引金額（確定）</Typography>
                        <Controller
                          name="nebikiAmt"
                          control={control}
                          rules={{ required: '入力してください' }}
                          render={({ field, fieldState }) => (
                            <TextField
                              {...field}
                              value={
                                isNebikiAmtEditing
                                  ? (field.value ?? '')
                                  : field.value !== null && field.value !== undefined && !isNaN(field.value)
                                    ? `¥${Number(field.value).toLocaleString()}`
                                    : ''
                              }
                              type="text"
                              onFocus={(e) => {
                                setIsNebikiAmtEditing(true);
                                const rawValue = e.target.value.replace(/[¥,]/g, '');
                                e.target.value = rawValue;
                              }}
                              onBlur={(e) => {
                                const rawValue = e.target.value.replace(/[¥,]/g, '');
                                const numericValue = Number(rawValue);
                                field.onChange(numericValue);
                                setIsNebikiAmtEditing(false);
                              }}
                              onChange={(e) => {
                                const raw = e.target.value.replace(/[^\d]/g, '');
                                if (/^\d*$/.test(raw)) {
                                  field.onChange(Number(raw));
                                  e.target.value = raw;
                                }
                              }}
                              sx={{
                                width: 150,
                                '.MuiOutlinedInput-notchedOutline': {
                                  borderColor: fieldState.error?.message && 'red',
                                },
                                '.Mui-focused .MuiOutlinedInput-notchedOutline': {
                                  borderColor: fieldState.error?.message && 'red',
                                },
                                '&:hover .MuiOutlinedInput-notchedOutline': {
                                  borderColor: fieldState.error?.message && 'red',
                                },
                                '& .MuiInputBase-input': {
                                  textAlign: 'right',
                                },
                                '.MuiFormHelperText-root': {
                                  color: 'red',
                                },
                              }}
                              helperText={fieldState.error?.message}
                              disabled={!edit}
                            />
                          )}
                        />
                      </Grid2>
                      <Grid2 size={6} sx={styles.grid2Row}>
                        <Typography>割引後金額（割引金額）</Typography>
                        <TextField
                          value={nebikiAftAmt ? `¥${nebikiAftAmt.toLocaleString()}` : '¥0'}
                          type="text"
                          sx={{
                            width: 150,
                            '& .MuiInputBase-input': {
                              textAlign: 'right',
                            },
                          }}
                          disabled
                        />
                      </Grid2>
                    </Grid2>
                  </Grid2>
                </Grid2>
                <Grid2 container p={2} spacing={2}>
                  <Grid2 width={350}>
                    <Typography>出庫日時</Typography>
                    <Grid2 sx={styles.grid2Row}>
                      <TextField defaultValue={'K'} disabled sx={{ width: '10%', minWidth: 50 }} />
                      <Controller
                        name="kicsShukoDat"
                        control={control}
                        render={({ field, fieldState }) => (
                          <Box sx={styles.grid2Row}>
                            <DateTime
                              value={field.value}
                              onChange={(newDate) =>
                                newDate === null ? handleKicsClear() : handleKicsShukoChange(newDate)
                              }
                              onCommit={handleKicsShukoCommit}
                              error={!!fieldState.error}
                              helperText={fieldState.error?.message}
                              disabled={!edit || shukoFixFlag}
                            />
                            <Button
                              onClick={() =>
                                openOrFocusTab(
                                  `/vehicle-order-detail/${juchuHeadData.juchuHeadId}/0/edit?kbn=1&date=${field.value?.toISOString()}&basho=1`
                                )
                              }
                              disabled={!field.value ? true : false || !edit || shukoFixFlag}
                            >
                              車両
                            </Button>
                          </Box>
                        )}
                      />
                    </Grid2>
                    <Grid2 sx={styles.grid2Row}>
                      <TextField defaultValue={'Y'} disabled sx={{ width: '10%', minWidth: 50 }} />
                      <Controller
                        name="yardShukoDat"
                        control={control}
                        render={({ field, fieldState }) => (
                          <Box sx={styles.grid2Row}>
                            <DateTime
                              value={field.value}
                              onChange={(newDate) =>
                                newDate === null ? handleYardClear() : handleYardShukoChange(newDate)
                              }
                              onCommit={handleYardShukoCommit}
                              error={!!fieldState.error}
                              helperText={fieldState.error?.message}
                              disabled={!edit || shukoFixFlag}
                            />
                            <Button
                              onClick={() =>
                                openOrFocusTab(
                                  `/vehicle-order-detail/${juchuHeadData.juchuHeadId}/0/edit?kbn=1&date=${field.value?.toISOString()}&basho=2`
                                )
                              }
                              disabled={!field.value ? true : false || !edit || shukoFixFlag}
                            >
                              車両
                            </Button>
                          </Box>
                        )}
                      />
                    </Grid2>
                  </Grid2>
                  <Grid2 size={'auto'}>
                    <Typography>入庫日時</Typography>
                    <Grid2 sx={styles.grid2Row}>
                      <TextField defaultValue={'K'} disabled sx={{ width: '10%', minWidth: 50 }} />
                      <Controller
                        name="kicsNyukoDat"
                        control={control}
                        render={({ field, fieldState }) => (
                          <Box sx={styles.grid2Row}>
                            <DateTime
                              value={field.value}
                              onChange={(newDate) => {
                                if (newDate === null) {
                                  field.onChange(null);
                                  trigger(NYUSHUKO_DATE_FIELDS);
                                  return;
                                }
                                handleKicsNyukoChange(newDate);
                              }}
                              onCommit={handleKicsNyukoCommit}
                              error={!!fieldState.error}
                              helperText={fieldState.error?.message}
                              disabled={!edit || nyukoFixFlag}
                            />
                            <Button
                              onClick={() =>
                                openOrFocusTab(
                                  `/vehicle-order-detail/${juchuHeadData.juchuHeadId}/0/edit?kbn=2&date=${field.value?.toISOString()}&basho=1`
                                )
                              }
                              disabled={!field.value ? true : false || !edit || nyukoFixFlag}
                            >
                              車両
                            </Button>
                          </Box>
                        )}
                      />
                    </Grid2>
                    <Grid2 sx={styles.grid2Row}>
                      <TextField defaultValue={'Y'} disabled sx={{ width: '10%', minWidth: 50 }} />
                      <Controller
                        name="yardNyukoDat"
                        control={control}
                        render={({ field, fieldState }) => (
                          <Box sx={styles.grid2Row}>
                            <DateTime
                              value={field.value}
                              onChange={(newDate) => {
                                if (newDate === null) {
                                  field.onChange(null);
                                  trigger(NYUSHUKO_DATE_FIELDS);
                                  return;
                                }
                                handleYardNyukoChange(newDate);
                              }}
                              onCommit={handleYardNyukoCommit}
                              error={!!fieldState.error}
                              helperText={fieldState.error?.message}
                              disabled={!edit || nyukoFixFlag}
                            />
                            <Button
                              onClick={() =>
                                openOrFocusTab(
                                  `/vehicle-order-detail/${juchuHeadData.juchuHeadId}/0/edit?kbn=2&date=${field.value?.toISOString()}&basho=2`
                                )
                              }
                              disabled={!field.value ? true : false || !edit || nyukoFixFlag}
                            >
                              車両
                            </Button>
                          </Box>
                        )}
                      />
                    </Grid2>
                  </Grid2>
                </Grid2>
                <Box display={'flex'} p={2}>
                  <Grid2 container alignItems="center" spacing={1}>
                    <Typography>本番日数</Typography>
                    <TextFieldElement
                      name="juchuHonbanbiQty"
                      control={control}
                      type="number"
                      sx={{
                        minWidth: '60px',
                        maxWidth: '80px',
                        '& .MuiInputBase-input': {
                          textAlign: 'right',
                        },
                        '& input[type=number]::-webkit-inner-spin-button': {
                          WebkitAppearance: 'none',
                          margin: 0,
                        },
                      }}
                      slotProps={{ input: { readOnly: true } }}
                      disabled={!edit}
                    ></TextFieldElement>
                    <Typography>日</Typography>
                  </Grid2>
                </Box>
                <Box display={'flex'} alignItems="center" p={2}>
                  <Typography mr={2}>メモ</Typography>
                  <TextFieldElement
                    name="mem"
                    control={control}
                    multiline
                    rows={3}
                    fullWidth
                    disabled={!edit}
                  ></TextFieldElement>
                </Box>
              </AccordionDetails>
            </Accordion>
            {/** 固定ボタン 保存＆ページトップ */}
            <Box position={'fixed'} zIndex={1050} bottom={25} right={25} alignItems={'center'}>
              <Fab
                variant="extended"
                color="primary"
                type="submit"
                sx={{ mr: 2 }}
                onClick={(e) => {
                  e.stopPropagation();
                }}
                disabled={!edit || isLoading || isDetailLoading}
              >
                <SaveAsIcon sx={{ mr: 1 }} />
                保存
              </Fab>
              <Fab color="primary" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
                <ArrowUpwardIcon />
              </Fab>
            </Box>
          </form>
          {/*-------受注明細(機材)-------*/}
          {saveKizaiHead && (
            <Paper variant="outlined" sx={{ mt: 2, contain: 'layout paint' }}>
              <Box display="flex" justifyContent="space-between" alignItems="center" px={2} height={'30px'}>
                <Typography>受注明細(機材)</Typography>
                <Grid2 container spacing={2}>
                  <Button
                    disabled={
                      juchuKizaiMeisaiList.filter((d) => !d.delFlag).length === 0 ||
                      isLoading ||
                      isDetailLoading ||
                      !!lockData ||
                      user?.permission.juchu === permission.juchu_ref
                    }
                    onClick={handleOpenCopyDialog}
                  >
                    <ContentCopyIcon fontSize="small" />
                    コピー
                  </Button>
                  <Button
                    disabled={
                      !edit ||
                      juchuKizaiMeisaiList.filter((d) => !d.delFlag).length === 0 ||
                      shukoFixFlag ||
                      isLoading ||
                      isDetailLoading
                    }
                    onClick={handleOpenSeparationDialog}
                  >
                    <AltRouteIcon fontSize="small" />
                    分離
                  </Button>
                </Grid2>
              </Box>
              <Divider />

              <Dialog open={EqSelectionDialogOpen} fullScreen>
                <EqptSelectionDialog
                  // rank={juchuHeadData.kokyaku.kokyakuRank}
                  eqpts={juchuKizaiMeisaiList}
                  setEqpts={setEqpts}
                  handleCloseDialog={handleCloseEqDialog}
                  lock={lock}
                />
              </Dialog>

              <Dialog
                open={copyDialogOpen}
                slotProps={{
                  paper: {
                    sx: {
                      maxWidth: 'none',
                    },
                  },
                }}
                sx={{ zIndex: 1201 }}
              >
                <CopyDialog
                  juchuKizaiMeisaiList={juchuKizaiMeisaiList.filter((d) => !d.delFlag)}
                  // コンテナは出庫明細で管理するため、コピーの対象にしない
                  juchuContainerMeisaiList={[]}
                  handleCopyConfirmed={handleCopyConfirmed}
                  handleCloseCopyDialog={handleCloseCopyDialog}
                />
              </Dialog>

              <Dialog
                open={separationDialogOpen}
                slotProps={{
                  paper: {
                    sx: {
                      maxWidth: 'none',
                      minWidth: 'none',
                    },
                  },
                }}
                sx={{ zIndex: 1201 }}
              >
                <SeparationDialog
                  juchuKizaiMeisaiList={juchuKizaiMeisaiList.filter((d) => !d.delFlag)}
                  // コンテナは出庫明細で管理するため、分離の対象にしない
                  juchuContainerMeisaiList={[]}
                  handleSeparationConfirmed={handleSeparationConfirmed}
                  handleCloseSeparationDialog={handleCloseSeparationDialog}
                />
              </Dialog>
              {isDetailLoading ? (
                <Loading />
              ) : (
                <>
                  <Box display={'flex'} flexDirection="row" width="100%">
                    <Box
                      sx={{
                        width: {
                          xs: '40%',
                          sm: '40%',
                          md: '40%',
                          lg: 'min-content',
                        },
                        minWidth: juchuKizaiMeisaiList.filter((d) => !d.delFlag).length === 0 ? '40%' : 'none',
                      }}
                    >
                      <Grid2
                        container
                        my={1}
                        mx={1}
                        spacing={2}
                        // 幅が min-content のとき、表が狭い（事前の列を閉じた）とボタンが折り返して表が下がり、右の在庫表と行がずれる。
                        // 折り返さず、ボタンの並びの幅を左側の幅の下限にする
                        sx={{ flexWrap: { lg: 'nowrap' }, '& .MuiButton-root': { whiteSpace: 'nowrap' } }}
                      >
                        <Button disabled={!edit || shukoFixFlag} onClick={handleOpenEqDialog}>
                          <AddIcon fontSize="small" />
                          機材追加
                        </Button>
                        {juchuKizaiMeisaiList.filter((d) => !d.delFlag).length !== 0 && (
                          <Button disabled={!edit || shukoFixFlag} onClick={handleOpenSortDialog}>
                            並び替え
                          </Button>
                        )}
                        {juchuKizaiMeisaiList.filter((d) => !d.delFlag).length !== 0 && (
                          <Button
                            color="error"
                            disabled={
                              !edit ||
                              shukoFixFlag ||
                              juchuKizaiMeisaiList.filter((d) => !d.delFlag && d.selected).length === 0
                            }
                            onClick={handleDelete}
                          >
                            <Delete fontSize="small" />
                            削除
                          </Button>
                        )}
                        {juchuKizaiMeisaiList.filter((d) => !d.delFlag).length !== 0 && (
                          // 編集できて明細を選択しているときは一括設定のダイアログ、それ以外（閲覧・出発済みを含む）は事前の列の開閉
                          // 開閉する事前の列は表の右寄りにあるので、ボタンも右端（表の右端）に寄せる
                          <Button
                            sx={{ ml: 'auto', mr: 1 }}
                            onClick={() =>
                              edit && !shukoFixFlag && juchuKizaiMeisaiList.some((d) => !d.delFlag && d.selected)
                                ? handleOpenJizenDialog()
                                : setShowJizen((prev) => !prev)
                            }
                          >
                            <EventNoteIcon fontSize="small" />
                            事前準備
                          </Button>
                        )}

                        <Dialog open={jizenDialogOpen} sx={{ zIndex: 1201 }}>
                          <JizenDialog
                            selectedLength={juchuKizaiMeisaiList.filter((d) => !d.delFlag && d.selected).length}
                            maxDate={getJizenMaxDat(
                              juchuKizaiMeisaiList.filter((d) => !d.delFlag && d.selected),
                              inputKicsShukoDat,
                              inputYardShukoDat
                            )}
                            handleSet={(jizenDat) => handleJizenConfirmed(jizenDat)}
                            handleClear={() => handleJizenConfirmed(null)}
                            handleClose={() => setJizenDialogOpen(false)}
                          />
                        </Dialog>

                        <Dialog
                          open={sortDialogOpen}
                          slotProps={{
                            paper: {
                              sx: {
                                maxWidth: 'none',
                              },
                            },
                          }}
                          sx={{ zIndex: 1201 }}
                        >
                          <SortDialog
                            juchuKizaiMeisai={juchuKizaiMeisaiList}
                            onClose={handleCloseSortDialog}
                            onSave={handleSortConfirmed}
                          />
                        </Dialog>
                      </Grid2>
                      <Box
                        display={
                          Object.keys(juchuKizaiMeisaiList.filter((d) => !d.delFlag)).length > 0 ? 'block' : 'none'
                        }
                      >
                        <EqTable
                          rows={juchuKizaiMeisaiList}
                          edit={edit}
                          shukoFixFlag={shukoFixFlag}
                          shukoDate={shukoDate}
                          showJizen={showJizen}
                          kicsShukoDat={inputKicsShukoDat}
                          yardShukoDat={inputYardShukoDat}
                          handleCellChange={handleCellChange}
                          handleJizenDatChange={handleJizenDatChange}
                          handleJizenQtyChange={handleJizenQtyChange}
                          handleEqSelect={handleEqSelect}
                          handleEqAllSelect={handleEqAllSelect}
                          handleMemoChange={handleMemoChange}
                          handleMemo2Change={handleMemo2Change}
                          ref={leftRef}
                        />
                      </Box>
                    </Box>
                    <Box
                      display={Object.keys(eqStockList).length > 0 ? 'block' : 'none'}
                      overflow="auto"
                      sx={{ width: { xs: '60%', sm: '60%', md: 'auto' } }}
                    >
                      <Box display={Object.keys(eqStockList).length > 0 ? 'flex' : 'none'} my={1}>
                        <Box display={'flex'} alignItems={'end'} mr={2}>
                          <Typography fontSize={'small'}>在庫数</Typography>
                        </Box>
                        <Button onClick={handleBackDateChange}>
                          <ArrowBackIosNewIcon fontSize="small" />
                        </Button>
                        <Button variant="outlined" onClick={handleClick}>
                          日付選択
                        </Button>
                        <Popper open={open} anchorEl={anchorEl} placement="bottom-start" sx={{ zIndex: 1000 }}>
                          <ClickAwayListener onClickAway={handleClickAway}>
                            <Paper elevation={3} sx={{ mt: 1 }}>
                              <Calendar value={selectDate} onChange={handleDateChange} />
                            </Paper>
                          </ClickAwayListener>
                        </Popper>
                        <Button onClick={handleForwardDateChange}>
                          <ArrowForwardIosIcon fontSize="small" />
                        </Button>
                      </Box>
                      <StockTable
                        eqStockList={eqStockList}
                        dateRange={dateRange}
                        jizenRanges={jizenRanges}
                        shubetuColorMap={shubetuColorMap}
                        juchuColorMap={juchuColorMap}
                        ref={rightRef}
                      />
                    </Box>
                  </Box>
                  <Box
                    display={juchuContainerMeisaiList.filter((d) => !d.delFlag).length > 0 ? 'block' : 'none'}
                    py={2}
                    width={'fit-content'}
                  >
                    <ContainerTable rows={juchuContainerMeisaiList} shukoDate={shukoDate} />
                  </Box>
                </>
              )}
            </Paper>
          )}
          {/*-------移動機材-------*/}
          {saveKizaiHead && idoJuchuKizaiMeisaiList.filter((d) => !d.delFlag).length > 0 && (
            <Accordion
              expanded={idoEqTableExpanded}
              onChange={() => setIdoEqTableExpanded(!idoEqTableExpanded)}
              sx={{
                marginTop: 2,
                borderRadius: 1,
                overflow: 'hidden',
              }}
              variant="outlined"
            >
              <AccordionSummary
                expandIcon={<ExpandMoreIcon />}
                component="div"
                sx={{
                  minHeight: '30px',
                  maxHeight: '30px',
                  '&.Mui-expanded': {
                    minHeight: '30px',
                    maxHeight: '30px',
                  },
                }}
              >
                <Typography>移動機材</Typography>
              </AccordionSummary>
              <AccordionDetails sx={{ padding: 0 }}>
                <Divider />
                <IdoEqTable
                  rows={idoJuchuKizaiMeisaiList}
                  edit={edit}
                  shukoFixFlag={shukoFixFlag}
                  shukoDate={shukoDate}
                  handleCellDateChange={handleCellDateChange}
                  handleCellDateClear={handleCellDateClear}
                />
              </AccordionDetails>
            </Accordion>
          )}
          {/*-------本番日-------*/}
          {saveKizaiHead && (
            <Accordion
              expanded={honbanbiExpanded}
              onChange={() => setHonbanbiExpanded(!honbanbiExpanded)}
              sx={{
                marginTop: 2,
                borderRadius: 1,
                overflow: 'hidden',
              }}
              variant="outlined"
            >
              <AccordionSummary
                expandIcon={<ExpandMoreIcon />}
                component="div"
                sx={{
                  minHeight: '30px',
                  maxHeight: '30px',
                  '&.Mui-expanded': {
                    minHeight: '30px',
                    maxHeight: '30px',
                  },
                }}
              >
                <Typography>本番日</Typography>
              </AccordionSummary>
              <AccordionDetails sx={{ padding: 0 }}>
                <Divider />
                <HonbanbiCalendar
                  honbanbiList={juchuHonbanbiList}
                  shubetuColorMap={shubetuColorMap}
                  readOnly
                  referenceDate={shukoDate}
                />
              </AccordionDetails>
            </Accordion>
          )}
        </Container>
      )}
      <AlertDialog open={alertOpen} title={alertTitle} message={alertMessage} onClick={() => setAlertOpen(false)} />
      <IsDirtyAlertDialog open={dirtyOpen} onClick={handleResultDialog} />
      <MoveAlertDialog open={moveOpen} onClick={handleMoveDialog} />
      <WorkingConfirmDialog
        open={!!workingConfirmState?.isOpen}
        onClose={handleWorkingConfirmClose}
        deleteItems={WORKING_DELETE_ITEMS_MAIN}
        isWorking={workingConfirmState?.isWorking ?? true}
        planChangedCount={workingConfirmState?.planChangedCount ?? 0}
      />
      <SeparationConfirmDialog
        open={!!separationConfirmState?.isOpen}
        partialCount={separationConfirmState?.partialCount ?? 0}
        allCount={separationConfirmState?.allCount ?? 0}
        onClose={handleSeparationConfirmClose}
      />
      <DeleteAlertDialog
        selectedLength={
          juchuKizaiMeisaiList.filter((data) => !data.delFlag && data.selected).length +
          juchuContainerMeisaiList.filter((data) => !data.delFlag && data.selected).length
        }
        shukoResultCount={deleteShukoResultCount}
        open={deleteOpen}
        onClick={handleDeleteExecute}
      />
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

export default EquipmentOrderDetail;

/* style
---------------------------------------------------------------------------------------------------- */
/** @type {{ [key: string]: React.CSSProperties }} style */
const styles: { [key: string]: React.CSSProperties } = {
  // コンテナ
  container: {
    display: 'flex',
    alignItems: 'center',
    margin: 2,
    marginLeft: 2,
  },
  // grid2row
  grid2Row: {
    display: 'flex',
    alignItems: 'baseline',
  },
};
