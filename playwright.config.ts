import { defineConfig } from '@playwright/test';
import chromium from '@sparticuz/chromium';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';
let launchOptions = {};
if (process.env.PACKAGED_CHROMIUM === '1') {
  mkdirSync('/tmp/kotalabs-browser-libs', { recursive: true });
  writeFileSync(
    '/tmp/kotalabs-browser-libs.tar',
    brotliDecompressSync(readFileSync('node_modules/@sparticuz/chromium/bin/al2023.tar.br')),
  );
  execFileSync('tar', ['xf', '/tmp/kotalabs-browser-libs.tar', '-C', '/tmp/kotalabs-browser-libs']);
  launchOptions = {
    executablePath: await chromium.executablePath(),
    args: chromium.args,
    env: {
      ...process.env,
      LD_LIBRARY_PATH: `/tmp/kotalabs-browser-libs/lib:${process.env.LD_LIBRARY_PATH || ''}`,
    },
  };
}
export default defineConfig({
  testDir: './tests',
  timeout: 60000,
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: process.env.TEST_URL || 'http://localhost:5190',
    viewport: { width: 1366, height: 1024 },
    launchOptions,
  },
  webServer: {
    command:
      process.env.TEST_BUILT_PWA === '1'
        ? 'npm run preview -- --port 5190'
        : 'VITE_SUPABASE_URL=https://notebook-test.supabase.co VITE_SUPABASE_ANON_KEY=test-public-key VITE_MEASUREMENTS_API_URL=https://photos.test npm run dev -- --port 5190',
    url: 'http://localhost:5190',
    reuseExistingServer: !process.env.CI,
  },
  reporter: 'list',
});
