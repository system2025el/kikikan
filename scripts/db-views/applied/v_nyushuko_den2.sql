-- 適用状況: ステージング 2026-12-07 / 本番 2026-12-17
-- =====================================================================
-- v_nyushuko_den2  機材ヘッダー・課名の結合を LATERAL にする（列構成・結果は不変。出庫一覧・入庫一覧の高速化）
--
-- これまでは v_get_juchu_kizai_head / v_get_juchu_kizai_section（GROUP BY を持つビュー）を結合していたので、
-- 日付などの条件が内側に届かず、毎回 t_nyushuko_den の全件を集約してから数行に絞っていた
-- （本番 約23.8万行。出庫一覧 約1.8秒・入庫一覧 約1.0秒で、検索範囲によらず、伝票が増えるほど遅くなる）。
-- この2つの結合を、v_nyushuko_den の1行ごとに t_nyushuko_den を主キーの先頭（juchu_head_id）で引いて集約する
-- LATERAL に置き換える。別名を元のビュー名と同じにしてあるので、SELECT・GROUP BY は元の文のまま。
--
--   - 機材ヘッダー：元のビューは（受注・日時・場所・入出庫種別・ヘッダー区分。事前は機材ヘッダーごと）で1行。
--     同じ条件で絞って集約する。1件も無いときは HAVING で行を返さない（元の LEFT JOIN の不一致と同じ NULL になる）。
--     事前（種別3）の「juchu_kizai_head_idv = jizen_juchu_kizai_head_id」は、元のビューの事前の行が機材ヘッダーごとなので
--     「伝票の juchu_kizai_head_id = jizen_juchu_kizai_head_id」と同じ。
--   - 課名：元のビューは作業区分ごとに別の行で、このビューで max を取っていた。作業区分ごとに集約して max を取る。
--   - v_get_juchu_kizai_head / v_get_juchu_kizai_section 自体は変えない
--     （v_nyushuko_den2_head・v_nyushuko_den2_lst・v_nyushuko_den2_lst_oyako が使っている）。
--   - 元のビューで LEFT JOIN だった t_juchu_kizai_head は、結合条件のヘッダー区分の一致で NULL の行が落ちるので JOIN にしている。
--
-- 依存するビューは無い。列・型・順序は不変なので CREATE OR REPLACE で当てられる。アプリ・HT・ゲートの変更は不要。
-- reloptions: security_invoker = on
--
-- 検証（読み取りのみ。今のビューと EXCEPT ALL 双方向、35列の名前・順番・型も一致）:
--   2026-11-10 ステージング: 全期間 3,589行で差分0。
--   2026-12-07 本番: 全期間 5,917行で差分0（合体 397行、同じ受注・日時・場所にヘッダー区分が複数 31組、事前 32行）。
--     機材ヘッダーが引けない行・課名が空の行（コンテナだけの伝票のまとまり）は本番・ステージングとも無く、データでは未確認。
--   本番の速さ（今 → LATERAL。出庫／入庫）:
--     今日 1.80→0.48秒／0.96→0.43秒、1週間 1.88→0.52／0.96→0.46、1か月 2.08→0.90／1.15→0.65、
--     3か月 2.42→1.39／1.39→0.96、6か月 2.85→2.15／1.83→1.48、1年 3.60→3.50／2.04→2.23、全期間 4.28→4.57／2.63→2.72
--   行ごとに集約するので件数に比例して伸び、1年分（約2,000行）を超えると今より 0.1〜0.3秒遅い。
--   残りの 約0.45秒は v_nyushuko_den の中の v_nyushuko_total_time_sts 3回の全件集約。
--   こちらは同じ日に v_nyushuko_den.sql で無くした（両方を当てると 今日 0.05秒、全期間でも今より速い。計測は v_nyushuko_den.sql）。
--   適用順: v_nyushuko_den.sql → このファイル（どちらも列が変わらないので、逆でも当てられる）。
-- =====================================================================

