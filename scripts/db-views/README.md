# DBビュー変更の管理

`public` スキーマのビュー定義を手で変更したときの、適用SQLとロールバックSQLを置く場所です。**フォルダで本番への適用状況を表します。**

同じ構成の姉妹フォルダが3つあります。テーブル定義（DDL）の変更は [`../db-tables/`](../db-tables/README.md)、関数（RPC）の変更は [`../db-functions/`](../db-functions/README.md)、マスタデータなどのデータ変更（INSERT/UPDATE/DELETE）は [`../db-data/`](../db-data/README.md) に置いてください。**共通の運用ルール・適用手順・フォルダをまたぐ適用順序は [`../README.md`](../README.md) にまとめてあります。**

| フォルダ        | 意味                                     |
| --------------- | ---------------------------------------- |
| `applied/`      | 開発環境と**本番の両方**に適用済み       |
| `staging-only/` | 開発環境にのみ適用済み。**本番は未適用** |

ここでいう環境は2つだけです。

| 呼び方                               | Supabaseプロジェクト   | スキーマ | PostgreSQL |
| ------------------------------------ | ---------------------- | -------- | ---------- |
| 開発環境（= preview / ステージング） | `jimqcvyaoddsxbcrsnfs` | `public` | 15系       |
| 本番                                 | `exekmmbmletvrzpavmzg` | `public` | 17系       |

`dev5`〜`dev8` などのスキーマも残っていますが、2025年12月〜2026年2月で更新が止まっており使われていません。

各ビューにつき2ファイルを置きます。

- `<view>.sql` … 適用する新しい定義
- `<view>.rollback.sql` … 変更前の定義。問題が出たらこれをそのまま実行すれば戻せる

各ファイルの1行目に `-- 適用状況: ステージング YYYY-MM-DD / 本番 YYYY-MM-DD` を書いています。

## 運用ルール

1. 開発環境に適用したら、`staging-only/` に `.sql` と `.rollback.sql` を置く。`.rollback.sql` は**本番の現在の定義**（＝本番から見た変更前の定義）を `pg_get_viewdef` で採取したものにする
2. 本番に適用したら、`git mv` で `applied/` へ移動し、1行目の適用状況を更新する
3. `applied/` に入っているものは本番に反映済みなので、あとは触らない

### 同じビューを続けて変更する場合

`staging-only/` にすでにそのビューのファイルがあるときは、**新しいファイルを増やさず既存の `.sql` を上書き更新して変更を累積させます**。`.sql` は「本番に適用すべき最終形」、`.rollback.sql` は「本番の現在の定義」を表すため、この形なら本番適用は1回で済み、ロールバックも常に本番の現状に戻せます。ヘッダーに変更内容を追記していってください（例: `v_nyushuko_den_lst.sql` は `mem2` 修正と `add_user`/`upd_user` 追加の2件を累積しています）。

`.rollback.sql` を「開発環境の変更直前の定義」にしてしまうと、本番未適用の変更が混ざって本番を戻せなくなるので注意してください。

## 一覧

### applied/ — ステージング・本番とも適用済み

| ビュー                       | 変更内容                                                                                                                                                                                                                                                                                                                          | ステージング             | 本番            | 関連                              |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ | --------------- | --------------------------------- |
| `v_rfid_sts`                 | **第1弾** 5つの相関サブクエリを窓関数1回スキャンに統合／**第2弾** 窓関数3つを `GROUP BY` の集約1パスに統合。`v_rfid` のリフレッシュは 16.8〜25秒 → 3.8秒 → **1.43秒**                                                                                                                                                             | ① 08-18 ② 08-25          | ① 08-19 ② 09-03 | `refreshVRfid()`                  |
| `v_nyushuko_total_time_sts`  | 4回自己JOINを `count(*) FILTER` に統合                                                                                                                                                                                                                                                                                            | 2026-08-17               | 2026-08-19      | `shuko-list` / `nyuko-list`       |
| `v_ido_total_time_sts_union` | 4回自己JOINを `count(*) FILTER` に統合                                                                                                                                                                                                                                                                                            | 2026-08-19               | 2026-08-19      | `ido-list`                        |
| `v_juchu_kizai_dat_qty`      | 末尾に所属別数量6列（`kics_*` / `yard_*`）を追加                                                                                                                                                                                                                                                                                  | 日付不明（08-19前）      | 2026-08-19      | `stock` ブランチ（**未マージ**）  |
| `v_zaiko_qty`                | 末尾に所属別数量6列＋`kics_zaiko_qty` / `yard_zaiko_qty` の計8列を追加                                                                                                                                                                                                                                                            | 日付不明（08-19前）      | 2026-08-19      | `stock` ブランチ（**未マージ**）  |
| `v_ido_den2`                 | 末尾に `mem` 列（移動メモ）を追加。`t_ido_mem` を LEFT JOIN                                                                                                                                                                                                                                                                       | 日付不明（08-19前）      | 2026-08-19      | 参照コードなし・`t_ido_mem` は0行 |
| `v_juchu_kizai_head_lst`     | 末尾に `nyuryoku_user`（入力者）と `add_dat`（作成日）の2列を追加。既存列の値は不変                                                                                                                                                                                                                                               | 2026-08-20               | 2026-09-03      | `4a335287` / `be8a69c2`           |
| `v_nyushuko_den_lst`         | **①** `mem2` を `COALESCE(機材明細.mem2, コンテナ明細.mem)` に変更＋コンテナ明細をJOIN／**②** `add_user`・`upd_user` を追加（34→36列）                                                                                                                                                                                            | ① 08-20 ② 08-21          | 2026-09-03      | `51905975`                        |
| `v_nyushuko_den2_lst`        | **①** 末尾に `add_user`・`upd_user` の2列を追加（29→31列）。`v_nyushuko_den_lst` から素通し／**②** 末尾に `juchu_meisai_del_flg`（受注削除）を追加（31→32列）。予定数0で受注明細が無い行を1にする（コンテナは `t_juchu_ctn_meisai` のその場所の行で判定）。出庫は明細の出庫場所も照合                                             | ① 08-21 ② 10-06（10-15） | ① 09-03 ② 10-26 | 同上／明細削除時の入出庫伝票      |
| `v_nyushuko_den_head`        | 末尾に `nyuryoku_user`（`varchar(100)`）の1列を追加（17→18列）                                                                                                                                                                                                                                                                    | 2026-08-21               | 2026-09-03      | 入出庫伝票                        |
| `v_nyushuko_den2_head`       | 末尾に `nyuryoku_user` の1列を追加（20→21列）。`v_nyushuko_den_head` から素通し                                                                                                                                                                                                                                                   | 2026-08-21               | 2026-09-03      | 同上                              |
| `v_ido_den3_lst`             | **第1弾** 末尾に `juchu_meisai`（jsonb）を追加（31→32列）。`juchu_flg` の算出を相関EXISTS×2からLEFT JOINに変更／**第2弾** 機材単位 → **受注機材ヘッダー単位**に作り替え。`juchu_meisai` を廃止し `juchu_head_id` / `juchu_kizai_head_id` / `koen_nam` / `head_nam` と並び順用の `kizai_grp_cod` / `dsp_ord_num` を追加（32→37列） | ① 09-01 ② 09-24          | ① 09-03 ② 10-07 | `dc99e9a2` 移動明細（Web専用）    |
| `v_honbanbi_calc`            | 本番日テンプレート（`juchu_kizai_head_id = 0`）の行を除外。列構成は不変                                                                                                                                                                                                                                                           | 2026-09-03               | 2026-09-03      | `8c5dc552` 伝票画面               |
| `v_ido_den3_result`          | 末尾に `juchu_head_id` / `juchu_kizai_head_id` / `koen_nam` / `head_nam` の4列を追加（37→41列）。既存37列は不変                                                                                                                                                                                                                   | 2026-09-24               | 2026-10-07      | 移動機材詳細・ゲート              |
| `v_ido_den2_meisai_lst`      | **新規**。HT・ゲート向けの明細単位リスト（29列）。`v_ido_den2_lst` は機材単位のまま残す                                                                                                                                                                                                                                           | 2026-09-24               | 2026-10-07      | 段階2（HT・ゲート改修）           |
| `v_nyushuko_den`             | 末尾に `nyuko_fix_sts` / `shuko_fix_sts`（到着・出発の 0=なし / 1=一部 / 2=全部）を追加（24→26列）。`nyuko_fix_flg` / `shuko_fix_flg` を「全部確定済みのときだけ1」に変更（2026-10-01）                                                                                                                                           | 2026-09-30               | 2026-10-07      | 入出庫一覧の3段階表示             |
| `v_nyushuko_den2`            | `v_nyushuko_den` の上記2列を末尾に通す（GROUP BY にも追加。33→35列）                                                                                                                                                                                                                                                              | 2026-09-30               | 2026-10-07      | 入出庫一覧の3段階表示             |
| `v_juchu_ctn_meisai`         | K / Y の片方だけのコンテナ明細に対応。無い側の数量を 0、`mem` は K と Y が違えば改行でつなぐ、`dsp_ord_num` は `COALESCE(K, Y)`。同じコンテナが2行に分かれなくなる（列構成は不変）                                                                                                                                                | 2026-10-09               | 2026-10-26      | コンテナ管理を出庫側へ            |
| `v_get_juchu_kizai_head`     | 合体している受注機材ヘッダーのまとめ方を「作業区分ごと」→「入出庫種別ごと」に変更（列構成は不変）。ピッキングと最終確認でヘッダーの組み合わせが違うと出庫一覧・明細が2行に分かれていたのを直す                                                                                                                                    | 2026-10-19               | 2026-10-26      | 受注削除・コンテナ                |

