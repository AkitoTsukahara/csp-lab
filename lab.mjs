import { randomBytes } from 'node:crypto';
import { catalog, policyFor } from './catalog.mjs';

const csp = 'Content-Security-Policy';
const receipts = new Map();
const groups = { violation: '違反テスト', effect: '動作・受信の確認', reference: '仕様の解説' };
const reportNames = ['frame-ancestors', 'report-to', 'report-uri'];
const pathFor = (run, name) => '/lab/receipt/' + run + '/' + name;
const id = () => randomBytes(16).toString('hex');

function page(run) {
  const rows = catalog.map((item) => {
    const { name, kind, label, description, effective } = item;
    const example = policyFor(item, '{RANDOM}', '/lab/receipt/…/' + name);
    return `<details class="case" data-name="${name}" data-kind="${kind}" data-effective="${effective || ''}">
    <summary><span><code>${name}</code><small>${label}</small></span>
    <b class="result unknown">${kind === 'reference' ? '解説のみ' : '待機中'}</b></summary>
    <p>${description}</p><pre>${example}</pre>
    <p class="evidence">${effective ? '期待する effectiveDirective は ' + effective + ' です。' : ''}</p>
    </details>`;
  });
  return `<!doctype html><html lang="ja"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>全項目テスト | CSP Lab</title><link rel="icon" href="/assets/shield.svg">
  <link rel="stylesheet" href="/assets/invoice.css"></head>
  <body data-run="${run}"><header><div class="wrap row">
  <div class="brand"><img src="/assets/shield.svg" width="32" height="35" alt="">CSP Lab</div>
  <a class="btn" href="/before">請求書で比較 →</a></div></header>
  <main class="wrap lab"><div class="intro row"><div><h1>全項目テスト</h1>
  <p>MDN の28項目と、CSP3 草案・旧仕様の補足2項目。各行を開くと設定と観測内容が分かります。</p></div>
  <a href="/" class="primary">再テスト</a></div>
  <div class="lab-stats" role="status">${Object.entries(groups)
    .map(
      ([key, title]) =>
        `<div class="panel"><small>${title}</small><strong id="total-${key}">${key === 'reference' ? '5 項目' : '準備中'}</strong></div>`,
    )
    .join('')}</div>
  <p class="lab-note">この画面では意図的に違反を起こします。赤い「違反検出」は制限が働いた印です。未確認の項目は成功に含めません。請求書の Before では CSP を設定しないため、違反は0件です。</p>
  <noscript>ブラウザの JavaScript を有効にしてから再読み込みしてください。</noscript>
  <div class="filters" aria-label="表示項目">${Object.entries({
    all: 'すべて',
    ...groups,
    unknown: '未確認',
  })
    .map(
      ([key, title]) => `<button data-show="${key}" aria-pressed="${key === 'all'}">${title}</button>`,
    )
    .join('')}</div>
  <section class="panel cases" aria-label="ディレクティブ別の結果">${rows.join('')}<p id="empty" hidden>該当する項目はありません。</p></section>
  <p class="lab-note">違反テストは21項目。ブラウザが取得を始めない manifest、未対応の Trusted Types、届かない埋め込み拒否の報告などは「未確認」になります。報告の受信は約1分間確認します。受信した本文は保存しません。</p></main>
  <script src="/assets/lab.js"></script></body></html>`;
}

// 実習ごとに受信した種類だけを記録する。本文、URL、Cookie は記録しない。
async function accept(req, name) {
  const modern = name === 'report-to';
  const type = req.headers['content-type']?.split(';')[0];
  if (type !== (modern ? 'application/reports+json' : 'application/csp-report')) return false;
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 16384) return false;
  }
  try {
    const data = JSON.parse(body);
    if (modern)
      return (
        Array.isArray(data) &&
        data.some(
          (r) =>
            r?.type === 'csp-violation' &&
            r.body?.effectiveDirective === 'img-src' &&
            r.body.disposition === 'enforce',
        )
      );
    const report = data?.['csp-report'];
    return (
      report?.['effective-directive'] === (name === 'frame-ancestors' ? name : 'img-src') &&
      report.disposition === 'enforce'
    );
  } catch {
    return false;
  }
}

export async function lab(req, url, send) {
  const { pathname: path, origin } = url;
  if (path === '/' && req.method === 'GET') {
    const run = id();
    for (const [key, state] of receipts) if (state.expires < Date.now()) receipts.delete(key);
    if (receipts.size >= 64) receipts.delete(receipts.keys().next().value);
    receipts.set(run, { expires: Date.now() + 120000, seen: new Set() });
    return send(200, page(run), 'text/html', {
      [csp]:
        "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; frame-src 'self'; connect-src 'self'; manifest-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    });
  }
  if (path === '/lab/app.webmanifest' && req.method === 'GET')
    return send(200, '{"name":"CSP Lab","start_url":"/"}', 'application/manifest+json');
  const match = /^\/lab\/(receipt|probe)\/([a-f0-9]{32})(?:\/([a-z-]+))?$/.exec(path);
  if (!match) return send(404);
  const [, kind, run, name] = match;
  const state = receipts.get(run);
  if (!state || state.expires < Date.now()) return send(410);
  if (kind === 'receipt') {
    if (req.method === 'GET' && !name)
      return send(200, JSON.stringify([...state.seen]), 'application/json');
    if (req.method !== 'POST' || !reportNames.includes(name)) return send(400);
    if (!(await accept(req, name))) return send(400);
    state.seen.add(name);
    return send(204);
  }
  const item = catalog.find((i) => i.name === name);
  if (req.method !== 'GET' || !item || item.kind === 'reference' || name === 'manifest-src')
    return send(404);
  const nonce = id();
  const endpoint = pathFor(run, name);
  const headers = { [csp]: policyFor(item, nonce, endpoint) };
  if (name === 'report-to') headers['Reporting-Endpoints'] = `lab="${origin}${endpoint}"`;
  // リスナーを先に読み込む。テスト対象のタグには nonce を付けない。
  const html = `<!doctype html><html lang="ja"><meta charset="utf-8"><title>${name}</title><body>
    <script src="/assets/probe.js" nonce="${nonce}" data-name="${name}" data-parent="${origin}"></script>
    ${item.html}</body></html>`;
  return send(200, html, 'text/html', headers);
}