CREATE OR REPLACE VIEW public.v_nyushuko_den2 WITH (security_invoker = on) AS
 SELECT DISTINCT v_nyushuko_den.nyushuko_dat,
    v_nyushuko_den.nyushuko_basho_id,
    v_nyushuko_den.shozoku_nam,
    v_nyushuko_den.shozoku_nam_short,
    v_nyushuko_den.juchu_head_id,
    v_get_juchu_kizai_head.juchu_kizai_head_idv,
    v_get_juchu_kizai_head.head_namv,
    v_get_juchu_kizai_head.juchu_kizai_head_kbnv,
    v_nyushuko_den.koen_nam,
    v_nyushuko_den.koenbasho_nam,
    max(v_get_juchu_kizai_section.section_namv) AS section_namv,
    v_nyushuko_den.kokyaku_nam,
    v_nyushuko_den.nyushuko_shubetu_id,
    v_nyushuko_den.sstb_sagyo_sts_id,
    v_nyushuko_den.sstb_sagyo_sts_nam,
    v_nyushuko_den.sstb_sagyo_sts_nam_short,
    v_nyushuko_den.schk_sagyo_sts_id,
    v_nyushuko_den.schk_sagyo_sts_nam,
    v_nyushuko_den.schk_sagyo_sts_nam_short,
    v_nyushuko_den.nchk_sagyo_sts_id,
    v_nyushuko_den.nchk_sagyo_sts_nam,
    v_nyushuko_den.nchk_sagyo_sts_nam_short,
    v_nyushuko_den.shuko_fix_flg,
    v_nyushuko_den.nyuko_fix_flg,
    min(kics_nyuko.nyushuko_dat) AS kics_nyuko_dat,
    min(yard_nyuko.nyushuko_dat) AS yard_nyuko_dat,
    max(kics_shuko.nyushuko_dat) AS kics_shuko_dat,
    max(yard_shuko.nyushuko_dat) AS yard_shuko_dat,
    min(t_juchu_head.nyuryoku_user::text) AS nyuryoku_user,
    t_juchu_head.juchu_dat,
    v_nyushuko_den.sstb_plan_qty,
    v_nyushuko_den.schk_plan_qty,
    v_nyushuko_den.nchk_plan_qty,
    v_nyushuko_den.nyuko_fix_sts,
    v_nyushuko_den.shuko_fix_sts
   FROM v_nyushuko_den
     LEFT JOIN LATERAL (
       SELECT array_to_string(array_agg(DISTINCT n.juchu_kizai_head_id ORDER BY n.juchu_kizai_head_id), ','::text) AS juchu_kizai_head_idv,
              array_to_string(array_agg(DISTINCT h.head_nam), '，'::text) AS head_namv,
              array_to_string(array_agg(DISTINCT h.juchu_kizai_head_kbn), ','::text) AS juchu_kizai_head_kbnv
         FROM t_nyushuko_den n
           JOIN t_juchu_head j ON j.juchu_head_id = n.juchu_head_id AND j.del_flg = 0
           JOIN t_juchu_kizai_head h ON h.juchu_head_id = n.juchu_head_id AND h.juchu_kizai_head_id = n.juchu_kizai_head_id
        WHERE n.juchu_head_id = v_nyushuko_den.juchu_head_id
          AND n.sagyo_den_dat = v_nyushuko_den.nyushuko_dat
          AND n.sagyo_id = v_nyushuko_den.nyushuko_basho_id
          AND (CASE WHEN n.sagyo_kbn_id = 10 OR n.sagyo_kbn_id = 20 THEN 1 WHEN n.sagyo_kbn_id = 30 THEN 2 WHEN n.sagyo_kbn_id = 80 OR n.sagyo_kbn_id = 90 THEN 3 ELSE NULL::integer END) = v_nyushuko_den.nyushuko_shubetu_id
          AND h.juchu_kizai_head_kbn = v_nyushuko_den.juchu_kizai_head_kbn
          AND (v_nyushuko_den.nyushuko_shubetu_id IS DISTINCT FROM 3 OR n.juchu_kizai_head_id = v_nyushuko_den.jizen_juchu_kizai_head_id)
       HAVING count(*) > 0
     ) v_get_juchu_kizai_head ON true
     LEFT JOIN LATERAL (
       SELECT max(x.s) AS section_namv
         FROM ( SELECT array_to_string(array_agg(DISTINCT CASE WHEN ms.section_nam_short IS NOT NULL THEN ms.section_nam_short::text ELSE mk.section_num::text END), ' '::text) AS s
                  FROM t_nyushuko_den n
                    JOIN t_juchu_head j ON j.juchu_head_id = n.juchu_head_id AND j.del_flg = 0
                    JOIN t_juchu_kizai_head h ON h.juchu_head_id = n.juchu_head_id AND h.juchu_kizai_head_id = n.juchu_kizai_head_id
                    LEFT JOIN m_kizai mk ON mk.kizai_id = n.kizai_id
                    LEFT JOIN m_section ms ON ms.section_id = COALESCE(mk.section_num, 0) AND ms.del_flg = 0
                 WHERE n.juchu_kizai_meisai_id <> 0 AND n.kizai_id <> 0
                   AND n.juchu_head_id = v_nyushuko_den.juchu_head_id
                   AND n.sagyo_den_dat = v_nyushuko_den.nyushuko_dat
                   AND n.sagyo_id = v_nyushuko_den.nyushuko_basho_id
                   AND (CASE WHEN n.sagyo_kbn_id = 10 OR n.sagyo_kbn_id = 20 THEN 1 WHEN n.sagyo_kbn_id = 30 THEN 2 WHEN n.sagyo_kbn_id = 80 OR n.sagyo_kbn_id = 90 THEN 3 ELSE NULL::integer END) = v_nyushuko_den.nyushuko_shubetu_id
                   AND h.juchu_kizai_head_kbn = v_nyushuko_den.juchu_kizai_head_kbn
                 GROUP BY n.sagyo_kbn_id ) x
     ) v_get_juchu_kizai_section ON true
     LEFT JOIN t_juchu_head ON v_nyushuko_den.juchu_head_id = t_juchu_head.juchu_head_id
     LEFT JOIN t_juchu_kizai_head ON t_juchu_head.juchu_head_id = t_juchu_kizai_head.juchu_head_id
     LEFT JOIN t_juchu_kizai_nyushuko kics_shuko ON t_juchu_kizai_head.juchu_head_id = kics_shuko.juchu_head_id AND t_juchu_kizai_head.juchu_kizai_head_id = kics_shuko.juchu_kizai_head_id AND kics_shuko.nyushuko_basho_id = 1 AND kics_shuko.nyushuko_shubetu_id = 1
     LEFT JOIN t_juchu_kizai_nyushuko kics_nyuko ON t_juchu_kizai_head.juchu_head_id = kics_nyuko.juchu_head_id AND t_juchu_kizai_head.juchu_kizai_head_id = kics_nyuko.juchu_kizai_head_id AND kics_nyuko.nyushuko_basho_id = 1 AND kics_nyuko.nyushuko_shubetu_id = 2
     LEFT JOIN t_juchu_kizai_nyushuko yard_shuko ON t_juchu_kizai_head.juchu_head_id = yard_shuko.juchu_head_id AND t_juchu_kizai_head.juchu_kizai_head_id = yard_shuko.juchu_kizai_head_id AND yard_shuko.nyushuko_basho_id = 2 AND yard_shuko.nyushuko_shubetu_id = 1
     LEFT JOIN t_juchu_kizai_nyushuko yard_nyuko ON t_juchu_kizai_head.juchu_head_id = yard_nyuko.juchu_head_id AND t_juchu_kizai_head.juchu_kizai_head_id = yard_nyuko.juchu_kizai_head_id AND yard_nyuko.nyushuko_basho_id = 2 AND yard_nyuko.nyushuko_shubetu_id = 2
  GROUP BY v_nyushuko_den.nyushuko_dat, v_nyushuko_den.nyushuko_basho_id, v_nyushuko_den.shozoku_nam, v_nyushuko_den.shozoku_nam_short, v_nyushuko_den.juchu_head_id, v_get_juchu_kizai_head.juchu_kizai_head_idv, v_get_juchu_kizai_head.head_namv, v_get_juchu_kizai_head.juchu_kizai_head_kbnv, v_nyushuko_den.koen_nam, v_nyushuko_den.koenbasho_nam, v_nyushuko_den.kokyaku_nam, v_nyushuko_den.nyushuko_shubetu_id, v_nyushuko_den.sstb_sagyo_sts_id, v_nyushuko_den.sstb_sagyo_sts_nam, v_nyushuko_den.sstb_sagyo_sts_nam_short, v_nyushuko_den.schk_sagyo_sts_id, v_nyushuko_den.schk_sagyo_sts_nam, v_nyushuko_den.schk_sagyo_sts_nam_short, v_nyushuko_den.nchk_sagyo_sts_id, v_nyushuko_den.nchk_sagyo_sts_nam, v_nyushuko_den.nchk_sagyo_sts_nam_short, v_nyushuko_den.shuko_fix_flg, v_nyushuko_den.nyuko_fix_flg, t_juchu_head.juchu_dat, v_nyushuko_den.sstb_plan_qty, v_nyushuko_den.schk_plan_qty, v_nyushuko_den.nchk_plan_qty, v_nyushuko_den.nyuko_fix_sts, v_nyushuko_den.shuko_fix_sts
  ORDER BY v_nyushuko_den.nyushuko_dat, v_nyushuko_den.nyushuko_basho_id, v_nyushuko_den.juchu_head_id;
