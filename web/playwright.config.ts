import { defineConfig } from '@playwright/test'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { makeRunDir } from './src/test/e2e-cleanup'

const here = path.dirname(fileURLToPath(import.meta.url))

// 每次运行创建独占的临时目录（系统临时目录 + 安全前缀），
// 绝不清理环境变量或固定路径指向的任意外部目录（M7-R2 修复）。
const dataDir = makeRunDir()
process.env.REVIEWFLOW_E2E_DATA = dataDir

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  globalSetup: './e2e/global-setup.ts',
  globalTeardown: './e2e/global-teardown.ts',
  workers: 1,
  fullyParallel: false,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4177',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run build --prefix web && node server/index.js',
    cwd: path.resolve(here, '..'),
    port: 4177,
    reuseExistingServer: false,
    env: {
      REVIEWFLOW_PORT: '4177',
      REVIEWFLOW_DATA_DIR: dataDir + '/app',
    },
  },
})
