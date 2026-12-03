-- 適用状況: ステージング 2026-11-25 / 本番 未適用
-- =====================================================================
-- 返却受注機材ヘッダーの使用日（種別1）から返却日当日の行を消し、「返却日の翌日〜親の入庫日」にそろえる
--
-- 背景:
--   メインの受注機材ヘッダーは入庫日まで使用中で、翌日から在庫が戻る。
--   返却ヘッダーは「返却日〜親の入庫日」に種別1を持っていたため、返却日当日から在庫が戻っていた。
--   アプリ側は 2026-11-20 に「返却日の翌日〜親の入庫日」で作るよう変更した（getReturnUseRange）。
--   このSQLは、変更前に作られた返却ヘッダーの使用日を同じ形にそろえる。
--
-- 対象:
--   返却ヘッダー（juchu_kizai_head_kbn = 2）のうち、種別1の最初の日が返却日（JST）と同じもの。
--   返却日は返却ヘッダーの入庫日時（t_juchu_kizai_nyushuko の nyushuko_shubetu_id = 2）のうち遅い方
--   （アプリの getNyukoDate、v_juchu_kizai_head_lst.nyuko_dat と同じ）。
--   すでに「返却日の翌日〜」になっているもの（返却日・親の入庫日を変えて保存し直したもの）は
--   種別1の最初の日が返却日と一致しないので対象外＝そのまま。二重に流しても2回目は0件（冪等）。
--   受注の削除フラグは見ない（削除済みの受注も含めてそろえる。在庫・画面には元々出ない）。
--
-- 変更内容（対象ヘッダーごと）:
--   1. t_juchu_kizai_head.juchu_honbanbi_qty（本番日数）から、返却日当日の分を引く。
--      返却日当日の分はアプリの expandHonbanbiTemplate の数え方で1日分：受注本番日テンプレート
--      （juchu_kizai_head_id = 0、種別10/20/30/40）のうち、返却日が 本番（40）なら1 ＋ 返却日の全種別の加算数
--      （juchu_honbanbi_add_qty）の合計。0 未満にはしない。返却日の分が 0 のヘッダーは更新しない。
--      ※ 2026-12-03 に「新しい期間で数え直す」から変更した。本番の事前確認で、154件中23件の本番日数が
--        今のテンプレートの値と食い違っていた（以前は返却明細で本番日数を手入力できた。9.5 などの値がある）。
--        数え直すとそれらを返却日と関係なく上書きしてしまうため、返却日の分だけを引く形にした。
--        今の値がテンプレートどおりのヘッダーでは、数え直しと同じ結果になる。
--      upd_dat / upd_user は入れる値が無いので変えない（scripts/db-data/README.md の方針）。
--   2. t_juchu_kizai_honbanbi の返却日当日の種別1の行を DELETE する（1ヘッダー1行）。
--   ※ 1 は 2 の前に行う（2 の後だと対象の判定「最初の日＝返却日」が成り立たなくなるため）。
--      対象は最初に一時テーブルに固定するので、両方とも同じヘッダーに効く。
--
-- 請求への影響:
--   返却日が本番日だった場合、その日が返却ヘッダーの本番日数から外れる（返却分の減額が1日減る）。
--   請求画面の本番日数は作成時の初期値で後から変えられる参考値のため、作成済みの請求には影響しない
--   （2026-11-20 確認。新しく作る請求の初期値が変わる）。
--
-- 期待件数:
--   ステージング（2026-11-25、変更前の「数え直す」版で適用）: old 64 / new 1 → UPDATE 24・DELETE 64。
--   本番（2026-12-03 事前確認）: old 154。返却日の分を引く版での UPDATE 件数はリハーサルで確かめる。適用前に .rollback.sql（ロールバックSQLを生成するSQL）を流し、出力される INSERT の行数＝DELETE 件数、
--   UPDATE の行数 ≧ このファイルの UPDATE 件数（値が変わらないものは更新しないため）になることを確かめる。
--
-- 適用手順（scripts/README.md の「適用手順」も参照。ポートは 5432）:
--   1. 先にロールバックSQLを生成して保存する（読み取りのみ）
--        $PG/psql.exe "$(cat .stg_url)" -q -At -v ON_ERROR_STOP=1 \
--          -f ../db-data/staging-only/20261120-return-use-next-day.rollback.sql -o ~/db-backup/<日時>/return-use-next-day.rollback-data.sql
--   2. リハーサル（BEGIN/COMMIT を落として自前の BEGIN〜ROLLBACK で包む。scripts/README.md の「リハーサルの落とし穴」）
--   3. 適用
--        $PG/psql.exe "$(cat .stg_url)" -v ON_ERROR_STOP=1 -f ../db-data/staging-only/20261120-return-use-next-day.sql
--   本番は .prod_url で同じ手順。事前に pg_dump のバックアップも取る。
--   アプリ（getReturnUseRange）のデプロイ後に流すこと。先に流すと、旧コードで保存し直したヘッダーがまた返却日からに戻る。
-- =====================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- 返却ヘッダーごとの返却日（JST）と種別1の最初・最後の日
CREATE TEMP TABLE tmp_return_use ON COMMIT DROP AS
SELECT
  r.juchu_head_id,
  r.juchu_kizai_head_id,
  r.ret_dat,
  u.start_dat,
  u.end_dat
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
CROSS JOIN LATERAL (
  SELECT
    min(b.juchu_honbanbi_dat) AS start_dat,
    max(b.juchu_honbanbi_dat) AS end_dat
  FROM public.t_juchu_kizai_honbanbi b
  WHERE b.juchu_head_id = r.juchu_head_id
    AND b.juchu_kizai_head_id = r.juchu_kizai_head_id
    AND b.juchu_honbanbi_shubetu_id = 1
) u;

