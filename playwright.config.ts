import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'

const installedBrowser = 'C:/Users/32797/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe'

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  workers: 2,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  timeout: 40_000,
  use: {
    baseURL: 'http://127.0.0.1:5173',
    viewport: { width: 1440, height: 1000 },
    colorScheme: 'light',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: existsSync(installedBrowser) ? { executablePath: installedBrowser } : {},
  },
  webServer: [{
    command: 'npm run dev -- --port 5173',
    url: 'http://127.0.0.1:5173',
    env: { VITE_NOTES_API_URL: 'http://127.0.0.1:8787' },
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  }, {
    command: 'npm run notes:test-server',
    url: 'http://127.0.0.1:8787/v1/health',
    reuseExistingServer: !process.env.CI,
    timeout: 90_000,
  }],
})
