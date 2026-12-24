'use strict';
const byId = (id) => document.getElementById(id);
const mode = document.documentElement.dataset.mode;
// 手動テスト時だけサーバーが nonce なしのタグを HTML に含める。
const params = new URLSearchParams(location.search);
const runTests = params.get('probe') === '1';
const inputs = Array.from(document.querySelectorAll('input[type=number]'));
const original = inputs.map((input) => input.defaultValue);
const money = (n) => '¥' + n.toLocaleString('ja-JP');
const values = () => inputs.map((input) => input.valueAsNumber);
const storageKey = 'csp-lab-v1';
const draftKey = storageKey + '-saved';
const feedback = (text) => {
  byId('feedback').textContent = text;
};

// ストレージを拒否された環境でも、数量変更・プレビュー・集計は使えるようにする。
function readQuantities(key) {
  try {
    const data = JSON.parse(sessionStorage.getItem(key));
    if (
      Array.isArray(data) &&
      data.length === inputs.length &&
      data.every((n) => Number.isInteger(n) && n >= 1 && n <= 99)
    ) {
      return data;
    }
  } catch {
    // 読み出せない場合や壊れたデータは復元しない。
  }
  return null;
}
function storeQuantities(key, quantities) {
  try {
    sessionStorage.setItem(key, JSON.stringify(quantities));
    return true;
  } catch {
    return false;
  }
}
const unavailable = 'ブラウザのストレージを利用できないため、このタブに保存できません。';

// 動作ログには成功も残す。違反件数はブラウザが通知したイベントだけを数える。
function activity(message) {
  const item = document.createElement('li');
  item.textContent = message;
  byId('activity').prepend(item);
  byId('actions').textContent = byId('activity').childElementCount;
}

const labels = { inline: 'インラインスクリプト', base: '基準 URL', object: 'オブジェクト' };
function result(id, text, kind) {
  const badge = byId(id);
  if (badge.classList.contains(kind) && badge.textContent === text) return;
  badge.textContent = text;
  badge.className = 'result ' + kind;
  activity(`${labels[id]}　${text}`);
}

const violations = { 'script-src-elem': 'inline', 'base-uri': 'base', 'object-src': 'object' };
function updateMonitor() {
  const count = byId('log').childElementCount;
  byId('count').textContent = count;
  byId('monitor').textContent = count
    ? 'このページでブラウザが検出した違反です。新しい順に表示します。'
    : mode === 'before'
      ? 'Before は CSP 未設定のため、違反は0件で正常です。実行結果は動作ログに表示します。'
      : '違反は0件です。「下書きを保存」を押して、保存前後のログを比べてください。';
}

document.addEventListener('securitypolicyviolation', (event) => {
  if (!event.isTrusted) return;
  const directive = event.effectiveDirective;
  const entry = document.createElement('li');
  entry.textContent = `${directive}  ·  ${event.disposition}  ·  ${event.blockedURI || '—'}`;
  byId('log').prepend(entry);
  updateMonitor();
  const test = violations[directive];
  if (!runTests || !test || (test === 'inline' && event.blockedURI !== 'inline')) return;
  if (event.disposition === 'report') {
    result(
      test,
      test === 'inline' && document.documentElement.dataset.inlineRan ? '実行・違反' : '違反を検出',
      'warn',
    );
  } else if (event.disposition === 'enforce') {
    result(test, 'ブロック', 'denied');
  }
});

function probe() {
  if (document.documentElement.dataset.inlineRan && byId('inline').className === 'result') {
    result('inline', '実行', 'ok');
  }
  const base = document.createElement('base');
  base.href = '/lab-only/';
  document.head.append(base);
  // Chromium は拒否された base を削除すると、空の URL でもう一度 CSP を判定する。
  // 実際に基準 URL が変わった場合だけ元に戻す。
  if (document.baseURI === base.href) {
    base.remove();
    result('base', '変更', 'ok');
  }

  const obj = document.createElement('object');
  obj.className = 'probe';
  obj.setAttribute('aria-hidden', 'true');
  obj.tabIndex = -1;
  obj.addEventListener('load', () => {
    if (obj.contentDocument?.documentElement.localName === 'svg') result('object', '読込成功', 'ok');
    obj.remove();
  });
  obj.data = '/assets/shield.svg';
  document.body.append(obj);
  setTimeout(() => {
    obj.remove();
    for (const id of ['inline', 'base', 'object']) {
      if (byId(id).className === 'result') result(id, '判定不可', 'unknown');
    }
  }, 3000);
}
updateMonitor();
if (runTests) {
  // 通常の再読み込みでは手動テストを繰り返さない。毎回新しい文書で判定する。
  history.replaceState(null, '', location.pathname);
  for (const id of ['inline', 'base', 'object']) byId(id).textContent = '判定中';
  document.addEventListener('DOMContentLoaded', probe, { once: true });
}

