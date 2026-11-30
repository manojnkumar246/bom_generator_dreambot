import { defineConfig } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

mkdirSync('test-results', { recursive: true });

export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results/browser',
  workers: 1,
  timeout: 60000,
  use: {
    baseURL: 'http://127.0.0.1:18173',
    viewport: { width: 1440, height: 1000 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: [
    {
      command: '..\\.venv\\Scripts\\python.exe -m uvicorn backend.main:app --app-dir .. --host 127.0.0.1 --port 18080',
      url: 'http://127.0.0.1:18080/api/health',
      env: {
        DATABASE_URL: `sqlite:///${path.resolve('test-results', 'e2e.sqlite3')}`,
        BOM_UPLOAD_DIR: path.resolve('test-results', 'uploads'),
        PRODUCT_UPLOAD_DIR: path.resolve('test-results', 'product-uploads'),
        RFQ_DIR: path.resolve('test-results', 'rfqs'),
      },
    },
    {
      command: `"${process.execPath}" "${path.resolve('node_modules', 'vite', 'bin', 'vite.js')}" --port 18173 --strictPort`,
      url: 'http://127.0.0.1:18173',
      env: { API_PROXY_TARGET: 'http://127.0.0.1:18080' },
    },
  ],
});
