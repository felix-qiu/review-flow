import { safeRm } from '../src/test/e2e-cleanup'

export default function globalTeardown() {
  // 只删除本次运行创建的临时目录；非安全路径直接抛错而不是递归删除（M7-R2 修复）。
  const dataDir = process.env.REVIEWFLOW_E2E_DATA
  if (dataDir) safeRm(dataDir)
}
