import React, { useCallback, useRef } from 'react';

/**
 * 明細表の数量入力欄を Enter・矢印キーで移動するためのフック（受注機材明細のメイン・返却・キープの表で共通）
 *
 * - Enter・↓：同じ列の次の行、↑：同じ列の前の行。入力できない（disabled）欄は飛ばして、次に入力できる行へ移る
 * - →・←：同じ行の隣の列（列が無い向きでは何もしない＝入力欄の中でカーソルが動く）。隣の欄が入力できなければ移らない
 *
 * 行は React.memo しているので、cellRef は同じ (列, 行) には常に同じ関数を返し、onKeyDown も参照を固定している
 * @param colCount 入力欄の列数
 * @returns cellRef(列, 行)：入力欄の inputRef に渡す関数、onKeyDown(e, 列, 行)：入力欄の onKeyDown で呼ぶ
 */
export const useCellNavigation = (colCount: number) => {
  // [列][行] の入力欄
  const cells = useRef<(HTMLInputElement | null)[][]>([]);
  // (列, 行) ごとの ref 用コールバック（React.memo が効くよう参照を固定する）
  const refCallbacks = useRef(new Map<string, (el: HTMLInputElement | null) => void>());

  const cellRef = useCallback((col: number, row: number) => {
    const key = `${col}:${row}`;
    let callback = refCallbacks.current.get(key);
    if (!callback) {
      callback = (el: HTMLInputElement | null) => {
        (cells.current[col] ??= [])[row] = el;
      };
      refCallbacks.current.set(key, callback);
    }
    return callback;
  }, []);

  /**
   * 同じ列で上下に移る（入力できない行は飛ばす）
   * @param col 列
   * @param row 起点の行
   * @param step 1:下 -1:上
   */
  const focusVertical = useCallback((col: number, row: number, step: 1 | -1) => {
    const column = cells.current[col] ?? [];
    for (let i = row + step; i >= 0 && i < column.length; i += step) {
      const el = column[i];
      if (el && !el.disabled) {
        el.focus();
        return;
      }
    }
  }, []);

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent, col: number, row: number) => {
      if (e.key === 'Enter' || e.key === 'ArrowDown') {
        e.preventDefault();
        focusVertical(col, row, 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        focusVertical(col, row, -1);
      } else if ((e.key === 'ArrowRight' && col + 1 < colCount) || (e.key === 'ArrowLeft' && col > 0)) {
        e.preventDefault();
        const el = cells.current[e.key === 'ArrowRight' ? col + 1 : col - 1]?.[row];
        if (el && !el.disabled) el.focus();
      }
    },
    [colCount, focusVertical]
  );

  return { cellRef, onKeyDown };
};
