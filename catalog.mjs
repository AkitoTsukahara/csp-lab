// MDN の一覧（28項目）と、CSP3 / IANA で追加される2項目。
// policy はヘッダーの値。実験用のリソースも入力もコード内の固定値だけを使う。
const image = '<img alt="" src="/assets/shield.svg">';
const frame = '<iframe title="子フレーム" src="/assets/shield.svg"></iframe>';
const inline = '<script>document.title="実行を許可"</script>';
const style = '<style>body{color:navy}</style>';
const js = (source) => '<script>' + source + '</script>';
const entries = [
  ['child-src', '子フレーム', 'frame-src を省略して iframe を開く。', 'frame-src', frame],
  [
    'connect-src',
    'API 通信',
    'fetch でロゴの取得を試す。',
    'connect-src',
    js("fetch('/assets/shield.svg').catch(()=>{})"),
  ],
  ['default-src', '既定の読み込み元', 'img-src を省略して画像を読み込む。', 'img-src', image],
  [
    'font-src',
    'Web フォント',
    'FontFace.load() でフォント取得を開始する。',
    'font-src',
    js("new FontFace('Lab','url(/lab/probe.woff2)').load().catch(()=>{})"),
  ],
  [
    'frame-src',
    'フレームの読み込み',
    '親のポリシーで iframe の読み込み先を制限する。',
    'frame-src',
    frame,
  ],
  ['img-src', '画像', 'img 要素でロゴを読み込む。', 'img-src', image],
  [
    'manifest-src',
    'アプリのマニフェスト',
    '一覧ページに manifest リンクを置く。自動取得しない場合は Chromium の開発者ツールで Application → Manifest を開く。',
    'manifest-src',
    '',
  ],
  [
    'media-src',
    '音声・動画',
    'audio 要素の load() で音声の取得を開始する。',
    'media-src',
    js("const a=new Audio();a.src='/lab/probe.wav';a.load()"),
  ],
  [
    'object-src',
    'オブジェクト',
    'object 要素でロゴを表示する。',
    'object-src',
    '<object data="/assets/shield.svg"></object>',
  ],
  [
    'script-src',
    'スクリプト全般',
    'script-src-elem を省略し、nonce のないタグを置く。',
    'script-src-elem',
    inline,
  ],
  [
    'script-src-elem',
    'スクリプト要素',
    'nonce のない script 要素を直接制限する。',
    'script-src-elem',
    inline,
  ],
  [
    'script-src-attr',
    'イベント属性',
    '固定の onclick を持つボタンをクリックする。',
    'script-src-attr',
    '<button onclick="this.disabled=true">確認</button>' +
      js("document.querySelector('button').click()"),
  ],
  ['style-src', 'スタイル全般', 'style-src-elem を省略して style 要素を置く。', 'style-src-elem', style],
  ['style-src-elem', 'スタイル要素', 'style 要素に直接書いた CSS を制限する。', 'style-src-elem', style],
  [
    'style-src-attr',
    'スタイル属性',
    '要素に style 属性を指定する。',
    'style-src-attr',
    '<p style="color:navy">確認</p>',
  ],
  [
    'worker-src',
    'Worker',
    '同一サイトの集計用 Worker を起動する。',
    'worker-src',
    js("try{new Worker('/assets/totals.js')}catch{}"),
  ],
  [
    'base-uri',
    '基準 URL',
    'base 要素で相対 URL の基準を変更する。',
    'base-uri',
    '<base href="/lab-only/">',
  ],
  [
    'form-action',
    'フォーム送信',
    '空のフォームをローカルの別フレームに送信する。',
    'form-action',
    '<iframe name="target"></iframe><form action="/assets/shield.svg" target="target"></form>' +
      js('document.forms[0].requestSubmit()'),
  ],
  [
    'frame-ancestors',
    '埋め込み元',
    '埋め込み先の文書が拒否されるため、子の報告をサーバーで確認する。',
    'frame-ancestors',
    '',
  ],
  [
    'require-trusted-types-for',
    'DOM への代入',
    '対応ブラウザで innerHTML に固定の文字列を代入する。',
    'require-trusted-types-for',
    js("try{document.createElement('div').innerHTML='<b>確認</b>'}catch{}"),
  ],
  [
    'trusted-types',
    'ポリシー名',
    '対応ブラウザで許可していない名前のポリシーを作る。',
    'trusted-types',
    js("try{trustedTypes.createPolicy('lab-test',{})}catch{}"),
  ],
];
const extra = [
  [
    'sandbox',
    '文書の権限',
    'allow-scripts だけを指定した文書から届くメッセージの送信元が不透明なオリジンになるか調べる。',
    'sandbox allow-scripts',
    '',
  ],
  [
    'upgrade-insecure-requests',
    'HTTPS 化',
    '予約ドメイン .invalid の HTTP 画像を img-src で拒否し、違反 URL のスキームだけを観測する。HTTPS 接続の成功は判定しない。',
    "upgrade-insecure-requests; img-src 'none'",
    '<img alt="" src="http://csp-lab.invalid/pixel">',
  ],
  [
    'report-to',
    '報告先',
    '画像違反の Reporting API 通知を待つ。Reporting-Endpoints の安全性要件、対応状況、バッチ送信により届かない場合がある。',
    "img-src 'none'; report-to lab",
    image,
  ],
  [
    'report-uri',
    '旧報告先',
    '旧方式で画像違反の POST を待つ。非推奨。report-to とは別の文書で試す。',
    "img-src 'none'",
    image,
  ],
];
const reference = [
  [
    'fenced-frame-src',
    '実験的',
    '隔離された fencedframe の読み込み先。通常の iframe では代用できない。',
    "fenced-frame-src 'none'",
  ],
  [
    'prefetch-src',
    '非標準',
    '先読み先を制限する旧提案。実際に利用するリソースの種類ごとに制限する。',
    "prefetch-src 'none'",
  ],
  [
    'block-all-mixed-content',
    '非推奨',
    'HTTPS ページからの混在コンテンツを禁止する旧指定。HTTP のローカル画面では再現しない。',
    'block-all-mixed-content',
  ],
  [
    'webrtc',
    'CSP3 草案',
    'WebRTC 接続を制御する草案の項目。ブラウザ実装に依存するため、この教材から接続は開始しない。',
    "webrtc 'block'",
  ],
  [
    'plugin-types',
    'CSP2 旧仕様',
    'プラグインの MIME 型を制限した旧指定。現在は object-src で不要な埋め込みを止める。',
    'plugin-types application/pdf',
  ],
];

export const catalog = [
  ...entries.map(([name, label, description, effective, html]) => ({
    name,
    label,
    description,
    effective,
    html,
    kind: 'violation',
  })),
  ...extra.map(([name, label, description, policy, html]) => ({
    name,
    label,
    description,
    policy,
    html,
    kind: 'effect',
  })),
  ...reference.map(([name, label, description, policy]) => ({
    name,
    label,
    description,
    policy,
    kind: 'reference',
  })),
];

export function policyFor(item, nonce, endpoint) {
  const { name } = item;
  const target =
    name === 'require-trusted-types-for'
      ? "require-trusted-types-for 'script'"
      : ['script-src', 'script-src-elem'].includes(name)
        ? `${name} 'nonce-${nonce}'`
        : (item.policy ?? `${name} 'none'`);
  if (name === 'default-src') return `${target}; script-src 'nonce-${nonce}'`;
  if (name === 'frame-ancestors' || name === 'report-uri') return `${target}; report-uri ${endpoint}`;
  return target;
}
