import { test, expect } from '@playwright/test';

const selectors = (name) => `.case[data-name="${name}"]`;
const expected = [
  'child-src',
  'connect-src',
  'default-src',
  'font-src',
  'frame-src',
  'img-src',
  'media-src',
  'object-src',
  'script-src',
  'script-src-attr',
  'script-src-elem',
  'style-src',
  'style-src-attr',
  'style-src-elem',
  'worker-src',
  'base-uri',
  'form-action',
  'require-trusted-types-for',
  'trusted-types',
];
const fallback = {
  'default-src': 'img-src',
  'child-src': 'frame-src',
  'style-src': 'style-src-elem',
  'script-src': 'script-src-elem',
};

test('各文書のブラウザイベントと表示を照合し、フォールバックを区別する', async ({ page }) => {
  await page.addInitScript(() => {
    window.observed = [];
    document.addEventListener('securitypolicyviolation', (e) => {
      if (e.isTrusted && e.disposition === 'enforce') window.observed.push(e.effectiveDirective);
    });
  });
  await page.goto('/');
  await expect(page.locator('.case')).toHaveCount(30);
  await expect(page.locator('.case[data-kind=reference]')).toHaveCount(5);
  for (const name of expected) {
    const row = page.locator(selectors(name));
    const directive = fallback[name] ?? name;
    await expect(row, name).toHaveAttribute('data-state', 'observed');
    const child = page.frame({ url: new RegExp('/lab/probe/[a-f0-9]+/' + name + '$') });
    expect(child, name).not.toBeNull();
    expect(await child.evaluate(() => window.observed), name).toContain(directive);
    await expect(row.locator('.evidence')).toContainText(directive + ' · enforce');
  }
  await expect(page.locator(selectors('sandbox') + ' .result')).toHaveText('権限制限');

  // マニフェストはブラウザが遅延取得するため、開発者ツールと同じ取得操作を行う。
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.getAppManifest');
  await expect(page.locator(selectors('manifest-src'))).toHaveAttribute('data-state', 'observed');
  expect(await page.evaluate(() => window.observed)).toContain('manifest-src');
  await expect(page.locator(selectors('frame-ancestors'))).toHaveAttribute('data-state', 'observed', {
    timeout: 12000,
  });
  await expect(page.locator('#total-violation')).toContainText('21 / 21');
  await expect(page.locator(selectors('report-uri'))).toHaveAttribute('data-state', 'observed');
});

test('報告を受信できなければ未確認のままにし、解説項目も成功に数えない', async ({ page }) => {
  await page.route('**/lab/receipt/**', (route) => route.abort());
  await page.goto('/');
  await expect(page.locator(selectors('frame-ancestors'))).toHaveAttribute('data-state', 'unknown', {
    timeout: 10000,
  });
  for (const name of ['report-uri', 'report-to']) {
    await expect(page.locator(selectors(name))).toHaveAttribute('data-state', 'unknown');
  }
  await page.locator('[data-show=reference]').click();
  await expect(page.locator('.case:visible')).toHaveCount(5);
  await expect(page.locator('.case:visible[data-state=observed]')).toHaveCount(0);
  await page.locator('[data-show=unknown]').click();
  await expect(page.locator(selectors('frame-ancestors'))).toBeVisible();
  await page.getByRole('link', { name: /請求書で比較/ }).click();
  await expect(page.locator('#count')).toHaveText('0');
});