適用時の検証結果は上3件が新旧で全列差分0、下3件が既存列の差分0（いずれも本番データで `EXCEPT ALL` 双方向）。適用直前の本番バックアップは `~/db-backup/prod_20260819_1804/`（全69ビューの定義を含む `prod_all_viewdefs.sql` もある）。

2026-09-03 に追加した8件（`v_juchu_kizai_head_lst` 以降＋`v_rfid_sts` 第2弾）も、すべて本番データで事前検証しています。バックアップは `~/db-backup/prod_20260903_1900/`。特筆すべき検証結果は次のとおりです。

- `v_nyushuko_den_lst` の `mem2` 変更は、**8,023行すべてが NULL → 値の穴埋め**で、既存の非NULL値の書き換えは0件。行数144,103も不変（コンテナ明細のfanoutは起きていない）
- `v_ido_den3_lst`・`v_rfid_sts`・`v_honbanbi_calc` は既存列・行数とも差分0
- 在庫（`v_juchu_kizai_dat_qty` の `sum(plan_qty)` = 13,389,328）は適用前後で完全に不変

### staging-only/ — 本番未適用

現在ありません。

### 2026-12-17 の本番適用（出庫一覧・入庫一覧の全件集約を無くす）

2026-12-07 にステージングへ適用した次の2本を、2026-12-17 に本番へ適用しました。

| ビュー            | 変更内容                                                                                                                                                                         | ステージング | 本番       | 関連                               |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ---------- | ---------------------------------- |
| `v_nyushuko_den`  | 作業ステータスを `v_nyushuko_total_time_sts` との結合3回ではなく、自分の集約の中で数える形に変更。列構成・結果は不変（下の節）                                                   | 2026-12-07   | 2026-12-17 | `shuko-list` / `nyuko-list` の速度 |
| `v_nyushuko_den2` | `v_get_juchu_kizai_head` / `v_get_juchu_kizai_section` の結合を LATERAL（1行ごとの集約）に変更。列構成・結果は不変。出庫一覧・入庫一覧・HT・ゲートの入出庫検索の高速化（下の節） | 2026-12-07   | 2026-12-17 | 同上                               |

- 適用前（本番・読み取りのみ）：2本とも本番の定義が `.rollback.sql` と一致（`v_nyushuko_den` は PG が補う括弧の違いだけ）。新しい定義2本を CTE にして今のビューと比べ、2本とも 6,074行で `EXCEPT ALL` 双方向の差分0。`v_nyushuko_den` に依存するビューは `v_nyushuko_den2` だけ、関数は送信RPC `nyushuko_send_20261021_1` が名前に触れているだけ（行の型としては使っていない）。ELポータルのソースに2本への参照なし
- 適用：`v_nyushuko_den` → `v_nyushuko_den2` の順に1つのトランザクション（`lock_timeout 5s`・`statement_timeout 30s`）。DDL は 39ms ＋ 17ms
- 適用後：2本とも定義がファイルと一致、`security_invoker` は on、ACL は適用前と同じ、列数は 27・35。適用前の定義2本を CTE にして今のビューと比べ、2本とも 6,074行で差分0。`v_nyushuko_den2` 経由で 出庫・今日（21行）0.06秒、入庫・今日（10行）0.04秒、出庫・1週間（81行）0.16秒
- 適用前後の定義・適用ログ・確認結果は `~/db-backup/prod_20261217_1141/`（`*_BEFORE.sql` / `*_AFTER.sql` / `apply_log.txt` / `verify_after_result.txt` / `timing_result.txt`）
- `applied/` にあった前の版（2026-11-05 の `v_nyushuko_den`・`v_nyushuko_den2` と各 `.rollback.sql`）は削除して今回の版で置き換えた。`.rollback.sql` は 2026-12-17 の適用前の本番の定義に戻すもの

#### v_nyushuko_den / v_nyushuko_den2（出庫一覧・入庫一覧の全件集約を無くす。2026-12-07）

出庫一覧・入庫一覧が、検索範囲や件数によらず毎回遅い（本番で出庫 約1.8秒・入庫 約1.0秒）ことへの対応です。全件集約が2か所にありました。どちらも結合先が GROUP BY を持つビューなので日付の条件が内側に届かず、毎回 `t_nyushuko_den` の全件（本番 約23.8万行）を集約していました。時間が伝票の行数に比例するので、運用が続くほど遅くなります。

- `v_nyushuko_den2`：`v_get_juchu_kizai_head` / `v_get_juchu_kizai_section` の結合（機材ヘッダー・課名。本番で合わせて 約1.3秒）
- `v_nyushuko_den`：`v_nyushuko_total_time_sts` の結合3回（作業ステータス。本番で 約0.45〜0.6秒。実行計画によっては伝票1行ごとに集約を繰り返して1秒を超える）

**片方だけでは普段の範囲は速くならないので、2本とも当てます。** 本番での速さ（読み取りのみで計測、秒。今 → `v_nyushuko_den2` だけ → `v_nyushuko_den` だけ → 両方）：

