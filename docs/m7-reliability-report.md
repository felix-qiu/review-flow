# M7 工程可靠性专项整改报告

基线：`4d8ffdc2b496a277fcef033f522218cbd01c18a7`（main）· 审核：REQUEST_CHANGES
状态：**Draft PR — 未合并，待 Owner 与独立复审 Agent 决策**

> 第二轮增量整改（R2）见文末「七」。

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

## 七、第二轮增量整改（R2）

复审 HEAD：`532a098985691facebd7471fc05299d224abfd04` · 结论：REQUEST_CHANGES

### 7.1 独立核实结论（先核实，不默认接受）

| # | 候选问题 | 结论 | 严重度 | 核实证据 |
|---|---------|------|--------|---------|
| R2-1 | 编辑队列执行时读项目身份 → 旧项目排队操作应用到新项目 | **成立** | P1 | `edit` 的 `run` 在执行时才读 `projectIdRef.current`：编辑1在途时入队编辑2，用户切到项目B，编辑2以 B 的 id/revision/草稿发出 → 把 A 意图的变更写到 B。回归：`use-config.test.tsx`「排队中的编辑属于入队时的项目」 |
| R2-2 | ConfigState 与 ProjectsProvider 重复维护 projects；refreshProjects 不更新权威 Provider | **成立** | P1 | ConfigState 本地 `useState(initial)` + effect 同步；`reload`/`refreshProjects` 只 `setProjects` 本地副本。侧边栏（消费 ProjectsProvider）与 ConfigContext.projects 双源漂移；新增项目后侧边栏不更新。回归：「refreshProjects 更新权威项目列表」 |
| R2-3 | 配置预览仅快照文本，未冻结 projectId/revision/binding/generation | **成立** | P1 | `confirm()` 用实时 `active`/`config`：预览打开期间切项目 → 把 A 预览的差异写进 B；期间 reload（外部修改）→ 用过期 revision 保存（服务端 409 兼住，但 UI 语义仍是过期写入）。回归：`config.test.tsx` 2 例 |
| R2-4 | TasksPage 查询结果未绑定项目身份 | **成立** | P1 | `task` state 跨项目残留：A 查到任务后切到 B，卡片仍展示 A 的任务；此时覆盖会以 B 的端点+revision 发出（错绑请求）。且查询无序号，慢响应可覆盖新查询。回归：「切换项目后旧任务卡片不展示」 |
| R2-5 | HistoryPage 同项目请求乱序、ABA 过期响应、旧列表残留 | **成立** | P2 | `select`/`refresh` 只有项目守卫无请求序号：同项目两次选中，慢的旧响应覆盖新详情；A→B→A 快速切换后，首次 A 的过期列表响应在回到 A 时通过项目守卫写入；切项目时旧列表行残留直到新响应到达。回归：2 例 |
| R2-6 | E2E setup/teardown 对环境变量指定目录直接递归删除 | **成立** | P2 | `rmSync(process.env.REVIEWFLOW_E2E_DATA \|\| '/tmp/reviewflow-e2e', {recursive:true})`：env 误指向家目录/仓库目录会被清空。回归：`src/test/cleanup.test.ts` |

### 7.2 修复方案（保持 React Context 架构，不引入新状态库）

1. **`use-config.tsx`**：
   - 删除本地 projects 副本，`projects` 直接消费 ProjectsProvider；`reload`/`refreshProjects` 委托权威 `refresh()`（R2-2）。
   - `loadSeq` 升级为 generation：编辑**入队时**冻结事务身份 `{projectId, revision, binding, generation}`，执行前与响应后均校验；项目切换/配置重载使队列中未执行的旧编辑失效；草稿文本仍在执行时读取（保证串行编辑基于上一次结果）（R2-1）。
   - context 暴露 `generation` 供预览事务绑定。
2. **`config.tsx`**：预览快照完整事务上下文 `{projectId, revision, binding, generation, text/backup}`；确认保存前逐一校验，任一变化 → 拒绝并提示重新预览（R2-3）。
3. **`tasks.tsx`**：查询结果绑定 `{projectId}` + 请求序号；切换项目立即清空卡片；响应/覆盖前后校验项目身份与序号；覆盖后按同一项目身份重查（R2-4）。
4. **`history.tsx`**：页面级请求序号 `reqSeq`，`refresh`/`select` 共用；切换项目清空旧列表；所有响应双重校验（项目身份 + 序号）（R2-5）。
5. **E2E**：`src/test/e2e-cleanup.ts` 提供 `makeRunDir()`（系统临时目录 + `reviewflow-e2e-` 前缀）与 `safeRm()`（仅允许删除临时目录内带前缀的目录，否则抛错）；`playwright.config.ts` 每次运行创建独占目录；teardown 只删本次运行目录（R2-6）。