const validInputs = () => inputs.every((input) => input.validity.valid);
function dataRows() {
  return inputs.map((input) => {
    const row = input.closest('tr');
    return { name: row.cells[0].textContent, sum: Number(row.dataset.price) * input.valueAsNumber };
  });
}
function update() {
  const ok = validInputs();
  const rows = dataRows();
  const subtotal = rows.reduce((sum, row) => sum + row.sum, 0);
  document.querySelectorAll('.amount').forEach((cell, i) => {
    cell.textContent = inputs[i].validity.valid ? money(rows[i].sum) : '—';
  });
  byId('sub').textContent = ok ? money(subtotal) : '—';
  byId('tax').textContent = ok ? money(subtotal / 10) : '—';
  byId('total').textContent = ok ? money((subtotal * 11) / 10) : '—';
  for (const id of ['admin', 'preview']) {
    const a = byId(id);
    a.setAttribute('aria-disabled', String(!ok));
    a.search = ok ? '?q=' + values().join(',') : '';
  }
  if (!ok) return feedback('数量は 1〜99 の整数で入力してください');
  const quantities = values();
  const persisted = storeQuantities(storageKey, quantities);
  // ストレージを使えないときは、プレビューと同じ方法で数量だけを渡す。
  for (const link of document.querySelectorAll('nav a')) {
    link.setAttribute('href', link.pathname + (persisted ? '' : '?q=' + quantities.join(',')));
  }
  if (!persisted) return feedback(unavailable);
  const current = JSON.stringify(quantities);
  const saved = readQuantities(draftKey);
  feedback(
    JSON.stringify(saved) === current
      ? 'このタブに保存済み'
      : current === JSON.stringify(original.map(Number)) && !saved
        ? '数量を変更して保存できます'
        : '未保存の変更があります',
  );
}
function check() {
  const bad = inputs.find((input) => !input.validity.valid);
  if (bad) bad.reportValidity();
  return !bad;
}

async function saveDraft() {
  if (!check() || byId('save').disabled) return;
  byId('save').disabled = true;
  feedback('保存中…');
  try {
    const res = await fetch('/api/draft', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quantities: values() }),
    });
    if (!res.ok) throw Error();
    const { quantities } = await res.json();
    if (!storeQuantities(draftKey, quantities)) {
      activity('下書きの保存　失敗');
      return feedback(unavailable);
    }
    update();
    activity('下書きの保存　成功');
    if (JSON.stringify(values()) === JSON.stringify(quantities))
      feedback('このタブに下書きを保存しました');
  } catch {
    activity('下書きの保存　失敗');
    feedback('保存できませんでした。接続と違反ログを確認してください');
  } finally {
    byId('save').disabled = false;
  }
}
// Before と Report-Only では HTML の onclick が同じ関数を呼ぶ。
if (mode === 'after') byId('save').addEventListener('click', saveDraft);
for (const id of ['preview', 'admin']) {
  byId(id).addEventListener('click', (event) => {
    if (!check()) event.preventDefault();
  });
}
byId('guideButton').onclick = () => byId('guide').showModal();
byId('headers').onclick = () => byId('policy').showModal();
byId('retest').disabled = false;
byId('retest').onclick = () => {
  if (!check() || byId('save').disabled) return;
  const query = storeQuantities(storageKey, values()) ? '' : '&q=' + values().join(',');
  location.replace(location.pathname + '?probe=1' + query + '#tests');
};
byId('reset').onclick = () => {
  try {
    sessionStorage.removeItem(storageKey);
    sessionStorage.removeItem(draftKey);
  } catch {
    // ストレージにアクセスできなくても初期画面へ戻す。
  }
  inputs.forEach((input, i) => {
    input.value = original[i];
  });
  location.replace(location.pathname);
};
function view(chart) {
  byId('detail').hidden = chart;
  byId('graph').hidden = !chart;
  byId('lines').setAttribute('aria-pressed', String(!chart));
  byId('stats').setAttribute('aria-pressed', String(chart));
}
let chartReady;
let chartVersion = 0;
function loadChart() {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = '/assets/chart.js';
    script.onload = resolve;
    script.onerror = (event) => {
      chartReady = null;
      reject(event);
    };
    document.head.append(script);
  });
}
byId('lines').onclick = () => {
  chartVersion++;
  view(false);
};
byId('stats').onclick = async () => {
  if (!check()) return;
  const version = ++chartVersion;
  view(true);
  byId('graph').textContent = '集計中…';
  try {
    await (chartReady ??= loadChart());
    if (version !== chartVersion) return;
    // Worker が逆順で完了しても、最新の結果だけをまとめて表示する。
    const fragment = document.createDocumentFragment();
    await window.drawChart(fragment, dataRows());
    if (version !== chartVersion) return;
    byId('graph').replaceChildren(fragment);
    activity('集計グラフ　表示成功');
  } catch {
    if (version !== chartVersion) return;
    activity('集計グラフ　表示失敗');
    byId('graph').textContent = '集計できません。スクリプトと Worker の読み込みを確認してください。';
  }
};
// 管理画面から指定された数量は、サーバーが検証して HTML に反映済み。
const stored = params.has('q') ? null : readQuantities(storageKey);
inputs.forEach((input, i) => {
  if (stored) input.value = stored[i];
  input.addEventListener('input', update);
});
update();
