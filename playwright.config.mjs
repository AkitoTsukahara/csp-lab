import { defineConfig } from '@playwright/test';

// 手元で開いている 4173/4174 のサンプルとは別のプロセスで実行する。
const port = process.env.CSP_TEST_PORT || '5193';
const baseURL = 'http://127.0.0.1:' + port;

export default defineConfig({
  testDir: './e2e',
  workers: 1,
  reporter: 'list',
  use: {
    baseURL,
    browserName: 'chromium',
    bypassCSP: false,
    // Playwright 1.55 の DOM 記録が内部で base.href を設定し、base-uri 違反を増やす。
    // 操作履歴とスクリーンショットは失敗時に残す。
    trace: { mode: 'retain-on-failure', snapshots: false, screenshots: true },
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'node server.mjs',
    env: { PORT: port },
    port: Number(port),
    reuseExistingServer: false,
    timeout: 15000,
  },
});
