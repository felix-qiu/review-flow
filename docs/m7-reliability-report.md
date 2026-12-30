# M7 工程可靠性专项整改报告

基线：`4d8ffdc2b496a277fcef033f522218cbd01c18a7`（main）· 审核：REQUEST_CHANGES
状态：**Draft PR — 未合并，待 Owner 与独立复审 Agent 决策**

## 一、独立问题核实结论

不默认审核报告全部成立。逐项核实源码、触发条件与实际影响后：

| # | 候选问题 | 结论 | 严重度 | 核实依据 |
|---|---------|------|--------|---------|
| 1 | tasks.tsx 任务覆盖使用输入框 taskId | **成立** | P1 | `override()` 发送 `id: taskId`（输入框 state），卡片展示的是 `task`；查询后修改输入框再切换覆盖 → 修改错误任务。且覆盖后 `query(taskId)` 刷新的也是错误任务。回归：`tasks.test.tsx` |
| 2 | history.tsx 独立调用 useProjects | **成立**（根因更深） | P1 | `useProjects` 是普通 hook，每个调用方各自持有独立 state（App 里实际存在 3 个实例：ConfigProvider、layout、history）。侧边栏切换项目后 history 页 projectId 冻结在挂载时值。回归：`use-projects.test.tsx`、`history.test.tsx` |
| 3 | history.tsx refresh/detail/useEffect 循环 | **成立**，且为无限循环 | P1 | `refresh` 依赖 `[projectId, detail]`，effect 依赖 `[refresh]`；选中详情 → refresh 重建 → effect 重跑 → `setDetail(null)`+重取 → 新 detail 对象 → 无限 list+detail 请求。实测（修复前）list 调用 6+ 次未收敛。回归：`history.test.tsx`（断路器断言 ≤2 次） |
| 4 | use-config.tsx 并发编辑基于相同草稿 | **成立** | P1 | `edit` 读取闭包中的 `draft`/`revision`；两个并发编辑基于同一基线，后返回的响应覆盖 `setDraftState` → 先提交的修改丢失。回归：`use-config.test.tsx` |
| 5 | use-config.tsx 异步加载/编辑缺项目身份与过期保护 | **成立**，另发现衍生 bug | P1 | ① `loadConfig` 无请求序号：快速切换项目时，先发出的过期响应会覆盖新项目配置/草稿；② **新发现**：`loadConfig` 首次挂载时项目列表尚未到达 → `entry` 不存在直接 return，且 effect 不重跑 → 已保存过 `rf-project` 的浏览器永远加载不到配置；③ `edit` 解析后不校验项目身份，切换项目后过期编辑结果写入新项目草稿。回归：`use-config.test.tsx` 3 例 |
| 6 | （整改要求衍生）确认保存与预览差异一致性 | **成立** | P2 | `confirm()` 保存实时 `draft`；差异对话框打开期间草稿再变化 → 写入内容 ≠ 用户预览的差异。回归：`config.test.tsx` |

## 二、修复方案与影响范围

全部为前端最小修复，**未改动任何服务端代码、审核引擎调用与安全约束**（CSP/token/origin 校验/引擎 pin 均保持原样）。

1. **`web/src/hooks/use-projects.tsx`**（原 `.ts`）：改为 `ProjectsProvider` + context 消费式 `useProjects()`，成为全局项目状态唯一来源。删除死代码 `components/layout.tsx`（无任何引用，且内含第三个独立实例）。
2. **`web/src/hooks/use-config.tsx`**：`ConfigProvider` 成为组合根（内部渲染 `ProjectsProvider`，拆出 `ConfigState` 避免嵌套双实例）；`loadConfig` 增加请求序号 + 项目身份校验（丢弃过期响应）；effect 依赖增加 `activeCompatibility`（修复列表异步到达后不重试加载）；`edit` 串行化队列（并发编辑基于上一次结果）+ 项目身份守卫；草稿统一经 `updateDraft` 同步维护 ref。
3. **`web/src/pages/tasks.tsx`**：覆盖必须作用于 `task.id`（已查询任务），无任务时直接返回；覆盖后按 `task.id` 重新查询。
4. **`web/src/pages/history.tsx`**：`refresh` 只依赖 `projectId`；detail 移入 ref 同步重载；所有异步响应带项目身份守卫；切换项目时清空详情。
5. **`web/src/pages/config.tsx`**：差异预览时快照草稿文本，确认保存写入快照而非实时 draft；恢复备份路径不变。
6. **`.github/workflows/ci.yml`**：web job 增加 `npx vitest run`。

