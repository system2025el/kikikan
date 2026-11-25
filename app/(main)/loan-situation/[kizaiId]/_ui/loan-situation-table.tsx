'use client';

import {
  Box,
  Button,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableFooter,
  TableHead,
  TableRow,
} from '@mui/material';

import { JUCHU_KIZAI_HEAD_KBN } from '@/app/_lib/constants';
import { dispColors } from '@/app/(main)/_lib/colors';
import { toJapanMDString } from '@/app/(main)/_lib/date-conversion';
import { permission } from '@/app/(main)/_lib/permission';
import { openOrFocusTab } from '@/app/(main)/_lib/tab-focus';
import { User } from '@/app/(main)/_lib/types';
import { LightTooltipWithText } from '@/app/(main)/(masters)/_ui/tables';
import { buildNyukoListPath } from '@/app/(main)/nyuko-list/_lib/search-params';
import { buildShukoListPath } from '@/app/(main)/shuko-list/_lib/search-params';

import { LoanJuchu, LoanStockTableValues, LoanUseTableValues } from '../_lib/types';

type LoanSituationTableProps = {
  user: User;
  rows: LoanJuchu[];
  ref: React.RefObject<HTMLDivElement | null>;
};

export const LoanSituationTable = (props: LoanSituationTableProps) => {
  const { rows, ref, user } = props;

  return (
    <TableContainer
      ref={ref}
      component={Paper}
      style={{ overflowX: 'scroll', overflowY: 'scroll' }}
      square
      variant="outlined"
      sx={{ maxHeight: '80vh' }}
    >
      <Table
        stickyHeader
        padding="none"
        sx={{ borderCollapse: 'separate', borderSpacing: 0, tableLayout: 'fixed', width: 447 }}
      >
        <colgroup>
          <col style={{ width: 65 }} />
          <col style={{ width: 139 }} />
          <col style={{ width: 141 }} />
          <col style={{ width: 51 }} />
          <col style={{ width: 51 }} />
        </colgroup>
        <TableHead>
          <TableRow>
            <TableCell
              align="right"
              sx={{
                height: 25,
                lineHeight: '1rem',
                padding: '4px',
                color: 'black',
                bgcolor: 'white',
                fontWeight: 400,
                minWidth: 0,
              }}
              colSpan={5}
            >
              在庫数
            </TableCell>
          </TableRow>
          <TableRow sx={{ position: 'sticky', top: 25, zIndex: 2 }}>
            <TableCell align="center" style={styles.header}>
              受注番号
            </TableCell>
            <TableCell align="left" style={styles.header}>
              公演名
            </TableCell>
            <TableCell align="left" style={styles.header}>
              受注明細名
            </TableCell>
            <TableCell align="left" style={styles.header}>
              出庫日
            </TableCell>
            <TableCell align="left" style={styles.header}>
              入庫日
            </TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((row, index) => (
            <TableRow key={index} hover>
              <TableCell style={styles.row}>
                <Button
                  variant="text"
                  sx={{ p: 0, height: '15px', m: 0, minWidth: 0, width: 1 }}
                  onClick={() => openOrFocusTab(`/order/${row.juchuHeadId}/view`)}
                  disabled={user?.permission.juchu === permission.none}
                >
                  {row.juchuHeadId}
                </Button>
              </TableCell>
              <TableCell
                style={{
                  borderRight: '1px solid rgba(0, 0, 0, 0.12)',
                  whiteSpace: 'nowrap',
                  height: 25,
                  paddingTop: 0,
                  paddingBottom: 0,
                  paddingLeft: 4,
                  paddingRight: 4,
                  minWidth: 0,
                }}
                sx={{ minWidth: 0 }}
              >
                <LightTooltipWithText variant="body2" maxWidth={130}>
                  {row.koenNam}
                </LightTooltipWithText>
              </TableCell>
              <TableCell style={styles.row}>
                <Button
                  variant="text"
                  sx={{
                    px: 0.1,
                    height: '15px',
                    m: 0,
                    minWidth: 0,
                    width: 1,
                    color: row.juchuKizaiHeadKbn === JUCHU_KIZAI_HEAD_KBN.return ? dispColors.return : 'primary',
                    justifyContent: 'start',
                  }}
                  onClick={() => {
                    const path =
                      row.juchuKizaiHeadKbn === JUCHU_KIZAI_HEAD_KBN.normal
                        ? `/eq-main-order-detail/${row.juchuHeadId}/${row.juchuKizaiHeadId}/view`
                        : `/eq-return-order-detail/${row.juchuHeadId}/${row.juchuKizaiHeadId}/${row.oyaJuchuKizaiHeadId}/view`;
                    openOrFocusTab(path);
                  }}
                  disabled={user?.permission.juchu === permission.none}
                >
                  <LightTooltipWithText variant="body2" maxWidth={130}>
                    {row.juchuKizaiHeadKbn !== JUCHU_KIZAI_HEAD_KBN.normal && <Box component="span" sx={{ ml: 1.5 }} />}
                    {row.headNam}
                  </LightTooltipWithText>
                </Button>
              </TableCell>
              <TableCell style={styles.row} sx={{ textAlign: 'center' }}>
                {row.shukoDat ? (
                  <Button
                    variant="text"
                    onClick={() =>
                      openOrFocusTab(
                        buildShukoListPath({
                          selectedDate: { value: '4', range: { from: null, to: null } },
                          juchuHeadId: row.juchuHeadId,
                        })
                      )
                    }
                    sx={{ p: 0, height: '15px', m: 0, minWidth: 0, width: 1 }}
                  >
                    {toJapanMDString(row.shukoDat)}
                  </Button>
                ) : (
                  ''
                )}
              </TableCell>
              <TableCell style={styles.row} sx={{ textAlign: 'center' }}>
                {row.nyukoDat ? (
                  <Button
                    variant="text"
                    onClick={() =>
                      openOrFocusTab(
                        buildNyukoListPath({
                          selectedDate: { value: '4', range: { from: null, to: null } },
                          juchuHeadId: row.juchuHeadId,
                        })
                      )
                    }
                    sx={{ p: 0, height: '15px', m: 0, minWidth: 0, width: 1 }}
                  >
                    {toJapanMDString(row.nyukoDat)}
                  </Button>
                ) : (
                  ''
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow sx={{ position: 'sticky', bottom: 0 }}>
            <TableCell
              align="right"
              size="small"
              sx={{
                borderBottom: '1px solid rgba(0, 0, 0, 0.12)',
                borderRight: '1px solid rgba(0, 0, 0, 0.12)',
                whiteSpace: 'nowrap',
                color: 'black',
                bgcolor: 'white',
                padding: '4px',
                height: 25,
                lineHeight: '1rem',
                minWidth: 0,
                fontSize: '0.875rem',
              }}
              colSpan={5}
            >
              在庫数
            </TableCell>
          </TableRow>
        </TableFooter>
      </Table>
    </TableContainer>
  );
};

type UseTableProps = {
  eqUseList: LoanUseTableValues[][];
  eqStockList: LoanStockTableValues[];
  ref: React.RefObject<HTMLDivElement | null>;
};

export const UseTable = (props: UseTableProps) => {
  const { eqUseList, eqStockList, ref } = props;

  return (
    <TableContainer
      ref={ref}
      component={Paper}
      style={{ overflowX: 'scroll' }}
      square
      variant="outlined"
      sx={{ maxHeight: '80vh' }}
    >
      <Table
        stickyHeader
        padding="none"
        sx={(theme) => ({
          borderCollapse: 'separate',
          borderSpacing: 0,
          // 本体のセルは 受注数×91日 あるので MUI の TableCell・TableRow を使わず素の tr・td にし、
          // 共通のスタイルはここで1回だけ当てる（元の TableCell の指定に合わせてある。在庫確認画面と同じ）
          '& tbody td': {
            ...theme.typography.body2,
            borderBottom: '1px solid rgba(0, 0, 0, 0.12)',
            borderRight: '1px solid rgba(0, 0, 0, 0.12)',
            height: '25px',
            padding: '0 4px',
            minWidth: 0,
            textAlign: 'right',
          },
        })}
      >
        <TableHead>
          <TableRow>
            {eqStockList.length > 0 &&
              eqStockList.map((cell, colIndex) => (
                <TableCell
                  key={colIndex}
                  align="right"
                  sx={{
                    borderBottom: '1px solid rgba(0, 0, 0, 0.12)',
                    borderRight: '1px solid rgba(0, 0, 0, 0.12)',
                    height: 25,
                    lineHeight: '1rem',
                    padding: '4px',
                    color: cell.zaikoQty < 0 ? dispColors.minusZaiko : 'black',
                    bgcolor: 'white',
                    fontWeight: 400,
                    minWidth: 0,
                  }}
                >
                  {cell.zaikoQty}
                </TableCell>
              ))}
          </TableRow>
          <TableRow sx={{ position: 'sticky', top: 25, zIndex: 2 }}>
            {eqStockList.length > 0 &&
              eqStockList.map((cell, index) => (
                <TableCell
                  key={index}
                  align="center"
                  sx={{
                    borderBottom: '1px solid lightGray',
                    borderRight: '1px solid lightGray',
                    whiteSpace: 'nowrap',
                    color: 'white',
                    bgcolor: 'black',
                    padding: '4px',
                    height: 25,
                    lineHeight: '1rem',
                    minWidth: 0,
                  }}
                >
                  {toJapanMDString(cell.calDat)}
                </TableCell>
              ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {eqUseList.length > 0 &&
            eqUseList.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {row.map((cell, colIndex) => (
                  <td
                    key={colIndex}
                    style={{
                      backgroundColor: cell.juchuHonbanbiColor,
                      // 返却で使用数が減る日を赤にする。事前準備（事前数）から出庫日（合計数）のように増える日は赤にしない
                      // planQty は DB の SUM（bigint/numeric）で、node-pg が文字列で返すので数値にしてから比べる
                      // （文字列のままだと "9" < "10" が偽になり、桁が変わる所で減った・増えたが逆になる）
                      color:
                        Number(cell.planQty) <= 0 ||
                        (Number(row[colIndex - 1]?.planQty) && Number(cell.planQty) < Number(row[colIndex - 1].planQty))
                          ? 'red'
                          : 'black',
                    }}
                  >
                    {cell.planQty}
                  </td>
                ))}
              </tr>
            ))}
        </TableBody>
        <TableFooter>
          <TableRow sx={{ position: 'sticky', bottom: 0 }}>
            {eqStockList.length > 0 &&
              eqStockList.map((cell, colIndex) => (
                <TableCell
                  key={colIndex}
                  align="right"
                  sx={{
                    borderBottom: '1px solid rgba(0, 0, 0, 0.12)',
                    borderRight: '1px solid rgba(0, 0, 0, 0.12)',
                    height: 25,
                    lineHeight: '1rem',
                    fontSize: '0.875rem',
                    padding: '4px',
                    color: cell.zaikoQty < 0 ? dispColors.minusZaiko : 'black',
                    bgcolor: 'white',
                    minWidth: 0,
                  }}
                >
                  {cell.zaikoQty}
                </TableCell>
              ))}
          </TableRow>
        </TableFooter>
      </Table>
    </TableContainer>
  );
};

/* style
---------------------------------------------------------------------------------------------------- */
/** @type {{ [key: string]: React.CSSProperties }} style */
const styles: { [key: string]: React.CSSProperties } = {
  // ヘッダー
  header: {
    borderBottom: '1px solid rgba(0, 0, 0, 0.12)',
    borderRight: '1px solid rgba(0, 0, 0, 0.12)',
    height: 25,
    lineHeight: '1rem',
    whiteSpace: 'nowrap',
    padding: 4,
    minWidth: 0,
  },
  // 行
  row: {
    borderBottom: '1px solid rgba(0, 0, 0, 0.12)',
    borderRight: '1px solid rgba(0, 0, 0, 0.12)',
    whiteSpace: 'nowrap',
    height: 25,
    paddingTop: 0,
    paddingBottom: 0,
    paddingLeft: 4,
    paddingRight: 4,
    minWidth: 0,
  },
};
