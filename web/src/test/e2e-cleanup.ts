import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join, resolve, sep } from 'node:path'

/** E2E 专用临时目录前缀：只有本运行创建的目录允许删除。 */
export const E2E_TMP_PREFIX = 'reviewflow-e2e-'

/**
 * 判定一个路径是否允许被 E2E 递归删除：
 * 必须位于系统临时目录内，且目录名带本次运行的前缀。
 * 防止环境变量误指向任意目录（如家目录、仓库目录）时被 rmSync -r 清空。
 */
export function isSafeToRemove(target: string): boolean {
  const resolved = resolve(target)
  const tmp = resolve(tmpdir())
  if (!isAbsolute(resolved)) return false
  if (resolved !== tmp && !resolved.startsWith(tmp + sep)) return false
  const base = resolved.split(sep).at(-1) ?? ''
  return base.startsWith(E2E_TMP_PREFIX)
}

/** 仅当 isSafeToRemove 通过时才递归删除；否则抛错而不是删掉任意外部目录。 */
export function safeRm(target: string): void {
  if (!isSafeToRemove(target)) {
    throw new Error(`拒绝删除非本次运行创建的临时目录：${target}`)
  }
  rmSync(target, { recursive: true, force: true })
}

/** 在系统临时目录下创建本次运行独占的目录（自动带安全前缀）。 */
export function makeRunDir(): string {
  return mkdtempSync(join(tmpdir(), E2E_TMP_PREFIX))
}