## 三、失败复现与回归测试证据

先写测试（红）后修复（绿）。修复中途的结构性红（缺 ProjectsProvider）之后，行为级失败复现为：

- `history.test.tsx`「列表请求有界」：修复前 list 调用 6 次（触发断路器）未收敛 → 修复后 ≤2 次 ✅
- `use-config.test.tsx`「过期响应丢弃」：修复前配置/草稿被项目A旧响应覆盖 → 修复后保持项目B ✅
- `use-config.test.tsx`「并发编辑」：修复前后返回响应覆盖先返回的 → 修复后两次修改都在 ✅
- `use-config.test.tsx`「过期编辑结果」：修复前覆盖新项目草稿 → 修复后保持 ✅
- `tasks.test.tsx`：修复前 override 以输入框的新 ID 发出 → 修复后以 `task.id` 发出 ✅
- `config.test.tsx`：修复前保存了未预览的追加编辑 → 修复后保存快照 ✅

## 四、完整 CI / 测试结果（本地全量执行）

| 门禁 | 结果 |
|------|------|
| 服务端测试 `node --test tests/*.test.js` | **PASS** 6 通过 / 1 SKIP（integration 需引擎 env，单独执行见下）/ 0 FAIL |
| 真实审核引擎集成测试 `REVIEWFLOW_TEST_ENGINE=<verified review.py>`（pin `5ba656cd…` 匹配） | **PASS** 1/1 |
| Web 单元/组件/Hooks 测试（vitest + jsdom + Testing Library，8 例） | **PASS** 8/8 |
| Web 类型检查 `tsc -b` | **PASS** |
| Web 构建 `vite build` | **PASS**（最大 chunk 266KB） |
| Playwright E2E（真实引擎 + 临时仓库/配置/状态目录，6 场景） | **PASS** 6/6 |
| oxlint | 0 error；2 条 pre-existing 风格 warning（refs/set-state-in-effect），不阻塞 |

E2E 覆盖：项目切换（配置页跟随）、任务覆盖（经真实 CLI `switch` 验证写到正确任务且 `source=task`）、草稿编辑→差异确认→保存→备份恢复、历史刷新（详情保留）、异常恢复（外部修改 → 409 拒绝且不提示成功 → 重载后恢复保存）。E2E 数据全部位于 `/tmp/reviewflow-e2e`，未触碰真实 USRemote 配置。

## 五、剩余风险与未验证事项

1. **CI 中的 E2E 与集成测试为 SKIPPED**：两者依赖本机已验证的 `review.py`（引擎 pin 锁定），GitHub Actions 无法提供。CI 仅运行服务端测试 + vitest + typecheck + build；E2E/集成结果来自本地执行，需 Owner 在本机复核。
2. **CSP 内联样式被拦截**（E2E console 可见）：`default-src 'self'` 阻止 radix/sonner 的 inline style，属既有问题，本次未改动（不降低安全约束前提下需单独评估 `style-src 'unsafe-inline'` 或样式改造）。
3. `use-config.tsx` ConfigState 复杂度上升（cc≈23）：逻辑集中但已测试覆盖；后续可拆分。
4. oxlint 两条 warning（history 页 render 期访问 ref / effect 内 setState）为既有模式，本次修复沿用同一代码风格以保持最小 diff。
5. 未重写审核规则、未改动服务端校验逻辑；任务覆盖权威仍在审核 CLI。

## 六、交付物

- 分支 `m7-reliability-fixes` → Draft PR（不自行合并）
- 回归测试：`web/src/**/*.test.tsx`（5 文件 8 例）、`web/e2e/review-flow.spec.ts`（6 场景）
