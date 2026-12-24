import { items, yen } from './invoice.mjs';

const paths = {
  book: 'M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15',
  reset: 'M3 4v6h6M3 10a9 9 0 1 1 2 8',
  doc: 'M14 2H5v20h14V7z M14 2v6h5 M9 12h6 M9 16h6',
  eye: 'M2 12Q12-3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  chart: 'M4 20V9m8 11V3m8 17v-7',
  list: 'M4 6h1m4 0h11M4 12h1m4 0h11M4 18h1m4 0h11',
  save: 'M4 3h13l4 4v14H3V3z M8 3v6h8V3 M8 21v-7h8v7',
  code: 'm7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  link: 'm9 15 6-6m-5-2 3-3a5 5 0 0 1 7 7l-3 3m-3 3-3 3a5 5 0 0 1-7-7l3-3',
  box: 'M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5 M12 12v10',
  terminal: 'M2 4h20v16H2z M6 9l3 3-3 3m7 0h4',
  arrow: 'M5 19 19 5M6 5h13v13',
  down: 'm6 9 6 6 6-6',
  close: 'M6 6l12 12M18 6 6 18',
  lock: 'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3',
  frame: 'M2 4h20v16H2z M2 9h20M6 6.5h.1',
  check: 'm4 12 5 5L20 6',
};
const icon = (id) => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[id]}"/></svg>`;
const modes = { before: 'Before', report: 'Report-Only', after: 'After' };
const status = { before: '未設定', report: '一部を監視中', after: '適用中' };
const tips = {
  before: 'CSP は未設定です。数量を変えて保存し、各モードの違いを比べてみましょう。',
  report: 'スクリプトは報告のみ。埋め込みと基準 URL の制限は有効です。',
  after: '保存処理は動きます。nonce のないテスト用スクリプトは拒否されます。',
};

function start(title, mode = '') {
  return `<!doctype html>
<html lang="ja" data-mode="${mode}"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} | CSP Lab</title><link rel="icon" href="/assets/shield.svg">
<link rel="stylesheet" href="/assets/invoice.css"></head><body>`;
}
const brand = `<div class="brand"><img src="/assets/shield.svg" width="32" height="35" alt="">CSP Lab</div>`;
const client = `<div class="client"><div><small>請求先</small><b>株式会社あおばデザイン 御中</b></div>
<div><small>支払期限</small><b>2026年 6月30日</b></div></div>`;

function detail(q, edit) {
  const subtotal = items.reduce((s, x, i) => s + x.unit * q[i], 0);
  return `<table aria-label="請求明細"><thead><tr><th>品目</th><th>単価</th><th>数量</th><th>金額</th></tr></thead>
<tbody>${items
    .map(
      ({ name, unit }, i) => `<tr data-price="${unit}"><td>${name}</td><td>${yen(unit)}</td><td>${
        edit
          ? `<input type="number" aria-label="${name}の数量" min="1" max="99" required value="${q[i]}">`
          : q[i]
      }</td>
<td class="amount">${yen(unit * q[i])}</td></tr>`,
    )
    .join('')}</tbody></table>
<div class="totals"><div>小計<span id="sub">${yen(subtotal)}</span></div>
<div>消費税（10%）<span id="tax">${yen(subtotal / 10)}</span></div>
<div class="total">合計金額<strong id="total">${yen((subtotal * 11) / 10)}</strong></div></div>`;
}