| 期間   | 件数（出庫／入庫） | 出庫                          | 入庫                          |
| ------ | ------------------ | ----------------------------- | ----------------------------- |
| 今日   | 10／20             | 1.79 → 0.42 → 1.42 → **0.05** | 0.92 → 0.75 → 0.65 → **0.05** |
| 1週間  | 81／71             | 1.88 → 0.51 → 1.49 → **0.15** | 0.94 → 0.46 → 0.57 → **0.10** |
| 1か月  | 305／317           | 2.06 → 0.87 → 1.67 → **0.46** | 1.06 → 0.64 → 0.67 → **0.26** |
| 3か月  | 707／728           | 2.38 → 1.38 → 1.84 → **0.77** | 1.27 → 0.96 → 0.80 → **0.55** |
| 6か月  | 1,231／1,227       | 2.85 → 2.16 → 2.02 → **1.24** | 1.61 → 1.44 → 0.92 → **0.76** |
| 1年    | 2,212／2,182       | 3.54 → 3.44 → 2.19 → **1.81** | 2.04 → 2.20 → 1.25 → **1.36** |
| 全期間 | 3,027／2,892       | 4.27 → 4.46 → 2.49 → **2.60** | 2.37 → 2.72 → 1.21 → **1.48** |

昨日・明日も今日と同じ（0.04〜0.05秒）。1年以上の範囲は `v_nyushuko_den` だけのほうが 0.1〜0.3秒速いが（LATERAL は件数に比例して伸びる）、両方でも今より1秒前後速い。

`v_nyushuko_den`（作業ステータスの数え方）：

- 変更：結合先の1行（受注・日時・場所・作業区分・ヘッダー区分・事前の機材ヘッダー）が数えている伝票は、このビューの1グループの中の、その作業区分の伝票と同じ行。結合をやめ、このビューの GROUP BY の中で `count(...) FILTER` で数える。内側（`g`）で集約し、外側で `m_sagyo_sts` を結合して名前を引く。到着・出発（`*_fix_flg` / `*_fix_sts`）・予定数・GROUP BY は変えていない
- `v_nyushuko_total_time_sts` は変えていない（使う所が無くなる。依存していたのは `v_nyushuko_den` だけ）。送信RPC `nyushuko_send_20261021_1` はコメントで名前に触れているだけで、このビューを読んでいない
- 検証（2026-12-07、読み取りのみ。今のビューと `EXCEPT ALL` 双方向、27列の名前・順番・型も一致）：本番 5,919行・ステージング 3,606行で差分0。`v_nyushuko_den2` まで通しても（今の定義2本 と 新しい定義2本）差分0。ヘッダー区分が NULL の行（機材ヘッダーが引けない伝票）は両環境とも無く、データでは確かめられていない
- 2026-12-07 ステージング適用（`lock_timeout 5s`・`statement_timeout 30s` の1トランザクション、60ms）。適用後、2本とも列（型・桁を含む）・`security_invoker`・権限は不変で、元の定義2本と今のビューが 3,606行で差分0。入庫・今日 約1.3秒 → 0.09秒、出庫・1週間 0.04秒、入庫・1週間 0.04秒、全期間 出庫 1.4秒・入庫 1.0秒、受注単位の出庫作業中チェック 10ms

`v_nyushuko_den2`（機材ヘッダー・課名の結合を LATERAL に）：

- 変更：この2本の結合だけを、`v_nyushuko_den` の1行ごとに `t_nyushuko_den` を主キーの先頭（`juchu_head_id`）で引いて集約する `LEFT JOIN LATERAL` に置き換えた。別名を元のビュー名と同じにしてあるので SELECT・GROUP BY は元のまま。`v_get_juchu_kizai_head` / `_section` 自体は変えていない（`v_nyushuko_den2_head`・`_lst`・`_lst_oyako` が使う）
- 依存するビューは無く、列・型・順序は不変なので `CREATE OR REPLACE` で当てられる。Web・HT・ゲートの変更は不要。ロールバックも `CREATE OR REPLACE`
- 検証（読み取りのみ。今のビューと `EXCEPT ALL` 双方向、35列の名前・順番・型も一致）：本番 全期間 5,917行で差分0（2026-12-07。合体 397行、同じ受注・日時・場所にヘッダー区分が複数 31組、事前 32行）、ステージング 全期間 3,606行で差分0（同日、適用の直前）。機材ヘッダーが引けない行・課名が空の行（コンテナだけの伝票のまとまり）は両環境とも無く、データでは確かめられていない
- 行ごとに集約するので件数に比例して伸びる。このビューだけを変えた場合、1年分（約2,000行）を超えると今より 0.1〜0.3秒遅い（上の表の2つ目の数字）
- 2026-12-07 ステージング適用（`v_nyushuko_den` より先に、同じ日に当てた。`lock_timeout 5s`・`statement_timeout 30s` の1トランザクション、54ms）。適用後、列・`security_invoker`・権限は不変

共通：

- `work_mem` は本番では効かない（既定 7MB でディスクへのはみ出しが無く、16〜64MB にしても変わらない。ステージングは 3.5MB）
- 適用順は `v_nyushuko_den.sql` → `v_nyushuko_den2.sql`。どちらも列が変わらないので逆でも当てられ、ロールバックも `CREATE OR REPLACE` で1本ずつ戻せる

### 2026-10-26 の本番適用（受注削除・コンテナ管理を出庫側へ）

`v_nyushuko_den2_lst` → `v_juchu_ctn_meisai` → `v_get_juchu_kizai_head` の順に、1本ずつ別トランザクション（`lock_timeout 5s`・`statement_timeout 60s`）で適用しました。同じ日に、先に RPC [`../db-functions/applied/20261009-nyushuko-send-ctn.sql`](../db-functions/applied/20261009-nyushuko-send-ctn.sql) を作成しています。適用直前の本番バックアップは `~/db-backup/prod_20261026_1831/`（スキーマ、DB全体の `.dump`、全70ビュー・全17関数の定義 `prod_all_viewdefs_BEFORE.sql` / `prod_all_funcdefs_BEFORE.sql`、適用ログを含む）。

- 適用前に、3本とも本番の定義が `.rollback.sql` と同じこと、テーブルの列・型が本番とステージングで同じこと、分かれている出庫が0件であることを読み取りで確認
- 適用後：`v_nyushuko_den2_lst` は 31→32列（末尾が `juchu_meisai_del_flg`）、他の2本は列・権限・`security_invoker` が不変。定義はファイルと PG が補う括弧の違いだけ。分かれている出庫は0件。受注削除として表示される古い行（予定0・受注明細なし）は適用前の確認で16行
- `v_rfid_sts` と同じく、`v_nyushuko_den2_lst` は2回目の変更なので、第1弾（2026-09-03）の2ファイルを削除して置き換えました。`applied/v_nyushuko_den2_lst.rollback.sql` は第1弾の31列の定義に戻すものです

### 2026-11-05 の本番適用（事前準備・数量変更）

事前準備（作業区分 80 事前ピッキング・90 事前最終確認）で次の12本を変えました（2026-10-21 ステージング適用、2026-11-05 本番適用）。詳細は下の「事前準備」の節。`v_nyushuko_den2_lst` は数量変更の列（2026-10-28）と事前数0の変更（2026-11-04）も含む最終形を1回で当てています。

