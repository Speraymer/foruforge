# ForuForge · 项目约束

当前 Skill 版本 **v2.4.0**。以首次公开画布为 1.0.0 基线。原调用名改为 foruforge 后，先后加入任务化题目和树布局、交付复验、子会话协作设置及按项目生成的全局约束。图例定位和协作默认值的调整已包含在内。版本根据已实现的改动回算。

ForuForge 是面向 Codex 的项目交付技能和 Windows 本地约束画布。用户集中确认范围、完成度、扩展权限与验收要求后，Codex 按约定完成实施、全项目审查、返工和复验。需要用户接手的部分随成果交付入口、操作步骤和验证方法。

## 能做什么

- 固定本次项目目标，按「项目 → 大项 → 小项 → 原子便签」记录需求、约束、问题、验收和风险。
- 主聊天根据任务生成目录和问题；画布按实际分支数、每枝小项数和问题数自动排布。画布类别决定需要关注的环境和权限；交付类型决定复查内容。选项可附好处和代价；便签和政策参与补充问题及冲突检查。
- 自主开发可选择 1–4 级功能规模，并确认功能扩展权限和目标完成度。作业可约定署名、模板、提交格式和允许的扩展。
- 默认允许子会话协作。主会话会优先并行派发能节省上下文或提高效率的开发、修复与验收任务，统一整合和验收。
- 按项目生成需要用户确认的全局约束。已确认的值直接写入项目约束，有合适选项时用下拉框。硬约束解锁记录理由、审批人和时间。
- 在提交或导出前列出未回答的阻塞问题和必填政策。用户可以补全，或留下确认人和理由，导出标为「未完成规划草案」的资料。
- 导出纯文本或 JSON 格式的项目任务书与 AI 项目约束。主会话按 [SKILL.md](SKILL.md) 实施并反复验收。

问题内容由主聊天分析后传入，本地插件负责校验、保存和排布，不自行调用 AI。项目 JSON 保存在指定位置，每次修改前生成带时间戳的备份。旧项目 JSON 仍可读取；新项目启动需提供 `outline`。

## 环境与安装

- Windows 10/11、Node.js 20+、PowerShell 7 (`pwsh`)、Microsoft Edge WebView2 Runtime。
- 桌面宿主是未签名的 `native/ProjectConstraints.exe`；对应 C# 源码在 `native/CanvasWindow.cs`。本地服务仅监听 `127.0.0.1`。

将仓库克隆或解压到 Codex 的 skills 目录，目录名使用 `foruforge`：

```powershell
git clone https://github.com/Speraymer/foruforge.git "$env:CODEX_HOME\skills\foruforge"
```

如果未设置 `CODEX_HOME`，把目标路径换成实际 Codex 配置目录的 `skills\foruforge`。在 Codex 主聊天中调用 `$foruforge`，说出任务目标；主聊天生成任务专属目录与问题，然后初始化项目文件并打开画布。用户在画布提交后，回主聊天说「画布已提交」。

| 任务类型 | 适用范围 | 问题侧重 |
|---|---|---|
| 生产级 `enterprise` | 真实上线、接口集成、真实资金或敏感数据 | 接口、鉴权、审计、恢复与合规 |
| 小范围 `small` | 小团队或局部使用 | 流程、角色、数据、交付 |
| 作业演示 `coursework` | 课堂作业或逻辑演示 | 题目、示例数据、演示与提交 |
| 通用任务 `general` | 作文、报告和其他非软件任务 | 按具体要求生成问题，只显示通用交付设置 |

## 开发规模与验收

自主开发的 1–4 级依次为核心功能、完整基础版、多场景完整产品、大型产品。主会话按项目将规模细化为功能清单、使用场景及验收条件。功能规模独立于上表的画布类别。

