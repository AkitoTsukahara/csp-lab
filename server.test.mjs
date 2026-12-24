import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { handle, appOrigin, adminOrigin } from './server.mjs';

const csp = 'Content-Security-Policy';
const ro = csp + '-Report-Only';

async function request(url, origin = appOrigin, data, extra = {}) {
  const response = {
    writeHead(status, headers) {
      Object.assign(this, { status, headers });
    },
    end(body) {
      this.text = body.toString();
    },
  };
  const headers = { host: new URL(origin).host, origin, 'content-type': 'application/json', ...extra };
  const req = Object.assign(Readable.from(data === undefined ? [] : [JSON.stringify(data)]), {
    method: data === undefined ? 'GET' : 'POST',
    url,
    headers,
  });
  await handle(req, response, origin);
  return response;
}

test('Before は CSP なしで、保存に onclick を使う', async () => {
  const { headers, text } = await request('/before');
  assert.ok(!headers[csp] && !headers[ro]);
  assert.match(text, /onclick="saveDraft\(\)"/);
  assert.doesNotMatch(text, /<script nonce/);
});
test('Report-Only は3項目を強制し、スクリプト違反は報告にとどめる', async () => {
  const { headers, text } = await request('/report');
  assert.match(headers[csp], /frame-ancestors 'none'; object-src 'none'; base-uri 'none'/);
  assert.doesNotMatch(headers[csp], /script-src|default-src/);
  assert.match(headers[ro], /script-src 'nonce-/);
  assert.match(text, /onclick="saveDraft\(\)"/);
});
test('After の保存ボタンにはインライン処理がない', async () => {
  const { headers, text } = await request('/after');
  assert.match(headers[csp], /'strict-dynamic'; script-src-attr 'none'/);
  assert.ok(!headers[ro]);
  assert.doesNotMatch(text, /onclick=/);
});
for (const mode of ['report', 'after']) {
  test(mode + ' の nonce はヘッダーと一致し、リクエストごとに変わる', async () => {
    const seen = new Set();
    for (let i = 0; i < 5; i++) {
      const { headers, text } = await request('/' + mode);
      const nonce = (headers[ro] || headers[csp]).match(/'nonce-([^']+)'/)[1];
      assert.equal(Buffer.from(nonce, 'base64').length, 24);
      assert.equal(headers['Cache-Control'], 'no-store');
      assert.ok(text.includes(`<script nonce="${nonce}" src="/assets/invoice.js">`));
      assert.equal(text.match(/<script nonce=/g).length, 1);
      assert.doesNotMatch(text, /dataset.inlineRan/);
      seen.add(nonce);
    }
    assert.equal(seen.size, 5);
  });
}
test('プレビューのみ管理画面への埋め込みを許可する', async () => {
  const parent = await request('/after?q=2,3,2', adminOrigin);
  const preview = await request('/after/preview?q=2,3,2');
  const edit = await request('/after');
  assert.ok(parent.headers[csp].includes('frame-src ' + appOrigin));
  assert.ok(parent.text.includes(appOrigin + '/after/preview?q=2,3,2'));
  assert.ok(preview.headers[csp].includes('frame-ancestors ' + adminOrigin));
  assert.match(preview.headers[csp], /script-src 'none'/);
  assert.doesNotMatch(preview.text, /<script/);
  assert.match(preview.text, /¥456,500/);
  assert.match(edit.headers[csp], /frame-ancestors 'none'/);
});
test('管理画面のプレビューと編集画面は同じ数量で開く', async () => {
  for (const edit of [false, true]) {
    const parent = await request('/before?q=2,3,2' + (edit ? '&frame=edit' : ''), adminOrigin);
    const src = new URL(parent.text.match(/<iframe [^>]*src="([^"]+)"/)[1]);
    assert.equal(src.origin, appOrigin);
    assert.equal(src.pathname, edit ? '/before' : '/before/preview');
    assert.equal(src.searchParams.get('q'), '2,3,2');
    const frame = await request(src.pathname + src.search);
    assert.match(frame.text, /id="total">¥456,500</);
    if (edit) assert.match(frame.text, /Web サイト設計の数量"[^>]*value="2"/);
  }
  assert.equal((await request('/before?q=2,0,2')).status, 400);
});
test('保存は明細数と整数範囲と送信元を検査する', async () => {
  const url = '/api/draft';
  const data = { quantities: [1, 2, 3] };
  const saved = await request(url, appOrigin, data);
  assert.deepEqual(JSON.parse(saved.text), data);
  for (const quantities of [[1.5, 1, 2], [1, 2, 100], [0, 1, 2], [], ['1', 1, 3]]) {
    assert.equal((await request(url, appOrigin, { quantities })).status, 422);
  }
  assert.equal((await request(url, appOrigin, data, { origin: adminOrigin })).status, 403);
  assert.equal((await request('/api/reports', appOrigin, {})).status, 204);
});
test('Worker に専用ヘッダーがあり、教材以外のファイルは配信しない', async () => {
  const worker = await request('/assets/totals.js');
  assert.match(worker.headers[csp], /connect-src 'self'/);
  for (const file of ['invoice.js', 'chart.js', 'invoice.css', 'shield.svg']) {
    assert.equal((await request('/assets/' + file)).status, 200);
  }
  assert.equal((await request('/server.mjs')).status, 404);
  assert.equal(
    (await request('/before', appOrigin, undefined, { host: 'unknown.example' })).status,
    400,
  );
  assert.equal((await request('/after/preview?q=1,2,abc')).status, 400);
});

test('初期HTMLは計測前の状態で、動作ログと違反ログを分ける', async () => {
  for (const mode of ['before', 'report', 'after']) {
    const { text } = await request('/' + mode);
    assert.match(text, /id="count">—<\/b>/);
    assert.match(text, /id="monitor"[^>]*>ログの記録を準備中/);
    assert.match(text, /<ul id="log"[^>]*><\/ul>/);
    assert.match(text, /<ul id="activity"[^>]*><\/ul>/);
    assert.doesNotMatch(text, /<script>/);
    assert.equal(text.match(/<script\b/g).length, 1);
    const manual = await request('/' + mode + '?probe=1');
    assert.match(manual.text, /<script>document.documentElement.dataset.inlineRan/);
    const scripts = [...manual.text.matchAll(/<script\b[^>]*>/g)].map((match) => match[0]);
    assert.equal(scripts.length, 2);
    // インスペクターはテスト用タグより先に同期実行し、手動テストの違反を受け取る。
    assert.match(scripts[0], /src="\/assets\/invoice.js"/);
    assert.doesNotMatch(scripts[0], /\b(?:async|defer|module)\b/);
    assert.equal(scripts[1], '<script>');
  }
});

const labNames =
  'child-src connect-src default-src font-src frame-src img-src manifest-src media-src object-src script-src script-src-elem script-src-attr style-src style-src-elem style-src-attr worker-src base-uri form-action frame-ancestors require-trusted-types-for trusted-types sandbox upgrade-insecure-requests report-to report-uri fenced-frame-src prefetch-src block-all-mixed-content webrtc plugin-types'.split(
    ' ',
  );
const runId = (page) => page.text.match(/data-run="([a-f0-9]{32})"/)[1];

test('初期画面は30項目を一度ずつ掲載し、検出結果を事前に入れない', async () => {
  const admin = await request('/', adminOrigin);
  assert.equal(admin.status, 302);
  assert.equal(admin.headers.Location, '/before');
  const page = await request('/');
  assert.equal(page.status, 200);
  assert.match(page.headers[csp], /manifest-src 'none'/);
  assert.deepEqual(
    [...page.text.matchAll(/data-name="([^"]+)"/g)].map((x) => x[1]).sort(),
    [...labNames].sort(),
  );
  assert.equal(page.text.match(/data-kind="violation"/g).length, 21);
  assert.equal(page.text.match(/data-kind="effect"/g).length, 4);
  assert.equal(page.text.match(/data-kind="reference"/g).length, 5);
  assert.doesNotMatch(page.text, /data-state="observed"/);
  for (const file of ['lab.js', 'probe.js'])
    assert.equal((await request('/assets/' + file)).status, 200);
});

test('別文書24件は各ヘッダーを設定し、残る manifest は一覧で試す。解説項目は配信しない', async () => {
  const run = runId(await request('/'));
  for (const name of labNames) {
    const { status, headers, text } = await request(`/lab/probe/${run}/${name}`);
    if (name === 'manifest-src' || labNames.indexOf(name) >= 25) {
      assert.equal(status, 404);
      continue;
    }
    assert.equal(status, 200, name);
    const policy = headers[csp];
    assert.ok(
      policy.split('; ').some((d) => d.split(' ')[0] === name),
      name,
    );
    assert.match(text, /script src="\/assets\/probe.js"/);
    if (name === 'child-src') assert.doesNotMatch(policy, /frame-src/);
    if (name === 'default-src') assert.doesNotMatch(policy, /img-src/);
    if (['script-src', 'script-src-elem', 'default-src'].includes(name)) {
      const nonce = text.match(/nonce="([^"]+)"/)[1];
      assert.ok(policy.includes("'nonce-" + nonce + "'"));
      assert.equal(text.match(/nonce=/g).length, 1);
    }
    if (name === 'report-to') {
      assert.ok(
        headers['Reporting-Endpoints'].includes(appOrigin + '/lab/receipt/' + run + '/report-to'),
      );
      assert.doesNotMatch(policy, /report-uri/);
    }
  }
});

