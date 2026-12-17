-- 適用状況: ロールバック用（作業ステータスの数え方を変える前の定義＝2026-12-17 の本番適用より前の定義）
-- =====================================================================
-- v_nyushuko_den のロールバック（2026-12-17 の本番適用より前の定義）
-- 2026-11-05 に本番へ適用した版と同じ定義。
-- 2026-12-07 に本番・ステージングとも、2026-12-17 の適用直前に本番で、pg_get_viewdef がこの定義と一致することを確認済み。
-- 列構成は変わらないので CREATE OR REPLACE で戻せる。v_nyushuko_den2 は LATERAL 版のままでも元の定義でも動く。
-- =====================================================================

CREATE OR REPLACE VIEW public.v_nyushuko_den WITH (security_invoker = on) AS
 SELECT t_nyushuko_den.sagyo_den_dat AS nyushuko_dat,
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
    COALESCE(max(v_sstb.sagyo_sts_id), '-1'::integer) AS sstb_sagyo_sts_id,
    COALESCE(max(m_sstb.sts_nam::text), max(m_no_meisai.sts_nam::text)) AS sstb_sagyo_sts_nam,
    COALESCE(max(m_sstb.sts_nam_short::text), max(m_no_meisai.sts_nam_short::text)) AS sstb_sagyo_sts_nam_short,
    COALESCE(max(v_schk.sagyo_sts_id), '-1'::integer) AS schk_sagyo_sts_id,
    COALESCE(max(m_schk.sts_nam::text), max(m_no_meisai.sts_nam::text)) AS schk_sagyo_sts_nam,
    COALESCE(max(m_schk.sts_nam_short::text), max(m_no_meisai.sts_nam_short::text)) AS schk_sagyo_sts_nam_short,
    COALESCE(max(v_nchk.sagyo_sts_id), '-1'::integer) AS nchk_sagyo_sts_id,
    COALESCE(max(m_nchk.sts_nam::text), max(m_no_meisai.sts_nam::text)) AS nchk_sagyo_sts_nam,
    COALESCE(max(m_nchk.sts_nam_short::text), max(m_no_meisai.sts_nam_short::text)) AS nchk_sagyo_sts_nam_short,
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
     LEFT JOIN v_nyushuko_total_time_sts v_sstb ON v_sstb.juchu_head_id = t_nyushuko_den.juchu_head_id AND v_sstb.sagyo_kbn_id = t_nyushuko_den.sagyo_kbn_id AND v_sstb.sagyo_den_dat = t_nyushuko_den.sagyo_den_dat AND v_sstb.sagyo_id = t_nyushuko_den.sagyo_id AND (v_sstb.sagyo_kbn_id = 10 OR v_sstb.sagyo_kbn_id = 80) AND v_sstb.juchu_kizai_head_kbn = t_juchu_kizai_head.juchu_kizai_head_kbn AND v_sstb.jizen_juchu_kizai_head_id = (CASE WHEN t_nyushuko_den.sagyo_kbn_id = 80 OR t_nyushuko_den.sagyo_kbn_id = 90 THEN t_nyushuko_den.juchu_kizai_head_id ELSE 0 END)
     LEFT JOIN v_nyushuko_total_time_sts v_schk ON v_schk.juchu_head_id = t_nyushuko_den.juchu_head_id AND v_schk.sagyo_kbn_id = t_nyushuko_den.sagyo_kbn_id AND v_schk.sagyo_den_dat = t_nyushuko_den.sagyo_den_dat AND v_schk.sagyo_id = t_nyushuko_den.sagyo_id AND (v_schk.sagyo_kbn_id = 20 OR v_schk.sagyo_kbn_id = 90) AND v_schk.juchu_kizai_head_kbn = t_juchu_kizai_head.juchu_kizai_head_kbn AND v_schk.jizen_juchu_kizai_head_id = (CASE WHEN t_nyushuko_den.sagyo_kbn_id = 80 OR t_nyushuko_den.sagyo_kbn_id = 90 THEN t_nyushuko_den.juchu_kizai_head_id ELSE 0 END)
     LEFT JOIN v_nyushuko_total_time_sts v_nchk ON v_nchk.juchu_head_id = t_nyushuko_den.juchu_head_id AND v_nchk.sagyo_kbn_id = t_nyushuko_den.sagyo_kbn_id AND v_nchk.sagyo_den_dat = t_nyushuko_den.sagyo_den_dat AND v_nchk.sagyo_id = t_nyushuko_den.sagyo_id AND v_nchk.sagyo_kbn_id = 30 AND v_nchk.juchu_kizai_head_kbn = t_juchu_kizai_head.juchu_kizai_head_kbn
     LEFT JOIN m_sagyo_sts m_sstb ON v_sstb.sagyo_sts_id = m_sstb.sts_id
     LEFT JOIN m_sagyo_sts m_schk ON v_schk.sagyo_sts_id = m_schk.sts_id
     LEFT JOIN m_sagyo_sts m_nchk ON v_nchk.sagyo_sts_id = m_nchk.sts_id
     LEFT JOIN v_nyushuko_fix_sts shuko_fix ON t_nyushuko_den.juchu_head_id = shuko_fix.juchu_head_id AND t_nyushuko_den.juchu_kizai_head_id = shuko_fix.juchu_kizai_head_id AND t_nyushuko_den.sagyo_id = shuko_fix.sagyo_id AND shuko_fix.sagyo_kbn_id = 60 AND (t_nyushuko_den.sagyo_kbn_id = 10 OR t_nyushuko_den.sagyo_kbn_id = 20) AND shuko_fix.sagyo_den_dat = t_nyushuko_den.sagyo_den_dat
     LEFT JOIN t_juchu_kizai_nyushuko honban_shuko ON honban_shuko.juchu_head_id = t_nyushuko_den.juchu_head_id AND honban_shuko.juchu_kizai_head_id = t_nyushuko_den.juchu_kizai_head_id AND honban_shuko.nyushuko_shubetu_id = 1 AND honban_shuko.nyushuko_basho_id = t_nyushuko_den.sagyo_id AND (t_nyushuko_den.sagyo_kbn_id = 80 OR t_nyushuko_den.sagyo_kbn_id = 90)
     LEFT JOIN t_nyushuko_fix jizen_fix ON jizen_fix.juchu_head_id = t_nyushuko_den.juchu_head_id AND jizen_fix.juchu_kizai_head_id = t_nyushuko_den.juchu_kizai_head_id AND jizen_fix.sagyo_kbn_id = 60 AND jizen_fix.sagyo_den_dat = honban_shuko.nyushuko_dat AND jizen_fix.sagyo_id = t_nyushuko_den.sagyo_id AND jizen_fix.sagyo_fix_flg = 1
     LEFT JOIN v_nyushuko_fix_sts nyuko_fix ON t_nyushuko_den.juchu_head_id = nyuko_fix.juchu_head_id AND t_nyushuko_den.juchu_kizai_head_id = nyuko_fix.juchu_kizai_head_id AND t_nyushuko_den.sagyo_id = nyuko_fix.sagyo_id AND nyuko_fix.sagyo_kbn_id = 70 AND t_nyushuko_den.sagyo_kbn_id = 30 AND nyuko_fix.sagyo_den_dat = t_nyushuko_den.sagyo_den_dat
     LEFT JOIN m_sagyo_sts m_no_meisai ON m_no_meisai.sts_id = '-1'::integer
  GROUP BY t_nyushuko_den.sagyo_den_dat, t_nyushuko_den.sagyo_id, m_shozoku.shozoku_nam, m_shozoku.shozoku_nam_short, t_nyushuko_den.juchu_head_id, t_juchu_kizai_head.juchu_kizai_head_kbn, t_juchu_head.koen_nam, t_juchu_head.koenbasho_nam, m_kokyaku.kokyaku_nam, (
        CASE
            WHEN t_nyushuko_den.sagyo_kbn_id = 10 OR t_nyushuko_den.sagyo_kbn_id = 20 THEN 1
            WHEN t_nyushuko_den.sagyo_kbn_id = 30 THEN 2
            WHEN t_nyushuko_den.sagyo_kbn_id = 80 OR t_nyushuko_den.sagyo_kbn_id = 90 THEN 3
            ELSE NULL::integer
        END), (CASE WHEN t_nyushuko_den.sagyo_kbn_id = 80 OR t_nyushuko_den.sagyo_kbn_id = 90 THEN t_nyushuko_den.juchu_kizai_head_id ELSE 0 END)
  ORDER BY t_nyushuko_den.sagyo_den_dat, t_nyushuko_den.sagyo_id, m_shozoku.shozoku_nam, t_nyushuko_den.juchu_head_id, t_juchu_head.koen_nam, m_kokyaku.kokyaku_nam;
