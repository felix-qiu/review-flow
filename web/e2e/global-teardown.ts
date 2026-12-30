import { rmSync } from 'node:fs'

export default function globalTeardown() {
  const dataDir = process.env.REVIEWFLOW_E2E_DATA || '/tmp/reviewflow-e2e'
  rmSync(dataDir, { recursive: true, force: true })
}
