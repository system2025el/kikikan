'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import AddIcon from '@mui/icons-material/Add';
import ArrowLeftIcon from '@mui/icons-material/ArrowLeft';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import Delete from '@mui/icons-material/Delete';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import SaveAsIcon from '@mui/icons-material/SaveAs';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Button,
  Container,
  Dialog,
  Divider,
  Fab,
  Grid2,
  MenuItem,
  Paper,
  Select,
  Snackbar,
  TextField,
  Typography,
} from '@mui/material';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Controller, SubmitErrorHandler, useForm } from 'react-hook-form';
import { TextFieldElement } from 'react-hook-form-mui';

import { BASHO_ID, JUCHU_KIZAI_HEAD_KBN, LOCK_SHUBETU } from '@/app/_lib/constants';
import { dispColors } from '@/app/(main)/_lib/colors';
import { toJapanTimeString } from '@/app/(main)/_lib/date-conversion';
import { getNyukoDate, getShukoDate } from '@/app/(main)/_lib/date-funcs';
import { useStableCallback, useUnsavedChangesWarning } from '@/app/(main)/_lib/hook';
import { lockCheck, lockRelease } from '@/app/(main)/_lib/lock';
import { permission } from '@/app/(main)/_lib/permission';
import { LockValues, User } from '@/app/(main)/_lib/types';
import { AlertDialog } from '@/app/(main)/_ui/alert-dialog';
import { DateTime, FormDateX } from '@/app/(main)/_ui/date';
import { IsDirtyAlertDialog, useDirty } from '@/app/(main)/_ui/dirty-context';
import { Loading, LoadingOverlay } from '@/app/(main)/_ui/loading';
import { checkShukoStatus, getPlanChangedResultCount } from '@/app/(main)/(juchu)/(eq-order-detail)/_lib/funcs';
import {
  DetailOerValues,
  OyaJuchuContainerMeisaiValues,
  OyaJuchuKizaiMeisaiValues,
  OyaJuchuKizaiNyushukoValues,
} from '@/app/(main)/(juchu)/(eq-order-detail)/_lib/types';
import { DeleteAlertDialog, WorkingConfirmDialog } from '@/app/(main)/(juchu)/(eq-order-detail)/_ui/caveat-dialog';
import { OyaEqSelectionDialog } from '@/app/(main)/(juchu)/(eq-order-detail)/_ui/equipment-selection-dialog';

import {
  getKeepJuchuContainerMeisai,
  getKeepJuchuKizaiDetailData,
  getKeepJuchuKizaiLockReloadData,
  getKeepJuchuKizaiMeisai,
  saveKeepJuchuKizai,
  saveNewKeepJuchuKizaiHead,
} from '../_lib/funcs';
import {
  KeepJuchuContainerMeisaiValues,
  KeepJuchuKizaiHeadSchema,
  KeepJuchuKizaiHeadValues,
  KeepJuchuKizaiMeisaiValues,
} from '../_lib/types';
import { KeepContainerTable, KeepEqTable } from './equipment-keep-order-detail-table';

/**
 * キープ入出庫日時の4項目
 * 「キープ出庫があれば同所属のキープ入庫が必須」と「キープ入庫日時 <= キープ出庫日時」を
 * 所属をまたいで検証しており、1つ変えると他の3つのエラー状態も変わり得るため、
 * 再検証は常にこの4項目をまとめて行う
 */
const KEEP_NYUSHUKO_DATE_FIELDS = ['kicsNyukoDat', 'yardNyukoDat', 'kicsShukoDat', 'yardShukoDat'] as const;

