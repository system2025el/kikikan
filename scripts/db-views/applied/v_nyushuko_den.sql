-- 適用状況: ステージング 2026-12-07 / 本番 2026-12-17
-- =====================================================================
-- v_nyushuko_den  作業ステータスを v_nyushuko_total_time_sts との結合ではなく、自分の集約の中で数える
--                 （列構成・結果は不変。出庫一覧・入庫一覧の高速化）
--
-- これまでは v_nyushuko_total_time_sts（GROUP BY を持つビュー）をピッキング・最終確認・入庫の3回結合していたので、
-- 日付などの条件が内側に届かず、毎回 t_nyushuko_den の全件集約が3回走っていた（本番で 約0.45〜0.6秒。
-- 実行計画によっては対象の伝票1行ごとに集約を繰り返し、1秒を超える）。
-- 結合先の1行（受注・日時・場所・作業区分・ヘッダー区分・事前の機材ヘッダー）が数えている伝票は、
-- このビューの1グループ（受注・日時・場所・入出庫種別・ヘッダー区分・事前の機材ヘッダー）の中の、その作業区分の伝票と同じ行なので、
-- 結合をやめて、このビューの GROUP BY の中で count(...) FILTER で数える。
--
--   - 内側（g）で今までどおり集約し、作業ステータスを sstb_sts / schk_sts / nchk_sts として出す。
--     外側で m_sagyo_sts を結合して名前を引く（今までは集約の中で max を取っていた）。
--   - 行ごとの状態（rs.sts）は v_nyushuko_total_time_sts と同じ CASE。使うのは「NULL か」と「1の位が 0 / 1 / 2 か」だけなので、
--     作業区分を足さずに 0 / 1 / 2 で持つ。数える対象（rs.ok）は v_nyushuko_total_time_sts の条件
--     （明細id <> 0、機材id <> 0）と、結合条件だったヘッダー区分の一致（＝ヘッダー区分が NULL でない）。
--   - コンテナの過剰を「済」にするための m_kizai.ctn_flg を引くので、m_kizai を LEFT JOIN している（主キーなので行は増えない）。
--   - 対象の伝票が1行も無いときは NULL（外側で -1 と「明細なし」の名前になる。今までの結合の不一致と同じ）。
--   - 到着・出発（*_fix_flg / *_fix_sts）、予定数、GROUP BY は変えていない。
--   - v_nyushuko_total_time_sts は変えていない（このビューからは使わなくなる。ほかに使っている所は無い）。
--
-- 依存しているビュー: v_nyushuko_den2 のみ。列・型・順序は不変なので CREATE OR REPLACE で当てられる。アプリ・HT・ゲートの変更は不要。
-- 適用順: このファイル → v_nyushuko_den2.sql（どちらも列が変わらないので、順番を逆にしても当てられる）
-- reloptions: security_invoker = on
--
-- 検証（2026-12-07、読み取りのみ。今のビューと EXCEPT ALL 双方向、27列の名前・順番・型も一致）:
--   本番 5,919行・ステージング 3,606行で差分0。v_nyushuko_den2 まで通しても（今の定義 と LATERAL 版＋この定義）差分0。
--   ヘッダー区分が NULL の行（機材ヘッダーが引けない伝票）は両環境とも無く、データでは未確認。
--   本番の速さ（v_nyushuko_den2 経由。今 → LATERAL 版の v_nyushuko_den2 だけ → このファイルだけ → 両方。出庫／入庫、秒）:
--     今日   1.79→0.42→1.42→0.05／0.92→0.75→0.65→0.05
--     1週間  1.88→0.51→1.49→0.15／0.94→0.46→0.57→0.10
--     1か月  2.06→0.87→1.67→0.46／1.06→0.64→0.67→0.26
--     6か月  2.85→2.16→2.02→1.24／1.61→1.44→0.92→0.76
--     1年    3.54→3.44→2.19→1.81／2.04→2.20→1.25→1.36
--     全期間 4.27→4.46→2.49→2.60／2.37→2.72→1.21→1.48
--   全件集約が2か所（このビューと v_nyushuko_den2）にあるので、片方だけでは普段の範囲は速くならない。両方を当てる。
-- =====================================================================