test('報告の種別と実習IDを照合し、別の実習・不正な本文・重複送信を数えない', async () => {
  const run = runId(await request('/'));
  const other = runId(await request('/'));
  const path = '/lab/receipt/' + run;
  const read = async (id) => JSON.parse((await request('/lab/receipt/' + id)).text);
  const legacy = { 'content-type': 'application/csp-report' };
  const modern = { 'content-type': 'application/reports+json' };
  const body = { 'csp-report': { 'effective-directive': 'img-src', disposition: 'enforce' } };
  assert.equal((await request(path + '/frame-ancestors', appOrigin, body, legacy)).status, 400);
  assert.equal((await request(path + '/report-to', appOrigin, body, legacy)).status, 400);
  assert.equal((await request(path + '/report-uri', appOrigin, {}, legacy)).status, 400);
  assert.deepEqual(await read(run), []);
  for (let i = 0; i < 2; i++)
    assert.equal((await request(path + '/report-uri', appOrigin, body, legacy)).status, 204);
  body['csp-report']['effective-directive'] = 'frame-ancestors';
  assert.equal((await request(path + '/frame-ancestors', appOrigin, body, legacy)).status, 204);
  const reports = [
    { type: 'csp-violation', body: { effectiveDirective: 'img-src', disposition: 'enforce' } },
  ];
  assert.equal((await request(path + '/report-to', appOrigin, reports, modern)).status, 204);
  assert.deepEqual(await read(run), ['report-uri', 'frame-ancestors', 'report-to']);
  assert.deepEqual(await read(other), []);
});
