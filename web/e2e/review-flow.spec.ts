import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const sandbox = process.env.REVIEWFLOW_E2E_SANDBOX!
const taskId = process.env.REVIEWFLOW_E2E_TASK_ID!
const configA = join(sandbox, 'review-a.jsonc')
const ORIGINAL = '{\n  // E2E 临时配置\n  "mode": "off",\n  "formal_review": {"enabled": false, "max_rounds": 3},\n  "roles": {"pre": ["pi"]}\n}\n'

const base = 'http://127.0.0.1:4177'
let token = ''
async function api(path: string, method = 'GET', body?: unknown) {
  if (!token) {
    token = (await (await fetch(base + '/api/session')).json()).token
  }
  const res = await fetch(base + '/api/' + path, {
    method,
    headers: { 'X-ReviewFlow-Token': token, Origin: 'http://127.0.0.1:4177',
      ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const value = await res.json()
  if (!res.ok) throw new Error(`${path} [${res.status}]: ${JSON.stringify(value)}`)
  return value
}

const engine = process.env.REVIEWFLOW_TEST_ENGINE!
const cli = (...args: string[]) => execFileSync('python3',
  [engine, '--repo', join(sandbox, 'repo'), '--config', configA,
    '--state-dir', join(sandbox, 'state'), ...args], { encoding: 'utf8' }).trim()


test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => console.log('PAGEERROR:', e.message))
})

