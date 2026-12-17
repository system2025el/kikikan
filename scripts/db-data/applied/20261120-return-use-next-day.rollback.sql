-- 適用状況: ステージング 2026-11-25 / 本番 2026-12-03
-- =====================================================================
-- 20261120-return-use-next-day.sql のロールバックSQLを「生成する」SQL（読み取りのみ）
--
-- 消した行の値（mem・加算数・登録日時など）と元の本番日数は適用後には分からないので、
-- 固定のロールバックSQLは書けない。**適用の直前に**このファイルを流し、出力（ロールバックSQLそのもの）を保存しておく。
-- 出力には受注のデータが入るので、リポジトリにはコミットせず ~/db-backup/ の下に置く。
--
-- 生成:
--   $PG/psql.exe "$(cat .stg_url)" -q -At -v ON_ERROR_STOP=1 \
--     -f ../db-data/applied/20261120-return-use-next-day.rollback.sql -o ~/db-backup/<日時>/return-use-next-day.rollback-data.sql
--   （-q -At で、SQL文だけが1行ずつ出る。BEGIN / COMMIT の行も含む）
-- ロールバック:
--   $PG/psql.exe "$(cat .stg_url)" -v ON_ERROR_STOP=1 -f ~/db-backup/<日時>/return-use-next-day.rollback-data.sql
--
-- 生成されるSQL:
--   - 消した種別1の行を元の値で INSERT（ON CONFLICT DO NOTHING。返却日をアプリで保存し直して行が戻っていればそのまま）
--   - 対象の返却ヘッダーの本番日数を元の値に UPDATE
--   ※ 適用後にアプリで返却日・親の入庫日を変えて保存したヘッダーにも元の値を戻してしまうので、
--      ロールバックは適用の直後（アプリで触られる前）に限る。
--
-- 対象の条件は 20261120-return-use-next-day.sql の tmp_return_use と同じ（種別1の最初の日＝返却日の返却ヘッダー）。
-- =====================================================================

BEGIN READ ONLY;

WITH target AS (
  SELECT
    r.juchu_head_id,
    r.juchu_kizai_head_id,
    r.ret_dat
  FROM (
    SELECT
      h.juchu_head_id,
      h.juchu_kizai_head_id,
      (max(n.nyushuko_dat) AT TIME ZONE 'Asia/Tokyo')::date AS ret_dat
    FROM public.t_juchu_kizai_head h
    JOIN public.t_juchu_kizai_nyushuko n
      ON n.juchu_head_id = h.juchu_head_id
     AND n.juchu_kizai_head_id = h.juchu_kizai_head_id
     AND n.nyushuko_shubetu_id = 2
    WHERE h.juchu_kizai_head_kbn = 2
    GROUP BY h.juchu_head_id, h.juchu_kizai_head_id
  ) r
  WHERE r.ret_dat = (
    SELECT min(b.juchu_honbanbi_dat)
    FROM public.t_juchu_kizai_honbanbi b
    WHERE b.juchu_head_id = r.juchu_head_id
      AND b.juchu_kizai_head_id = r.juchu_kizai_head_id
      AND b.juchu_honbanbi_shubetu_id = 1
  )
),
stmt AS (
  SELECT 1 AS ord, 0 AS jh, 0 AS jkh, 'BEGIN;' AS sql
  UNION ALL
  SELECT
    2,
    b.juchu_head_id,
    b.juchu_kizai_head_id,
    format(
      'INSERT INTO public.t_juchu_kizai_honbanbi (juchu_head_id, juchu_kizai_head_id, juchu_honbanbi_shubetu_id, juchu_honbanbi_dat, mem, juchu_honbanbi_add_qty, add_dat, add_user, upd_dat, upd_user) VALUES (%s, %s, 1, %L, %L, %L, %L, %L, %L, %L) ON CONFLICT DO NOTHING;',
      b.juchu_head_id,
      b.juchu_kizai_head_id,
      b.juchu_honbanbi_dat,
      b.mem,
      b.juchu_honbanbi_add_qty,
      b.add_dat,
      b.add_user,
      b.upd_dat,
      b.upd_user
    )
  FROM target t
  JOIN public.t_juchu_kizai_honbanbi b
    ON b.juchu_head_id = t.juchu_head_id
   AND b.juchu_kizai_head_id = t.juchu_kizai_head_id
   AND b.juchu_honbanbi_shubetu_id = 1
   AND b.juchu_honbanbi_dat = t.ret_dat
  UNION ALL
  SELECT
    3,
    h.juchu_head_id,
    h.juchu_kizai_head_id,
    format(
      'UPDATE public.t_juchu_kizai_head SET juchu_honbanbi_qty = %L WHERE juchu_head_id = %s AND juchu_kizai_head_id = %s AND juchu_kizai_head_kbn = 2;',
      h.juchu_honbanbi_qty,
      h.juchu_head_id,
      h.juchu_kizai_head_id
    )
  FROM target t
  JOIN public.t_juchu_kizai_head h
    ON h.juchu_head_id = t.juchu_head_id
   AND h.juchu_kizai_head_id = t.juchu_kizai_head_id
  UNION ALL
  SELECT 4, 0, 0, 'COMMIT;'
)
SELECT sql
FROM stmt
ORDER BY ord, jh, jkh;

ROLLBACK;
