# CSP Lab　請求書アプリで試す Before / After

起動直後に [全項目テスト](http://127.0.0.1:4173/) を実行します。「請求書で比較」では、**どの段階でも保存できるのに、実行できる JavaScript が変わる**様子を同じ画面で確認できます。請求先・金額は架空です。

## ローカルで起動する

[Node.js](https://nodejs.org/) 22 以上を用意し、リポジトリをクローンするか、GitHub の **Code → Download ZIP** から取得して展開します。実行時の依存パッケージはなく、`npm install` は不要です。

`package.json` があるディレクトリで、次のコマンドを実行します。

```sh
npm start
```

[http://127.0.0.1:4173/](http://127.0.0.1:4173/) を開きます。ターミナルで **Control + C** を押すと、2つのサーバーが終了します。

- Node.js だけで起動する場合は `node server.mjs` でも同じ動作です。
- macOS では Finder から `サンプルを起動.command` を開くと、サーバー起動後にブラウザが開きます。ダウンロードしたファイルを開けない場合は上のターミナル手順を使ってください。
- 既定のポートは請求書アプリが 4173、管理画面が 4174 です。使用中の場合は macOS / Linux で `PORT=5100 npm start` とすると、5100 と 5101 に変わります。変更後はターミナルに表示された URL を使います。

**ローカル実習専用です。** 両サーバーとも `127.0.0.1` で待ち受けます。CSP の HTTP レスポンスヘッダー、レスポンスごとの nonce、保存 API を Node.js で提供します。[GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) などの静的ホスティングだけでは実習できません。

## 最初の画面で30項目を確認する

[MDN の一覧](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy#directives)の28項目に、[CSP3 草案](https://www.w3.org/TR/CSP3/#directive-webrtc)の `webrtc` と [IANA](https://www.iana.org/assignments/content-security-policy-directives/content-security-policy-directives.xhtml) の `plugin-types` を加えました。ディレクティブを単位に数え、nonce や `'self'` のような値は含めません。

| 表示 | 項目数 | 確認内容 |
|---|---:|---|
| 違反テスト | 21 | 意図的に制限に触れる操作を試す。赤い「違反検出」は、違反を実際に観測できた印 |
| 動作・受信の確認 | 4 | sandbox のオリジン分離、URL の HTTPS 化、report-to と report-uri の受信 |
| 仕様の解説 | 5 | fenced-frame-src、prefetch-src、block-all-mixed-content、webrtc、plugin-types の用途と制約 |

[項目別の設定と操作](catalog.mjs) を [一覧と検証文書](lab.mjs) で使います。行を開くと設定例と観測結果を比較できます。実際の nonce や実習ごとの URL は Network で確認してください。マニフェストは一覧ページ、それ以外の24項目は別々の子文書で試します。

- `default-src` で画像を止めても報告は `img-src` です。同じ違反名でも、どの子文書で検出したかを区別します。フォントと音声は取得開始時の制限を確認する固定パスです。通信エラーだけで違反と判定しません。
- `manifest-src` が未確認なら Chromium の開発者ツールで Application → Manifest を開きます。Trusted Types はブラウザの対応状況に依存します。
- `frame-ancestors` は拒否された子の報告、`report-to` と `report-uri` は画像違反の報告を受信したか確認します。ローカルの HTTP では [報告先の要件](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Reporting-Endpoints) や送信タイミングで届かない場合があります。約1分間確認し、受信できなければ未確認とします。サーバーが持つのは実習 ID と受信種別、期限だけです。照会は2分間、最大64回分に制限しています。
- HTTPS 化の試験は予約ドメイン `.invalid` の画像に `img-src 'none'` を適用し、拒否された URL を確認します。外部サーバーへの接続成功を判定するものではありません。

## 請求書で比較する

1. [Before](http://127.0.0.1:4173/before) で「Web サイト設計」の数量を 1 から 2 に変更します。税込合計が ¥368,500 から ¥456,500 になることを確認し、「下書きを保存」を押します。
2. 画面上部の **Report-Only** に切り替えます。「違反ログ」を開きます。0件の状態から「下書きを保存」を1回押すと、`script-src-attr · report` が1件追加されます。
3. **After** に切り替えます。保存ボタンは動き、クリックしても `script-src-attr` の違反は増えません。開発者ツールの Network で `POST /api/draft` が1回だけ発生するか確認します。
4. 「集計」を開きます。初回は `chart.js` が動的に追加され、`totals.js` が Worker として動きます。明細に戻り数量を変えて、グラフが更新されるか確認します。
5. 「管理画面で埋め込みを試す」を開きます。「プレビュー」と「編集画面」を切り替えます。After で編集画面だけが表示されなければ、Console で `frame-ancestors` の拒否を確認します。Before でも同じ操作を試します。
6. 保存の比較を終えたら、各画面で **動作テストを実行** を押します。ログを取り直し、テスト用のスクリプト、基準 URL、オブジェクトの結果が表示されます。

別タブで各 URL を直接開くと、保存状態は共有されません。数量を引き継いで比較するには、同じタブで上部のボタンを使います。有効な変更はモード切り替え用に一時保持し、保存時は API で検証した数量を同じタブの `sessionStorage` に記録します。リセットで初期値に戻ります。実データは入力しないでください。

管理画面には、開いた時点の数量を URL の `q` で渡します。Before でプレビューから編集画面に切り替えても、同じ金額で始まります。埋め込み先での変更は元のタブには反映されません。

ブラウザのストレージを利用できない場合も、数量の変更、プレビュー、集計は試せます。モード切り替えと動作テストでは URL で数量を引き継ぎます。下書きは保存できないため、保存ボタンの横に理由が表示されます。

## 期待する結果

| 操作 | [Before](http://127.0.0.1:4173/before) | [Report-Only](http://127.0.0.1:4173/report) | [After](http://127.0.0.1:4173/after) |
|---|---|---|---|
| 初期表示 → 保存1回後の違反件数 | 0 → 0 | 0 → 1 | 0 → 0 |
| 下書きを保存 | `onclick` が動く | 動く。属性の違反を記録 | 外部 JS のイベント処理で動く |
| 動作テストを実行 → その後の保存1回後の違反件数 | 0 → 0 | 3 → 4 | 3 → 3 |
| テスト用の nonce なしのタグ | 実行 | 実行し、違反を記録 | 拒否 |
| `<base>` で基準 URL を変更 | 変更 | 拒否 | 拒否 |
| `<object>` でロゴを読み込む | 読み込み | 拒否 | 拒否 |
| 管理画面から編集画面を埋め込む | 表示 | 拒否 | 拒否 |
| 管理画面からプレビューを埋め込む | 表示 | 表示 | 表示 |
| 集計グラフを開く | 表示 | 表示 | 表示 |

上の件数は Chromium での期待値です。動作テストを実行すると、`script-src-elem` は Report-Only で `report`、After で `enforce` になります。`base-uri` と `object-src` はどちらでも `enforce` です。

Report-Only で試すのはスクリプトと Worker の制限です。第8章に合わせて `frame-ancestors`、`object-src`、`base-uri` はこの段階ですでに強制しています。

## 請求書のインスペクターの読み方

**Before の違反ログは0件で正常です。** このページには CSP がないため、インライン処理が動いても違反は発生しません。そこで、ブラウザが検出した違反と、実際に動いた処理を別々に表示します。

| 表示 | 確認すること |
|---|---|
| 動作ログ | Before でも手動で実行したテストの結果が並びます。「下書きを保存」を押すと保存の成否が先頭に追加されます。 |
| 違反ログ | Report-Only で保存すると `script-src-attr · report` が追加されます。After で保存してもこの行は増えません。 |
| 件数が `—` のまま | まだ記録を開始していません。Network で `/assets/invoice.js` の読み込み、Console で実行エラーを確認します。 |

「動作テストを実行」を押すと、同じ画面を `?probe=1` 付きで読み直します。ログはリセットされ、数量は引き継ぎます。実行後は URL からパラメーターを外すため、通常の再読み込みでテスト前の状態に戻ります。サーバーは起動時にファイルを読むため、更新後は `npm start` をやり直してください。

- 「詳細を見る」で、サーバーが今回の HTML に付与した CSP の値を確認できます。After で「動作テストを実行」を押し、nonce が変わるか比べてください。ブラウザで実際に届いたヘッダーは Network の document で確認します。
- テストを選んだときだけ、サーバーが nonce なしのタグを HTML に含めます。このタグは実行できた印を付けるだけです。基準 URL は確認後すぐに元に戻り、オブジェクトには同じサイトの SVG を使います。判定に必要なイベントを確認できないときは「判定不可」と表示します。
- 違反ログはこの文書の [securitypolicyviolation イベント](https://developer.mozilla.org/en-US/docs/Web/API/Document/securitypolicyviolation_event) を表示します。フレームの拒否は管理画面側の Console で確認します。ブラウザや拡張機能によって件数が違うことがあるため、項目名と `report` / `enforce` を見ます。
- テストのために意図的に違反を発生させます。サーバーへの報告の到着を画面の件数から判断することはできません。

## コードと実習の対応

このリポジトリは『請求書アプリで学ぶ CSP の設計と段階的な導入』のサンプルです。単独でも実習できます。

| 章 | 見る場所 |
|---|---|
| 第2〜3章 | `server.mjs` の編集・プレビュー・管理画面の各ポリシー、`views.mjs` の `admin` |
| 第4章 | `server.mjs` の `randomBytes` と `views.mjs` の外部スクリプト |
| 第5章 | `views.mjs` の保存ボタン、`public/invoice.js` の `saveDraft` と `loadChart` |
| 第6章 | `/api/draft`、`public/chart.js`、`public/totals.js` |
| 第8〜9章 | `public/invoice.js` の違反イベント処理、ブラウザの Console と Network |
| 第10章 | `server.mjs` の `policies` と本ページの比較表 |
| 第11章 | `catalog.mjs`、`lab.mjs`、`public/lab.js`、`public/probe.js` |

## 本の構成との違い

教材では HTTP のローカル環境で完結するように、管理画面を別ポートに置き、ロゴは同一オリジンに置きました。PDF の代わりに SVG で `object-src` を試します。静的ハッシュ、外部 CDN、WebSocket、Trusted Types、永続保存は扱いません。

請求書の3画面では、ローカル実習用に [旧式の report-uri](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/report-uri) を設定し、`/api/reports` は内容を保存せず 204 を返します。実運用の報告先や収集設計は第8章を参照してください。Before を含むこの教材はローカル実習専用です。

## テスト

[検証記録](VERIFICATION.md) に、対象範囲、全項目テストの内訳、旧版で違反が増えた原因をまとめています。

### サーバーと初期 HTML

```sh
npm test
```

Node.js 標準のテスト機能で、ヘッダー、nonce、保存 API、インスペクターの初期表示などを確認します。追加パッケージは不要です。

### Chromium で CSP の判定と表示を照合する

ブラウザテストを実行する場合のみ、最初に以下を実行します。

```sh
npm ci
npx playwright install chromium
npm run test:e2e
```

2回目からは `npm run test:e2e` だけで実行できます。動作を画面で追う場合は `npm run test:e2e -- --headed`、サーバーテストもまとめて実行する場合は `npm run test:all` を使います。

[Playwright のテスト](e2e/) は 5193 と 5194 で専用サーバーを起動し、終了時に停止します。通常の 4173 / 4174 で開いている画面とは独立しています。ポートを変更する場合は macOS / Linux で `CSP_TEST_PORT=6200 npm run test:e2e` を実行します。

- [全項目テスト](e2e/lab.spec.mjs) で21項目の検出を検証し、受信できない報告や解説を成功として数えないこと。
- Before で処理が実行され、違反が0件であること。
- Report-Only でインライン処理が実行され、保存時に属性の違反が記録されること。
- After で未許可の処理が拒否され、保存と集計が成功すること。
- 手動テストを繰り返しても `<base>` が増えず、再読み込みや画面の切り替えで前の違反が残らないこと。
- インスペクターを読み込めないとき、正常な0件と区別できること。
- [回帰テスト](e2e/regression.spec.mjs) で、合成イベントの除外、管理画面への数量の引き継ぎ、ストレージの利用拒否と書き込み失敗、集計結果の到着順が逆転した場合の表示を確認します。

テストでは CSP を有効にしたまま、インスペクターとは別のリスナーで取得したブラウザイベントの種別・処置・対象・件数を表示内容と照合します。各モードで保存 API の送信回数とグラフの表示も確認します。失敗時は `test-results/` のスクリーンショットやトレースを参照してください。

Playwright 1.55 の DOM スナップショットは内部で `<base>` の URL を設定するため、`base-uri` の違反件数に影響します。この教材では DOM スナップショットを無効にし、テスト用の `/lab-only/` が拒否された回数と URL を検査します。トレースの設定をコマンドラインで上書きせずに実行してください。

[GitHub Actions](.github/workflows/test.yml) でも push と pull request ごとに同じテストを実行します。対象は Playwright 指定の Chromium です。ほかのブラウザや外部の報告先への到達確認は含みません。