- 本番は「テーブル `t_juchu_kizai_jizen` → `plan_chg_flg` の列とトリガー → マスタ2件 → このビュー12本 → 送信RPC `nyushuko_send_20261021_1`」の順。ビュー12本は下の適用順で**1つのトランザクション**（`lock_timeout 5s`・`statement_timeout 60s`、DDL だけで約0.2秒）で当てた。適用直前の本番バックアップは `~/db-backup/prod_20261105_1830/`（スキーマ、public 全体の `.dump`、全70ビュー・全18関数の定義 `prod_all_viewdefs_BEFORE.sql` / `prod_all_funcdefs_BEFORE.sql`、各段の適用ログ `apply_step*.txt`、適用後の確認 `verify_after_*.txt`）
- 適用前（2026-11-04、本番・読み取りのみ）に、12本とも本番の定義が `.rollback.sql` と一致すること、新しい定義を一時ビューにして12本＋依存の `v_zaiko_qty`・`v_zaiko_qty_kasi` の全14本が行数一致・`EXCEPT ALL` 双方向で差分0であることを確認
- ⚠️ そのとき、`v_juchu_kizai_dat_qty` のファイルに `WITH (security_invoker = on)` が無いことが分かった（ステージングに付いていなかったため）。`CREATE OR REPLACE VIEW` は WITH を省くとオプションを空にするので、そのまま当てると本番の `security_invoker` が外れるところだった。ファイルに明示し、ステージングも `ALTER VIEW ... SET (security_invoker = on)` で揃えてから当てた。**ステージングの定義からファイルを起こすときは、本番の `reloptions` も確認すること**
- 適用後：12本とも定義がファイルと一致、`security_invoker` は12本とも on、ACL は適用前と同じ、列数は `v_nyushuko_total_time_sts` 11・`v_nyushuko_den` 27・`v_nyushuko_den_head` 19・`v_nyushuko_den2_lst` 33
- `applied/` にあった前の版（`v_get_juchu_kizai_head`・`v_juchu_kizai_dat_qty`・`v_nyushuko_den`・`v_nyushuko_den2`・`v_nyushuko_den2_head`・`v_nyushuko_den2_lst`・`v_nyushuko_den_head`・`v_nyushuko_den_lst`・`v_nyushuko_total_time_sts` の9本）は削除して今回の版で置き換えた（`v_nyushuko_den2_lst` の第1弾・第2弾と同じ扱い）。`.rollback.sql` は 2026-11-05 の適用前の本番の定義に戻すもの

| ビュー                       | 変更内容                                                                                                                              | ステージング | 本番       |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ---------- |
| `v_nyushuko_total_time_sts`  | 末尾に `jizen_juchu_kizai_head_id` を追加（10→11列）。80/90 の作業状態を 10/20 に読み替えて 11/12/21/22 にする。0件の行の除外に 80/90 | 2026-10-21   | 2026-11-05 |
| `v_nyushuko_den`             | 入出庫種別に 80/90→3、末尾に `jizen_juchu_kizai_head_id`（26→27列）。事前の行の出発は本番（同じヘッダー・場所）の出発済みを返す       | 2026-10-21   | 2026-11-05 |
| `v_nyushuko_den_head`        | 入出庫種別に 80/90→3、末尾に `jizen_juchu_kizai_head_id`（18→19列）。予定数・出発は `v_nyushuko_den` と同じ                           | 2026-10-21   | 2026-11-05 |
| `v_nyushuko_den_lst`         | 入出庫種別に 80/90→3（列構成は不変）                                                                                                  | 2026-10-21   | 2026-11-05 |
| `v_get_juchu_kizai_head`     | 入出庫種別に 80/90→3。事前は GROUP BY に機材ヘッダーを足して1ヘッダー1行（列構成は不変）                                              | 2026-10-21   | 2026-11-05 |
| `v_get_juchu_kizai_section`  | 入出庫種別に 80/90→3（列構成は不変）。**定義を初めてリポジトリに入れた**                                                              | 2026-10-21   | 2026-11-05 |
| `v_nyushuko_den2`            | 種別3のとき `v_get_juchu_kizai_head` を機材ヘッダーで照合して結合（列構成は不変）                                                     | 2026-10-21   | 2026-11-05 |
| `v_nyushuko_den2_head`       | 同上（列構成は不変）                                                                                                                  | 2026-10-21   | 2026-11-05 |
| `v_nyushuko_den2_lst`        | 同上。0件の行の除外に 80/90 を追加。80/90 の受注削除の判定は「事前準備の行が無い、または明細の出庫場所が違う」（列構成は不変）        | 2026-10-21   | 2026-11-05 |
| `v_juchu_kizai_dat_qty`      | 準備日〜出庫日の前日に準備数を引き当てる（列構成・型は不変）                                                                          | 2026-10-21   | 2026-11-05 |
| `v_juchu_kizai_dat_qty_kasi` | 同上（貸出状況の受注別）。**定義を初めてリポジトリに入れた**                                                                          | 2026-10-21   | 2026-11-05 |
| `v_honbanbi_kasi_jokyo`      | 事前準備の期間を種別4（色マスタ `clolor_id = 4`）で返す（貸出状況のセルの色）。**定義を初めてリポジトリに入れた**                     | 2026-10-21   | 2026-11-05 |

#### 事前準備（2026-10-21）

メイン受注機材明細の「準備日時・準備数」（`t_juchu_kizai_jizen`。[`../db-tables/README.md`](../db-tables/README.md) の 20261021）から作る、作業区分 80・90 の出庫伝票を出庫一覧・明細に出し、在庫を引き当てるための変更です。

- **出庫一覧に混ぜる。** 入出庫種別 3（事前）として、機材ヘッダーごとに1行。日付は準備日時。Web・HT・ゲートの一覧は種別 1 と 3 で取得する。事前の行の `juchu_kizai_head_idv` はそのヘッダーidの1つだけになる
- **ヘッダー単位に分ける仕組み**：`v_nyushuko_total_time_sts`・`v_nyushuko_den`・`v_nyushuko_den_head` の末尾に `jizen_juchu_kizai_head_id`（80/90 はヘッダーid、それ以外は 0）を足して GROUP BY に入れる。`v_get_juchu_kizai_head` は列を足さずに GROUP BY だけ分け、`v_nyushuko_den2`・`_head`・`_lst` は種別3のときだけ `juchu_kizai_head_idv` と機材ヘッダーidを照合して結合する。種別1・2は0なので行は変わらない
- **作業状態**：事前の行のピッキング列に 80、最終確認列に 90 の状態を、10/20 に読み替えた 11/12/21/22 で入れる（`m_sagyo_sts` に 81〜92 は足さない）。一覧の状態の絞り込みはそのまま使える
- **出発**：事前には出発が無い。事前の行の `shuko_fix_flg`・`shuko_fix_sts` には、本番（同じ機材ヘッダー・場所、本番の出庫日時は `t_juchu_kizai_nyushuko`）の出発済みを返す。HT・ゲートの送信不可・グレー表示がそのまま効く
- **在庫**：準備日〜出庫日の前日（JST の日付）に準備数を引き当てる。その受注機材ヘッダーに使用日（`t_juchu_kizai_honbanbi`）がある日は除く（その日は合計数で引き当て済みで、準備数 ≤ 合計数のため）。出庫日時が未設定なら引き当てない
- `v_nyushuko_den2_lst_oyako` は `v_get_juchu_kizai_head` を機材ヘッダーで照合せずに結合するので、事前の行が二重になり得るが、使っている所（Web・関数 `nyuko_list_cut_keep_*`）は入庫（30）だけを見るので変えていない
- `v_get_juchu_kizai_section` は事前の行をヘッダーで分けていない。同じ準備日時・場所に事前のヘッダーが2つあると、セクション名は2つ分をまとめたものになる（表示だけの差で行は増えない）

検証（2026-10-21、ステージング。新定義を**一時ビュー**に作り読み取りのみで比較）：