CREATE OR REPLACE VIEW public.v_nyushuko_den WITH (security_invoker = on) AS
 SELECT g.nyushuko_dat,
    g.nyushuko_basho_id,
    g.shozoku_nam,
    g.shozoku_nam_short,
    g.juchu_head_id,
    g.juchu_kizai_head_kbn,
    g.koen_nam,
    g.koenbasho_nam,
    g.kokyaku_nam,
    g.nyushuko_shubetu_id,
    COALESCE(g.sstb_sts, '-1'::integer) AS sstb_sagyo_sts_id,
    COALESCE(m_sstb.sts_nam::text, m_no_meisai.sts_nam::text) AS sstb_sagyo_sts_nam,
    COALESCE(m_sstb.sts_nam_short::text, m_no_meisai.sts_nam_short::text) AS sstb_sagyo_sts_nam_short,
    COALESCE(g.schk_sts, '-1'::integer) AS schk_sagyo_sts_id,
    COALESCE(m_schk.sts_nam::text, m_no_meisai.sts_nam::text) AS schk_sagyo_sts_nam,
    COALESCE(m_schk.sts_nam_short::text, m_no_meisai.sts_nam_short::text) AS schk_sagyo_sts_nam_short,
    COALESCE(g.nchk_sts, '-1'::integer) AS nchk_sagyo_sts_id,
    COALESCE(m_nchk.sts_nam::text, m_no_meisai.sts_nam::text) AS nchk_sagyo_sts_nam,
    COALESCE(m_nchk.sts_nam_short::text, m_no_meisai.sts_nam_short::text) AS nchk_sagyo_sts_nam_short,
    g.shuko_fix_flg,
    g.nyuko_fix_flg,
    g.sstb_plan_qty,
    g.schk_plan_qty,
    g.nchk_plan_qty,
    g.nyuko_fix_sts,
    g.shuko_fix_sts,
    g.jizen_juchu_kizai_head_id
   FROM ( SELECT t_nyushuko_den.sagyo_den_dat AS nyushuko_dat,
            t_nyushuko_den.sagyo_id AS nyushuko_basho_id,
            m_shozoku.shozoku_nam,
            m_shozoku.shozoku_nam_short,
            t_nyushuko_den.juchu_head_id,
            t_juchu_kizai_head.juchu_kizai_head_kbn,
            t_juchu_head.koen_nam,
            t_juchu_head.koenbasho_nam,
            m_kokyaku.kokyaku_nam,
                CASE
                    WHEN t_nyushuko_den.sagyo_kbn_id = 10 OR t_nyushuko_den.sagyo_kbn_id = 20 THEN 1
                    WHEN t_nyushuko_den.sagyo_kbn_id = 30 THEN 2
                    WHEN t_nyushuko_den.sagyo_kbn_id = 80 OR t_nyushuko_den.sagyo_kbn_id = 90 THEN 3
                    ELSE NULL::integer
                END AS nyushuko_shubetu_id,
                CASE
                    WHEN count(*) FILTER (WHERE rs.ok AND (t_nyushuko_den.sagyo_kbn_id = 10 OR t_nyushuko_den.sagyo_kbn_id = 80)) = 0 THEN NULL::integer
                    WHEN count(rs.sts) FILTER (WHERE rs.ok AND (t_nyushuko_den.sagyo_kbn_id = 10 OR t_nyushuko_den.sagyo_kbn_id = 80)) = 0 THEN '-1'::integer
                    WHEN count(rs.sts) FILTER (WHERE rs.ok AND (t_nyushuko_den.sagyo_kbn_id = 10 OR t_nyushuko_den.sagyo_kbn_id = 80)) = count(*) FILTER (WHERE rs.ok AND (t_nyushuko_den.sagyo_kbn_id = 10 OR t_nyushuko_den.sagyo_kbn_id = 80) AND mod(rs.sts, 10) = 2) THEN 12
                    WHEN count(rs.sts) FILTER (WHERE rs.ok AND (t_nyushuko_den.sagyo_kbn_id = 10 OR t_nyushuko_den.sagyo_kbn_id = 80)) = count(*) FILTER (WHERE rs.ok AND (t_nyushuko_den.sagyo_kbn_id = 10 OR t_nyushuko_den.sagyo_kbn_id = 80) AND mod(rs.sts, 10) = 0) THEN 0
                    ELSE 11
                END AS sstb_sts,
                CASE
                    WHEN count(*) FILTER (WHERE rs.ok AND (t_nyushuko_den.sagyo_kbn_id = 20 OR t_nyushuko_den.sagyo_kbn_id = 90)) = 0 THEN NULL::integer
                    WHEN count(rs.sts) FILTER (WHERE rs.ok AND (t_nyushuko_den.sagyo_kbn_id = 20 OR t_nyushuko_den.sagyo_kbn_id = 90)) = 0 THEN '-1'::integer
                    WHEN count(rs.sts) FILTER (WHERE rs.ok AND (t_nyushuko_den.sagyo_kbn_id = 20 OR t_nyushuko_den.sagyo_kbn_id = 90)) = count(*) FILTER (WHERE rs.ok AND (t_nyushuko_den.sagyo_kbn_id = 20 OR t_nyushuko_den.sagyo_kbn_id = 90) AND mod(rs.sts, 10) = 2) THEN 22
                    WHEN count(rs.sts) FILTER (WHERE rs.ok AND (t_nyushuko_den.sagyo_kbn_id = 20 OR t_nyushuko_den.sagyo_kbn_id = 90)) = count(*) FILTER (WHERE rs.ok AND (t_nyushuko_den.sagyo_kbn_id = 20 OR t_nyushuko_den.sagyo_kbn_id = 90) AND mod(rs.sts, 10) = 0) THEN 0
                    ELSE 21
                END AS schk_sts,
                CASE
                    WHEN count(*) FILTER (WHERE rs.ok AND t_nyushuko_den.sagyo_kbn_id = 30) = 0 THEN NULL::integer
                    WHEN count(rs.sts) FILTER (WHERE rs.ok AND t_nyushuko_den.sagyo_kbn_id = 30) = 0 THEN '-1'::integer
                    WHEN count(rs.sts) FILTER (WHERE rs.ok AND t_nyushuko_den.sagyo_kbn_id = 30) = count(*) FILTER (WHERE rs.ok AND t_nyushuko_den.sagyo_kbn_id = 30 AND mod(rs.sts, 10) = 2) THEN 32
                    WHEN count(rs.sts) FILTER (WHERE rs.ok AND t_nyushuko_den.sagyo_kbn_id = 30) = count(*) FILTER (WHERE rs.ok AND t_nyushuko_den.sagyo_kbn_id = 30 AND mod(rs.sts, 10) = 0) THEN 0
                    ELSE 31
                END AS nchk_sts,
                CASE
                    WHEN count(DISTINCT
                    CASE
                        WHEN shuko_fix.sagyo_sts_id = 62 OR jizen_fix.sagyo_fix_flg = 1 THEN t_nyushuko_den.juchu_kizai_head_id
                        ELSE NULL::integer
                    END) > 0 AND count(DISTINCT
                    CASE
                        WHEN shuko_fix.sagyo_sts_id = 62 OR jizen_fix.sagyo_fix_flg = 1 THEN t_nyushuko_den.juchu_kizai_head_id
                        ELSE NULL::integer
                    END) = count(DISTINCT
                    CASE
                        WHEN t_nyushuko_den.sagyo_kbn_id = 10 OR t_nyushuko_den.sagyo_kbn_id = 20 OR t_nyushuko_den.sagyo_kbn_id = 80 OR t_nyushuko_den.sagyo_kbn_id = 90 THEN t_nyushuko_den.juchu_kizai_head_id
                        ELSE NULL::integer
                    END) THEN 1
                    ELSE 0
                END AS shuko_fix_flg,
                CASE
                    WHEN count(DISTINCT
                    CASE
                        WHEN nyuko_fix.sagyo_sts_id = 72 THEN t_nyushuko_den.juchu_kizai_head_id
                        ELSE NULL::integer
                    END) > 0 AND count(DISTINCT
                    CASE
                        WHEN nyuko_fix.sagyo_sts_id = 72 THEN t_nyushuko_den.juchu_kizai_head_id
                        ELSE NULL::integer
                    END) = count(DISTINCT
                    CASE
                        WHEN t_nyushuko_den.sagyo_kbn_id = 30 THEN t_nyushuko_den.juchu_kizai_head_id
                        ELSE NULL::integer
                    END) THEN 1
                    ELSE 0
                END AS nyuko_fix_flg,
            sum(COALESCE(
                CASE
                    WHEN t_nyushuko_den.sagyo_kbn_id = 10 OR t_nyushuko_den.sagyo_kbn_id = 80 THEN t_nyushuko_den.plan_qty::bigint
                    ELSE NULL::bigint
                END, 0::bigint))::bigint AS sstb_plan_qty,
            sum(COALESCE(
                CASE
                    WHEN t_nyushuko_den.sagyo_kbn_id = 20 OR t_nyushuko_den.sagyo_kbn_id = 90 THEN t_nyushuko_den.plan_qty::bigint
                    ELSE NULL::bigint
                END, 0::bigint))::bigint AS schk_plan_qty,
            sum(COALESCE(
                CASE
                    WHEN t_nyushuko_den.sagyo_kbn_id = 30 THEN t_nyushuko_den.plan_qty::bigint
                    ELSE NULL::bigint
                END, 0::bigint))::bigint AS nchk_plan_qty,
                CASE
                    WHEN count(DISTINCT
                    CASE
                        WHEN nyuko_fix.sagyo_sts_id = 72 THEN t_nyushuko_den.juchu_kizai_head_id
                        ELSE NULL::integer
                    END) = 0 THEN 0
                    WHEN count(DISTINCT
                    CASE
                        WHEN nyuko_fix.sagyo_sts_id = 72 THEN t_nyushuko_den.juchu_kizai_head_id
                        ELSE NULL::integer
                    END) = count(DISTINCT
                    CASE
                        WHEN t_nyushuko_den.sagyo_kbn_id = 30 THEN t_nyushuko_den.juchu_kizai_head_id
                        ELSE NULL::integer
                    END) THEN 2
                    ELSE 1
                END AS nyuko_fix_sts,
                CASE
                    WHEN count(DISTINCT
                    CASE
                        WHEN shuko_fix.sagyo_sts_id = 62 OR jizen_fix.sagyo_fix_flg = 1 THEN t_nyushuko_den.juchu_kizai_head_id
                        ELSE NULL::integer
                    END) = 0 THEN 0
                    WHEN count(DISTINCT
                    CASE
                        WHEN shuko_fix.sagyo_sts_id = 62 OR jizen_fix.sagyo_fix_flg = 1 THEN t_nyushuko_den.juchu_kizai_head_id
                        ELSE NULL::integer
                    END) = count(DISTINCT
                    CASE
                        WHEN t_nyushuko_den.sagyo_kbn_id = 10 OR t_nyushuko_den.sagyo_kbn_id = 20 OR t_nyushuko_den.sagyo_kbn_id = 80 OR t_nyushuko_den.sagyo_kbn_id = 90 THEN t_nyushuko_den.juchu_kizai_head_id
                        ELSE NULL::integer
                    END) THEN 2
                    ELSE 1
                END AS shuko_fix_sts,
            CASE WHEN t_nyushuko_den.sagyo_kbn_id = 80 OR t_nyushuko_den.sagyo_kbn_id = 90 THEN t_nyushuko_den.juchu_kizai_head_id ELSE 0 END AS jizen_juchu_kizai_head_id
           FROM t_nyushuko_den
             JOIN t_juchu_head ON t_nyushuko_den.juchu_head_id = t_juchu_head.juchu_head_id AND t_juchu_head.del_flg = 0
             LEFT JOIN t_juchu_kizai_head ON t_juchu_head.juchu_head_id = t_juchu_kizai_head.juchu_head_id AND t_nyushuko_den.juchu_head_id = t_juchu_kizai_head.juchu_head_id AND t_nyushuko_den.juchu_kizai_head_id = t_juchu_kizai_head.juchu_kizai_head_id
             LEFT JOIN m_kokyaku ON m_kokyaku.kokyaku_id = t_juchu_head.kokyaku_id
             LEFT JOIN m_shozoku ON m_shozoku.shozoku_id = t_nyushuko_den.sagyo_id
             LEFT JOIN m_kizai ON m_kizai.kizai_id = t_nyushuko_den.kizai_id
             CROSS JOIN LATERAL ( SELECT (t_nyushuko_den.juchu_kizai_meisai_id <> 0 AND t_nyushuko_den.kizai_id <> 0 AND t_juchu_kizai_head.juchu_kizai_head_kbn IS NOT NULL) AS ok,
                        CASE
                            WHEN t_nyushuko_den.sagyo_kbn_id = 30 AND t_nyushuko_den.plan_qty = 0 AND t_nyushuko_den.result_qty = 0 AND t_nyushuko_den.result_adj_qty = 0 THEN NULL::integer
                            WHEN (t_nyushuko_den.sagyo_kbn_id = 10 OR t_nyushuko_den.sagyo_kbn_id = 20 OR t_nyushuko_den.sagyo_kbn_id = 80 OR t_nyushuko_den.sagyo_kbn_id = 90) AND t_nyushuko_den.plan_qty = 0 AND t_nyushuko_den.result_qty = 0 AND t_nyushuko_den.result_adj_qty = 0 THEN NULL::integer
                            WHEN (COALESCE(t_nyushuko_den.result_qty, 0) + COALESCE(t_nyushuko_den.result_adj_qty, 0)) = 0 THEN 0
                            WHEN (COALESCE(t_nyushuko_den.plan_qty, 0) - (COALESCE(t_nyushuko_den.result_qty, 0) + COALESCE(t_nyushuko_den.result_adj_qty, 0))) > 0 THEN 1
                            WHEN (COALESCE(t_nyushuko_den.plan_qty, 0) - (COALESCE(t_nyushuko_den.result_qty, 0) + COALESCE(t_nyushuko_den.result_adj_qty, 0))) < 0 AND COALESCE(m_kizai.ctn_flg, 0) = 0 THEN 1
                            WHEN (COALESCE(t_nyushuko_den.plan_qty, 0) - (COALESCE(t_nyushuko_den.result_qty, 0) + COALESCE(t_nyushuko_den.result_adj_qty, 0))) < 0 AND COALESCE(m_kizai.ctn_flg, 0) = 1 THEN 2
                            WHEN (COALESCE(t_nyushuko_den.plan_qty, 0) - (COALESCE(t_nyushuko_den.result_qty, 0) + COALESCE(t_nyushuko_den.result_adj_qty, 0))) = 0 THEN 2
                            ELSE 0
                        END AS sts) rs
             LEFT JOIN v_nyushuko_fix_sts shuko_fix ON t_nyushuko_den.juchu_head_id = shuko_fix.juchu_head_id AND t_nyushuko_den.juchu_kizai_head_id = shuko_fix.juchu_kizai_head_id AND t_nyushuko_den.sagyo_id = shuko_fix.sagyo_id AND shuko_fix.sagyo_kbn_id = 60 AND (t_nyushuko_den.sagyo_kbn_id = 10 OR t_nyushuko_den.sagyo_kbn_id = 20) AND shuko_fix.sagyo_den_dat = t_nyushuko_den.sagyo_den_dat
             LEFT JOIN t_juchu_kizai_nyushuko honban_shuko ON honban_shuko.juchu_head_id = t_nyushuko_den.juchu_head_id AND honban_shuko.juchu_kizai_head_id = t_nyushuko_den.juchu_kizai_head_id AND honban_shuko.nyushuko_shubetu_id = 1 AND honban_shuko.nyushuko_basho_id = t_nyushuko_den.sagyo_id AND (t_nyushuko_den.sagyo_kbn_id = 80 OR t_nyushuko_den.sagyo_kbn_id = 90)
             LEFT JOIN t_nyushuko_fix jizen_fix ON jizen_fix.juchu_head_id = t_nyushuko_den.juchu_head_id AND jizen_fix.juchu_kizai_head_id = t_nyushuko_den.juchu_kizai_head_id AND jizen_fix.sagyo_kbn_id = 60 AND jizen_fix.sagyo_den_dat = honban_shuko.nyushuko_dat AND jizen_fix.sagyo_id = t_nyushuko_den.sagyo_id AND jizen_fix.sagyo_fix_flg = 1
             LEFT JOIN v_nyushuko_fix_sts nyuko_fix ON t_nyushuko_den.juchu_head_id = nyuko_fix.juchu_head_id AND t_nyushuko_den.juchu_kizai_head_id = nyuko_fix.juchu_kizai_head_id AND t_nyushuko_den.sagyo_id = nyuko_fix.sagyo_id AND nyuko_fix.sagyo_kbn_id = 70 AND t_nyushuko_den.sagyo_kbn_id = 30 AND nyuko_fix.sagyo_den_dat = t_nyushuko_den.sagyo_den_dat
          GROUP BY t_nyushuko_den.sagyo_den_dat, t_nyushuko_den.sagyo_id, m_shozoku.shozoku_nam, m_shozoku.shozoku_nam_short, t_nyushuko_den.juchu_head_id, t_juchu_kizai_head.juchu_kizai_head_kbn, t_juchu_head.koen_nam, t_juchu_head.koenbasho_nam, m_kokyaku.kokyaku_nam, (
                CASE
                    WHEN t_nyushuko_den.sagyo_kbn_id = 10 OR t_nyushuko_den.sagyo_kbn_id = 20 THEN 1
                    WHEN t_nyushuko_den.sagyo_kbn_id = 30 THEN 2
                    WHEN t_nyushuko_den.sagyo_kbn_id = 80 OR t_nyushuko_den.sagyo_kbn_id = 90 THEN 3
                    ELSE NULL::integer
                END), (CASE WHEN t_nyushuko_den.sagyo_kbn_id = 80 OR t_nyushuko_den.sagyo_kbn_id = 90 THEN t_nyushuko_den.juchu_kizai_head_id ELSE 0 END)) g
     LEFT JOIN m_sagyo_sts m_sstb ON g.sstb_sts = m_sstb.sts_id
     LEFT JOIN m_sagyo_sts m_schk ON g.schk_sts = m_schk.sts_id
     LEFT JOIN m_sagyo_sts m_nchk ON g.nchk_sts = m_nchk.sts_id
     LEFT JOIN m_sagyo_sts m_no_meisai ON m_no_meisai.sts_id = '-1'::integer
  ORDER BY g.nyushuko_dat, g.nyushuko_basho_id, g.shozoku_nam, g.juchu_head_id, g.koen_nam, g.kokyaku_nam;
