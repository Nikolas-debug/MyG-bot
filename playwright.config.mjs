// Layout checks in a real browser. Run: npx playwright test
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:8788', screenshot: 'off', trace: 'off', video: 'off' },
  // wrangler dev serves clean URLs and 404 pages exactly like production
  webServer: { command: 'node build.mjs && npx wrangler dev --port 8788', url: 'http://127.0.0.1:8788/en/', reuseExistingServer: true, timeout: 120_000 },
});