- 事前のデータが無い状態で、12本と依存の `v_zaiko_qty`・`v_zaiko_qty_kasi` の全14本が、既存列・行数とも `EXCEPT ALL` 双方向で差分0。列の型・順も不変
- テストの受注（91432）に事前準備を3明細入れて、同じ準備日時の2ヘッダーが別々の行になる・状態が 11/12 で出る・本番の行の値は変わらない・本番を出発済みにすると事前の行だけ出発済みになる・在庫が準備日〜出庫日の前日だけ準備数ぶん減る・色が種別4になることを確認
- 実行時間（同じ接続で新旧を交互に3回）：出庫一覧（1週間）約 0.66秒 → 0.70秒、出庫一覧（今日）約 1.15秒 → 1.25秒、出庫明細・ヘッダー・在庫表・貸出状況は変化なし
- ⚠️ 最初は事前の行の出発を、本番の出発の結合を `COALESCE(本番の出庫日時, 伝票の日時)` の1本にまとめる形で書いたが、マージ結合が使えず `t_nyushuko_fix` を総当たりして一覧が 1.3 倍遅くなった。事前用に `t_nyushuko_fix` を主キーで引く結合を別に足している
- **2026-10-21 変更（同日ステージング適用）**：準備日を消したとき、事前の伝票を未使用の明細idに付け替えるのをやめ、同じ明細idのまま予定0で残す形にした（本番の出庫場所の変更が del-meisai `c4251738` で同じ形になったのに合わせた）。そのため `v_nyushuko_den2_lst` の受注削除の判定は、80/90 だけ「事前準備の行（`t_juchu_kizai_jizen`）が無い」にした（準備日を消しても受注明細は同じ場所に残るので、受注機材明細では判定できない）。明細idが本番と同じまま残るので、事前でのタグ削除・補正を本番の同じ明細に反映できる。予行（一時ビューで読み取りのみ）で、既存列・行数（123,289）とも差分0、事前準備の行を消すと 80/90 だけが受注削除になることを確認
- **2026-10-23 変更**：80/90 の受注削除の判定に、明細の今の出庫場所（`t_juchu_kizai_meisai.shozoku_id`）と伝票の場所の照合を足した（10/20 と同じ）。準備日を消して K に残した伝票が、出庫場所を Y に変えて準備日を付け直すと通常の行に戻り、タグを消しても残り続ける問題の修正。Web の `deleteEmptyNyushukoDen` も同じ判定。予行（ROLLBACK）で、列数（32）・`reloptions`・権限は不変、今の 80/90 の16行と各作業区分の受注削除の件数は変化なし
- 実際のファイル（テーブル・マスタ・ビュー12本）を1トランザクションで流し、続けてロールバックファイルを流して元の定義・`reloptions`・権限に戻ることを確認し、最後に ROLLBACK（DDL だけで約0.7秒。重い集計は流していない）

適用順（ビュー同士）：`v_nyushuko_total_time_sts` → `v_nyushuko_den` → `v_nyushuko_den_head` → `v_nyushuko_den_lst` → `v_get_juchu_kizai_head` → `v_get_juchu_kizai_section` → `v_nyushuko_den2` → `v_nyushuko_den2_head` → `v_nyushuko_den2_lst` → `v_juchu_kizai_dat_qty` → `v_juchu_kizai_dat_qty_kasi` → `v_honbanbi_kasi_jokyo`。在庫の3本は `t_juchu_kizai_jizen` を参照するので**テーブルより後**。

ロールバック：列を足した3本（`v_nyushuko_total_time_sts`・`v_nyushuko_den`・`v_nyushuko_den_head`）は `CREATE OR REPLACE` で戻せないので、依存ビューごと `DROP` → `CREATE` → GRANT 付け直しにしてある。作り直すと既定の権限で anon に全権限が付くので、`v_nyushuko_total_time_sts`（anon は `arwd`）は REVOKE してから付け直す。ほかは `CREATE OR REPLACE`。逆順（`v_honbanbi_kasi_jokyo` → … → `v_nyushuko_total_time_sts`）に流す。`v_get_juchu_kizai_head`・`v_nyushuko_den2_lst` の `.rollback.sql`（2026-11-05 から `applied/`）は 2026-11-05 の適用前の本番の定義（del-meisai 分。2026-10-26 本番適用）に戻すもので、ステージングもこれで del-meisai の状態に戻る（`v_nyushuko_den2_lst` は 2026-10-28 の数量変更の列で `DROP` → `CREATE` → GRANT になった。下の節）。

★ del-meisai 分は 2026-10-26 に本番へ適用済み。事前準備を本番に当てたとき（2026-11-05）は、この2本も「del-meisai ＋ 事前準備」の最終形の `.sql` を流した（del-meisai 分は本番に入っていたので、差は事前準備の分だけ）。

#### v_nyushuko_den2_lst（数量変更の列。2026-10-28 追加）

読取実績のある機材の数量を受注側で変えたことを、出庫明細・HT・ゲートで強調するための列 `plan_chg_flg` を末尾に足しました（32→33列）。事前準備（`change-planqty` ブランチは jizen から切っている）に累積しているので、`.sql` が「del-meisai ＋ 事前準備 ＋ 数量変更」の最終形です（2026-11-05 に本番適用し `applied/` へ移した）。

- 値は `t_nyushuko_den.plan_chg_flg`（トリガーが立てる・消す。[`../db-tables/applied/20261028-t-nyushuko-den-plan-chg-flg.sql`](../db-tables/applied/20261028-t-nyushuko-den-plan-chg-flg.sql)）を、伝票の主キーで1行引いて出す。`v_nyushuko_den_lst` には依存ビューが3本あるので、列を通さずにこのビューで引いている
- 予定数（合計）が0の行は0にする（受注削除の表示を優先する）
- **テーブルの列とトリガーを先に当てる**（このビューが列を参照する）。出す順番はテーブル → ビュー → Web → HT・ゲート
- 2026-10-28 ステージング適用（テーブル → ビューの順。別トランザクション、`lock_timeout 5s`）。適用前に、今の定義が git の staging-only 版と同じこと（一時ビューで `pg_get_viewdef` を比較）、行の型を使う関数が0件であることを確認。リハーサル（ROLLBACK）で、伝票1行の予定・読取を変えてフラグが立つ・消える・予定0ではビューが0になることを確認。適用後は33列、`security_invoker`・権限は不変、立っているフラグは0件。出庫明細1画面分の取得は 14ms
- ロールバックで列が減るので、`applied/v_nyushuko_den2_lst.rollback.sql` は `DROP VIEW` → `CREATE VIEW` → GRANT の付け直しに変えた（それまでは `CREATE OR REPLACE`）。これは本番の定義（del-meisai 分）に戻すもので、事前準備の分も戻る。ステージングで数量変更の列だけを外すときは、git で 2026-10-28 より前の `.sql` を取り出し、同じく DROP → CREATE → GRANT で当てる

#### v_nyushuko_den2_lst（受注削除の判定列）

メイン受注機材明細で出庫の実績・補正がある機材を削除すると、出庫伝票を予定数0で残し、出庫明細に「受注削除」と表示します（現物を取り除いてもらうため）。
これまで Web だけが自前の SQL（`selectNyushukoDetail`）で判定していましたが、HT・ゲートでも同じ表示をするため、判定をビューの列にしました。Web はこの列を読む形に置き換え済みです。