### 7.3 R2 回归测试（先红后绿，全部保留第一轮 8 例）

新增 8 例，修复前全部 FAIL，修复后 PASS：

| 测试 | 覆盖 |
|------|------|
| use-config「排队中的编辑属于入队时的项目」 | R2-1：修复前编辑请求打到项目B；修复后旧编辑在执行前被丢弃（0 次额外请求），B 草稿不受污染 |
| use-config「refreshProjects 更新权威项目列表」 | R2-2：修复前 ProjectsProvider 消费者仍见旧列表 |
| config「预览期间项目切换后确认保存被拒绝」 | R2-3：修复前把 A 的差异写进 B |
| config「预览期间 reload（revision 变化）后确认保存被拒绝」 | R2-3 |
| tasks「切换项目后旧任务卡片不展示，覆盖不跨项目」 | R2-4 |
| history「同项目详情请求逆序时后发出者胜出」 | R2-5 |
| history「A→B→A 快速切换后过期列表响应被丢弃」 | R2-5 |
| cleanup「只允许删除临时目录内带前缀的目录」 | R2-6：拒绝 `/`、家目录、仓库目录、无前缀临时目录 |

### 7.4 R2 完整门禁结果

| 门禁 | 结果 |
|------|------|
| Vitest（16 例 = 第一轮 8 + 第二轮 8） | **PASS** 16/16 |
| tsc -b / vite build | **PASS** / **PASS** |
| 服务端测试 | **PASS** 6 / **SKIPPED** 1（需引擎 env，已单独执行） |
| 真实引擎集成测试（pin `5ba656cd…` 匹配） | **PASS** 1/1 |
| Playwright E2E（真实引擎，本次运行独占临时目录） | **PASS** 6/6，运行后临时目录已清理，无残留 |
| oxlint | 0 error；既有 warnings（复杂度提示为非阻塞 advisory） |

### 7.5 独立复审闭环（fresh-context Agent，HEAD 65349f6）

复审结论：5/6 项闭环；发现 1 个 P2 新问题 **T1**：tasks.tsx query/override 响应后只校验请求序号、不校验项目身份 —— 切项目后迟到的响应会把旧项目任务卡片重新挂回 UI（跨项目写入仍有入队守卫兜底，不会发生）。

闭环处理（先红后绿）：
- 新增回归「切项目后迟到的查询响应不会把旧项目任务卡片重新挂回」：修复前 FAIL（卡片重新出现），修复后 PASS。
- 修复：`tasks.tsx` 增加 `projectIdRef`，query/override-requery 响应后双重校验（序号 + 项目身份）。

复审其余意见均为 advisory 级，未阻塞：generation 非响应式读取（隐式耦合，已核实每条递增路径伴随重渲染）、reload 回退竞态（effect 自愈）、edit 响应无 revision（既有，服务端 409 兜底）、tsconfig types 加 node（建议独立 tsconfig）。

### 7.6 第三轮收敛整改（R3，HEAD 8192891 → 本轮）

仅核实三项，不扩大范围：

| # | 问题 | 结论 | 证据与修复 |
|---|------|------|-----------|
| R3-01 | 保存完成后的跨项目 reload | **成立 P1** | `confirm()` 保存后 `await reload()`，reload 无参读取实时 `projectIdRef.current`：A 保存响应延迟期间用户关闭对话框切到 B 并产生草稿，响应到达后 reload(B) 清空 B 草稿。修复：`reload(id?)` 事务化 —— 绑定发起时项目与 generation，等待期间切换/重载则跳过；confirm 传 `diff.projectId`。回归：「保存响应延迟期间切换项目，B 草稿不得被清空」（红→绿） |
| R3-02 | TasksPage ABA 过期响应 | **成立 P2** | 项目切换不递增 `taskSeq`：A→B→A 后旧响应同时通过序号与项目守卫，旧卡片重新挂回、busy 状态错乱。修复：切换/绑定变化 effect 中递增 `taskSeq` 并清空卡片与 busy。回归：「A→B→A 后迟到的旧查询响应不得更新当前卡片」（红→绿） |
| R3-03 | 回归测试 mock 路径错误 | **成立 P2（测试缺陷）** | 两个 config 测试用 `endsWith('/save')` 捕获保存，真实 API 为 `POST projects/{id}/config` → 永不匹配，断言空数组属空洞通过。修复：mock 改为按 method===POST 捕获 config 端点，并断言 fetch 层实际 POST 次数为零。已实测：临时回退 R2 守卫 → 2 例 FAIL；恢复守卫 → PASS，检测力确认 |

