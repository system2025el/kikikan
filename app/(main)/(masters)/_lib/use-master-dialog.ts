'use client';

import { BaseSyntheticEvent, Dispatch, SetStateAction, useEffect, useState } from 'react';
import { FieldValues, Path, UseFormReturn } from 'react-hook-form';

import { useStableCallback } from '../../_lib/hook';
import { FAKE_NEW_ID } from './constants';

/** タイトルのボタンで押した処理（保存・無効化・有効化） */
export type MasterDialogAction = 'save' | 'delete' | 'restore' | undefined;

/**
 * マスタ詳細ダイアログ（新規・編集・無効化・有効化）の共通処理
 *
 * 新規か編集かは id が FAKE_NEW_ID かどうかで決まる。
 * 保存・有効化・無効化が成功したらダイアログを閉じて onSaved（一覧の取り直し）を呼ぶ。
 * 失敗したらダイアログを開いたままスナックバーで知らせる。
 */
export const useMasterDialog = <T extends FieldValues>({
  id,
  empty,
  form,
  load,
  loadOnNew = false,
  add,
  update,
  setDelFlg,
  onSaved,
  onClose,
}: {
  /** 開くマスタのid。FAKE_NEW_ID なら新規 */
  id: number;
  /** 新規のときのフォームの値（画面の定数を渡す。毎回作ると読み込みがやり直される） */
  empty: T;
  form: UseFormReturn<T>;
  /** 1件を取る。戻り値でフォームを初期化する。選択肢など画面独自の値はこの中で state に入れる */
  load: () => Promise<T | null | undefined>;
  /** 新規のときも load を呼ぶか（選択肢を一緒に取る画面。戻り値は使わず empty で初期化する） */
  loadOnNew?: boolean;
  /** 新規登録 */
  add: (data: T) => Promise<unknown>;
  /** 更新（保存ボタン） */
  update: (data: T) => Promise<unknown>;
  /** 無効化（true）・有効化（false）。values はフォームの今の値 */
  setDelFlg: (values: T, delFlg: boolean) => Promise<unknown>;
  /** 保存などが成功したあとに呼ぶ（一覧の取り直し） */
  onSaved: () => void | Promise<void>;
  /** ダイアログを閉じる */
  onClose: () => void;
}) => {
  /* DBのローディング状態 */
  const [isLoading, setIsLoading] = useState(true);
  /* 読み込みのエラー（描画中に投げてエラー画面に出す） */
  const [error, setError] = useState<Error | null>(null);
  /* ダイアログでの編集モードかどうか */
  const [editable, setEditable] = useState(false);
  /* 新規作成かどうか */
  const [isNew, setIsNew] = useState(false);
  /* 未保存ダイアログ出すかどうか */
  const [dirtyOpen, setDirtyOpen] = useState(false);
  /* 無効化確認ダイアログ出すかどうか */
  const [deleteOpen, setDeleteOpen] = useState(false);
  /* submit時のactions (save, delete, restore) */
  const [action, setAction] = useState<MasterDialogAction>(undefined);
  /* スナックバー */
  const [snackBarOpen, setSnackBarOpen] = useState(false);
  const [snackBarMessage, setSnackBarMessage] = useState('');

  const {
    reset,
    getValues,
    handleSubmit,
    watch,
    formState: { isDirty },
  } = form;

  const isDeleted = !!watch('delFlg' as Path<T>);

  /* 画面ごとに毎回作り直される関数なので、読み込みの effect の依存に入れない */
  const stableLoad = useStableCallback(load);

  /** 失敗をスナックバーで知らせる */
  const notifyError = (message: string) => {
    setSnackBarMessage(message);
    setSnackBarOpen(true);
  };

  /* 詳細ダイアログを閉じる */
  const closeDialog = () => {
    setEditable(false);
    setIsNew(false);
    onClose();
  };

  /* ×ボタンを押したとき */
  const handleClickClose = () => {
    if (isDirty) {
      setDirtyOpen(true);
    } else {
      closeDialog();
    }
  };

  /** DB処理を実行し、成功したら閉じて一覧を取り直す */
  const runAndClose = async (fn: () => Promise<unknown>, errorMessage: string) => {
    setIsLoading(true);
    try {
      await fn();
    } catch {
      notifyError(errorMessage);
      return;
    } finally {
      setIsLoading(false);
    }
    closeDialog();
    onSaved();
  };

  /* フォームを送信 */
  const onSubmit = async (data: T) => {
    if (id === FAKE_NEW_ID) {
      await runAndClose(() => add(data), '保存に失敗しました');
    } else if (action === 'save') {
      await runAndClose(() => update(data), '保存に失敗しました');
    } else if (action === 'delete') {
      setDeleteOpen(true);
    } else if (action === 'restore') {
      await runAndClose(() => setDelFlg(getValues(), false), '有効化に失敗しました');
    }
  };

  /* 無効化確認ダイアログで無効化を選んだとき */
  const handleConfirmDelete = async () => {
    setIsLoading(true);
    try {
      await setDelFlg(getValues(), true);
    } catch {
      notifyError('無効化に失敗しました');
      return;
    } finally {
      setDeleteOpen(false);
      setIsLoading(false);
    }
    closeDialog();
    await onSaved();
  };

  /* 初期表示 */
  useEffect(() => {
    const init = async () => {
      try {
        if (id === FAKE_NEW_ID) {
          // 新規追加モード
          if (loadOnNew) await stableLoad();
          reset(empty);
          setEditable(true);
          setIsNew(true);
        } else {
          const data = await stableLoad();
          if (data) reset(data);
        }
        setIsLoading(false);
      } catch (e) {
        setError(e instanceof Error ? e : new Error(String(e)));
      }
    };
    init();
  }, [id, empty, reset, stableLoad, loadOnNew]);

  if (error) throw error;

  return {
    isLoading,
    editable,
    setEditable,
    isNew,
    isDirty,
    isDeleted,
    setAction,
    submit: handleSubmit(onSubmit),
    handleClickClose,
    closeDialog,
    dirtyOpen,
    setDirtyOpen,
    deleteOpen,
    setDeleteOpen,
    handleConfirmDelete,
    snackBarOpen,
    setSnackBarOpen,
    snackBarMessage,
  };
};

/** useMasterDialog の戻り値（MasterDialogFrame に渡す） */
export type MasterDialogState = {
  isLoading: boolean;
  editable: boolean;
  setEditable: Dispatch<SetStateAction<boolean>>;
  isNew: boolean;
  isDirty: boolean;
  isDeleted: boolean;
  setAction: Dispatch<SetStateAction<MasterDialogAction>>;
  submit: (e?: BaseSyntheticEvent) => Promise<void>;
  handleClickClose: () => void;
  closeDialog: () => void;
  dirtyOpen: boolean;
  setDirtyOpen: Dispatch<SetStateAction<boolean>>;
  deleteOpen: boolean;
  setDeleteOpen: Dispatch<SetStateAction<boolean>>;
  handleConfirmDelete: () => Promise<void>;
  snackBarOpen: boolean;
  setSnackBarOpen: Dispatch<SetStateAction<boolean>>;
  snackBarMessage: string;
};