- 判定：予定数（合計）が0、かつ受注明細が無い。機材は `t_juchu_kizai_meisai`、コンテナは `t_juchu_ctn_meisai` の `shozoku_id = nyushuko_basho_id` の行で探す
- 2026-10-06 にステージングで新定義の SELECT を読み取り専用で実行して比較：行数 123,180 で不変、既存31列は `EXCEPT ALL` 双方向で差分0、新しい列は Web の旧判定と全行一致（1 は14行）。出庫明細1画面分（432行）の取得時間も旧 30ms／新 30ms で変わらない
- 依存するビューは無い。適用は列を末尾に足すだけなので `CREATE OR REPLACE VIEW` で済む。ロールバックは列を減らすため `CREATE OR REPLACE` では戻せず、`.rollback.sql` は `DROP VIEW` → `CREATE VIEW` → GRANT の付け直しになっている（GRANT はステージングの権限に合わせてあるので、本番で戻すときは本番の権限を確認する）
- **出す順番はビュー → Web → HT・ゲート**。Web（del-meisai ブランチ以降）はこの列を読むので、ビューを当てる前にデプロイすると出庫明細が開けなくなる
- 2026-10-15 追加（ステージング適用）：機材の判定で、出庫（10/20）のときは受注明細の出庫場所（`shozoku_id`）が伝票の場所（`nyushuko_basho_id`）と同じものだけを「明細あり」とする。出庫場所を変えた機材も受注削除として残すようになり、HT・ゲートの読取画面を開いたまま場所が変わって送信された行（元の明細idのまま元の場所にできる）も受注削除として出すため。送信RPC の変更点7と同じ照合。列構成は不変。適用前後で列・権限・行数（123,250行）が同じで、フラグが変わったのは場所の合わない古い受注 90953 の予定0・実績0の行（ピッキング・最終確認の2行）だけであることを確認

#### v_get_juchu_kizai_head（合体ヘッダーのまとめ方）

伝票から、受注・作業日時・作業場所・入出庫種別ごとに合体している受注機材ヘッダー（`juchu_kizai_head_idv` など）を1行にまとめるビューです。GROUP BY が作業区分単位だったため、ピッキングと最終確認で伝票のあるヘッダーの組み合わせが違うと出庫で2行になり、入出庫種別で結合している `v_nyushuko_den2`・`v_nyushuko_den2_head`・`v_nyushuko_den2_lst`・`v_nyushuko_den2_lst_oyako` で、出庫一覧に同じ出庫が2行出たり明細が二重になったりしていました。受注削除（ピッキングだけに実績がある機材を削除するとピッキングの行だけ残る）や、コンテナしか無いヘッダー（コンテナの伝票は最終確認にしか無い）で起きます。

- 変更：GROUP BY の `sagyo_kbn_id` を入出庫種別の CASE 式に置き換えた。列・型・順序は不変なので `CREATE OR REPLACE` で当てられ、依存ビューの作り直しは不要。`security_invoker = on` を `WITH` で必ず付ける（省くと外れる）
- 2026-10-19 にステージングで確認：変わったのは分かれていた受注 91601 の1件だけ（`v_get_juchu_kizai_head` 3,552 → 3,551 行、`v_nyushuko_den2_lst` は二重になっていた10行が減った）。適用後に分かれている出庫は0件
- Web 側：最終確認の画面には、最終確認の行が無いヘッダー（ピッキングに受注削除だけ残ったヘッダー）も合体しているヘッダーとして入り、出発で一緒に出発済みになる。そのため出発時に、同じ出庫のピッキングに受注削除の行（実績あり）が残っていれば止めるようにした（`updShukoDetail`、理由 `pickingDeleted`）
- ⚠️ 予行で、作り直したトランザクションの中で依存ビューの全件 count を流したところ、接続が切れても DB 側で集計が続き、排他ロックを持ったまま `v_nyushuko_den2` などが数十分開けなくなった。当てるときは `lock_timeout` と短い `statement_timeout` を付け、重い確認は別の接続で読み取りだけで行うこと

#### v_juchu_ctn_meisai（コンテナ管理を出庫側へ）

受注コンテナ明細は、これまでメイン明細から KICS・YARD の2行を必ず作っていましたが、出庫明細の保存時・HT/ゲートの送信時に
その作業場所の1行だけを作るように変わります（RPC は [`../db-functions/applied/20261009-nyushuko-send-ctn.sql`](../db-functions/applied/20261009-nyushuko-send-ctn.sql)）。結合は変えず、出力列の式だけを変えています。

- 2026-10-09 にステージングへ適用：行数 2,452 → 2,374（キーの数 2,374 は不変）。コンテナごとの数量（K・Y の予定数・キープ数）は適用前後で差分0、列・権限・`security_invoker` も不変
- 2026-10-05 にステージングでトランザクション内で差し替えて比較（ROLLBACK 済み）：2,452行 → 2,374行。K と Y で `mem`・`dsp_ord_num` が違うために2行に分かれていた78件が1行になり、それ以外は NULL→0 を除いて差分0
- `mem` の型は元の `character varying(200)` に合わせている（`CREATE OR REPLACE VIEW` は列の型を変えられないため）。K と Y を改行でつないで200文字を超えると、明示キャストにより末尾が切り捨てられる（エラーにはならない）

### 2026-10-07 の本番適用（移動の明細単位化・入出庫の3段階表示）

上の5件を単一トランザクションで適用しました。適用直前の本番バックアップは `~/db-backup/prod_20261007_1831/`
（全69ビューの定義 `prod_all_viewdefs_20261007_1831.sql`、全16関数の定義 `prod_all_funcdefs_20261007_1831.sql`、
DB全体の `prod_alldb_20261007_1831.dump` を含む）。

適用順は親→子で `v_nyushuko_den` → `v_nyushuko_den2` → `v_ido_den3_lst` → `v_ido_den3_result` → `v_ido_den2_meisai_lst`。
`v_ido_*` の3本は「移動を受注機材ヘッダー単位にする」改修の一部で、
**テーブル変更 [`scripts/db-tables/applied/20260924-ido-juchu-meisai.sql`](../db-tables/applied/20260924-ido-juchu-meisai.sql) と RPC修理 `20260924-ido-send-rpc-fix.sql` が先に適用されていないと動きません**（同日、ビューより先に適用済み）。

検証結果:

- 防波堤ビューの行数が適用前後で不変（`v_ido_den_lst` 5,064 / `v_ido_den2_lst` 5,038 / `v_ido_den2_union_lst` 13,612 / `v_ido_total_time_sts_union` 1,154 / `v_ido_den2` 468）
- 在庫（`v_juchu_kizai_dat_qty` の `sum(plan_qty)` = 15,389,766）は適用前後で完全に不変
- 5ビューの列名・列順（計168列）と正規化した定義が本番とステージングで完全一致
- `v_ido_den3_lst` は DROP → CREATE だが、依存する子ビューは0件で、権限も適用前と同一（`anon` に `SELECT,INSERT,UPDATE,DELETE`）

#### v_nyushuko_den / v_nyushuko_den2（到着・出発の3段階）

入出庫一覧の1行（入出庫日時・場所・受注・区分）には、同じ日時・場所の受注機材ヘッダーが複数合体していることがあります。
既存の `nyuko_fix_flg` / `shuko_fix_flg` は「どれか1つでも確定済みなら1」なので、後から同じ日時のヘッダーを足すと「済」に見えてしまいます。
そこで、確定済みのヘッダー数と対象のヘッダー数から 0=なし / 1=一部 / 2=全部 を出す列を末尾に足しました。

**既存の2列は2026-10-01に「全部確定済みのときだけ1」に変えました**（列名・型・順番は同じ）。Web は一部確定済みでも到着・出発できるようにしたので、
HT・ゲートも一部確定済みなら送信できるようにそろえるためです。この2列を使っているのは次のとおりです（移動の `v_ido_den2` は別のビューで影響なし）。

- HT 入出庫検索（`v_nyushuko_den2`）：送信ボタンの無効化、済の色、「到着済」「出発済」の絞り込み
- ゲート入出庫検索（`v_nyushuko_den2`）：済の色、「出発済」の絞り込み。読取画面は開いた時点のこの値で送信不可にする（ゲート側の改修）
- Web `selectShukoStateConfirm`（受注明細の出庫作業中チェック）は「一部でも出発済み」を見たいので `shuko_fix_sts > 0` に変えた
- 依存するビューは `v_nyushuko_den2` だけ、関数からの参照なし（ステージング・本番とも確認）

