'use client';

import { PDFFont } from 'pdf-lib';
import { useCallback, useEffect, useRef } from 'react';

/** PDFに埋め込む日本語フォント */
const PDF_FONT_PATH = '/fonts/ipaexg.ttf';

/** PDF用に読み込んだフォントと画像 */
export type PdfAssets<K extends string> = {
  font: ArrayBuffer;
  images: Record<K, ArrayBuffer>;
};

/** ファイルを読み込む。404 などはエラーにする（エラーのページをフォント・画像として覚えないように） */
const fetchBytes = async (path: string) => {
  const res = await fetch(path);
  if (!res.ok) {
    throw new Error(`PDF用のファイルを読み込めませんでした: ${path} (${res.status})`);
  }
  return res.arrayBuffer();
};

/**
 * PDF用のフォント（約6MB）と画像を読み込むフック
 *
 * 画面を開いたときに読み込みを始め、戻り値の関数は読み込みの完了を待ってから返す。
 * 開いてすぐに印刷しても、読み込み前の空のフォントで作ろうとして失敗しない。
 * 2回目以降は読み込み済みのものを返す。失敗したときは次に呼んだときに取り直す。
 * @param images 画像の名前とパス（画面の定数を渡す。読み込みは最初の1回だけ）
 */
export const usePdfAssets = <K extends string>(images: Record<K, string>) => {
  const imagesRef = useRef(images);
  const loadingRef = useRef<Promise<PdfAssets<K>> | null>(null);

  const loadAssets = useCallback((): Promise<PdfAssets<K>> => {
    if (!loadingRef.current) {
      const entries = Object.entries(imagesRef.current) as [K, string][];
      loadingRef.current = Promise.all([
        fetchBytes(PDF_FONT_PATH),
        ...entries.map(([, path]) => fetchBytes(path)),
      ]).then(([font, ...imageBytes]) => ({
        font,
        images: Object.fromEntries(entries.map(([key], i) => [key, imageBytes[i]])) as Record<K, ArrayBuffer>,
      }));
      // 失敗したら次の呼び出しで取り直す
      loadingRef.current.catch(() => {
        loadingRef.current = null;
      });
    }
    return loadingRef.current;
  }, []);

  // 画面を開いたときに読み込んでおく（ここでの失敗は印刷時に取り直す）
  useEffect(() => {
    loadAssets().catch(() => {});
  }, [loadAssets]);

  return loadAssets;
};

/**
 * 1行に収まるよう末尾を切り詰める（省略記号は付けない）
 */
export const truncateText = (text: string, font: PDFFont, fontSize: number, maxWidth: number) => {
  // 1行に収まる場合
  if (font.widthOfTextAtSize(text, fontSize) <= maxWidth) {
    return text;
  }

  let currentText = '';
  let currentWidth = 0;

  for (const item of text.split('')) {
    const wordWidth = font.widthOfTextAtSize(item, fontSize);
    if (currentWidth + wordWidth <= maxWidth) {
      currentText += item;
      currentWidth += wordWidth;
    } else {
      // 1行分のテキスト確定
      break;
    }
  }

  return currentText;
};

/**
 * 改行（\n）と幅で折り返して行に分ける
 * @param splitComma カンマでも改行するか（入庫の員数表のメモ。合体した伝票の分がカンマでつながって来る）
 */
export const wrapText = (
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number,
  { splitComma = false }: { splitComma?: boolean } = {}
): string[] => {
  const lines: string[] = [];
  const rawLines = (splitComma ? text.split(',') : [text]).flatMap((line) => line.split('\n'));

  rawLines.forEach((rawLine) => {
    let currentLine = '';

    for (const char of rawLine.split('')) {
      const testLine = currentLine + char;
      const width = font.widthOfTextAtSize(testLine, fontSize);
      if (width > maxWidth && currentLine !== '') {
        lines.push(currentLine);
        currentLine = char;
      } else {
        currentLine = testLine;
      }
    }
    lines.push(currentLine);
  });

  return lines;
};
