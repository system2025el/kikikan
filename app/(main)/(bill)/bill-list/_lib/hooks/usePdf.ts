import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, rgb } from 'pdf-lib';

import { usePdfAssets } from '@/app/(main)/_lib/pdf';

import { BillHeadValues } from '../types';

/** 請求書に使う画像（署名・ロゴ） */
const BILL_PDF_IMAGES = { image: '/images/請求書署名.png', log: '/images/請求書ロゴ.png' };

// PDFデータ生成フック
export const usePdf = (): [(param: BillHeadValues, keisho: string) => Promise<Blob>] => {
  // フォント・画像の読み込み
  const loadAssets = usePdfAssets(BILL_PDF_IMAGES);

  const printBill = async (param: BillHeadValues, keisho: string): Promise<Blob> => {
    const {
      font,
      images: { image, log },
    } = await loadAssets();

    // PDFドキュメント作成
    const pdfDoc = await PDFDocument.create();

    // フォントの設定
    pdfDoc.registerFontkit(fontkit);
    const customFont = await pdfDoc.embedFont(font, { subset: true });

    /* ここから出力内容
     * -----------------------------------------------------------------*/
    // PDFページ生成
    const page = pdfDoc.addPage();

    // ページの高さと幅

    // ------------------------------------------------------------------/

    /* タイトル・請求番号・発行年月日
     * -----------------------------------------------------------------*/
    page.drawText('請　 求　 書', {
      x: 330,
      y: 790,
      font: customFont, // カスタムフォントの設定
      size: 20,
      //color: rgb(0, 0, 0),
      //lineHeight: 10,
      //opacity: 1,
    });

    //TODO 角を丸くする処理を後で追加する？
    const tableX = 440;
    const tableY = 770;
    const cellWidth = 60;
    const cellHeight = 15;

    // 請求番号、発行年月日
    // 外枠
    page.drawRectangle({
      x: tableX,
      y: tableY - cellHeight * 2,
      width: cellWidth * 2,
      height: cellHeight * 2,
      borderColor: rgb(0, 0, 0),
      borderWidth: 0.5,
    });

    // 縦線
    page.drawLine({
      start: { x: tableX + cellWidth, y: tableY - cellHeight * 2 },
      end: { x: tableX + cellWidth, y: tableY },
      thickness: 0.5,
      color: rgb(0, 0, 0),
    });

    // 横線
    page.drawLine({
      start: { x: tableX, y: tableY - cellHeight },
      end: { x: tableX + cellWidth * 2, y: tableY - cellHeight },
      thickness: 0.5,
      color: rgb(0, 0, 0),
    });

    // ヘッダー背景
    page.drawRectangle({
      x: tableX,
      y: tableY - cellHeight,
      width: cellWidth,
      height: cellHeight,
      borderColor: rgb(0, 0, 0),
      borderWidth: 0.5,
    });
    page.drawRectangle({
      x: tableX + cellWidth,
      y: tableY - cellHeight,
      width: cellWidth,
      height: cellHeight,
      borderColor: rgb(0, 0, 0),
      borderWidth: 0.5,
    });

    // ヘッダーテキスト
    page.drawText('発行年月日', { x: tableX + 10, y: tableY - 12, font: customFont, size: 8 });
    page.drawText('請求番号', { x: tableX + cellWidth + 15, y: tableY - 12, font: customFont, size: 8 });

    // データ
    const issueDateText = param.seikyuDat
      ? param.seikyuDat instanceof Date
        ? param.seikyuDat.toLocaleDateString('ja-JP')
        : String(param.seikyuDat)
      : '';

    page.drawText(issueDateText, {
      x: tableX + 8,
      y: tableY - cellHeight - 12,
      font: customFont,
      size: 8,
    });

    // 請求番号を中央寄せ
    const seikyuText = String(param.seikyuHeadId ?? '');
    const textWidth = customFont.widthOfTextAtSize(seikyuText, 8);
    const cellCenterX = tableX + cellWidth + cellWidth / 2;
    const textX = cellCenterX - textWidth / 2;

    page.drawText(seikyuText, {
      x: textX,
      y: tableY - cellHeight - 12,
      font: customFont,
      size: 8,
    });

    /* ---------------- 取引先：住所+ 会社名 + 御中 ---------------- */
    const mmToPt = 2.83465;
    const maxWidth = 190; // 共通の最大幅
    const formatSize = 10;
    const clientInfoX = 22 * mmToPt;
    let clientInfoY = 842 - 18 * mmToPt;

    // --- 【共通の描画関数】 ---
    const drawTextWithAutoResize = (
      text: string | number | undefined | null,
      x: number,
      y: number,
      baseSize: number,
      maxWidth: number
    ) => {
      if (!text) return y;

      const stringText = String(text);
      const textWidth = customFont.widthOfTextAtSize(stringText, baseSize);
      let finalSize = baseSize;

      if (textWidth > maxWidth) {
        finalSize = (maxWidth / textWidth) * baseSize;
      }

      page.drawText(stringText, {
        x: x,
        y: y,
        font: customFont,
        size: finalSize,
      });

      return y;
    };

    // 郵便番号
    drawTextWithAutoResize(param.adrPost, clientInfoX, clientInfoY, formatSize, maxWidth);

    // 住所
    clientInfoY -= 15;
    drawTextWithAutoResize(param.adrShozai, clientInfoX, clientInfoY, formatSize, maxWidth);

    // ビル名等
    clientInfoY -= 15;
    drawTextWithAutoResize(param.adrTatemono, clientInfoX, clientInfoY, formatSize, maxWidth);

    // その他
    if (param.adrSonota) {
      clientInfoY -= 15;
      drawTextWithAutoResize(param.adrSonota, clientInfoX, clientInfoY, formatSize, maxWidth);
      // 会社名
      clientInfoY -= 10; // 会社名だけ少し間隔をあける
      // 敬称は顧客マスタの登録値（「その他」が無いときと同じ）
      const companyName = param.aite.nam ? `${param.aite.nam}  ${keisho}` : '';
      drawTextWithAutoResize(companyName, clientInfoX, clientInfoY, formatSize, maxWidth);

      // 顧客番号
      clientInfoY -= 75; // 1行下にずらす
      page.drawText(`顧客番号：${param.aite.id} `, {
        x: 35,
        y: clientInfoY - 20,
        font: customFont,
        size: 11,
      });
    } else {
      // 会社名
      clientInfoY -= 25; // 会社名だけ少し間隔をあける
      const companyName = param.aite.nam ? `${param.aite.nam}  ${keisho}` : '';
      drawTextWithAutoResize(companyName, clientInfoX, clientInfoY, formatSize, maxWidth);

      // 顧客番号
      clientInfoY -= 75; // 1行下にずらす
      page.drawText(`顧客番号：${param.aite.id} `, {
        x: 35,
        y: clientInfoY - 20,
        font: customFont,
        size: 11,
      });
    }

    // // 会社名
    // clientInfoY -= 25; // 会社名だけ少し間隔をあける
    // const companyName = `${param.aite.nam}御中`;
    // drawTextWithAutoResize(companyName, clientInfoX, clientInfoY, formatSize, maxWidth);

    // // 顧客番号
    // clientInfoY -= 75; // 1行下にずらす
    // page.drawText(`顧客番号：${param.aite.id} `, {
    //   x: 35,
    //   y: clientInfoY - 20,
    //   font: customFont,
    //   size: 11,
    // });

    /* ---------------- 請求額 ---------------- */
    // テーブルの基本設定
    const billingTableX = 35; // 左端からの位置
    const billingTableWidth = 260; // テーブル全体の幅
    const billingTableRowHeight = 20; // 1行の高さ
    const billingTableHeight = billingTableRowHeight * 3; // テーブル全体の高さ

    // pngImageの下と合うようにテーブルの下辺を設定
    const pngImageBottomY = tableY - 215;
    const billingTableBottomY = pngImageBottomY;
    const billingTableTopY = billingTableBottomY + billingTableHeight;

    // 右側の余白
    const rightPadding = 5;
    // --- 1行目：今回ご請求金額 ---
    const totalAmountText = '￥' + Number(param.gokeiAmt ?? 0).toLocaleString();
    const totalAmountTextWidth = customFont.widthOfTextAtSize(totalAmountText, 12);
    const totalAmountX = billingTableX + billingTableWidth - totalAmountTextWidth - rightPadding;
    // 背景色と枠線
    page.drawRectangle({
      x: billingTableX,
      y: billingTableTopY - billingTableRowHeight + 20,
      width: billingTableWidth,
      height: billingTableRowHeight,
      borderColor: rgb(0, 0, 0),
      borderWidth: 1,
    });
    const dividerX = billingTableX + 120; // 縦線
    page.drawLine({
      start: { x: dividerX, y: billingTableTopY - billingTableRowHeight + 20 },
      end: { x: dividerX, y: billingTableTopY - billingTableRowHeight + 20 + billingTableRowHeight },
      color: rgb(0, 0, 0),
      thickness: 1,
    });
    // テキスト
    page.drawText('今回ご請求金額', {
      x: billingTableX + 20,
      y: billingTableTopY - billingTableRowHeight + 25,
      font: customFont,
      size: 12,
    });
    page.drawText(totalAmountText, {
      x: totalAmountX, // 金額の表示位置
      y: billingTableTopY - billingTableRowHeight + 25,
      font: customFont,
      size: 12,
    });

    if (param.zeiRat) {
      //消費税が設定していない場合、対象合計と消費税の枠を非表示にする。
      // --- 2行目：（）％対象合計 ---
      const subtotalText = '￥' + Number(param.preTaxGokeiAmt ?? 0).toLocaleString();
      const subtotalTextWidth = customFont.widthOfTextAtSize(subtotalText, 10);
      const amountX = billingTableX + billingTableWidth - subtotalTextWidth - rightPadding;

      page.drawRectangle({
        x: billingTableX + 50,
        y: billingTableBottomY + billingTableRowHeight,
        width: billingTableWidth - 50,
        height: billingTableRowHeight,
        borderColor: rgb(0, 0, 0),
        borderWidth: 0.5,
      });

      // 縦線
      const dividerX2 = billingTableX + 150;
      page.drawLine({
        start: { x: dividerX2, y: billingTableBottomY + billingTableRowHeight },
        end: { x: dividerX2, y: billingTableBottomY + billingTableRowHeight * 2 },
        color: rgb(0, 0, 0),
        thickness: 0.5,
      });

      page.drawText(`${param.zeiRat ?? ''}％対象合計`, {
        x: billingTableX + 70,
        y: billingTableBottomY + billingTableRowHeight + 6,
        font: customFont,
        size: 10,
      });
      page.drawText(subtotalText, {
        x: amountX, // 縦線の右側に配置
        y: billingTableBottomY + billingTableRowHeight + 6,
        font: customFont,
        size: 10,
      });

      // --- 3行目：消費税 ---
      const taxText = '￥' + Number(param.zeiAmt ?? 0).toLocaleString();
      const taxTextWidth = customFont.widthOfTextAtSize(taxText, 10);
      const taxAmountX = billingTableX + billingTableWidth - taxTextWidth - rightPadding;

      // 長方形の描画
      page.drawRectangle({
        x: billingTableX + 50,
        y: billingTableBottomY,
        width: billingTableWidth - 50,
        height: billingTableRowHeight,
        borderColor: rgb(0, 0, 0),
        borderWidth: 0.5,
      });

      // 縦線の描画
      page.drawLine({
        start: { x: dividerX2, y: billingTableBottomY },
        end: { x: dividerX2, y: billingTableBottomY + billingTableRowHeight },
        color: rgb(0, 0, 0),
        thickness: 0.5,
      });

      page.drawText(`消費税（${param.zeiRat ?? ''}％）`, {
        x: billingTableX + 70,
        y: billingTableBottomY + 7,
        font: customFont,
        size: 10,
      });
      // 金額（右寄せ）
      page.drawText(taxText, {
        x: taxAmountX, // 計算したX座標を使用
        y: billingTableBottomY + 7,
        font: customFont,
        size: 10,
      });
    }

    /* ---------------- 署名画像 ---------------- */
    const pngImage = await pdfDoc.embedPng(image);
    pngImage.scale(1);
    page.drawImage(pngImage, {
      x: tableX - 117,
      y: tableY - 215,
      width: 250,
      height: 180,
    });
    /* ---------------- 社名画像 ---------------- */
    const pngLog = await pdfDoc.embedPng(log);
    pngLog.scale(1);
    page.drawImage(pngLog, {
      x: tableX - 115, //横
      y: tableY - cellHeight - 17, //縦
      width: 110,
      height: 35,
    });

    const rowHeight = 20;
    // 請求額・署名の下から明細までの余白（明細ヘッダーどうしの間より広く、明細1行分あける）
    let drawPositionY = billingTableBottomY - 10 - rowHeight;
    const pageWidth = 525; // ページ幅に合わせて調整
    const pageMarginBottom = 50; // ページ下余白
    const pageTopY = 800; // 2ページ目以降の描画開始位置

    // 日付フォーマッタ
    function formatDate(date: string | number | Date | null | undefined) {
      if (!date) return '';
      const d = new Date(date);
      if (isNaN(d.getTime())) return '';
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${year}/${month}/${day}`;
    }

    // ページを切り替える関数
    function addNewPage() {
      const newPage = pdfDoc.addPage([595, 842]); // A4
      return newPage;
    }

    // 描画対象のページ
    let currentPage = page;

    // 各明細ヘッダを処理
    param.meisaiHeads.forEach((meisai, index) => {
      // 明細がなくてもヘッダ情報を出すように変更
      const meisaiList = meisai?.meisai ?? [];

      // ページをまたぐなら明細ヘッダーを丸ごと次のページへ送る。
      // 1ページに収まらない長さのときと、1つ目の明細ヘッダー（送ると1ページ目が請求額だけになる）は途中で分け、
      // その場合も公演情報・項目見出し・明細1行目は同じページに置く
      const infoHeight = rowHeight * 1.5 + rowHeight; // 公演情報2段
      const tableRowCount = meisaiList.length + 3; // 項目見出し・明細・値引き行・伝票計
      const blockHeight = infoHeight + rowHeight * tableRowCount;
      const minBlockHeight = infoHeight + rowHeight * 2;
      const needHeight = index > 0 && blockHeight <= pageTopY - pageMarginBottom ? blockHeight : minBlockHeight;
      if (drawPositionY - needHeight < pageMarginBottom) {
        currentPage = addNewPage();
        drawPositionY = pageTopY;
      }

      // --- 公演情報テーブル ---
      const colWidthsPerRow = [
        [40, 60, 40, 385],
        [40, 60, 40, 385], //  ダミー
        [40, 205, 40, 130, 40, 70],
      ];

      const rows: (string | number)[][] = [
        ['受注番号', meisai?.juchuHeadId ?? '', '公演名', meisai?.koenNam ?? ''],
        ['', '', '', ''], //ダミー（↑を2行にするための）
        [
          '公演場所',
          meisai?.koenbashoNam ?? '',
          '貸出期間',
          `${formatDate(meisai?.seikyuRange?.strt)}～${formatDate(meisai?.seikyuRange?.end)}`,
          '御担当',
          meisai?.kokyakuTantoNam ? `${meisai?.kokyakuTantoNam} 様` : '',
        ],
      ];

      rows.forEach((row, rowIndex) => {
        if (rowIndex === 1) return;
        const currentRowHeight = rowIndex === 0 ? rowHeight * 1.5 : rowHeight;
        if (drawPositionY - currentRowHeight < pageMarginBottom) {
          currentPage = addNewPage();
          drawPositionY = pageTopY;
        }
        const colWidths = colWidthsPerRow[rowIndex];
        let colX = billingTableX;

        // 横線
        currentPage.drawLine({
          start: { x: colX, y: drawPositionY },
          end: { x: colX + pageWidth, y: drawPositionY },
          thickness: 1,
          color: rgb(0, 0, 0),
        });

        row.forEach((cellText, colIndex) => {
          const cellWidth = colWidths[colIndex];
          if (!cellWidth) return;

          // 偶数列をグレー背景
          if (colIndex % 2 === 0) {
            currentPage.drawRectangle({
              x: colX,
              y: drawPositionY - currentRowHeight,
              width: cellWidth,
              height: currentRowHeight,
              color: rgb(0.9, 0.9, 0.9),
            });
          }

          // 枠線
          currentPage.drawRectangle({
            x: colX,
            y: drawPositionY - currentRowHeight,
            width: cellWidth,
            height: currentRowHeight,
            borderColor: rgb(0, 0, 0),
            borderWidth: 1,
          });

          // テキスト
          const textToDraw = String(cellText);
          const textWidth = customFont.widthOfTextAtSize(textToDraw, 9);
          let textX: number;
          if (colIndex % 2 === 0) {
            // 偶数列（項目名）は中央寄せ
            textX = colX + (cellWidth - textWidth) / 2;
          } else if (typeof cellText === 'number') {
            // 数値は右寄せ
            textX = colX + cellWidth - textWidth - 5;
          } else {
            // 文字列は左寄せ
            textX = colX + 5;
          }
          let textToDrawFinal = textToDraw;
          const availableWidth = cellWidth - (colIndex % 2 === 0 ? 0 : 10);
          const fontSize = 9;

          if (rowIndex === 0 && customFont.widthOfTextAtSize(textToDraw, fontSize) > availableWidth) {
            let line1 = '';
            let line2 = textToDraw;
            for (let i = 0; i < textToDraw.length; i++) {
              if (customFont.widthOfTextAtSize(line1 + textToDraw[i], fontSize) <= availableWidth) {
                line1 += textToDraw[i];
              } else {
                line2 = textToDraw.slice(i);
                break;
              }
            }
            // 2行目も溢れるならカット
            if (customFont.widthOfTextAtSize(line2, fontSize) > availableWidth) {
              while (customFont.widthOfTextAtSize(line2, fontSize) > availableWidth && line2.length > 0) {
                line2 = line2.slice(0, -1);
              }
            }
            textToDrawFinal = line1 + '\n' + line2;
          } else {
            if (customFont.widthOfTextAtSize(textToDrawFinal, fontSize) > availableWidth) {
              while (
                customFont.widthOfTextAtSize(textToDrawFinal, fontSize) > availableWidth &&
                textToDrawFinal.length > 0
              ) {
                // 御担当だけ「様」を残す
                if (rowIndex === 2 && colIndex === 5) {
                  textToDrawFinal = textToDrawFinal.slice(0, -2) + '様';
                } else {
                  textToDrawFinal = textToDrawFinal.slice(0, -1);
                }
              }
            }
          }

          // 描画
          /*if (rowIndex === 0 && colIndex === 3) {
            currentPage.drawText(textToDrawFinal, {
              x: textX,
              y: drawPositionY - currentRowHeight + 18,
              font: customFont,
              size: fontSize,
              color: rgb(0, 0, 0),
              lineHeight: fontSize + 2,
            });
          } else*/ if (rowIndex === 0) {
            currentPage.drawText(textToDrawFinal, {
              x: textX,
              y: drawPositionY - currentRowHeight + 12,
              font: customFont,
              size: fontSize,
              color: rgb(0, 0, 0),
            });
          } else {
            currentPage.drawText(textToDrawFinal, {
              x: textX,
              y: drawPositionY - currentRowHeight + 7,
              font: customFont,
              size: fontSize,
              color: rgb(0, 0, 0),
            });
          }

          colX += cellWidth;
        });

        drawPositionY -= currentRowHeight;
      });

      // --- 明細テーブルデータ ---
      const columnWidthsByRow = {
        header: [275, 30, 50, 80, 90],
        data: [275, 30, 50, 80, 90],
        line: [355, 80, 90],
        summary: [435, 90],
      };

      const tableData = [
        ['項　　　　　　　目', '数量', '本番日数', '単価', '金額'],
        ...meisaiList.map((item) => {
          return !item.qty && !item.honbanbiQty && !item.tankaAmt
            ? [item.nam ?? '', '', '', '', '']
            : [item.nam ?? '', item.qty ?? 0, item.honbanbiQty ?? 0, item.tankaAmt ?? 0, item.shokeiAmt ?? 0];
        }),
        ...(meisai?.nebikiAmt && meisai.nebikiAmt !== 0
          ? [
              [
                '',
                '         値引き',
                {
                  text: `￥-${Number(meisai.nebikiAmt).toLocaleString()}`,
                },
              ],
            ]
          : [['', '', '']]),
        ['伝　票　計', meisai?.nebikiAftAmt],
      ];
      // --- 明細テーブル描画 ---
      const fontSize = 10;

      tableData.forEach((row, rowIndex) => {
        // 改ページ処理（重複ヘッダー防止）。
        // 最後の明細行・値引き行・伝票計は同じページに置く（値引き行は値引きが無いと空行なので、
        // 明細行を一緒に送らないと次のページが見出し・空行・伝票計だけになる）
        const lastDataRowIndex = tableData.length - 3;
        const rowsToKeep =
          rowIndex > 0 && rowIndex === lastDataRowIndex ? 3 : rowIndex === tableData.length - 2 ? 2 : 1;
        if (drawPositionY - rowHeight * rowsToKeep < pageMarginBottom) {
          currentPage = addNewPage();
          drawPositionY = pageTopY;

          if (rowIndex !== 0) {
            const header = ['項　　　　　　　目', '数量', '本番日数', '単価', '金額'];
            let colX = billingTableX;
            header.forEach((h, i) => {
              const w = columnWidthsByRow.header[i];
              currentPage.drawRectangle({
                x: colX,
                y: drawPositionY - rowHeight,
                width: w,
                height: rowHeight,
                color: rgb(0.804, 0.894, 0.808),
                borderColor: rgb(0, 0, 0),
                borderWidth: 1,
              });
              currentPage.drawText(h, {
                x: colX + (w - customFont.widthOfTextAtSize(h, fontSize)) / 2,
                y: drawPositionY - rowHeight + 7,
                font: customFont,
                size: fontSize,
                color: rgb(0, 0, 0),
              });
              colX += w;
            });
            drawPositionY -= rowHeight;
          }
        }

        let currentRowWidths: number[];
        let fillColor: ReturnType<typeof rgb> | undefined;

        const summaryRowIndex = tableData.length - 1;
        const lineRowIndex = tableData.length - 2;

        if (rowIndex === 0) {
          // 0行目: header
          currentRowWidths = columnWidthsByRow.header;
          fillColor = rgb(0.804, 0.894, 0.808);
        } else if (rowIndex === summaryRowIndex) {
          // 最終行: summary
          currentRowWidths = columnWidthsByRow.summary;
        } else if (rowIndex === lineRowIndex) {
          // 最終から2番目の行: line
          currentRowWidths = columnWidthsByRow.line;
        } else {
          // それ以外: data
          currentRowWidths = columnWidthsByRow.data;
        }

        let colX = billingTableX;
        row.forEach((cellText, colIndex) => {
          const cellWidth = currentRowWidths[colIndex];
          if (!cellWidth) return;

          let textToDraw = '';
          const textColor = rgb(0, 0, 0); // 基本は黒

          if (typeof cellText === 'object' && cellText !== null) {
            // オブジェクト（値引き）の場合
            textToDraw = cellText.text;
          } else if (typeof cellText === 'number') {
            // 数値の場合
            textToDraw = cellText.toLocaleString();
          } else {
            // 文字列の場合
            textToDraw = String(cellText ?? '');
          }

          // 伝票計の￥マーク付与
          if (rowIndex === tableData.length - 1 && colIndex === 1) {
            if (!textToDraw.startsWith('￥')) textToDraw = '￥' + textToDraw;
          }
          // ------------------------------

          // 背景と枠
          currentPage.drawRectangle({
            x: colX,
            y: drawPositionY - rowHeight,
            width: cellWidth,
            height: rowHeight,
            color: fillColor,
            borderColor: rgb(0, 0, 0),
            borderWidth: 1,
          });

          const textWidth = customFont.widthOfTextAtSize(textToDraw, fontSize);
          let textX: number;

          // 右寄せ・中央寄せの判定
          if (rowIndex === 0) {
            textX = colX + (cellWidth - textWidth) / 2; // ヘッダー中央
          } else if (rowIndex === summaryRowIndex && colIndex === 0) {
            textX = colX + (cellWidth - textWidth) / 2; // 伝票計ラベル中央
          } else if (typeof cellText === 'number' || (typeof cellText === 'object' && cellText !== null)) {
            // 数値、または値引きオブジェクトは右寄せ
            textX = colX + cellWidth - textWidth - 5;
          } else {
            textX = colX + 2; // その他は左寄せ
          }

          // テキスト描画
          currentPage.drawText(textToDraw, {
            x: textX,
            y: drawPositionY - rowHeight + (rowHeight - fontSize) / 2 + 1,
            font: customFont,
            size: fontSize,
            color: textColor, // 判定した色を適用
          });

          colX += cellWidth;
        });

        drawPositionY -= rowHeight;
      });

      // 明細ごとに余白
      drawPositionY -= 10;
    });

    /* ---------------- フッター描画処理 ---------------- */

    // すべてのページを取得
    const pages = pdfDoc.getPages();
    const totalPages = pages.length;

    // フッターに表示する共通情報
    const footerDate = issueDateText;
    const footerSeikyuNo = `請求番号：${param.seikyuHeadId ?? ''}`;
    const footerCompanyName = '株式会社　エンジニア・ライティング';

    const footerY = 35; // ページ下部からのY座
    const footerFontSize = 9;

    // 各ページにフッターを描画
    pages.forEach((targetPage, index) => {
      const currentPageNum = index + 1;
      const pageInfoText = `PAGE : ${currentPageNum} / ${totalPages}`;

      // フッターの左側に表示するテキスト
      const leftText = `${footerDate}   　　　${footerSeikyuNo}　　　　${footerCompanyName}`;

      // ページ番号を右寄せにするための計算
      const pageInfoTextWidth = customFont.widthOfTextAtSize(pageInfoText, footerFontSize);
      const pageWidth = targetPage.getSize().width;
      const rightTextX = pageWidth - pageInfoTextWidth - 40;

      // 左側のテキストを描画
      targetPage.drawText(leftText, {
        x: 40, // 左マージンを40に設定
        y: footerY,
        font: customFont,
        size: footerFontSize,
        color: rgb(0, 0, 0),
      });

      // 右側のページ番号を描画
      targetPage.drawText(pageInfoText, {
        x: rightTextX,
        y: footerY,
        font: customFont,
        size: footerFontSize,
        color: rgb(0, 0, 0),
      });
    });

    /* ---------------- フッター描画処理 (ここまで) ---------------- */

    /*　ここまで出力内容
     * -----------------------------------------------------------------*/

    const pdfBytes: Uint8Array = await pdfDoc.save();

    const blob = new Blob([pdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' });

    return blob;
  };

  return [printBill];
};