- 開発環境で既存列の `EXCEPT ALL` 双方向の差分0・行数不変（3,537行）、一覧相当のクエリ時間も変わらないこと（約0.8秒）を確認済み（2026-09-30）
- 適用順は `v_nyushuko_den.sql` → `v_nyushuko_den2.sql`。ロールバックは列削除を伴うため `DROP` → `CREATE`（`v_nyushuko_den.rollback.sql` は `v_nyushuko_den2` も作り直す。GRANT の再付与も含む）
- 同じ改修のテーブル変更：[`scripts/db-tables/applied/20260930-t-nyushuko-den-nyuko-fix-qty.sql`](../db-tables/applied/20260930-t-nyushuko-den-nyuko-fix-qty.sql)（入庫明細の差分到着用。ビューとは独立）

#### v_ido_den3_lst（明細単位への作り替え）

旧定義は `v_ido_den2_union_lst` を集約する形でしたが、この中間ビュー群は DISTINCT と GROUP BY で機材単位に潰す作りなので明細単位の行を取り出せません。また `v_ido_den_lst` 以降は HT・ゲートが読む系統で粒度を変えられない（未保存の受注予定を読取アプリに流さないための防波堤）ため、**Web専用のこのビューだけ `t_ido_den` と `t_ido_den_juchu` から直接組み立てる**形に変えています。

検証（ステージング）: 機材単位に畳んで旧定義と比較し、**`plan_juchu_qty` 以外の全列で差分0・機材数不変**。行数 10,598 → 11,214。`plan_juchu_qty` だけ11機材で差が出るのは、入庫側の除外条件（`sagyo_kbn_id = 50 AND plan_qty = 0`）が機材単位から明細単位に変わり「移動数0の明細」が行ごと消えるためで、意図どおりです（該当30明細行。入庫画面はこの列を表示していない）。

★ その除外条件は **NULL セーフに書くこと**。FULL JOIN で「受注のみ（未保存）」の行を作ると `t_ido_den` 側が NULL になり、素朴に書くと `NOT (true AND NULL)` → NULL で入庫側の行が黙って消えます。

#### v_ido_den2_meisai_lst を新規追加した理由

`v_ido_den2_lst` の粒度を直接変えると HT とゲートを同時に切り替える必要が出てリリース調整が難しくなります。新ビューを足せば各アプリが自分のタイミングで乗り換えられます。

```
v_ido_den2_lst        → 機材単位のまま（現行アプリが動き続ける）
v_ido_den2_meisai_lst → 明細単位（新規。移行先）
```

新ビューも **`t_ido_den` 由来**にしてあります（要件: 移動画面で一度も保存していない受注予定を読取アプリに出さない）。ステージングで両ビューとも未保存行の漏れ0を確認済み。在庫数・最低数の列は入れていません（HT の `lib/models/ido_kizai_model.dart` とゲートの `Models/IdoDen2Lst.cs` が読む列を全列挙して確認。どちらも読んでいない）。

---

2026-09-03 に8件をすべて本番へ適用し `applied/` へ移動しました。

`v_rfid_sts` は同じビューへの2回目の変更でした。2026-09-03 の本番適用時に、予定どおり第1弾の2ファイルを削除して第2弾を `applied/` へ移動しています（**1ビュー1ファイル＝本番の現在の定義**の原則）。`applied/v_rfid_sts.rollback.sql` は第1弾の窓関数版に戻すもので、第1弾より前（相関サブクエリ版）へ戻す必要が生じた場合は git履歴から取得してください。

`v_ido_den3_lst` は移動明細画面で「どの公演のどの明細が何個の移動を予定しているか」を出すための変更です。1行（作業区分・作業指示・日付・場所・機材IDの5キー）に複数の受注明細が紐づくため、行を増やさずに済むよう jsonb 配列で返しています。開発環境・本番の両方で既存31列の `EXCEPT ALL` 双方向の差分0・行数不変を確認済み（開発環境10,593行／本番11,299行、本番は読み取りのみ）。**ロールバックは列削除を伴うため `CREATE OR REPLACE` では戻せず `DROP` → `CREATE` になります**（`.rollback.sql` にその形で書いてあります。GRANTの再付与も含む）。`v_ido_den3_lst` に依存する他のビューは無く、アプリからの参照のみです。

`v_honbanbi_calc` は本番日（種別10/20/30/40）の入力を受注ヘッダー単位へ移した変更に対応するものです。`t_juchu_kizai_honbanbi` に `juchu_kizai_head_id = 0` の「テンプレート」行を持たせたところ、このビューだけが `t_juchu_kizai_head` と結合せず honbanbi テーブルを直接 `GROUP BY` しているため、テンプレートが `juchu_kizai_head_id = 0` の行として現れていました（開発環境で501行）。参照している5本（`v_juchu_kizai_head_lst`・見積4本）はいずれも実在の受注機材ヘッダーと結合しており実害は出ていませんでしたが、このビューを直接 SELECT すると誤った行を拾うため塞いでいます。開発環境で適用前後の全行md5を比較し、**依存5ビューは行数・内容とも完全一致**、`v_honbanbi_calc` 自身は 1,096→595行（減った501行がテンプレートを持つ受注数と一致）を確認済みです。`.rollback.sql` は開発環境から採取した定義でしたが、2026-09-03 の本番適用前に**本番の `pg_get_viewdef` と一致すること、および新定義が本番データで既存662行と差分0であること**を確認済みです。本番では `v_honbanbi_calc` を先に適用してからテンプレート行をINSERTしたため、適用後も662行のまま（テンプレートが正しく除外されている）です。

★ `juchu_kizai_head_id` は単独ではユニークではありません。`t_juchu_kizai_head` の主キーは `(juchu_head_id, juchu_kizai_head_id)` の複合キーで、後者は受注内の連番でしかありません（本番実データで2,332行 / distinct 28）。このビューに限らず、明細名を引くJOINは必ず2キー両方で書いてください。

**適用順序**: 親→子の順に適用してください。逆順だと子が存在しない列を参照してエラーになります。

| 適用順序                                               | ロールバック順序（逆）                         |
| ------------------------------------------------------ | ---------------------------------------------- |
| `v_nyushuko_den_lst.sql` → `v_nyushuko_den2_lst.sql`   | `v_nyushuko_den2_lst` → `v_nyushuko_den_lst`   |
| `v_nyushuko_den_head.sql` → `v_nyushuko_den2_head.sql` | `v_nyushuko_den2_head` → `v_nyushuko_den_head` |
| `v_nyushuko_den.sql` → `v_nyushuko_den2.sql`           | `v_nyushuko_den2` → `v_nyushuko_den`           |

**フォルダをまたぐ順序制約は [`../README.md`](../README.md) に集約しています。** ビューが関わるものだけ挙げると、テーブルへの列追加（`db-tables/20260924-ido-juchu-meisai`・`20260930-t-nyushuko-den-nyuko-fix-qty`）は対応するビューより先、`v_honbanbi_calc` は `db-data` のテンプレートINSERTより先です。

`v_nyushuko_den_lst` の変更①は**列追加ではなく既存列 `mem2` の値が変わる変更**です。コンテナ明細は同一キーに `shozoku_id` 別で複数行あり、JOIN条件を誤ると `sum(plan_qty)` 等がfanoutして二重集計になります。本番適用前に行数と `mem2` の差分検証を必ず行ってください（ファイル冒頭のコメントに詳細あり）。

