'use strict';
const run = document.body.dataset.run;
const rows = new Map(Array.from(document.querySelectorAll('.case'), (row) => [row.dataset.name, row]));
const frames = new Map();
let filter = 'all';

function refresh() {
  let visible = 0;
  for (const row of rows.values()) {
    const { kind, state } = row.dataset;
    const show = filter === 'all' || kind === filter || (filter === 'unknown' && state === 'unknown');
    row.hidden = !show;
    if (show) visible++;
  }
  document.querySelector('#empty').hidden = visible > 0;
  for (const kind of ['violation', 'effect']) {
    const group = [...rows.values()].filter((row) => row.dataset.kind === kind);
    const observed = group.filter((row) => row.dataset.state === 'observed').length;
    document.querySelector('#total-' + kind).textContent =
      `${observed} / ${group.length} ${kind === 'violation' ? '検出' : '確認'}`;
  }
}

function display(name, state, label, info) {
  const row = rows.get(name);
  if (!row || row.dataset.kind === 'reference' || row.dataset.state === 'observed') return;
  row.dataset.state = state;
  const badge = row.querySelector('.result');
  badge.className =
    'result ' + (state === 'observed' ? (row.dataset.kind === 'violation' ? 'denied' : 'ok') : 'warn');
  badge.textContent = label;
  row.querySelector('.evidence').textContent = info;
  refresh();
}
function violation(name, directive, uri) {
  if (directive && directive === rows.get(name).dataset.effective) {
    display(name, 'observed', '違反検出', `${directive} · enforce · ${uri || '—'}`);
  }
}
document.querySelectorAll('[data-show]').forEach((button) => {
  button.addEventListener('click', () => {
    filter = button.dataset.show;
    for (const b of document.querySelectorAll('[data-show]'))
      b.setAttribute('aria-pressed', String(b === button));
    refresh();
  });
});

// 子文書の判定は、作成したフレームと送信元の両方が一致した場合だけ採用する。
window.addEventListener('message', (event) => {
  const name = event.data?.probeName;
  if (!frames.has(name) || frames.get(name).contentWindow !== event.source) return;
  if (name === 'sandbox') {
    if (event.origin === 'null' && event.data.opaque)
      display(name, 'observed', '権限制限', '子文書の origin は null です。');
    return;
  }
  if (event.origin !== location.origin) return;
  const { directive, uri, unsupported } = event.data;
  if (unsupported)
    return display(name, 'unknown', '未対応', 'この環境で Trusted Types API を確認できません。');
  if (name === 'upgrade-insecure-requests') {
    if (directive === 'img-src' && uri?.startsWith('https://csp-lab.invalid')) {
      display(name, 'observed', 'HTTPS 化', `img-src が拒否した URL は ${uri} です。`);
    } else if (directive === 'img-src') {
      display(name, 'unknown', '未確認', `観測した URL は ${uri || '不明'} です。`);
    }
    return;
  }
  violation(name, directive, uri);
});

// manifest はトップレベルの文書で試す。通常の fetch では connect-src の判定になる。
document.addEventListener('securitypolicyviolation', (e) => {
  if (e.isTrusted && e.disposition === 'enforce')
    violation('manifest-src', e.effectiveDirective, e.blockedURI);
});
const manifest = document.createElement('link');
manifest.rel = 'manifest';
manifest.href = '/lab/app.webmanifest';
document.head.append(manifest);

for (const [name, row] of rows) {
  if (row.dataset.kind === 'reference' || name === 'manifest-src') continue;
  const child = document.createElement('iframe');
  child.className = 'probe';
  child.title = name;
  child.tabIndex = -1;
  child.setAttribute('aria-hidden', 'true');
  child.src = `/lab/probe/${run}/${name}`;
  frames.set(name, child);
  document.body.append(child);
}
refresh();
const reports = ['frame-ancestors', 'report-to', 'report-uri'];
async function receipts(attempt = 0) {
  try {
    const response = await fetch('/lab/receipt/' + run);
    if (response.ok) {
      for (const name of await response.json()) {
        if (name === 'frame-ancestors')
          display(name, 'observed', '違反検出', 'frame-ancestors · enforce · 子文書の拒否報告を受信');
        if (name === 'report-uri' || name === 'report-to')
          display(name, 'observed', '報告受信', 'img-src · enforce の報告をサーバーで受信しました。');
      }
    }
  } catch {
    /* 受信を確認できなければ成功にしない */
  }
  if (reports.every((name) => rows.get(name).dataset.state === 'observed')) return;
  if (attempt < 30) setTimeout(() => receipts(attempt + 1), 2000);
  else
    for (const name of reports)
      display(name, 'unknown', '未確認', '時間内に対応する報告を確認できませんでした。');
}
receipts();
setTimeout(() => {
  for (const [name, row] of rows) {
    if (row.dataset.state) continue;
    if (reports.includes(name))
      display(name, 'unknown', '受信待ち', '受信を確認中です。約1分間待ちます。');
    else
      display(
        name,
        'unknown',
        '未確認',
        '対応するイベントまたは動作を確認できません。未対応と許可は区別できません。',
      );
  }
}, 5000);
