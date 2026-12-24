import { test, expect } from '@playwright/test';

// ページの表示とは独立に、ブラウザ自身が送出したイベントを発生順に記録する。
// テストコードから違反イベントを発火したり、CSP ヘッダーを書き換えたりしない。
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.observed = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      if (!event.isTrusted) return;
      const { effectiveDirective, disposition, blockedURI } = event;
      window.observed.push({ directive: effectiveDirective, disposition, blockedURI });
    });
  });
});

async function expectLog(page, expected) {
  const events = () => page.evaluate(() => window.observed);
  // base-uri と object-src の到着順には依存しない。
  await expect
    .poll(async () => {
      const entries = await events();
      return entries.map((e) => e.directive + '/' + e.disposition).sort();
    })
    .toEqual([...expected].sort());
  const observed = await events();
  // デモが試した URL の拒否だけが1回発生する。空の URL の通知も見逃さない。
  const baseTargets = observed.filter((e) => e.directive === 'base-uri').map((e) => e.blockedURI);
  expect(baseTargets).toEqual(
    expected.includes('base-uri/enforce') ? [new URL('/lab-only/', page.url()).href] : [],
  );
  const rows = observed
    .reverse()
    .map((e) => [e.directive, e.disposition, e.blockedURI || '—'].join('  ·  '));
  await expect(page.locator('#log li')).toHaveText(rows);
  await expect(page.locator('#count')).toHaveText(String(rows.length));
}

async function runTests(page) {
  await Promise.all([
    page.waitForEvent('load'),
    page.getByRole('button', { name: '動作テストを実行' }).click(),
  ]);
}

const blocked = ['base-uri/enforce', 'object-src/enforce'];
const cases = [
  { mode: 'before', inline: '実行', events: [] },
  { mode: 'report', inline: '実行・違反', events: [...blocked, 'script-src-elem/report'] },
  { mode: 'after', inline: 'ブロック', events: [...blocked, 'script-src-elem/enforce'] },
];

for (const { mode, inline, events } of cases) {
  test(mode + ' のテスト結果、保存と集計、違反の種別・件数が一致する', async ({ page }) => {
    const errors = [];
    const saves = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (req) => {
      if (req.method() === 'POST' && new URL(req.url()).pathname === '/api/draft')
        saves.push(req.postDataJSON());
    });
    const response = await page.goto('/' + mode);
    const headers = response.headers();
    expect(Boolean(headers['content-security-policy'])).toBe(mode !== 'before');
    expect(Boolean(headers['content-security-policy-report-only'])).toBe(mode === 'report');
    for (const id of ['inline', 'base', 'object']) {
      await expect(page.locator('#' + id)).toHaveText('未実行');
    }
    await expectLog(page, []);
    await expect(page.locator('#activity li')).toHaveCount(0);
    await expect(page.locator('base')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.dataset.inlineRan)).toBeUndefined();

    await page.locator('input[type=number]').first().fill('2');
    await expect(page.locator('#total')).toHaveText('¥456,500');
    const saved = page.waitForResponse(
      (r) => r.url().endsWith('/api/draft') && r.request().method() === 'POST',
    );
    await page.locator('#save').click();
    expect((await saved).status()).toBe(200);
    await expect(page.locator('#feedback')).toContainText('保存しました');
    await expect(page.locator('#activity')).toContainText('下書きの保存　成功');
    const afterSave = mode === 'report' ? ['script-src-attr/report'] : [];
    await expectLog(page, afterSave);

    await page.locator('#stats').click();
    await expect(page.locator('#graph progress')).toHaveCount(3);
    await expect(page.locator('#activity')).toContainText('集計グラフ　表示成功');
    expect(saves).toEqual([{ quantities: [2, 3, 2] }]);
    await expectLog(page, afterSave);

    await runTests(page);
    await expect(page.locator('#inline')).toHaveText(inline);
    await expect(page.locator('#base')).toHaveText(mode === 'before' ? '変更' : 'ブロック');
    await expect(page.locator('#object')).toHaveText(mode === 'before' ? '読込成功' : 'ブロック');
    expect(await page.evaluate(() => document.documentElement.dataset.inlineRan === 'yes')).toBe(
      mode !== 'after',
    );
    await expect(page.locator('#activity')).toContainText('オブジェクト');
    await expect(page.locator('#count')).toBeVisible();
    if (mode === 'before') {
      await expect(page.locator('#monitor')).toContainText('0件で正常');
      await expect(page.locator('#activity')).toBeVisible();
    }
    await expectLog(page, events);
    // Before ではテスト終了後に元へ戻り、ほかのモードでは変更自体が拒否される。
    expect(await page.evaluate(() => document.baseURI)).toBe(page.url());

    await expect(page.locator('#total')).toHaveText('¥456,500');
    await expect(page.locator('#feedback')).toContainText('保存済み');
    await expect(page.locator('#save')).toBeEnabled();
    await page.locator('#save').click();
    await expect(page.locator('#feedback')).toContainText('保存しました');
    await expectLog(page, [...events, ...afterSave]);
    expect(errors).toEqual([]);
  });
}

test('再テストでログを取り直し、モード変更で前ページの記録が残らない', async ({ page }) => {
  await page.goto('/report');
  await page.locator('#save').click();
  await expect(page.locator('#log')).toContainText('script-src-attr');
  await expect(page.locator('#feedback')).toContainText('保存しました');
  for (let pass = 0; pass < 2; pass++) {
    await runTests(page);
    await expectLog(page, cases[1].events);
    await expect(page.locator('base')).toHaveCount(1);
    expect(new URL(page.url()).search).toBe('');
  }
  await expect(page.locator('#activity')).not.toContainText('下書きの保存');
  await page.reload();
  await expectLog(page, []);
  await expect(page.locator('base')).toHaveCount(0);
  await page.locator('nav a[href="/before"]').click();
  await expect(page.locator('#object')).toHaveText('未実行');
  await expectLog(page, []);
  await expect(page.locator('#feedback')).toContainText('保存済み');
});

test('インスペクターの JS が届かない場合は正常な0件と区別できる', async ({ page }) => {
  await page.route('**/assets/invoice.js', (route) => route.abort());
  await page.goto('/before');
  await expect(page.locator('#count')).toHaveText('—');
  await expect(page.locator('#monitor')).toContainText('JavaScript の読み込み');
  await expect(page.locator('#inline')).toHaveText('未実行');
  await expect(page.locator('#retest')).toBeDisabled();
});