主会话用 `delivery-checklist` 生成审查清单，补入具体交付物及逐项标准，记录每轮审查、返工、复验和证据。作业侧重原题、模板、署名、教师视角、最终提交包及运行结果。自主开发侧重功能覆盖、完整使用路径、异常处理和体验。

```powershell
node .\scripts\canvas.mjs delivery-checklist <项目.json>
node .\scripts\canvas.mjs delivery-review <项目.json>
```

`delivery-review` 校验当前约定下的检查项、审查轮次、证据字段与人工交接，并返回「仍需复核」「待用户操作」或「验收通过」。实际测试、文件检查和证据判断由 Codex 执行。将审查记录存为项目文件旁的 `<项目名>.delivery-review.json`，画布的「检查与导出」会读取并显示最新状态和待用户操作的步骤。

## 手动启动与数据

主聊天通常会根据用户的实际目标完成以下步骤。手动运行时，命令会提示输入本次目标，并为这次运行创建独立项目文件：

```powershell
$projectFile = Join-Path (Get-Location) ('work\project-' + [guid]::NewGuid().ToString('N') + '.json')
$goal = Read-Host '输入本次项目目标'
$url = node .\scripts\launch.mjs $projectFile
$outline = @(@{ title = '目标与交付'; sections = @(@{ title = '交付内容'; questions = @(@{ title = '最终需要交付什么？'; level = '阻塞必须问'; impact = '决定成果形式'; defaultValue = '暂停并确认'; options = @() }) }) })
$body = @{ title = '项目短标题'; goal = $goal; profile = 'general'; globalConstraints = @(); outline = $outline } | ConvertTo-Json -Depth 10
Invoke-RestMethod -Method Post -Uri ($url.TrimEnd('/') + '/api/start') -ContentType 'application/json' -Body $body
node .\scripts\open-app.mjs $projectFile
```

已获授权且约束明确时，可用 `node scripts/canvas.mjs start <项目.json> <初始化参数.json>` 直接初始化，参数结构与 `/api/start` 相同。

完整的 `outline` 字段格式见 [SKILL.md](SKILL.md)。`/api/start` 只初始化一次。更换目标时使用新的项目文件。项目文件、执行包、日志和备份都留在项目文件旁边；它们含用户输入，公开仓库不包含这些数据。

## 开发与验证

```powershell
node --test test/*.test.mjs
node --check ui/app.js
node --check ui/server.mjs
```

Windows 桌面宿主可用 .NET Framework 4.x 自带的 C# 编译器重建，编译产物输出到 `build`；运行时需将 `native` 中的 WebView2 DLL 放在 EXE 旁边：

```powershell
$native = (Resolve-Path .\native).Path
New-Item -ItemType Directory -Force .\build | Out-Null
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe "/out:build\ProjectConstraints.exe" "/reference:$native\Microsoft.Web.WebView2.Core.dll" "/reference:$native\Microsoft.Web.WebView2.WinForms.dll" "/win32icon:$native\ProjectConstraints.ico" "/win32manifest:$native\ProjectConstraints.manifest" "$native\CanvasWindow.cs"
Copy-Item .\native\*.dll .\build\
```

## 项目结构

| 路径 | 内容 |
|---|---|
| `SKILL.md` | 主聊天的约束确认、实施、审查与交付流程 |
| `ui/plan.mjs` | 校验并装载主聊天提供的目录和问题 |
| `scripts/core.mjs` | 便签、约束锁、问题、冲突和导出规则 |
| `scripts/delivery.mjs` | 分类验收清单、轮次记录和交付状态校验 |
| `ui/server.mjs` / `ui/app.js` | 本机 API 与交互界面 |
| `native/` | 无边框 WebView2 宿主与第三方运行库 |
| `test/` | 规则和本机 API 测试 |

项目代码按 [MIT 许可](LICENSE) 发布。`native/` 中的 Microsoft WebView2 文件遵循其附带的 [许可](native/LICENSE.txt)与[通知](native/NOTICE.txt)。