test.describe.serial('ReviewFlow M7 关键路径', () => {
  let projectA = ''
  let projectB = ''

  test('准备：通过 API 绑定两个临时项目', async () => {
    const a = await api('projects', 'POST', {
      name: 'E2E-A', root: join(sandbox, 'repo'), enginePath: engine,
      configPath: configA, statePath: join(sandbox, 'state'),
    })
    const b = await api('projects', 'POST', {
      name: 'E2E-B', root: join(sandbox, 'repo-b'), enginePath: engine,
      configPath: join(sandbox, 'review-b.jsonc'), statePath: join(sandbox, 'state-b'),
    })
    projectA = a.id
    projectB = b.id
    expect(projectA).toBeTruthy()
    expect(projectB).toBeTruthy()
  })

  test('项目切换：侧边栏切换后配置页跟随目标项目', async ({ page }) => {
    await page.addInitScript((id) => localStorage.setItem('rf-project', id), projectA)
    await page.goto('/#/workflow')
    await expect(page.getByRole('dialog')).toBeHidden()
    // 切到项目B
    await page.getByRole('button', { name: /E2E-A/ }).first().click()
    await page.getByRole('menuitem', { name: 'E2E-B' }).or(page.getByRole('button', { name: 'E2E-B' })).first().click()
    await expect(page.getByText('E2E-B').first()).toBeVisible()
    // 配置页应显示项目B的配置文件路径
    await page.goto('/#/config')
    await expect(page.getByText('review-b.jsonc').first()).toBeVisible({ timeout: 10_000 })
  })

  test('任务覆盖：作用于查询出的任务本身', async ({ page }) => {
    await page.addInitScript((id) => localStorage.setItem('rf-project', id), projectA)
    await page.goto('/#/tasks')
    await page.waitForResponse((r) => r.url().includes('/config') && r.status() === 200)
    await page.getByPlaceholder('32 位 Task ID').fill(taskId)
    await page.getByRole('button', { name: '查询任务' }).click()
    await expect(page.getByText(taskId)).toBeVisible({ timeout: 10_000 })
    // 输入框改成另一段文本（未查询），再在卡片上切换覆盖
    await page.getByPlaceholder('32 位 Task ID').fill('f'.repeat(32))
    await page.getByRole('combobox', { name: 'pre 任务覆盖' }).click()
    await page.getByRole('option', { name: 'OFF' }).click()
    await expect(page.getByText('任务覆盖已通过审核 CLI 更新。')).toBeVisible({ timeout: 10_000 })
    // 用真实 CLI 确认覆盖写到了正确任务（source=task 且 pre 被停用）
    const state = JSON.parse(cli('status', taskId)) as {
      stages: Record<string, { enabled: boolean; source: string }>
    }
    expect(state.stages.pre.source).toBe('task')
    expect(state.stages.pre.enabled).toBe(false)
  })

  test('草稿编辑 → 差异确认 → 保存 → 恢复', async ({ page }) => {
    await page.addInitScript((id) => localStorage.setItem('rf-project', id), projectA)
    writeFileSync(configA, ORIGINAL)
    await page.goto('/#/config')
    const textarea = page.getByRole('textbox', { name: '配置文件内容' })
    await expect(textarea).toBeVisible({ timeout: 10_000 })
    await textarea.fill(ORIGINAL.replace('"mode": "off"', '"mode": "observe"'))
    await page.getByRole('button', { name: '预览并保存' }).click()
    // 差异预览必须显示真实的 +/- 变更
    await expect(page.getByText('保存前检查差异')).toBeVisible()
    await expect(page.locator('pre')).toContainText('"mode": "observe"')
    await page.getByRole('button', { name: '确认保存' }).click()
    await expect(page.getByText('已写入实际配置文件，原版本已备份。')).toBeVisible({ timeout: 10_000 })
    expect(readFileSync(configA, 'utf8')).toContain('"observe"')

    // 恢复备份
    await page.getByRole('button', { name: '预览恢复' }).first().click()
    await expect(page.getByText('预览恢复')).toBeVisible()
    await page.getByRole('button', { name: '恢复备份' }).click()
    await expect(page.getByText('已恢复配置，并备份恢复前的版本。')).toBeVisible({ timeout: 10_000 })
    expect(readFileSync(configA, 'utf8')).toContain('"off"')
  })

  test('历史刷新：任务列表与详情可加载并重新加载', async ({ page }) => {
    await page.addInitScript((id) => localStorage.setItem('rf-project', id), projectA)
    await page.goto('/#/history')
    await expect(page.getByText(taskId)).toBeVisible({ timeout: 10_000 })
    await page.getByText(taskId).first().click()
    await expect(page.getByText('任务概览')).toBeVisible({ timeout: 10_000 })
    await page.getByRole('button', { name: '重新加载' }).click()
    // 刷新后详情仍应保留（不再被循环清空）
    await expect(page.getByText('任务概览')).toBeVisible({ timeout: 10_000 })
  })

  test('异常恢复：外部修改配置后保存被 409 拒绝，不得提示成功', async ({ page }) => {
    await page.addInitScript((id) => localStorage.setItem('rf-project', id), projectA)
    await page.goto('/#/config')
    const textarea = page.getByRole('textbox', { name: '配置文件内容' })
    await expect(textarea).toBeVisible({ timeout: 10_000 })
    await textarea.fill(ORIGINAL + '\n// 本地草稿\n')
    // 在预览之前外部修改真实文件 → revision 过期
    writeFileSync(configA, ORIGINAL.replace('"mode": "off"', '"mode": "observe"'))
    await page.getByRole('button', { name: '预览并保存' }).click()
    await expect(page.getByText('配置已被外部修改，请重新加载后检查差异。')).toBeVisible({ timeout: 10_000 })
    // 不得出现成功提示
    await expect(page.getByText('已写入实际配置文件')).toBeHidden()
    // 恢复路径：重新加载后可再次正常编辑保存
    await page.reload()
    const fresh = page.getByRole('textbox', { name: '配置文件内容' })
    await expect(fresh).toBeVisible({ timeout: 10_000 })
    await fresh.fill(ORIGINAL)
    await page.getByRole('button', { name: '预览并保存' }).click()
    await page.getByRole('button', { name: '确认保存' }).click()
    await expect(page.getByText('已写入实际配置文件，原版本已备份。')).toBeVisible({ timeout: 10_000 })
  })
})