export const EquipmentKeepOrderDetail = (props: {
  user: User;
  juchuHeadData: DetailOerValues;
  oyaJuchuKizaiHeadData: OyaJuchuKizaiNyushukoValues;
  keepJuchuKizaiHeadData: KeepJuchuKizaiHeadValues;
  oyaShukoDate: Date;
  oyaNyukoDate: Date;
  edit: boolean;
  shukoFixFlag: boolean;
  nyukoFixFlag: boolean;
}) => {
  const router = useRouter();
  // user情報
  const user = props.user;
  // 受注機材ヘッダー保存フラグ
  const saveKizaiHead = props.keepJuchuKizaiHeadData.juchuKizaiHeadId !== 0 ? true : false;

  // 出庫フラグ
  const [shukoFixFlag, setShukoFixFlag] = useState(props.shukoFixFlag);
  // 入庫フラグ
  const [nyukoFixFlag, setNyukoFixFlag] = useState(props.nyukoFixFlag);
  // ロックデータ
  const [lockData, setLockData] = useState<LockValues | null>(null);

  // 受注機材ヘッダー以外の編集フラグ
  const [otherDirty, setOtherDirty] = useState(false);

  // ローディング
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

  // 受注ヘッダーデータ
  const [juchuHeadData, setJuchuHeadData] = useState(props.juchuHeadData);
  // 親受注機材ヘッダーデータ
  const [oyaJuchuKizaiHeadData, setOyaJuchuKizaiHeadData] = useState(props.oyaJuchuKizaiHeadData);
  // キープ受注機材明細元リスト
  const [originKeepJuchuKizaiMeisaiList, setOriginKeepJuchuKizaiMeisaiList] = useState<KeepJuchuKizaiMeisaiValues[]>(
    /*props.keepJuchuKizaiMeisaiData ??*/ []
  );
  // キープ受注機材明細リスト
  const [keepJuchuKizaiMeisaiList, setKeepJuchuKizaiMeisaiList] = useState<KeepJuchuKizaiMeisaiValues[]>(
    /*props.keepJuchuKizaiMeisaiData ??*/ []
  );
  // キープ受注コンテナ明細元リスト
  const [originKeepJuchuContainerMeisaiList, setOriginKeepJuchuContainerMeisaiList] = useState<
    KeepJuchuContainerMeisaiValues[]
  >(/*props.keepJuchuContainerMeisaiData ??*/ []);
  // キープ受注コンテナ明細リスト
  const [keepJuchuContainerMeisaiList, setKeepJuchuContainerMeisaiList] = useState<KeepJuchuContainerMeisaiValues[]>(
    /*props.keepJuchuContainerMeisaiData ??*/ []
  );

  // 親出庫日
  const [oyaShukoDate, setOyaShukoDate] = useState<Date | null>(props.oyaShukoDate);
  // 親入庫日
  const [oyaNyukoDate, setOyaNyukoDate] = useState<Date | null>(props.oyaNyukoDate);
  // キープ出庫日
  const [, setKeepShukoDate] = useState<Date | null>(/*props.keepShukoDate*/ null);
  // キープ入庫日
  const [, setKeepNyukoDate] = useState<Date | null>(/*props.keepNyukoDate*/ null);

  // 警告ダイアログ制御
  const [alertOpen, setAlertOpen] = useState(false);
  // 警告ダイアログタイトル
  const [alertTitle, setAlertTitle] = useState('');
  // 警告ダイアログ用メッセージ
  const [alertMessage, setAlertMessage] = useState('');
  // 編集内容が未保存ダイアログ制御
  const [dirtyOpen, setDirtyOpen] = useState(false);
  // 機材追加ダイアログ制御
  const [EqSelectionDialogOpen, setEqSelectionDialogOpen] = useState(false);
  // 削除ダイアログ制御
  const [deleteOpen, setDeleteOpen] = useState(false);
  // 出庫作業中警告ダイアログ制御
  // isWorking: 出庫日時の変更で実績が消える、planChangedCount: 実績のある機材のキープ数を変えた件数
  const [workingConfirmState, setWorkingConfirmState] = useState<{
    isOpen: boolean;
    isWorking: boolean;
    planChangedCount: number;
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

  // context
  const { setIsDirty /*setLock*/ } = useDirty();

  /* useForm ------------------------- */
  const {
    control,
    handleSubmit,
    reset,
    getValues,
    setValue,
    setError,
    trigger,
    clearErrors,
    formState: { isDirty, dirtyFields },
  } = useForm({
    mode: 'onChange',
    reValidateMode: 'onChange',
    defaultValues: {
      juchuHeadId: props.keepJuchuKizaiHeadData.juchuHeadId,
      juchuKizaiHeadId: props.keepJuchuKizaiHeadData.juchuKizaiHeadId,
      juchuKizaiHeadKbn: props.keepJuchuKizaiHeadData.juchuKizaiHeadKbn,
      mem: props.keepJuchuKizaiHeadData.mem,
      headNam: props.keepJuchuKizaiHeadData.headNam,
      oyaJuchuKizaiHeadId: props.keepJuchuKizaiHeadData.oyaJuchuKizaiHeadId,
      kicsShukoDat: props.keepJuchuKizaiHeadData.kicsShukoDat
        ? new Date(props.keepJuchuKizaiHeadData.kicsShukoDat)
        : null,
      kicsNyukoDat: props.keepJuchuKizaiHeadData.kicsNyukoDat
        ? new Date(props.keepJuchuKizaiHeadData.kicsNyukoDat)
        : null,
      yardShukoDat: props.keepJuchuKizaiHeadData.yardShukoDat
        ? new Date(props.keepJuchuKizaiHeadData.yardShukoDat)
        : null,
      yardNyukoDat: props.keepJuchuKizaiHeadData.yardNyukoDat
        ? new Date(props.keepJuchuKizaiHeadData.yardNyukoDat)
        : null,
    },
    resolver: zodResolver(KeepJuchuKizaiHeadSchema),
  });

  // ブラウザバック、F5、×ボタンでページを離れた際のhook
  useUnsavedChangesWarning(isDirty || otherDirty ? true : false);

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
      setEqSelectionDialogOpen(false);
      setDeleteOpen(false);

      setAlertTitle('編集中');
      setAlertMessage(`${lockData.addUser}が編集中です`);
      setAlertOpen(true);

      if (getValues('juchuKizaiHeadId') !== 0) setIsDetailLoading(true);
      // 受注ヘッダーデータ、親受注機材入出庫データ、出庫フラグ、入庫フラグ、キープ受注機材ヘッダーデータ、明細一式
      // （1回の Server Action で取る）
      const { juchuHeadData, oyaJuchuKizaiHeadData, shukoFixFlag, nyukoFixFlag, kizai } =
        await getKeepJuchuKizaiLockReloadData(
          getValues('juchuHeadId'),
          getValues('juchuKizaiHeadId'),
          getValues('oyaJuchuKizaiHeadId')
        );
      if (!juchuHeadData || !oyaJuchuKizaiHeadData) {
        setIsDetailLoading(false);
        return false;
      }
      // 親出庫日
      const oyaShukoDate = getShukoDate(
        oyaJuchuKizaiHeadData.kicsShukoDat ? new Date(oyaJuchuKizaiHeadData.kicsShukoDat) : null,
        oyaJuchuKizaiHeadData.yardShukoDat ? new Date(oyaJuchuKizaiHeadData.yardShukoDat) : null
      );
      // 親入庫日
      const oyaNyukoDate = getNyukoDate(
        oyaJuchuKizaiHeadData.kicsNyukoDat ? new Date(oyaJuchuKizaiHeadData.kicsNyukoDat) : null,
        oyaJuchuKizaiHeadData.yardNyukoDat ? new Date(oyaJuchuKizaiHeadData.yardNyukoDat) : null
      );
      if (!oyaShukoDate || !oyaNyukoDate) {
        setIsDetailLoading(false);
        return false;
      }
      setJuchuHeadData(juchuHeadData);
      setOyaJuchuKizaiHeadData(oyaJuchuKizaiHeadData);
      setShukoFixFlag(shukoFixFlag);
      setNyukoFixFlag(nyukoFixFlag);
      setOyaShukoDate(oyaShukoDate);
      setOyaNyukoDate(oyaNyukoDate);

      if (getValues('juchuKizaiHeadId') === 0) {
        const newJuchuKizaiHeadData: KeepJuchuKizaiHeadValues = {
          juchuHeadId: juchuHeadData.juchuHeadId,
          juchuKizaiHeadId: 0,
          juchuKizaiHeadKbn: JUCHU_KIZAI_HEAD_KBN.keep,
          mem: null,
          headNam: juchuHeadData.koenNam,
          oyaJuchuKizaiHeadId: getValues('oyaJuchuKizaiHeadId'),
          kicsShukoDat: null,
          kicsNyukoDat: null,
          yardShukoDat: null,
          yardNyukoDat: null,
        };
        reset(newJuchuKizaiHeadData);
      } else {
        if (!kizai) {
          setIsDetailLoading(false);
          return false;
        }
        const { keepJuchuKizaiHeadData, keepJuchuKizaiMeisaiData, keepJuchuContainerMeisaiData } = kizai;

        // キープ出庫日
        const keepShukoDate = getShukoDate(
          keepJuchuKizaiHeadData.kicsShukoDat && new Date(keepJuchuKizaiHeadData.kicsShukoDat),
          keepJuchuKizaiHeadData.yardShukoDat && new Date(keepJuchuKizaiHeadData.yardShukoDat)
        );
        // キープ入庫日
        const keepNyukoDate = getNyukoDate(
          keepJuchuKizaiHeadData.kicsNyukoDat && new Date(keepJuchuKizaiHeadData.kicsNyukoDat),
          keepJuchuKizaiHeadData.yardNyukoDat && new Date(keepJuchuKizaiHeadData.yardNyukoDat)
        );

        reset(keepJuchuKizaiHeadData);
        setOriginKeepJuchuKizaiMeisaiList(keepJuchuKizaiMeisaiData ?? []);
        setKeepJuchuKizaiMeisaiList(keepJuchuKizaiMeisaiData ?? []);
        setOriginKeepJuchuContainerMeisaiList(keepJuchuContainerMeisaiData);
        setKeepJuchuContainerMeisaiList(keepJuchuContainerMeisaiData);
        setKeepShukoDate(keepShukoDate);
        setKeepNyukoDate(keepNyukoDate);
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
      const filterJuchuKizaiMeisaiList = keepJuchuKizaiMeisaiList.filter((data) => !data.delFlag);
      const filterJuchuContainerMeisaiList = keepJuchuContainerMeisaiList.filter((data) => !data.delFlag);
      if (
        isDirty ||
        JSON.stringify(originKeepJuchuKizaiMeisaiList) !== JSON.stringify(filterJuchuKizaiMeisaiList) ||
        JSON.stringify(originKeepJuchuContainerMeisaiList) !== JSON.stringify(filterJuchuContainerMeisaiList)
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
   * @param isWorking 出庫日時の変更で実績が消えるか
   * @param planChangedCount 実績のある機材のキープ数を変えた件数
   * @returns
   */
  const handleWorkingConfirmOpen = (isWorking: boolean, planChangedCount: number) => {
    return new Promise<boolean>((resolve) => {
      setWorkingConfirmState({ isOpen: true, isWorking, planChangedCount, resolve });
    });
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
   * このフォームの入力項目（キープ入出庫日時・受注明細名・メモ）はすべて受注機材ヘッダーの
   * アコーディオン内にあり、保存済みヘッダーでは既定で閉じている。
   * 閉じたまま保存を押すとエラーの赤枠が見えず無反応に見えるため、開いて見せる
   * @param formErrors 入力エラー
   */
  const onInvalid: SubmitErrorHandler<KeepJuchuKizaiHeadValues> = (formErrors) => {
    if (Object.keys(formErrors).length > 0) {
      setJuchuKizaiHeadExpanded(true);
    }
  };

  /**
   * 保存ボタン押下時
   * @param data 受注機材ヘッダーデータ
   * @returns
   */
  const onSubmit = async (data: KeepJuchuKizaiHeadValues) => {
    if (!user || isProcessing) return;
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

    if (!updateNyukoDate) {
      setIsLoading(false);
      setIsProcessing(false);
      return;
    }

    // 新規
    if (data.juchuKizaiHeadId === 0) {
      // 新規受注機材ヘッダー追加
      try {
        const result = await saveNewKeepJuchuKizaiHead(data, userNam);
        if (result.ok) {
          router.replace(
            `/eq-keep-order-detail/${data.juchuHeadId}/${result.juchuKizaiHeadId}/${data.oyaJuchuKizaiHeadId}/edit`
          );
        } else {
          // 受注画面を開いた後に親が出発解除された
          setIsLoading(false);
          setAlertTitle('親の明細が出発済みではありません');
          setAlertMessage('出発解除された可能性があります。受注画面を開き直してください');
          setAlertOpen(true);
        }
      } catch (e) {
        setIsLoading(false);
        setSnackBarMessage('保存に失敗しました');
        setSnackBarOpen(true);
      }

      // 更新
    } else {
      const kicsContainer = keepJuchuContainerMeisaiList.filter((d) => d.kicsKeepQty && !d.delFlag);
      const yardContainer = keepJuchuContainerMeisaiList.filter((d) => d.yardKeepQty && !d.delFlag);

      if ((kicsContainer.length > 0 && !data.kicsNyukoDat) || (yardContainer.length > 0 && !data.yardNyukoDat)) {
        if (kicsContainer.length > 0 && !data.kicsNyukoDat) {
          setError('kicsNyukoDat', {
            type: 'manual',
            message: '',
          });
        }
        if (yardContainer.length > 0 && !data.yardNyukoDat) {
          setError('yardNyukoDat', {
            type: 'manual',
            message: '',
          });
        }
        // どの所属のキープ入庫日時が問題かは上の赤枠でしか伝わらないため、閉じていたら開いて見せる
        setJuchuKizaiHeadExpanded(true);
        setAlertTitle('入出庫日時が入力されていません');
        setAlertMessage('入出庫日時を入力してください');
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
      const checkJuchuKizaiMeisai =
        JSON.stringify(originKeepJuchuKizaiMeisaiList) !==
        JSON.stringify(keepJuchuKizaiMeisaiList.filter((data) => !data.delFlag));
      const checkJuchuContainerMeisai =
        JSON.stringify(originKeepJuchuContainerMeisaiList) !==
        JSON.stringify(keepJuchuContainerMeisaiList.filter((data) => !data.delFlag));

      // キープ数を変えた明細（保存済みで出庫場所を変えていない明細のみ。出庫場所を変えた明細は元の伝票・実績を削除して作り直す）
      // 出庫の伝票の予定数はキープ数なので、実績があれば出庫明細の数量が変わる（数量変更）ので警告する
      const originKeepMeisaiMap = new Map(
        originKeepJuchuKizaiMeisaiList.map((d) => [`${d.juchuKizaiMeisaiId}_${d.kizaiId}`, d])
      );
      const planChangedTargets = keepJuchuKizaiMeisaiList.flatMap((d) => {
        const origin =
          d.saveFlag && !d.delFlag ? originKeepMeisaiMap.get(`${d.juchuKizaiMeisaiId}_${d.kizaiId}`) : undefined;
        return origin && origin.shozokuId === d.shozokuId && origin.keepQty !== d.keepQty
          ? [{ juchuKizaiMeisaiId: d.juchuKizaiMeisaiId, kizaiId: d.kizaiId, shozokuId: d.shozokuId, jizen: false }]
          : [];
      });

      // 出庫日時の変更、または実績のある明細のキープ数の変更があれば作業中チェック（1つのダイアログで警告する）
      if (checkKicsShukoDat || checkYardShukoDat || planChangedTargets.length > 0) {
        try {
          const isWorking =
            (checkKicsShukoDat || checkYardShukoDat) &&
            (await checkShukoStatus(data.juchuHeadId, data.juchuKizaiHeadId));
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
        await saveKeepJuchuKizai(
          checkJuchuKizaiHead,
          checkKicsShukoDat,
          checkKicsNyukoDat,
          checkYardShukoDat,
          checkYardNyukoDat,
          checkJuchuKizaiMeisai,
          checkJuchuContainerMeisai,
          data,
          originKeepJuchuKizaiMeisaiList,
          keepJuchuKizaiMeisaiList,
          keepJuchuContainerMeisaiList,
          userNam
        );

        // 画面情報更新
        if (checkJuchuKizaiHead) {
          reset(data);
          // 出庫日更新
          setKeepShukoDate(updateShukoDate);
          // 入庫日更新
          setKeepNyukoDate(updateNyukoDate);
        }

        try {
          if (checkJuchuKizaiMeisai && checkJuchuContainerMeisai) {
            // 明細とコンテナの両方が変わったときは、1回の Server Action でまとめて取り直す
            const { keepJuchuKizaiMeisaiData, keepJuchuContainerMeisaiData } = await getKeepJuchuKizaiDetailData(
              data.juchuHeadId,
              data.juchuKizaiHeadId,
              data.oyaJuchuKizaiHeadId
            );
            setKeepJuchuKizaiMeisaiList(keepJuchuKizaiMeisaiData);
            setOriginKeepJuchuKizaiMeisaiList(keepJuchuKizaiMeisaiData);
            setOriginKeepJuchuContainerMeisaiList(keepJuchuContainerMeisaiData ?? []);
            setKeepJuchuContainerMeisaiList(keepJuchuContainerMeisaiData ?? []);
          } else if (checkJuchuKizaiMeisai) {
            // 受注機材明細
            const keepJuchuKizaiMeisaiData = await getKeepJuchuKizaiMeisai(
              data.juchuHeadId,
              data.juchuKizaiHeadId,
              data.oyaJuchuKizaiHeadId
            );
            if (keepJuchuKizaiMeisaiData) {
              setKeepJuchuKizaiMeisaiList(keepJuchuKizaiMeisaiData);
              setOriginKeepJuchuKizaiMeisaiList(keepJuchuKizaiMeisaiData);
            }
          } else if (checkJuchuContainerMeisai) {
            const keepJuchuContainerMeisaiData = await getKeepJuchuContainerMeisai(
              data.juchuHeadId,
              data.juchuKizaiHeadId,
              data.oyaJuchuKizaiHeadId
            );
            setOriginKeepJuchuContainerMeisaiList(keepJuchuContainerMeisaiData ?? []);
            setKeepJuchuContainerMeisaiList(keepJuchuContainerMeisaiData ?? []);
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
   * 削除ボタン押下時
   * @returns
   */
  const handleDelete = async () => {
    if (isProcessing) return;
    setIsProcessing(true);

    try {
      const lockResult = await lock();

      if (lockResult) {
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
   * @param result 削除を押したら true、戻るを押したら false
   * @returns
   */
  const handleDeleteExecute = async (result: boolean) => {
    if (isProcessing) return;

    // 戻るを押したときは削除しない（ダイアログを閉じるだけ）
    if (!result) {
      setDeleteOpen(false);
      return;
    }

    setIsProcessing(true);

    try {
      const lockResult = await lock();

      if (lockResult) {
        // 選択された明細のdelFlagをtrueに変更
        setKeepJuchuKizaiMeisaiList((prev) =>
          prev.map((data) => (data.selected ? { ...data, selected: false, delFlag: true } : data))
        );

        setKeepJuchuContainerMeisaiList((prev) =>
          prev.map((data) => (data.selected ? { ...data, selected: false, delFlag: true } : data))
        );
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
   * 機材キープメモ入力時
   * @param rowIndex 入力された行番号
   * @param memo キープメモ内容
   */
  const handleMemoChange = useStableCallback(async (rowIndex: number, memo: string) => {
    if (isProcessing) return;
    setIsProcessing(true);

    try {
      const lockResult = await lock();

      if (lockResult) {
        setKeepJuchuKizaiMeisaiList((prev) => {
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
   * 機材キープ連絡メモ入力時
   * @param kizaiId 機材id
   * @param memo メモ内容
   */
  const handleMemo2Change = useStableCallback(async (rowIndex: number, memo: string) => {
    if (isProcessing) return;
    setIsProcessing(true);

    try {
      const lockResult = await lock();

      if (lockResult) {
        setKeepJuchuKizaiMeisaiList((prev) => {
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
   * 機材テーブルのキープ数入力時
   * @param kizaiId 機材id
   * @param keepValue キープ数
   */
  const handleCellChange = useStableCallback((rowIndex: number, keepValue: number) => {
    setKeepJuchuKizaiMeisaiList((prev) => {
      const visibleIndex = prev
        .map((data, index) => (!data.delFlag ? index : null))
        .filter((index) => index !== null) as number[];

      const index = visibleIndex[rowIndex];
      if (index === undefined) return prev;

      return prev.map((data, i) => (i === index ? { ...data, keepQty: keepValue } : data));
    });
  });

  /**
   * 機材テーブルのチェックボックス押下時
   * @param row
   */
  const handleEqSelect = useStableCallback((row: KeepJuchuKizaiMeisaiValues) => {
    setKeepJuchuKizaiMeisaiList((prev) =>
      prev.map((data) => (data === row ? { ...data, selected: !data.selected } : data))
    );
  });

  /**
   * 機材テーブルの全選択チェックボックス押下時
   * @returns
   */
  const handleEqAllSelect = useStableCallback(() => {
    const selectEq = keepJuchuKizaiMeisaiList.filter((data) => !data.delFlag && data.selected);

    if (selectEq.length === keepJuchuKizaiMeisaiList.filter((data) => !data.delFlag).length) {
      setKeepJuchuKizaiMeisaiList((prev) => prev.map((data) => ({ ...data, selected: false })));
      return;
    } else {
      setKeepJuchuKizaiMeisaiList((prev) => prev.map((data) => ({ ...data, selected: true })));
      return;
    }
  });

  /**
   * コンテナメモ入力時
   * @param kizaiId 機材id
   * @param memo コンテナメモ内容
   */
  const handleKeepContainerMemoChange = useStableCallback(async (rowIndex: number, memo: string) => {
    if (isProcessing) return;
    setIsProcessing(true);

    try {
      const lockResult = await lock();

      if (lockResult) {
        setKeepJuchuContainerMeisaiList((prev) => {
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
   * コンテナテーブル使用数入力時
   * @param kizaiId 機材id
   * @param kicsKeepQty KICSコンテナ数
   * @param yardKeepQty YARDコンテナ数
   */
  const handleKeepContainerCellChange = useStableCallback(
    (rowIndex: number, kicsKeepQty: number, yardKeepQty: number) => {
      setKeepJuchuContainerMeisaiList((prev) => {
        const visibleIndex = prev
          .map((data, index) => (!data.delFlag ? index : null))
          .filter((index) => index !== null) as number[];

        const index = visibleIndex[rowIndex];
        if (index === undefined) return prev;

        return prev.map((data, i) =>
          i === index ? { ...data, kicsKeepQty: kicsKeepQty, yardKeepQty: yardKeepQty } : data
        );
      });
    }
  );

  /**
   * コンテナテーブルのチェックボックス押下時
   * @param row
   */
  const handleCtnSelect = useStableCallback((row: KeepJuchuContainerMeisaiValues) => {
    setKeepJuchuContainerMeisaiList((prev) =>
      prev.map((data) => (data === row ? { ...data, selected: !data.selected } : data))
    );
  });

  /**
   * コンテナテーブルの全選択チェックボックス押下時
   * @returns
   */
  const handleCtnAllSelect = useStableCallback(() => {
    const selectCtn = keepJuchuContainerMeisaiList.filter((data) => !data.delFlag && data.selected);

    if (selectCtn.length === keepJuchuContainerMeisaiList.filter((data) => !data.delFlag).length) {
      setKeepJuchuContainerMeisaiList((prev) => prev.map((data) => ({ ...data, selected: false })));
      return;
    } else {
      setKeepJuchuContainerMeisaiList((prev) => prev.map((data) => ({ ...data, selected: true })));
      return;
    }
  });

  /**
   * KICS出庫日変更時
   * @param newDate KICS出庫日
   */
  const handleKicsShukoChange = async (newDate: Date | null) => {
    if (newDate === null) return;
    setValue('kicsShukoDat', newDate, { shouldDirty: true });
  };

  /**
   * KICS出庫日の入力完了時
   * @param newDate KICS出庫日
   */
  const handleKicsShukoCommit = (newDate: Date | null) => {
    if (newDate === null) return;
    trigger(KEEP_NYUSHUKO_DATE_FIELDS);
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
    trigger(KEEP_NYUSHUKO_DATE_FIELDS);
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
    trigger(KEEP_NYUSHUKO_DATE_FIELDS);

    const yardNyukoDat = getValues('yardNyukoDat');

    if (yardNyukoDat === null) {
      clearErrors('yardNyukoDat');
    }

    setKeepJuchuKizaiMeisaiList((prev) =>
      prev.map((d) =>
        newDate && !yardNyukoDat
          ? { ...d, shozokuId: BASHO_ID.kics }
          : !newDate && yardNyukoDat
            ? { ...d, shozokuId: BASHO_ID.yard }
            : { ...d, shozokuId: d.mShozokuId }
      )
    );
  };

  /**
   * YARD入庫日変更時
   * @param newDate YARD入庫日
   */
  const handleYardNyukoChange = (newDate: Date | null) => {
    if (newDate === null) return;
    setValue('yardNyukoDat', newDate, { shouldDirty: true });
  };

  /**
   * YARD入庫日の入力完了時
   * @param newDate YARD入庫日
   */
  const handleYardNyukoCommit = (newDate: Date | null) => {
    if (newDate === null) return;
    trigger(KEEP_NYUSHUKO_DATE_FIELDS);

    const kicsNyukoDat = getValues('kicsNyukoDat');

    if (kicsNyukoDat === null) {
      clearErrors('kicsNyukoDat');
    }

    setKeepJuchuKizaiMeisaiList((prev) =>
      prev.map((d) =>
        kicsNyukoDat && !newDate
          ? { ...d, shozokuId: BASHO_ID.kics }
          : !kicsNyukoDat && newDate
            ? { ...d, shozokuId: BASHO_ID.yard }
            : { ...d, shozokuId: d.mShozokuId }
      )
    );
  };

  /**
   * 機材追加時
   * @param data 選択された機材データ
   */
  const setEqpts = async (eqData: OyaJuchuKizaiMeisaiValues[], containerData: OyaJuchuContainerMeisaiValues[]) => {
    if (isProcessing) return;
    setIsProcessing(true);

    try {
      const lockResult = await lock();

      if (lockResult) {
        const kicsDat = getValues('kicsNyukoDat');
        const yardDat = getValues('yardNyukoDat');
        // 同じ並び順のものははじくようにする
        const dspOrdNums = new Set(keepJuchuKizaiMeisaiList.filter((d) => !d.delFlag).map((d) => d.dspOrdNum));
        const filterEqData = eqData.filter((d) => !dspOrdNums.has(d.dspOrdNum));
        const newKeepJuchuKizaiMeisaiData: KeepJuchuKizaiMeisaiValues[] = filterEqData.map((d) => ({
          juchuHeadId: getValues('juchuHeadId'),
          juchuKizaiHeadId: getValues('juchuKizaiHeadId'),
          juchuKizaiMeisaiId: 0,
          mShozokuId: d.mShozokuId,
          shozokuId: kicsDat && !yardDat ? BASHO_ID.kics : !kicsDat && yardDat ? BASHO_ID.yard : d.mShozokuId,
          shozokuNam: d.shozokuNam,
          mem: d.mem,
          mem2: d.mem2,
          kizaiId: d.kizaiId,
          kizaiNam: d.kizaiNam,
          oyaPlanKizaiQty: d.planKizaiQty,
          oyaPlanYobiQty: d.planYobiQty,
          keepQty: 0,
          dspOrdNum: d.dspOrdNum,
          indentNum: d.indentNum,
          delFlag: false,
          saveFlag: false,
          selected: false,
        }));

        const containerIds = new Set(keepJuchuContainerMeisaiList.filter((d) => !d.delFlag).map((d) => d.kizaiId));
        const filterContainerData = containerData.filter((d) => !containerIds.has(d.kizaiId));
        const newKeepJuchuContainerMeisaiData: KeepJuchuContainerMeisaiValues[] = filterContainerData.map((d) => ({
          juchuHeadId: getValues('juchuHeadId'),
          juchuKizaiHeadId: getValues('juchuKizaiHeadId'),
          juchuKizaiMeisaiId: 0,
          mem: d.mem,
          kizaiId: d.kizaiId,
          kizaiNam: d.kizaiNam,
          oyaPlanKicsKizaiQty: d.planKicsKizaiQty,
          oyaPlanYardKizaiQty: d.planYardKizaiQty,
          kicsKeepQty: 0,
          yardKeepQty: 0,
          dspOrdNum: d.dspOrdNum,
          indentNum: d.indentNum,
          delFlag: false,
          saveFlag: false,
          selected: false,
        }));

        setKeepJuchuKizaiMeisaiList((prev) =>
          [...prev, ...newKeepJuchuKizaiMeisaiData].sort((a, b) => a.dspOrdNum - b.dspOrdNum)
        );
        setKeepJuchuContainerMeisaiList((prev) =>
          [...prev, ...newKeepJuchuContainerMeisaiData].sort((a, b) => a.dspOrdNum - b.dspOrdNum)
        );
      }
    } catch (e) {
      setSnackBarMessage('サーバー接続エラー');
      setSnackBarOpen(true);
    } finally {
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

    try {
      const lockResult = await lock();

      if (lockResult) {
        setEqSelectionDialogOpen(false);
      }
    } catch (e) {
      setSnackBarMessage('サーバー接続エラー');
      setSnackBarOpen(true);
    } finally {
      setIsProcessing(false);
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
      reset();
      setKeepJuchuKizaiMeisaiList(originKeepJuchuKizaiMeisaiList);
      setKeepJuchuContainerMeisaiList(originKeepJuchuContainerMeisaiList);
      setDirtyOpen(false);
      setIsLoading(false);
    } else {
      setDirtyOpen(false);
      setPath(null);
    }
    setIsProcessing(false);
  };

  /**
   * useEffect
   */
  useEffect(() => {
    const getData = async () => {
      setIsDetailLoading(true);

      // 受注機材ヘッダーデータ
      const juchuKizaiHeadData = getValues();

      try {
        // キープ受注機材明細データ、キープ受注コンテナ明細データ
        const { keepJuchuKizaiMeisaiData: juchuKizaiMeisaiData, keepJuchuContainerMeisaiData } =
          await getKeepJuchuKizaiDetailData(
            juchuKizaiHeadData.juchuHeadId,
            juchuKizaiHeadData.juchuKizaiHeadId,
            juchuKizaiHeadData.oyaJuchuKizaiHeadId
          );

        // キープ出庫日
        const keepShukoDate = getShukoDate(
          juchuKizaiHeadData.kicsShukoDat && new Date(juchuKizaiHeadData.kicsShukoDat),
          juchuKizaiHeadData.yardShukoDat && new Date(juchuKizaiHeadData.yardShukoDat)
        );
        // キープ入庫日
        const keepNyukoDate = getNyukoDate(
          juchuKizaiHeadData.kicsNyukoDat && new Date(juchuKizaiHeadData.kicsNyukoDat),
          juchuKizaiHeadData.yardNyukoDat && new Date(juchuKizaiHeadData.yardNyukoDat)
        );

        setOriginKeepJuchuKizaiMeisaiList(juchuKizaiMeisaiData);
        setKeepJuchuKizaiMeisaiList(juchuKizaiMeisaiData);
        setOriginKeepJuchuContainerMeisaiList(keepJuchuContainerMeisaiData);
        setKeepJuchuContainerMeisaiList(keepJuchuContainerMeisaiData);
        setKeepShukoDate(keepShukoDate);
        setKeepNyukoDate(keepNyukoDate);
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

  useEffect(() => {
    const dirty = isDirty || otherDirty ? true : false;
    setIsDirty(dirty);
  }, [isDirty, otherDirty, setIsDirty]);

  useEffect(() => {
    const filterJuchuKizaiMeisaiList = keepJuchuKizaiMeisaiList.filter((data) => !data.delFlag);
    const filterJuchuContainerMeisaiList = keepJuchuContainerMeisaiList.filter((data) => !data.delFlag);
    if (
      JSON.stringify(originKeepJuchuKizaiMeisaiList) === JSON.stringify(filterJuchuKizaiMeisaiList) &&
      JSON.stringify(originKeepJuchuContainerMeisaiList) === JSON.stringify(filterJuchuContainerMeisaiList)
    ) {
      setOtherDirty(false);
    } else {
      setOtherDirty(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keepJuchuKizaiMeisaiList, keepJuchuContainerMeisaiList]);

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
                ) : nyukoFixFlag ? (
                  <Box display={'flex'} alignItems={'center'}>
                    <Typography>到着済</Typography>
                  </Box>
                ) : (
                  <></>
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
                  {!edit || shukoFixFlag ? <Typography>閲覧モード</Typography> : <Typography>編集モード</Typography>}
                  <Button
                    disabled={!!lockData || shukoFixFlag || user?.permission.juchu === permission.juchu_ref}
                    onClick={handleEdit}
                  >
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
            {/*受注ヘッダー*/}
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
                <Grid2 container display="flex">
                  <Grid2>
                    <Grid2 container margin={2} spacing={2}>
                      <Grid2 container display="flex" direction="row" alignItems="center">
                        <Grid2 display="flex" direction="row" alignItems="center">
                          <Typography marginRight={3} whiteSpace="nowrap">
                            受注番号
                          </Typography>
                          <TextField defaultValue={juchuHeadData.juchuHeadId} disabled></TextField>
                        </Grid2>
                        <Grid2 display="flex" direction="row" alignItems="center">
                          <Typography mr={2}>受注ステータス</Typography>
                          <Select value={juchuHeadData.juchuSts} disabled>
                            <MenuItem value={0}>入力中</MenuItem>
                            <MenuItem value={1}>仮受注</MenuItem>
                            <MenuItem value={2}>処理中</MenuItem>
                            <MenuItem value={3}>確定</MenuItem>
                            <MenuItem value={4}>貸出済み</MenuItem>
                            <MenuItem value={5}>返却済み</MenuItem>
                            <MenuItem value={9}>受注キャンセル</MenuItem>
                          </Select>
                        </Grid2>
                      </Grid2>
                    </Grid2>
                    <Box sx={styles.container}>
                      <Typography marginRight={5} whiteSpace="nowrap">
                        受注日
                      </Typography>
                      <FormDateX sx={{ width: 160 }} value={juchuHeadData.juchuDat} disabled notClearable />
                    </Box>
                    <Box sx={styles.container}>
                      <Typography marginRight={5} whiteSpace="nowrap">
                        入力者
                      </Typography>
                      <TextField defaultValue={juchuHeadData.nyuryokuUser} disabled></TextField>
                    </Box>
                  </Grid2>
                  <Grid2>
                    <Box sx={{ display: 'flex', alignItems: 'center', ml: 2, mt: { xs: 0, sm: 0, md: 2 } }}>
                      <Typography marginRight={5} whiteSpace="nowrap">
                        公演名
                      </Typography>
                      <TextField defaultValue={juchuHeadData.koenNam} disabled></TextField>
                    </Box>
                    <Box sx={styles.container}>
                      <Typography marginRight={3} whiteSpace="nowrap">
                        公演場所
                      </Typography>
                      <TextField defaultValue={juchuHeadData.koenbashoNam} disabled></TextField>
                    </Box>
                    <Box sx={styles.container}>
                      <Typography marginRight={7} whiteSpace="nowrap">
                        顧客
                      </Typography>
                      <TextField defaultValue={juchuHeadData.kokyaku.kokyakuNam} disabled></TextField>
                    </Box>
                  </Grid2>
                </Grid2>
              </AccordionDetails>
            </Accordion>
            {/*受注明細ヘッダー(キープ)*/}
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
                  bgcolor: dispColors.keep,
                  color: 'white',
                }}
              >
                <Box display="flex" alignItems={'center'} justifyContent="space-between" width={'100%'}>
                  <Grid2 container display="flex" justifyContent="space-between" spacing={2}>
                    <Typography>受注機材ヘッダー(キープ)</Typography>
                    <Grid2 container display={juchuKizaiHeadExpanded ? 'none' : 'flex'} spacing={2}>
                      <Typography>受注明細名</Typography>
                      <Typography>{getValues('headNam')}</Typography>
                    </Grid2>
                  </Grid2>
                </Box>
              </AccordionSummary>
              <AccordionDetails sx={{ padding: 0 }}>
                <Divider />
                <Grid2 container alignItems="center" spacing={2} p={2}>
                  <Grid2 container alignItems="center">
                    <Typography>受注明細名</Typography>
                    <TextFieldElement
                      name="headNam"
                      control={control}
                      disabled={!edit}
                      sx={{ width: 400 }}
                    ></TextFieldElement>
                  </Grid2>
                </Grid2>
                <Grid2 container p={2} spacing={2}>
                  <Grid2 order={{ xl: 1 }} width={300}>
                    <Typography>親伝票出庫日時</Typography>
                    <Grid2>
                      <TextField defaultValue={'K'} disabled sx={{ width: '10%', minWidth: 50 }} />
                      <DateTime
                        value={oyaJuchuKizaiHeadData.kicsShukoDat && new Date(oyaJuchuKizaiHeadData.kicsShukoDat)}
                        disabled
                      />
                    </Grid2>
                    <Grid2>
                      <TextField defaultValue={'Y'} disabled sx={{ width: '10%', minWidth: 50 }} />
                      <DateTime
                        value={oyaJuchuKizaiHeadData.yardShukoDat && new Date(oyaJuchuKizaiHeadData.yardShukoDat)}
                        disabled
                      />
                    </Grid2>
                  </Grid2>
                  <Grid2 width={300} order={{ xl: 4 }}>
                    <Typography>親伝票入庫日時</Typography>
                    <Grid2>
                      <TextField defaultValue={'K'} disabled sx={{ width: '10%', minWidth: 50 }} />
                      <DateTime
                        value={oyaJuchuKizaiHeadData.kicsNyukoDat && new Date(oyaJuchuKizaiHeadData.kicsNyukoDat)}
                        disabled
                      />
                    </Grid2>
                    <Grid2>
                      <TextField defaultValue={'Y'} disabled sx={{ width: '10%', minWidth: 50 }} />
                      <DateTime
                        value={oyaJuchuKizaiHeadData.yardNyukoDat && new Date(oyaJuchuKizaiHeadData.yardNyukoDat)}
                        disabled
                      />
                    </Grid2>
                  </Grid2>
                  <Grid2 width={300} order={{ xl: 2 }}>
                    <Typography>キープ入庫日時</Typography>
                    <Grid2>
                      <TextField defaultValue={'K'} disabled sx={{ width: '10%', minWidth: 50 }} />
                      <Controller
                        name="kicsNyukoDat"
                        control={control}
                        render={({ field, fieldState }) => (
                          <DateTime
                            value={field.value}
                            minDate={oyaShukoDate ?? undefined}
                            maxDate={oyaNyukoDate ?? undefined}
                            onChange={(newDate) => {
                              if (newDate === null) {
                                field.onChange(null);
                                trigger(KEEP_NYUSHUKO_DATE_FIELDS);
                                const yardNyukoDat = getValues('yardNyukoDat');
                                setKeepJuchuKizaiMeisaiList((prev) =>
                                  prev.map((d) =>
                                    yardNyukoDat
                                      ? { ...d, shozokuId: BASHO_ID.yard }
                                      : { ...d, shozokuId: d.mShozokuId }
                                  )
                                );
                                return;
                              }
                              handleKicsNyukoChange(newDate);
                            }}
                            onCommit={handleKicsNyukoCommit}
                            error={!!fieldState.error}
                            helperText={fieldState.error?.message}
                            disabled={!edit || nyukoFixFlag}
                          />
                        )}
                      />
                    </Grid2>
                    <Grid2>
                      <TextField defaultValue={'Y'} disabled sx={{ width: '10%', minWidth: 50 }} />
                      <Controller
                        name="yardNyukoDat"
                        control={control}
                        render={({ field, fieldState }) => (
                          <DateTime
                            value={field.value}
                            minDate={oyaShukoDate ?? undefined}
                            maxDate={oyaNyukoDate ?? undefined}
                            onChange={(newDate) => {
                              if (newDate === null) {
                                field.onChange(null);
                                trigger(KEEP_NYUSHUKO_DATE_FIELDS);
                                const kicsNyukoDat = getValues('kicsNyukoDat');
                                setKeepJuchuKizaiMeisaiList((prev) =>
                                  prev.map((d) =>
                                    kicsNyukoDat
                                      ? { ...d, shozokuId: BASHO_ID.kics }
                                      : { ...d, shozokuId: d.mShozokuId }
                                  )
                                );
                                return;
                              }
                              handleYardNyukoChange(newDate);
                            }}
                            onCommit={handleYardNyukoCommit}
                            error={!!fieldState.error}
                            helperText={fieldState.error?.message}
                            disabled={!edit || nyukoFixFlag}
                          />
                        )}
                      />
                    </Grid2>
                  </Grid2>
                  <Grid2 width={300} order={{ xl: 3 }}>
                    <Typography>キープ出庫日時</Typography>
                    <Grid2>
                      <TextField defaultValue={'K'} disabled sx={{ width: '10%', minWidth: 50 }} />
                      <Controller
                        name="kicsShukoDat"
                        control={control}
                        render={({ field, fieldState }) => (
                          <DateTime
                            value={field.value}
                            minDate={oyaShukoDate ?? undefined}
                            maxDate={oyaNyukoDate ?? undefined}
                            onChange={(newDate) => {
                              if (newDate === null) {
                                field.onChange(null);
                                trigger(KEEP_NYUSHUKO_DATE_FIELDS);
                                return;
                              }
                              handleKicsShukoChange(newDate);
                            }}
                            onCommit={handleKicsShukoCommit}
                            error={!!fieldState.error}
                            helperText={fieldState.error?.message}
                            disabled={!edit || shukoFixFlag}
                          />
                        )}
                      />
                    </Grid2>
                    <Grid2>
                      <TextField defaultValue={'Y'} disabled sx={{ width: '10%', minWidth: 50 }} />
                      <Controller
                        name="yardShukoDat"
                        control={control}
                        render={({ field, fieldState }) => (
                          <DateTime
                            value={field.value}
                            minDate={oyaShukoDate ?? undefined}
                            maxDate={oyaNyukoDate ?? undefined}
                            onChange={(newDate) => {
                              if (newDate === null) {
                                field.onChange(null);
                                trigger(KEEP_NYUSHUKO_DATE_FIELDS);
                                return;
                              }
                              handleYardShukoChange(newDate);
                            }}
                            onCommit={handleYardShukoCommit}
                            error={!!fieldState.error}
                            helperText={fieldState.error?.message}
                            disabled={!edit || shukoFixFlag}
                          />
                        )}
                      />
                    </Grid2>
                  </Grid2>
                </Grid2>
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
          {/*受注明細(機材)*/}
          {saveKizaiHead && (
            <Paper variant="outlined" sx={{ mt: 2, contain: 'layout paint' }}>
              <Box display="flex" alignItems="center" px={2} height={'30px'}>
                <Typography>受注明細(機材)</Typography>
              </Box>
              <Divider />

              <Dialog open={EqSelectionDialogOpen} maxWidth="sm" fullWidth>
                <OyaEqSelectionDialog
                  juchuHeadId={juchuHeadData.juchuHeadId}
                  oyaJuchuKizaiHeadId={oyaJuchuKizaiHeadData.juchuKizaiHeadId}
                  setEqpts={setEqpts}
                  onClose={handleCloseEqDialog}
                />
              </Dialog>
              {isDetailLoading ? (
                <Loading />
              ) : (
                <>
                  <Box width="100%">
                    <Grid2 container my={1} mx={1} spacing={2}>
                      <Button disabled={!edit || nyukoFixFlag} onClick={handleOpenEqDialog}>
                        <AddIcon fontSize="small" />
                        機材追加
                      </Button>
                      {(keepJuchuKizaiMeisaiList.filter((d) => !d.delFlag).length !== 0 ||
                        keepJuchuContainerMeisaiList.filter((d) => !d.delFlag).length !== 0) && (
                        <Button
                          color="error"
                          disabled={
                            !edit ||
                            nyukoFixFlag ||
                            (keepJuchuKizaiMeisaiList.filter((d) => !d.delFlag && d.selected).length === 0 &&
                              keepJuchuContainerMeisaiList.filter((d) => !d.delFlag && d.selected).length === 0)
                          }
                          onClick={handleDelete}
                        >
                          <Delete fontSize="small" />
                          削除
                        </Button>
                      )}
                    </Grid2>
                    <Box
                      width={'min-content'}
                      display={
                        Object.keys(keepJuchuKizaiMeisaiList.filter((d) => !d.delFlag)).length > 0 ? 'block' : 'none'
                      }
                    >
                      <KeepEqTable
                        rows={keepJuchuKizaiMeisaiList}
                        edit={edit}
                        nyukoFixFlag={nyukoFixFlag}
                        oyaShukoDate={oyaShukoDate}
                        handleMemoChange={handleMemoChange}
                        handleMemo2Change={handleMemo2Change}
                        handleCellChange={handleCellChange}
                        handleEqSelect={handleEqSelect}
                        handleEqAllSelect={handleEqAllSelect}
                      />
                    </Box>
                  </Box>
                  <Box
                    display={keepJuchuContainerMeisaiList.filter((d) => !d.delFlag).length > 0 ? 'block' : 'none'}
                    py={2}
                    width={'fit-content'}
                  >
                    <KeepContainerTable
                      rows={keepJuchuContainerMeisaiList}
                      edit={edit}
                      nyukoFixFlag={nyukoFixFlag}
                      oyaShukoDate={oyaShukoDate}
                      handleContainerMemoChange={handleKeepContainerMemoChange}
                      handleContainerCellChange={handleKeepContainerCellChange}
                      handleCtnSelect={handleCtnSelect}
                      handleCtnAllSelect={handleCtnAllSelect}
                    />
                  </Box>
                </>
              )}
            </Paper>
          )}
        </Container>
      )}
      <AlertDialog open={alertOpen} title={alertTitle} message={alertMessage} onClick={() => setAlertOpen(false)} />
      <IsDirtyAlertDialog open={dirtyOpen} onClick={handleResultDialog} />
      <WorkingConfirmDialog
        open={!!workingConfirmState?.isOpen}
        onClose={handleWorkingConfirmClose}
        isWorking={workingConfirmState?.isWorking ?? true}
        planChangedCount={workingConfirmState?.planChangedCount ?? 0}
      />
      <DeleteAlertDialog
        selectedLength={
          keepJuchuKizaiMeisaiList.filter((data) => !data.delFlag && data.selected).length +
          keepJuchuContainerMeisaiList.filter((data) => !data.delFlag && data.selected).length
        }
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
  // ボタン
  button: {},
};
