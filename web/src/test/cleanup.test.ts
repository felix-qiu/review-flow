import { describe, expect, test } from 'vitest'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { E2E_TMP_PREFIX, isSafeToRemove, safeRm } from './e2e-cleanup'

// M7-P2 回归：E2E setup/teardown 不得递归删除环境变量指向的任意外部目录。
describe('E2E 安全清理', () => {
  test('只允许删除系统临时目录内、带本次运行前缀的目录', () => {
    const runDir = join(tmpdir(), `${E2E_TMP_PREFIX}${Date.now()}`)
    mkdirSync(runDir, { recursive: true })
    writeFileSync(join(runDir, 'keep-check.txt'), 'x')
    expect(isSafeToRemove(runDir)).toBe(true)
    safeRm(runDir)
    expect(() => rmSync(runDir)).toThrow()

    // 危险路径一律拒绝
    expect(isSafeToRemove(tmpdir())).toBe(false)
    expect(isSafeToRemove('/')).toBe(false)
    expect(isSafeToRemove('/Users/micky')).toBe(false)
    expect(isSafeToRemove(join(process.cwd(), 'web'))).toBe(false)
    // 临时目录内但不带前缀（可能是别的工具的目录）
    const foreign = join(tmpdir(), 'some-other-tool')
    expect(isSafeToRemove(foreign)).toBe(false)
    expect(() => safeRm(foreign)).toThrow(/拒绝删除/)
  })
})