変更②（`add_user`/`upd_user`）は開発環境で検証済みです。両ビューの `GROUP BY` キーが `t_nyushuko_den` の主キー7列を含んでいて1グループ=1行のため、2列を `GROUP BY` に足しても行は分裂しません（`v_nyushuko_den_lst` 124,923行・`v_nyushuko_den2_lst` 123,033行のまま、既存列の差分0）。

`*_head` 系の `nyuryoku_user` も同様に検証済みです。`t_juchu_head` の主キーは `juchu_head_id` 単独で、`v_nyushuko_den_head` の `GROUP BY` にも `v_nyushuko_den2_head` の `DISTINCT` 対象列にも `juchu_head_id` が入っているため、関数従属で行は増えません（3,611行 / 3,649行のまま、既存列の差分0）。`t_juchu_head` は元々 `v_nyushuko_den_head` に `del_flg = 0` の INNER JOIN で入っているので、JOINの追加は不要でした。

`v_rfid_sts`（集約1パス版）は開発環境・本番の両方で `EXCEPT ALL` 双方向の差分0を確認済みです（開発環境103,116行／本番103,509行、本番は読み取りのみで未変更）。マテビュー `v_rfid` の実体でも全11列で差分0（102,868行）。同一 `rfid_tag_id`・同一 `upd_dat` で値が割れる「タイ」が両環境とも0件のため、`first_value` と `array_agg` のタイ時の非決定性による差異は起こりません。`REFRESH MATERIALIZED VIEW public.v_rfid` は約4.9〜6.1秒 → 約1.34〜1.37秒。**この高速化は5つのソーステーブルの `idx_*` カバリングインデックスに依存する**（Index Only Scan + Merge Append により無ソートになる）ため、それらを削除・変更すると劣化します。詳細はファイル冒頭のコメントを参照。

### 集約ビューに列を足すときの判断

`GROUP BY` や `SELECT DISTINCT` を持つビューに列を足すと**行数が変わり得ます**。追加する列が既存のグループ化キーに**関数従属している**（＝キーが決まれば値が1つに決まる）なら `GROUP BY` / `DISTINCT` に足しても行は分裂しないので、`max()` で包む必要はありません。判定は「追加元テーブルの主キーが既存のキーに含まれているか」を見るのが早いです。含まれていない場合は `max()` で包むか、そもそも行数が増える前提で影響を確認してください。

### ファイルとして管理していない差分

| 対象                      | 内容                                                                                                               |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `v_juchu_kizai_qty`       | `reloptions` の食い違い（本番=なし / ステージング=`security_invoker=on`）。定義は同一                              |
| `v_zaiko_qty`             | `reloptions` の食い違い（本番・ファイル=`security_invoker=on` / ステージング=なし）。定義は同一（2026-11-09 確認） |
| `v_seikyu_juchu_lst_test` | ステージングにのみ存在するテスト用ビュー                                                                           |

2026-11-09 に `applied/` の22本すべてについて、ファイルの定義を一時ビューにして `pg_get_viewdef` を本番・ステージングの実物と比べ、両環境とも一致することを確認した（`reloptions` の差は上の `v_zaiko_qty` だけ）。

## 適用手順

接続URL（`.prod_url` / `.stg_url`）とPostgreSQLクライアントの用意は [`../db-migration/README.md`](../db-migration/README.md) の「準備」を参照してください。**ポートは5432（Session pooler）**です。

```bash
cd scripts/db-migration
PG=./pgclient/pgsql/bin

# 1. 適用前に本番のビュー定義を採取（ロールバックの保険）
$PG/psql.exe "$(cat .prod_url)" -tAc \
  "select pg_get_viewdef('public.<view>'::regclass, true)"

# 2. 単一トランザクションで適用（複数ある場合は依存順に）
$PG/psql.exe "$(cat .prod_url)" -v ON_ERROR_STOP=1 \
  -c 'BEGIN;' -f ../db-views/staging-only/<view>.sql -c 'COMMIT;'
```

依存関係がある場合は順序を守ること。例：`v_zaiko_qty` は `v_juchu_kizai_dat_qty` の列を使うので、必ず後者を先に適用します。

### 適用前の等価性チェック

本番を変更せずに新旧の結果を突合できます。ビューを直接書き換えずに、新定義をCTEに入れて既存ビューと比較します。

```sql
WITH newdef AS ( /* 新定義の SELECT 本体 */ ),
     n AS (SELECT <既存列のみ> FROM newdef),
     o AS (SELECT <既存列のみ> FROM public.<view>)
SELECT (SELECT count(*) FROM n) AS new_rows,
       (SELECT count(*) FROM o) AS old_rows,
       (SELECT count(*) FROM (TABLE n EXCEPT ALL TABLE o) a) AS only_in_new,
       (SELECT count(*) FROM (TABLE o EXCEPT ALL TABLE n) b) AS only_in_old;
```

参照先のビューも同時に変更する場合は、**CTE名を参照先ビューと同名にすると影として差し込めます**（CTE名はテーブル/ビュー名より優先される）。ただし定義側が `public.` 付きで修飾していると影になりません。

## ロールバック手順

```bash
cd scripts/db-migration
./pgclient/pgsql/bin/psql.exe "$(cat .prod_url)" -v ON_ERROR_STOP=1 \
  -f ../db-views/applied/<view>.rollback.sql
```

`v_rfid_sts` を戻した場合は `REFRESH MATERIALIZED VIEW public.v_rfid;` も実行してください。

## 本番とステージングの差分を確認する

一覧表が古くなっていないかは、実DBを突合すれば分かります。

```bash
cd scripts/db-migration
PG=./pgclient/pgsql/bin
cat > /tmp/vl.sql <<'EOF'
SELECT c.relname::text||'|'||COALESCE(array_to_string(c.reloptions,','),'-')||'|'||md5(pg_get_viewdef(c.oid, true))
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relkind IN ('v','m') ORDER BY c.relname;
EOF
$PG/psql.exe "$(cat .prod_url)" -tA -f /tmp/vl.sql | tr -d '\r' > /tmp/vp.txt
$PG/psql.exe "$(cat .stg_url)"  -tA -f /tmp/vl.sql | tr -d '\r' > /tmp/vs.txt
join -t'|' <(sort -t'|' -k1,1 /tmp/vp.txt) <(sort -t'|' -k1,1 /tmp/vs.txt) \
  | awk -F'|' '$3!=$5 {print "定義差: "$1} $2!=$4 {print "reloptions差: "$1}'
```

### 比較時の落とし穴

- **本番はPG17・ステージングはPG15**で `pg_get_viewdef` の出力が違う。PG17は曖昧でなければテーブル修飾を省くため、md5や単純diffだと**実質同一のビューまで「差分あり」に見える**。上のコマンドで挙がったものは、`sed -E 's/\b[a-z_][a-z_0-9]*\.([a-z_])/\1/g'` 相当で修飾子を落としてから比較し直すこと
- Windowsの `psql.exe` はリダイレクト出力にCRLFを付ける。`tr -d '\r'` を通さないと、`git show` の内容との比較や `awk -F'|'` の末尾フィールド比較が**必ず不一致になる**
- `CREATE OR REPLACE VIEW` で `WITH` を省略すると reloptions の扱いが分かりにくいので、**常に明示する**。本番は `security_invoker = on` が基本（ステージング側が未設定でも本番の設定に合わせる）
- 列の追加は**末尾のみ**可能。既存列の並びや型が変わる場合は `CREATE OR REPLACE` が失敗するので `DROP` → `CREATE` が必要になり、依存ビューも作り直しになる
