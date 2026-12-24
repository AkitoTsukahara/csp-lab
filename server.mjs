import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { editor, preview, admin } from './views.mjs';
import { lab } from './lab.mjs';
import { items, valid } from './invoice.mjs';

const port = Number(process.env.PORT || 4173);
if (!Number.isInteger(port) || port < 1024 || port > 65534) throw Error('PORT は 1024〜65534');
export const appOrigin = `http://127.0.0.1:${port}`;
export const adminOrigin = `http://127.0.0.1:${port + 1}`;
const modes = new Set(['before', 'report', 'after']);
const assets = new Map(
  ['invoice.css', 'invoice.js', 'chart.js', 'totals.js', 'shield.svg', 'lab.js', 'probe.js'].map(
    (name) => ['/assets/' + name, readFileSync(new URL('./public/' + name, import.meta.url))],
  ),
);
const csp = 'Content-Security-Policy';
const baseline = "frame-ancestors 'none'; object-src 'none'; base-uri 'none'";
const report = 'report-uri /api/reports';
const styles = "style-src 'self'; img-src 'self'; font-src 'self'";

export function policies(mode, nonce) {
  const scripts = `script-src 'nonce-${nonce}' 'strict-dynamic'`;
  if (mode === 'before') return {};
  if (mode === 'report')
    return {
      [csp]: `${baseline}; ${report}`,
      [csp + '-Report-Only']: `${scripts}; worker-src 'self'; ${report}`,
    };
  return {
    [csp]: `default-src 'none'; ${baseline}; ${scripts}; script-src-attr 'none'; worker-src 'self'; ${styles}; connect-src 'self'; form-action 'self'; ${report}`,
  };
}

export async function handle(req, res, origin) {
  function send(status, body = '', type = 'text/plain', headers = {}) {
    res.writeHead(status, {
      'Content-Type': type + '; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      ...headers,
    });
    res.end(body);
  }
  if (req.headers.host !== new URL(origin).host || !req.url.startsWith('/')) return send(400);
  let url;
  try {
    url = new URL(req.url, origin);
  } catch {
    return send(400);
  }
  if (url.origin !== origin) return send(400);
  const path = url.pathname;
  if (origin === appOrigin && (path === '/' || path.startsWith('/lab/'))) {
    return lab(req, url, send);
  }
  if (req.method === 'POST' && origin === appOrigin) {
    // 報告は保存しない。画面のログはブラウザのイベントから生成する。
    if (path === '/api/reports') return send(204);
    if (path !== '/api/draft') return send(404);
    if (req.headers.origin !== origin || req.headers['content-type'] !== 'application/json')
      return send(403);
    let data = '';
    for await (const chunk of req) {
      data += chunk;
      if (data.length > 512) return send(413);
    }
    let quantities;
    try {
      quantities = JSON.parse(data).quantities;
    } catch {
      return send(400);
    }
    if (!valid(quantities)) return send(422);
    // 保存先は各タブの sessionStorage。ほかの読者のデータと共有しない。
    return send(200, JSON.stringify({ quantities }), 'application/json');
  }
  if (req.method !== 'GET') return send(405);
  if (assets.has(path)) {
    const type = path.endsWith('.css')
      ? 'text/css'
      : path.endsWith('.svg')
        ? 'image/svg+xml'
        : 'text/javascript';
    return send(
      200,
      assets.get(path),
      type,
      path.endsWith('/totals.js') ? { [csp]: "default-src 'none'; connect-src 'self'" } : {},
    );
  }
  if (path === '/favicon.ico') return send(204);
  if (origin === adminOrigin && path === '/') return send(302, '', 'text/plain', { Location: '/before' });
  const [, mode, page = 'edit', ...rest] = path.split('/');
  if (!modes.has(mode) || rest.length) return send(404);
  const q = url.searchParams.get('q')?.split(',').map(Number) ?? items.map((item) => item.qty);
  if (!valid(q)) return send(400);
  if (origin === adminOrigin) {
    if (page !== 'edit') return send(404);
    return send(200, admin(mode, appOrigin, q, url.searchParams.get('frame') === 'edit'), 'text/html', {
      [csp]: `default-src 'none'; ${baseline}; ${styles}; frame-src ${appOrigin}`,
    });
  }
  if (page === 'preview') {
    const policy = `default-src 'none'; frame-ancestors ${adminOrigin}; object-src 'none'; base-uri 'none'; script-src 'none'; ${styles}; form-action 'none'`;
    return send(200, preview(q), 'text/html', mode === 'before' ? {} : { [csp]: policy });
  }
  if (page !== 'edit') return send(404);
  const nonce = randomBytes(24).toString('base64');
  const headers = policies(mode, nonce);
  const runTests = url.searchParams.get('probe') === '1';
  return send(200, editor(mode, nonce, headers, adminOrigin, q, runTests), 'text/html', headers);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let started = 0;
  for (const origin of [appOrigin, adminOrigin]) {
    const server = createServer((req, res) => {
      handle(req, res, origin).catch(() => {
        if (!res.headersSent) res.writeHead(500);
        res.end();
      });
    });
    server.on('error', (err) => {
      console.error(origin, err.code, 'サーバーを起動できませんでした。');
      if (err.code === 'EADDRINUSE') {
        console.error(
          'このポートは使用中です。起動済みのサーバーを停止するか、PORT を変更してください。',
        );
      }
      if (err.code === 'EPERM' || err.code === 'EACCES') {
        console.error('ローカルポートの待ち受けが許可されたターミナルで npm start を実行してください。');
      }
      process.exit(1);
    });
    server.listen(Number(new URL(origin).port), '127.0.0.1', () => {
      if (++started !== 2) return;
      console.log('全項目テスト　' + appOrigin + '/');
      console.log('管理画面　　　' + adminOrigin + '/before');
      console.log('終了するには、このウインドウで Control + C を押します。');
      if (process.platform === 'darwin' && process.argv.includes('--open')) {
        spawn('/usr/bin/open', [appOrigin + '/']).on('error', () => {
          console.log('ブラウザで請求書アプリの URL を開いてください。');
        });
      }
    });
  }
}