### 7.7 R3 门禁结果

| 门禁 | 结果 |
|------|------|
| Vitest（21 例 = 前两轮 16 + R3 3 + 边界 2） | **PASS** 21/21 |
| tsc -b / vite build / oxlint | **PASS** / **PASS** / 0 error（既有 warning 不变） |
| 服务端测试 | **PASS** 6 / **SKIPPED** 1（需引擎 env，已单独执行） |
| 真实引擎集成测试（pin `5ba656cd…` 匹配） | **PASS** 1/1 |
| Playwright E2E（真实引擎，独占临时目录） | **PASS** 6/6 |

### 7.7b R3-01 边界核实（Owner 指定，HEAD 4861c28 → 本轮）

Owner 指出：`reload(diff.projectId)` 的 generation 在**保存响应返回后**才捕获（`genAtStart = loadSeq.current`），而非原始保存事务的 `diff.generation`。核实两项边界：

| 场景 | 结论 | 证据 |
|------|------|------|
| A 保存延迟期间 A→B→A 并重新编辑，旧保存响应返回 | **成立 P1** | reload 以响应返回时刻的 generation（=3）为基线，守卫 `loadSeq.current !== genAtStart` 通过 → `loadConfig(A)` 清空重新编辑的草稿 |
| 同一项目保存期间产生新草稿，被旧保存回调覆盖 | **成立 P1** | 同项目无 intervening load，generation 相等 → reload 无条件执行 → 保存期间的新编辑被静默重置为文件内容 |

最小修复：`reload(id?, tx?: { generation?, expectDraft? })` —— confirm 传入保存事务的原始身份 `{ generation: diff.generation, expectDraft: draft }`（confirm 时草稿快照）。守卫增加：`draftRef.current !== tx.expectDraft` 则跳过。语义：保存响应返回前用户已切换、重载或再编辑，一律跳过 reload，不静默丢弃。

回归（先红后绿，已实测基线回退 → 2 例 FAIL）：「A→B→A 后旧保存响应返回，不得清空重新编辑的草稿」「同一项目保存期间产生的新编辑不得被保存回调的 reload 覆盖」。

### 7.8 R3 独立复审闭环（fresh-context Agent，HEAD 40ff0c2）

复审结论：**APPROVE**。三项均闭环，无绕过路径：
- R3-01：reload 事务化在 protect 交互、无参路径、setProjectId 回退、并发 reload 四类场景下均无绕过（loadConfig 自身 seq 校验兜底）。
- R3-02：binding undefined→值的首载触发为无害 no-op；无悬挂 busy；ABA 语义正确。
- R3-03：mock 精确匹配真实端点，fetch 层零 POST 断言消除空洞通过；已实测基线回退 → FAIL。

advisory 级残留（不阻塞）：放弃修改被守卫跳过时 toast 文案仍提示已重载（cosmetic）；binding 变化清空任务卡片属有意行为；CI 无法运行 E2E/集成（既有）。

### 7.9 R2 剩余风险

1. CI 仍无法运行 E2E/集成测试（引擎 pin 本机锁定），结果来自本地执行。
2. ConfigState/HistoryPage 复杂度进一步上升（cc 26/35，advisory 级）：失效校验逻辑集中；建议后续抽出 `useStaleGuard` 类组合函数，本轮不做（避免无关重构）。
3. 编辑失效策略为「项目切换/重载即丢弃」：用户在 A 的排队编辑在切回 A 后不会自动重放（需重新提交），属保守安全取向。
4. CSP 内联样式拦截为既有问题，未动。