const tests = [
  [
    'inline',
    'code',
    'インラインスクリプト',
    'script-src',
    'HTML に直接書いた nonce なしの短い処理が、実行済みの印を付けられるか確認します。第5章の例です。',
  ],
  [
    'base',
    'link',
    '基準 URL の変更',
    'base-uri',
    'テスト用の <base> を一時的に置き、相対 URL の解決先が変わるかを確認します。第3章を参照してください。',
  ],
  [
    'object',
    'box',
    'オブジェクトの埋め込み',
    'object-src',
    '同じサイトのロゴを <object> で読み込みます。通常の画像表示との違いは第3章で扱います。',
  ],
];
function inspector(mode, headers, adminURL) {
  return `<aside class="panel" aria-label="CSP の検証">
  <div class="panel-title"><h2><span class="tile">${icon('terminal')}</span>CSP インスペクター</h2><span class="badge ${mode}">${status[mode]}</span></div>
  <div class="inspect">
  <div class="row"><h3>追加の検証</h3><button id="retest" class="link" aria-describedby="testNote" disabled>動作テストを実行</button></div>
  <p id="testNote">数量を保ったままページを読み直し、ログを取り直します。</p>
  <div id="tests" aria-live="polite">${tests
    .map(
      ([key, ico, label, directive, description]) => `<details>
  <summary>${icon(ico)}<span>${label}<code>${directive}</code></span><b id="${key}" class="result">未実行</b>${icon('down')}</summary>
  <p>${description.replaceAll('<', '&lt;')}</p></details>`,
    )
    .join('')}</div>
  <a class="embedded" id="admin" href="${adminURL}" target="_blank" rel="noopener">${icon('frame')}管理画面で埋め込みを試す ${icon('arrow')}</a>
  <section class="console"><div class="row"><h3>レスポンスヘッダー</h3>
  <button class="link" id="headers">詳細を見る ${icon('arrow')}</button></div>
  <div class="snippet"><code>Content-Security-Policy</code>
  ${
    mode === 'before'
      ? '<span>// ヘッダーなし</span>'
      : headers['Content-Security-Policy']
          .split('; ')
          .slice(0, 3)
          .map((line) => `<span>${line};</span>`)
          .join('') + (mode === 'report' ? '<span>+ Report-Only …</span>' : '<span>…</span>')
  }</div></section>
  <details class="events" open>
    <summary>違反ログ <b id="count">—</b>${icon('down')}</summary>
    <p id="monitor" role="status">ログの記録を準備中です。表示が変わらない場合は JavaScript の読み込みを確認してください。</p>
    <ul id="log" aria-live="polite" aria-label="CSP 違反"></ul>
  </details>
  <details class="events" ${mode === 'before' ? 'open' : ''}>
    <summary>動作ログ <b id="actions">0</b>${icon('down')}</summary>
    <ul id="activity" aria-live="polite" aria-label="テストと操作の結果"></ul>
  </details>
  </div></aside>
  <dialog id="policy"><form method="dialog"><h2>レスポンスヘッダー</h2><button aria-label="閉じる">${icon('close')}</button></form>
  ${
    Object.entries(headers)
      .map(([key, value]) => `<h3>${key}</h3><pre>${value.replaceAll('; ', ';\n')}</pre>`)
      .join('') ||
    '<p>このページには CSP ヘッダーがありません。Report-Only または After に切り替えて比較してください。</p>'
  }
  <p>開発者ツールの Network で、このページの HTML レスポンスと照合できます。</p></dialog>`;
}
export function editor(mode, nonce, headers, adminOrigin, q, runTests = false) {
  const attr = mode === 'before' ? '' : ` nonce="${nonce}"`;
  return `${start(modes[mode], mode)}
<header><div class="wrap row">${brand}<a class="subtitle lab-back" href="/">全項目テスト</a>
<button id="guideButton">${icon('book')}実習ガイド</button><button id="reset">${icon('reset')}リセット</button></div></header>
<main class="wrap">
<div class="intro row"><div><h1>CSP の動作比較</h1><p>${tips[mode]}</p></div>
<nav aria-label="CSP の適用段階">${Object.entries(modes)
    .map(([key, label]) => `<a href="/${key}" ${key === mode ? 'aria-current="page"' : ''}>${label}</a>`)
    .join('')}</nav></div>
<div class="layout"><section class="panel">
<div class="panel-title"><h2><span class="tile">${icon('doc')}</span>請求書の編集</h2><span class="id">INV-0042</span>
<a class="btn" href="/${mode}/preview" id="preview" target="_blank" rel="noopener">${icon('eye')}プレビュー</a></div>
<div class="pad">${client}
<div class="tabs"><button id="lines" aria-pressed="true">${icon('list')}明細</button><button id="stats" aria-pressed="false">${icon('chart')}集計</button></div>
<div id="detail">${detail(q, true)}</div>
<div id="graph" hidden aria-live="polite"></div>
<div class="save row"><span id="feedback" role="status">数量を変更して保存できます</span>
<button class="primary" id="save" ${mode === 'after' ? '' : 'onclick="saveDraft()"'}>${icon('save')}下書きを保存</button></div>
</div></section>
${inspector(mode, headers, adminOrigin + '/' + mode)}</div>

</main>
<dialog id="guide"><form method="dialog"><h2>実習ガイド</h2><button aria-label="閉じる">${icon('close')}</button></form>
<h3>01　Before で数量を変えて保存する</h3>
<p>CSP を設定していないため、違反ログは0件です。動作ログにはテスト結果と保存の成否が残ります。</p>
<h3>02　Report-Only で違反ログを開く</h3>
<p>保存前後のログを比べます。script-src-attr の違反が出ても保存できるのは、保存ボタンのスクリプトが報告モードだからです。</p>
<h3>03　After でも同じ操作を試す</h3>
<p>保存処理は nonce 付きの外部 JS に移りました。「動作テストを実行」を押すと、テスト用のインライン処理が止まることも確認できます。集計タブで動的スクリプトと Worker の動作も確認できます。</p>
<h3>04　管理画面から埋め込む</h3>
<p>プレビューと編集画面を切り替え、frame-ancestors の違いを比較します。別のポートで動くローカルの管理画面が開きます。</p>
<p>数量はこのタブに一時保存します。リセットで初期値に戻ります。「動作テストを実行」を押すとログを取り直し、テスト用の3つの処理を試します。通常の再読み込みで保存だけの比較に戻れます。</p></dialog>
<script${attr} src="/assets/invoice.js"></script>
${runTests ? "<script>document.documentElement.dataset.inlineRan = 'yes';</script>" : ''}
</body></html>`;
}

export function preview(q) {
  return `${start('プレビュー')}<main class="paper"><div class="row">${brand}<span>INV-0042</span></div>
  <h1>請求書</h1>${client}${detail(q, false)}<p>本書の実習用に作成した架空の請求書です。</p></main></body></html>`;
}
export function admin(mode, origin, q, edit) {
  const url = `${origin}/${mode}`;
  const query = '?q=' + q.join(',');
  return `${start('管理画面')}<main class="admin">
  <div class="row">${brand}<a href="${url}${query}">請求書アプリに戻る</a></div>
  <h1>管理画面　/　${modes[mode]}</h1>
  <nav><a href="/${mode}${query}" ${edit ? '' : 'aria-current="page"'}>プレビュー</a>
  <a href="/${mode}${query}&amp;frame=edit" ${edit ? 'aria-current="page"' : ''}>編集画面</a></nav>
  <p>${edit && mode !== 'before' ? "期待結果　frame-ancestors 'none' により表示が拒否されます。開発者ツールの Console を確認してください。" : '期待結果　下のフレーム内に画面が表示されます。'}</p>
  <iframe title="請求書アプリ" src="${url}${edit ? '' : '/preview'}${query}"></iframe></main></body></html>`;
}