-- 確認: 返却ヘッダーの状態ごとの件数（適用前）
--   old      … 返却日から始まっている（今回の対象）
--   new      … 返却日の翌日から始まっている（対象外・そのまま）
--   empty    … 種別1が無い（返却日＝親の入庫日を新しいコードで保存したもの等。対象外）
--   other    … どちらでもない（想定外。対象外にするので、件数があれば個別に調べる）
SELECT
  CASE
    WHEN start_dat IS NULL THEN 'empty'
    WHEN start_dat = ret_dat THEN 'old'
    WHEN start_dat = ret_dat + 1 THEN 'new'
    ELSE 'other'
  END AS kbn,
  count(*) AS cnt
FROM tmp_return_use
GROUP BY 1
ORDER BY 1;

-- 対象だけに絞る
DELETE FROM tmp_return_use WHERE start_dat IS DISTINCT FROM ret_dat;

-- 1. 本番日数から返却日当日の分を引く（0 未満にはしない）
UPDATE public.t_juchu_kizai_head h
   SET juchu_honbanbi_qty = GREATEST(h.juchu_honbanbi_qty - q.ret_day_qty, 0)
  FROM (
    SELECT
      t.juchu_head_id,
      t.juchu_kizai_head_id,
      COALESCE((
        SELECT count(*) FILTER (WHERE tp.juchu_honbanbi_shubetu_id = 40)
               + COALESCE(sum(tp.juchu_honbanbi_add_qty), 0)
        FROM public.t_juchu_kizai_honbanbi tp
        WHERE tp.juchu_head_id = t.juchu_head_id
          AND tp.juchu_kizai_head_id = 0
          AND tp.juchu_honbanbi_shubetu_id IN (10, 20, 30, 40)
          AND tp.juchu_honbanbi_dat = t.ret_dat
      ), 0) AS ret_day_qty
    FROM tmp_return_use t
  ) q
 WHERE h.juchu_head_id = q.juchu_head_id
   AND h.juchu_kizai_head_id = q.juchu_kizai_head_id
   AND h.juchu_kizai_head_kbn = 2
   AND q.ret_day_qty <> 0
   AND h.juchu_honbanbi_qty IS DISTINCT FROM GREATEST(h.juchu_honbanbi_qty - q.ret_day_qty, 0);

-- 2. 返却日当日の使用日（種別1）を消す
DELETE FROM public.t_juchu_kizai_honbanbi b
 USING tmp_return_use t
 WHERE b.juchu_head_id = t.juchu_head_id
   AND b.juchu_kizai_head_id = t.juchu_kizai_head_id
   AND b.juchu_honbanbi_shubetu_id = 1
   AND b.juchu_honbanbi_dat = t.ret_dat;

-- 確認: 対象にした返却ヘッダーに返却日当日の種別1が残っていないこと（0 であること）
SELECT count(*) AS remaining_old
FROM tmp_return_use t
WHERE EXISTS (
  SELECT 1
  FROM public.t_juchu_kizai_honbanbi b
  WHERE b.juchu_head_id = t.juchu_head_id
    AND b.juchu_kizai_head_id = t.juchu_kizai_head_id
    AND b.juchu_honbanbi_shubetu_id = 1
    AND b.juchu_honbanbi_dat = t.ret_dat
);

COMMIT;
