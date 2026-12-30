# ReviewFlow 前端重构 · 交接文档

> 更新时间：会话结束前 · 分支 `feat/shadcn-ui-refactor` · 最新提交 `f6004cc`

## 项目概况
- 路径：`/Users/micky/Documents/Antigravity/remotesolution_202608/review-flow`
- 后端：Node 原生 http（`server/index.js`，端口 4173，token 经 `GET /api/session`，请求头 `X-ReviewFlow-Token`）
- 旧版 UI：`public/`（单文件 `app.js`，仍可经 `/legacy/` 访问，必须保留）
- 新版 UI：`web/`（Vite + React 19 + TS + Tailwind v4 + shadcn/ui，nova 预设，包管理器 npm / Node v22.23.1）
- 构建：`cd web && npm run build`；服务：`lsof -ti :4173 | xargs kill; nohup npm start > /tmp/reviewflow.log 2>&1 &`
- 服务地址：`http://127.0.0.1:4173`（注意：curl 用 `localhost` 会被 CORS host 校验 403，须用 `127.0.0.1`）
- 测试：`node --test tests/*.test.js`（不要用目录形式，会解析失败）

## 已完成
1. **i18n + bug 修复**（main 分支 `8dd53c3`）：旧版 `public/app.js` 枚举/时间戳中文化；修复任务 ID 点击无反应（`time` 变量遮蔽）。
2. **9 个页面全部迁移到 React**（`web/src/pages/`）：
   - `overview` 概览（CountUp 统计卡 + FlowPreview + 合并门禁说明）
   - `projects` 项目管理（卡片 + 添加/编辑 Dialog + 移除确认）
   - `workflow` 审核流程（pre/formal Switch、preRuns/fixRounds 下拉、风险模拟）
   - `roles` 角色配置（候选工具列表：添加/上移/下移/移除，字段 `roles.<role>`）
   - `tools` 工具配置（codex/pi/agv 表单 + 启用开关 + 检测结果）
   - `tasks` 任务管理（32 位 Task ID 查询 + 任务级 override inherit/on/off，dirty 时拒绝）
   - `history` 审核记录（最早迁移的样板页）
   - `config` 配置文件（textarea + 差异预览 Dialog（+/− 着色）+ 备份恢复）
   - `settings` 系统设置（深色主题开关）
3. **共享层**：
   - `web/src/lib/api.ts`：全部 API 封装 + 类型（`ConfigInfo/FormSettings/Detection/TaskInfo/ProjectDetail`）
   - `web/src/hooks/use-config.tsx`：核心草稿上下文（配置加载、dirty、`edit(changes)`、reload、项目切换），另有 `toolNames`/`compatibilityLabels`
   - `web/src/lib/labels.ts`：`zh()`/`formatTime()`/`statusTone()` 中文化
   - `web/src/components/project-bits.tsx`：`ProjectDetails`/`FlowPreview`/`compatibilityBadge`
   - 布局：`app-sidebar`（ProjectSwitcher）、`header`（fixed + 毛玻璃）、`command-palette`（⌘K）
4. **主题修复**（`9671b81`）：`useTheme` 现在正确切换 `<html>` 的 `dark` class（此前只写 localStorage 不生效），并跟随系统偏好初始化。
5. **FlowPreview 样式**（`f6004cc`）：按用户参考图实现——浅色卡片、左侧圆角图标块（size-10 rounded-xl）、节点间连接线、右侧「执行/跳过」软色徽章（执行 = `bg-primary/10 text-primary`）。

## ⚠️ 未完成 / 待办
1. ~~git push~~ ✅ 已全部推送（远端与本地同步至 `95a9c18`）。
2. **FlowPreview 视觉待用户验收**：参考图样式刚实现，用户尚未确认。若仍不满意，可考虑 reactflow（已装 recharts 未使用，reactflow 未装）做真正的流程图。
3. **待验收项**：⌘K 面板、主题切换（人工浏览器验收）。~~edit → diff → save → restore 链路~~ ✅ 已用 API 端到端验证通过（fixRounds 3→2 → diff → save → 备份恢复，配置已还原）。
4. ~~旧版遗留细节对齐~~ ✅ 已核对：tools 页 agv 字段（provider/model/version）、config 页 JSONC 徽章/共享提示/warning 均与 `public/app.js` 一致。
5. ~~主 chunk >500KB~~ ✅ 已在 `vite.config.ts` 做 vendor 分包（`95a9c18`），最大 chunk 266KB。

### API 验证备注（供后续调试）
- POST 必须带 `Origin: http://127.0.0.1:4173`，否则 403「请求来源无效」
- `/edit` 需要 `text`（当前草稿全文）+ `binding`（= digest(configPath)，GET /config 返回值）+ `revision`
- 字段名直接用 `preRuns`/`fixRounds`（不带 `settings.` 前缀）；`preRuns` 当前限制 0–1

## 关键决策
- HashRouter（匹配旧版 `#/history` 习惯）；新版从 `web/dist/` 服务，SPA 回退；旧版在 `/legacy/`
- 不用完整 shadcn-admin 模板，只借鉴布局模式
- 草稿机制：`config.formText/formSettings` 为表单态，`config.text` 为基线，dirty = `draft !== config.text`；所有表单编辑走 `POST /edit {revision, binding, text, changes:[{field,value}]}`，保存走 diff 预览 → `POST /config`，恢复走 `POST /restore {backup}`
- 任务覆盖前若 dirty 必须先处理配置草稿（与旧版 protectDraft 一致）

## 已知坑
- `shadcn init` 需先配好 `@/*` 别名 + `@import "tailwindcss"`；预设 nova、基座 radix、模板 vite
- TS 严格模式：`FormSettings` 索引访问需 `as unknown as Record<string, ...>`
- 服务端枚举在 `server/history.js`（states/codes/blockers/finding 状态/P0-P3）
- 测试数据：项目「usremote-agent · 流程测试」`7bfff919-5a9a-4f4b-9504-f88900d49f8a`
- 远程：`origin = https://github.com/felix-qiu/review-flow.git`

## 建议下一步
1. push 积压提交
2. 用户验收 FlowPreview 新样式与主题切换
3. 端到端过一遍：改开关 → 配置页预览差异 → 保存 → 备份恢复
4. 如需流程图形态，引入 `@xyflow/react` 重做 FlowPreview

## 2026-12-30 追加：AI review 修复完成
- 独立 reviewer 会话审查了 feat/shadcn-ui-refactor，结论原为「需修改」。
- P1 全部修复（3126bdb）：草稿丢失保护（protect 确认框 + effect 依赖收敛）、CRLF 归一化、beforeunload、history 详情补齐（fixes/verifications/handoff/continuation/checks/finding history/delivery）、tasks 无配置提示。
- P2 全部修复（f8156a1）：401 重试、JSON 容错、去双重断言、去重复 toast、添加项目跳转、0 次可派发徽标、history 刷新重载详情、roles 候选耗尽禁用、表单页未保存草稿标注、删除 placeholder.tsx。
- 验证：tsc ✓、build ✓（最大 chunk 266KB）、tests 6 pass 0 fail、服务运行中。
- 剩余：仅人工浏览器验收（FlowPreview 样式、⌘K、主题切换）。
