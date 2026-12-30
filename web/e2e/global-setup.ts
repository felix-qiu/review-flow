import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'

// E2E 全部使用临时仓库 / 临时配置 / 临时状态目录，绝不触碰真实 USRemote 项目配置。
// dataDir 由 playwright.config.ts 用 makeRunDir() 创建（本次运行独占）。
const dataDir = process.env.REVIEWFLOW_E2E_DATA!
  ?? (() => { throw new Error('REVIEWFLOW_E2E_DATA 未设置（应由 playwright.config 创建）') })()

export default function globalSetup() {
  // webServer 可能先于 globalSetup 启动：确保服务端数据目录存在，避免 projects.json 写入 ENOENT。
  mkdirSync(join(dataDir, 'app'), { recursive: true, mode: 0o700 })
  mkdirSync(join(dataDir, 'sandbox'), { recursive: true, mode: 0o700 })
  const sandbox = realpathSync(join(dataDir, 'sandbox'))
  const repo = join(sandbox, 'repo')
  const repoB = join(sandbox, 'repo-b')
  const state = join(sandbox, 'state')
  const stateB = join(sandbox, 'state-b')
  for (const dir of [repo, repoB, state, stateB]) {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
  }
  execFileSync('git', ['init', '-q', repo])
  execFileSync('git', ['init', '-q', repoB])

  const configA = join(sandbox, 'review-a.jsonc')
  const configB = join(sandbox, 'review-b.jsonc')
  const original = '{\n  // E2E 临时配置\n  "mode": "off",\n  "formal_review": {"enabled": false, "max_rounds": 3},\n  "roles": {"pre": ["pi"]}\n}\n'
  writeFileSync(configA, original, { mode: 0o600 })
  writeFileSync(configB, original, { mode: 0o600 })

  // 在项目A的状态目录里初始化一个真实任务（经真实审核 CLI）
  const enginePath = process.env.REVIEWFLOW_TEST_ENGINE
  if (!enginePath) throw new Error('E2E 需要 REVIEWFLOW_TEST_ENGINE 指向已验证的 review.py')
  const taskId = execFileSync('python3',
    [enginePath, '--repo', repo, '--config', configA, '--state-dir', state, 'init', '--risk', 'R2'],
    { encoding: 'utf8' }).trim()

  process.env.REVIEWFLOW_E2E_TASK_ID = taskId
  process.env.REVIEWFLOW_E2E_SANDBOX = sandbox
}
