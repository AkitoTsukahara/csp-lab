import { test, expect } from '@playwright/test';

test('スクリプトが作った違反イベントで件数や判定が変わらない', async ({ page }) => {
  await page.goto('/before?probe=1');
  await expect(page.locator('#object')).toHaveText('読込成功');
  await page.evaluate(() => {
    // このテストだけで合成イベントを使い、インスペクターが無視することを確認する。
    document.dispatchEvent(
      new SecurityPolicyViolationEvent('securitypolicyviolation', {
        effectiveDirective: 'object-src',
        disposition: 'enforce',
        blockedURI: new URL('/assets/shield.svg', location.href).href,
      }),
    );
  });
  await expect(page.locator('#count')).toHaveText('0');
  await expect(page.locator('#log li')).toHaveCount(0);
  await expect(page.locator('#object')).toHaveText('読込成功');
  await expect(page.locator('#activity li')).toHaveCount(3);
});

test('Before の管理画面でプレビューと編集画面の数量・金額が一致する', async ({ page, context }) => {
  await page.goto('/before');
  await page.getByLabel('Web サイト設計の数量').fill('2');
  const opened = context.waitForEvent('page');
  await page.locator('#admin').click();
  const admin = await opened;
  const frame = admin.frameLocator('iframe');
  await expect(frame.locator('#total')).toHaveText('¥456,500');
  await admin.getByRole('link', { name: '編集画面' }).click();
  const input = frame.getByLabel('Web サイト設計の数量');
  await expect(input).toHaveValue('2');
  await expect(frame.locator('#total')).toHaveText('¥456,500');

  // 子フレーム内に別の数量が残っていても、管理画面の URL を優先する。
  await input.fill('3');
  await admin.getByRole('link', { name: 'プレビュー' }).click();
  await expect(frame.locator('#total')).toHaveText('¥456,500');
  await admin.getByRole('link', { name: '編集画面' }).click();
  await expect(input).toHaveValue('2');
  await expect(frame.locator('#total')).toHaveText('¥456,500');
});

test('ストレージが拒否されても編集・集計・モード変更・リセットが動く', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, 'sessionStorage', {
      get() {
        throw new DOMException('Storage disabled', 'SecurityError');
      },
    });
  });
  await page.goto('/after');
  await page.getByLabel('Web サイト設計の数量').fill('2');
  await expect(page.locator('#total')).toHaveText('¥456,500');
  await expect(page.locator('#preview')).toHaveAttribute('href', /\?q=2,3,2$/);
  await page.locator('#stats').click();
  await expect(page.locator('#graph label').first()).toContainText('¥160,000');
  await page.locator('#save').click();
  await expect(page.locator('#activity')).toContainText('下書きの保存　失敗');
  await expect(page.locator('#feedback')).toContainText('ストレージ');
  await expect(page.locator('#save')).toBeEnabled();
  await page.getByRole('link', { name: 'Before' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'before');
  await expect(page.locator('#total')).toHaveText('¥456,500');
  await page.locator('#retest').click();
  await expect(page.locator('#inline')).toHaveText('実行');
  await expect(page.locator('#total')).toHaveText('¥456,500');
  await page.locator('#reset').click();
  await expect(page.locator('#total')).toHaveText('¥368,500');
  expect(errors).toEqual([]);
});

test('下書きの書き込みだけが失敗したときは保存成功と表示しない', async ({ page }) => {
  await page.goto('/after');
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'csp-lab-v1-saved') throw new DOMException('Full', 'QuotaExceededError');
      return write.call(this, key, value);
    };
  });
  await page.locator('#save').click();
  await expect(page.locator('#feedback')).toContainText('ストレージ');
  await expect(page.locator('#activity li')).toHaveText(['下書きの保存　失敗']);
  await expect(page.locator('#save')).toBeEnabled();
});

test('古い集計が後から完了しても最新のグラフを上書きしない', async ({ page }) => {
  await page.goto('/after');
  await page.evaluate(() => {
    // 計算は実際の Worker に任せ、最初の結果だけを保留する。
    const RealWorker = window.Worker;
    window.Worker = class extends RealWorker {
      constructor(...args) {
        super(...args);
        window.Worker = RealWorker;
        this.addEventListener(
          'message',
          (event) => {
            event.stopImmediatePropagation();
            window.releaseFirstResult = () => this.onmessage(event);
          },
          { once: true },
        );
      }
    };
  });
  await page.locator('#stats').click();
  await expect.poll(() => page.evaluate(() => typeof window.releaseFirstResult)).toBe('function');
  await page.locator('#lines').click();
  await page.getByLabel('Web サイト設計の数量').fill('2');
  await page.locator('#stats').click();
  const first = page.locator('#graph label').first();
  await expect(first).toContainText('¥160,000（38.6%）');
  await page.evaluate(() => window.releaseFirstResult());
  await expect(first).toContainText('¥160,000（38.6%）');
  await expect(page.locator('#activity li')).toHaveText(['集計グラフ　表示成功']);
});
