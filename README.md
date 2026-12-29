# ReviewFlow

在本机管理 Git 项目的 AI 审核配置。ReviewFlow 直接编辑审核 CLI 的 JSON / JSONC 文件，通过现有 CLI 查询任务状态和设置任务覆盖。

## 启动

需要 Node.js 22+ 和 Git。已实现的 USRemote 审核 CLI 适配器需要 macOS 或其他兼容的 POSIX 环境及 Python 3.10+。Pi、Codex 和 Antigravity 按项目实际配置使用。

```bash
npm ci
npm start
```

打开 [本地工作台](http://127.0.0.1:4173)。项目关联和备份保存在 `~/.local/state/review-flow`。可以用 `REVIEWFLOW_PORT` 和 `REVIEWFLOW_DATA_DIR` 指定其他本地端口和私有数据目录。

## 关联项目

1. 在项目管理中填写 Git 工作树路径。ReviewFlow 会识别 Agent PR #22 的 `tools/pr-ai-review/scripts/review.py`。本地工作树缺少该文件时，可以指定同版本审核引擎的绝对路径。Signaling 当前缺少已验证的审核 CLI。
2. 若所在工作树包含已验证的 `agent-review` 包装器，可以留空配置路径。它优先读取 `~/.config/usremote-review/agent.jsonc`，该文件不存在时读取同目录下的 `agent.json`。配置无法自动解析路径时，请选择已有的实际配置文件。
3. 显式绑定配置时，外部调用也要传入同一文件，例如：

   ```bash
   python3 /absolute/tools/pr-ai-review/scripts/review.py \
     --repo /absolute/repo --config /absolute/config.jsonc status TASK_ID
   ```

4. 修改配置并检查差异，再确认保存。项目若共享同一配置，页面会列出受影响的关联。发生外部修改冲突时，重新加载并核对差异。备份恢复也会保留恢复前的文件。
5. 在任务页输入已有 Task ID，查询生效开关、来源、轮次和阻塞。任务覆盖使用 CLI 的 `switch`。如 CLI 使用自定义 `--state-dir`，应在项目中填写相同绝对路径。

6. 在「审核记录」选择任务，或按 32 位 Task ID 查询。列表按 git common-dir 归属展示，单次查看至多扫描 256 个目录项，每份状态文件上限为 2 MiB。详情分别显示历史结果和当前快照有效性，可筛选 Finding、查看修复与验证摘要，并核对异常的送达状态。

审核和验证仍由现有引擎及人员执行。工具检测只检查本机安装、版本和配置前置条件。对自定义 CLI 路径检测可执行文件；版本命令仅用于系统 PATH 上的对应工具。Antigravity 使用宿主交接与原有结果导入流程。

## 测试

```bash
npm test
REVIEWFLOW_TEST_ENGINE=/absolute/path/to/verified/review.py npm test
```

第二条命令使用外部审核引擎进行真实 CLI 集成测试，所有写入发生在临时仓库和临时状态目录。测试不需要模型认证。

设计和验收证据见 [首期设计和验收](docs/design-and-acceptance.md)。

M6 / AC-20 已通过状态解析、页面渲染与真实 PR #22 引擎接口测试。
