<!-- YZRS:REPOSITORY-STATE:START -->
## Repository State

| | |
| --- | --- |
| What this repository is | YZRSWORK's toolbox: practical web/PWA tools for electronics and custom PCs, with the YZRS DEALS commerce implementation. |
| Status | active |
| Authority | App and Commerce Worker source implementation; `site/catalog.json` and per-app `app.json` for generated site/PWA content; committed Worker configuration. |
| Live | https://apps.yzrswork.com/ |
| Verification / Evidence | [Verify Build](https://github.com/yzrswork/yzrswork_apps/actions/runs/37247019071) passed at `7f8a938a0216d9c19d477f5ca653b49959975960` (GitHub Actions, Ubuntu, Node.js 24): generated assets, repository checks and Commerce mock tests. This run does not verify deployed services, real Amazon responses or physical-device/PWA behavior. |

State source: [.github/yzrs-repository.yml](.github/yzrs-repository.yml).
<!-- YZRS:REPOSITORY-STATE:END -->

## YZRS DEALS production (2026-10-04 Owner GO)

通常Webの /deals/ のみAmazon commerceを表示します。既存PWAには表示しません。
推薦理由・順序はsite/catalog.json、価格はCreators API v3.3 JPから専用KVへ最大60分のみ保持します。
no-offer / stale / 障害時も推薦と通常CTAを残し、価格・Dealのみ停止します。
Worker: yzrs-commerce-api。公開GET /v1/offersはKVを読むだけ、固定Origin、query禁止。
Cronは毎時0分。SecretsはCloudflareのみ。AuthとsnapshotはPoCとは別namespaceです。
価格が出ているかは、週1回の GitHub Actions（`.github/workflows/deals-watch.yml`、毎週日曜 18:17 JST、手動実行も可）が `/v1/offers` を読んで確かめます。価格が出ている商品が下限（`MIN_FRESH`、2026-12-13 の基準12品中10品から2品減まで）を下回るか、読めなければ失敗にします（2026-12-14 Owner 判断）。
amazonSupportApprovedは旧gate名を維持していますが、今回はOwnerによる通常Web公開GOで解除した出版gateです。Amazon個別回答取得を意味しません。
以下のPhase 0 / support回答待ち記述は過去の記録です。公開後の障害時はWorkerのLIVE_API_ENABLED / COMMERCE_PUBLIC_ENABLEDをfalse、Cronを空、workers_devをfalseに戻し、catalog表示も停止します。

# yzrswork_apps

や印工務店(yzrswork)の道具箱。電子工作と自作PCのための実用ツールを、単一HTML製のPWAとしてGitHub Pagesで配布する公開リポジトリ。

## 公開URL

- 正式URL(Cloudflare Pages): https://apps.yzrswork.com/
- 旧URL(GitHub Pages、並行稼働中): https://yzrswork.github.io/yzrswork_apps/
- note: https://note.com/yzrswork

## 収録ツール

<!-- BUILD:README-TOOLS:START -->
| ツール | 説明 | パス |
|---|---|---|
| 装備ナビ | 電子工作の工具と部品ストックをステップ別にチェック | `kit/` |
| 工房の電卓 | LED抵抗、カラーコード、555タイマー、電池駆動時間 | `bench/` |
| はんだ付けナビ | はんだの種類と作業から適正なこて先温度。トラブル診断と道具選びつき | `handa/` |
| ピンアサインナビ | Raspberry Pi 3 Model B、Uno R3互換、classic ESP32/WROOM-32系のピン早見表 | `pinout/` |
| 配線ナビ(初級) | 初心者がつまずく部品の端子と極性を色分け表示。ジャック、DCジャック、タクトスイッチ、3PDT、可変抵抗、トグル、電解コンデンサ、LED、ダイオード、トランジスタ、三端子レギュレータ。テスターでの確かめ方つき | `haisen/` |
| メモリ選びナビ | ソケットからDDR規格、用途から容量を選ぶ | `mem/` |
| HDD選びナビ | WDの色とCMR/SMR判定 | `hdd/` |
| 自作PC構成プランナー | 構成サマリーと電源容量の目安 | `build/` |
| USB-C見分けナビ | USB-Cの電力・データ・映像仕様を、型番・性能表記・認証表示から確認 | `usbc/` |
| 直し方ナビ | トラブル診断(Yahoo!メール、Windows共有、自作PCビープ、Obsidian同期、BluetoothアンプのAUX無音) | `fixit/` |
| 接着剤選びナビ | くっつけたい素材2つから接着剤タイプと推奨製品を診断。見分け方つき | `glue/` |
| 塗れるくん | 住所からDIY塗装ができるタイミングを気温、湿度、露点、降水、風で判定。PWA | `nurerukun/` |
| ねじ下穴ナビ | タップ下穴、バカ穴、木ねじ下穴の径をねじサイズから早見 | `neji/` |
| プライバシーポリシー | GA4、広告、Amazonアソシエイトについて | `privacy/` |
| 運営者について | や印工務店、サイトの成り立ち、お問い合わせ | `about/` |
| YZRS DEALS | 承認済み推薦品の用途・推薦理由と、Amazonの取得時価格を掲載。 | `deals/` |
<!-- BUILD:README-TOOLS:END -->

## コンテンツ品質監査

品質状態は `site/catalog.json` の監査記録です。`OWNER_CONTENT_REQUIRED` は、実体験・出典・事実確認などをオーナー確認なしに補完してはいけない項目を示します。`noindex` は自動適用せず、候補がある場合もオーナー判断で決定します。

<!-- BUILD:README-QUALITY:START -->
| ツール | 状態 | フラグ | 指摘コード |
|---|---|---|---|
| 装備ナビ | READY | — | — |
| 工房の電卓 | IMPROVE | OWNER_CONTENT_REQUIRED | owner_source |
| はんだ付けナビ | READY | — | — |
| ピンアサインナビ | REVIEW_REQUIRED | — | target_hardware_unverified |
| 配線ナビ(初級) | READY | — | — |
| メモリ選びナビ | IMPROVE | — | spec_freshness |
| HDD選びナビ | IMPROVE | — | spec_freshness |
| 自作PC構成プランナー | REVIEW_REQUIRED | — | psu_basis, compatibility_scope |
| USB-C見分けナビ | READY | — | — |
| 直し方ナビ | IMPROVE | — | currentness_review |
| 接着剤選びナビ | IMPROVE | — | primary_source, safety_review |
| 塗れるくん | IMPROVE | — | threshold_source, external_dependency |
| ねじ下穴ナビ | READY | — | — |
<!-- BUILD:README-QUALITY:END -->

## 構成

- 各ツールは1フォルダ = 単一HTML + manifest + sw.js(PWA最小構成)。外部ライブラリなし
- リポジトリ直下の `index.html` がツール一覧のランディング
- `analytics.js` が全ツール共通のGA4計測(ID未設定時はno-op)
- `.nojekyll` でGitHub PagesのJekyll処理を無効化
- `shared/tokens.css` が全ツール共通のデザイントークン(paper系)。各ツールは `<link>` で読み込む(重複定義しない)
- `shared/sitebar.css` は yzrswork-site の `public/styles/yzrs-header.css` のコピー(共通ヘッダー)。`scripts/sitebar.mjs` が生成するヘッダーとあわせて、道具箱の公開ページすべてに入る。元ファイルを変えたら、ここも同じ内容にそろえる(`tests/sitebar` が、兄弟リポジトリがあるときに差分を検出する)
- `site/catalog.json` が公開ツール、カテゴリ、掲載順、サイトマップ、退役アプリ移転先の正。トップ、READMEの収録表、sitemapをここから生成する
- `scripts/build.mjs` がcatalogと各ツールの `app.json` から、トップ/README/sitemap、`sw.js`、`manifest.webmanifest`、`<head>`定型部分、退役スタブを生成する(`npm run build`)。生成物は必ずコミットする(Cloudflare Pages / GitHub Pagesともビルドレスでリポジトリ直下を配信するため)
- `npm run check` が生成ドリフト、catalog整合性、参照アセット、公開状態、全Service Workerの構文とキャッシュ削除範囲を検証する(CIでも実行)
- `_template/` が新規アプリのひな形。色、フォントは shared/tokens.css を使い、`<head>`は可能なら app.json + build.mjs に乗せる

## 開発

```bash
npm run build
npm run check
```

公開ツールを追加、並べ替え、説明変更するときは、まず `site/catalog.json` を変更してビルドする。生成マーカー内のトップ、README、sitemap、各PWA生成物は直接編集しない。

デジタル作品置き場へ移した旧アプリは、インストール済みPWAのキャッシュを安全に解除するため、最小の `index.html` と `sw.js` だけを旧パスに残している。作品本体の正は `yzrswork_ai-skill-recipe`。

## GitHub Pages

Settings -> Pages -> Source: **Deploy from a branch** -> Branch: **main** / **/(root)** -> Save。

## ライセンス

各ツールの詳細は各フォルダのindex.htmlを参照。

## AdSense 設定

AdSenseのクライアントID、パブリッシャーID、認証機関IDは `site/catalog.json` の
`site.adsense` を正とする。`npm run build` が公開アプリの確認コードと、リポジトリ
直下の `ads.txt` を生成する。

変更時は `npm run build` と `npm run check` を実行し、デプロイ後に
`https://apps.yzrswork.com/ads.txt` と各ページの `<head>` を確認する。
