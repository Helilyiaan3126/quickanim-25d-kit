# AWS Quick 接入 Nowledge Mem 与双线出片手册

本手册提供两条路径配合本工作区制作科普视频和 2.5D 分层动画：
- **零界面直连路径（推荐）**：不用操作 `Amazon Quick.exe` 复杂桌面界面，直接用命令行把 Nowledge Mem 记忆和任务发给 AWS Quick（`aws-quick/smart` / Claude Opus 5.5）生成分镜或脚本。
- **桌面端点击路径（可选）**：仅在你想用 `Amazon Quick.exe` 原生聊天窗或让云端代理直接读写文件时按按钮授权。

## 1. 零界面直连：绕开桌面端 UI，在终端或 T3 Code 直接调用（推荐）

只要保持 `Amazon Quick.exe` 在后台登录着（给本机 Magpie `:3425` 提供鉴权通道），就可以通过 `scripts/ask_quick.mjs` 和 `04_scripts/ask-quick.ps1` 彻底绕开桌面界面：

1. 自动向本机 Nowledge Mem（`http://127.0.0.1:14242/mcp`）检索你的习惯与历史笔记；
2. 以**纯文本对话**调用本机 Magpie（`http://127.0.0.1:3425/v1/chat/completions`，默认 `aws-quick/smart`），严格不附带 `tools` 字段，避免触发 Opus 5.5 的函数注入拦截；
3. 按需将生成的分镜时间律表、2.5D 图层参数或代码草稿直接落盘到 `<REPO_ROOT>`。

```powershell
# 科普视频编剧与时间轴节拍表模式（默认 science）
pwsh -NoProfile -ExecutionPolicy Bypass -File <REPO_ROOT>\04_scripts\ask-quick.ps1 `
  -Mode science `
  -Prompt "设计一条 20 秒、1920x1080 的《什么是多普勒效应》科普分镜与时间律表" `
  -OutFile "<REPO_ROOT>\90_sandbox\doppler_plan.md"

# 2.5D 分层动画景深与抽帧参数模式（25d）
pwsh -NoProfile -ExecutionPolicy Bypass -File <REPO_ROOT>\04_scripts\ask-quick.ps1 `
  -Mode 25d `
  -Prompt "给 3 层前景/中景/背景设计 8fps 纸偶摆动 + 24fps 景深拉焦方案" `
  -OutFile "<REPO_ROOT>\90_sandbox\shot_25d.md"

# 仅预演记忆召回与请求结构，不消耗远端调用
pwsh -NoProfile -ExecutionPolicy Bypass -File <REPO_ROOT>\04_scripts\ask-quick.ps1 `
  -Mode 25d -Prompt "测试镜头" -DryRun
```

> 平时也可以完全留在 **T3 Code** 中，直接用内置 `Antigravity` / `Codex` / `DeepSeek Harness`（三者均已原生接入 Nowledge Mem 与本机文件系统）撰写和渲染 `scenes/<项目名>/`。

## 2. 如需在 `Amazon Quick.exe` 中文桌面端手动授权（可选）

`Amazon Quick.exe` 的本地/云端混合界面把 MCP 和文件夹权限拆分在多级菜单中，且本地 MCP 校验仅放行 `stdio` 和 `sse`（本机 Nowledge Mem 在 `127.0.0.1:14242/mcp` 提供 `streamableHttp`，`/sse` 返回 `404`）。如仍想在桌面窗口中使用：

1. 确认本机 Nowledge Mem 运行正常：`nmem status` 看到 `status ok`。
2. **添加本地文件夹权限（最快路径）**：在 `Amazon Quick.exe` 对话页面**右上角**（`无痕模式` 按钮与语音波形图标右侧的小**文件夹图标**）点击 → **`管理文件夹`** → **`添加本地文件夹`** → 选中 `<REPO_ROOT>` → **`完成`**。（也可从左侧栏 **`自定义`** → **`知识`** → **`本地文件夹`** 进入。）
3. **添加 Nowledge Mem MCP**：
   - 点击左侧栏第 4 项 **`自定义`** → 顶部切到 **`连接器`** → 点击 **`创建`** → 选择 **`MCP 服务器`**；
   - 切到 **`导入`** 选项卡加载 [tools/aws-quick-mcp.example.json](../tools/aws-quick-mcp.example.json)，或点 **`粘贴 JSON`** 粘贴同一份配置；若手动填写，连接类型选 **`本地`**（Command=`node`，Args=`<REPO_ROOT>\tools\nmem-stdio-bridge.mjs`，Env 填 `NMEM_APP=Amazon Quick`、`NMEM_TOOL_PROFILE=slim`）；
   - 点击 **`添加 MCP`** 后，在弹出的系统防 XSS 对话框 **`启用 MCP 服务器`** 中点击确认（脚本无法代点）。

> 注意：加入桌面端 **`本地文件夹`** 的目录会被 Quick 同步并建图谱到云端账户。只用第 1 节命令行脚本时无需向桌面端开放目录同步。

## 3. 推荐分工：脚本出分镜，本仓负责出片

不要让 Amazon Quick 自己跑长链条命令行编译或 FFmpeg 批处理（容易撞到单帧 64KB 上限与会话滚桶限流）。最佳配合流程如下：

1. **在 AWS Quick 中完成**：查资料、拆知识点、确定 2.5D 图层遮挡顺序与时间律表（Dope Sheet），直接写入 `<REPO_ROOT>\scenes\<项目名>\`。
2. **在本工作区一键渲染核验**：运行 `node scripts/render_scene.mjs --scene scenes/<项目名>`（或在 T3 Code 右上角点击「渲染并核验 2.5D 科普样片」）。
3. **遇到抠图与边缘白边**：先把图片放到 `assets/raw/`，跑 `python scripts/cutout_clean.py --input assets/raw/<图>.png --out assets/cutouts/<图>_rgba.png --audit renders/<图>_audit.png` 核验无白边后再进场景。

## 4. 复制即用的 AWS Quick 导演提示词模板

### 模板 A：制作 2.5D 分层动画 / 纸芝居片段

```text
请先调用 nowledge-mem 的 memory_search 查询我过去做 2.5D 纸芝居和科普视频的习惯与踩坑。
本次任务：在 <REPO_ROOT>\scenes\<新场景名>\ 下创建一个可由 HyperFrames 渲染的场景。
硬性约束：
1. 必须引入 ../../lib/stage-core.js，只通过纯函数 renderAt(t) 驱动画面，禁止使用 requestAnimationFrame 或累加变量。
2. 人物或核心道具动效用 quantizeTime(t, 8) 做 8fps 抽帧步进，镜头平移与景深模糊保持 24fps 平滑过渡。
3. 使用 applyRackFocus 按图层 Z 轴深度实时计算 <feGaussianBlur> 虚化，禁止把前景压脸遮挡物和人物焊死在同一张图里。
4. 完成后告诉我场景目录路径，我会在本地运行 node scripts/render_scene.mjs 进行编译、渲染和抽帧核验。
```

### 模板 B：制作科普动态图解视频

```text
请先用 nowledge-mem 查一下我的「大白话讲解规范」和既有动画工程约定。
我要做一个关于「<你的科普主题>」的 1920x1080 科普短视频脚本与场景文件，目标时长 <秒数> 秒。
要求：
1. 先输出一份按秒拆分的《分镜时间律表》（镜头号、起止秒数、画面布局、引导线/高亮变化、配音或旁白字幕）。
2. 在 <REPO_ROOT>\scenes\<新场景名>\ 生成 index.html，引入 ../../lib/stage-core.js。
3. 所有文字、公式、标注箭头全部用原生 SVG/HTML 绘制，用 revealProgress / drawStrokeProgress / countValue 随时间 t 推进。
4. 保证每屏字少图大、对比度高，留出底部字幕安全区。
```

## 5. 可选进阶：如果仍想把 Magpie 的 `aws-quick` 接进 T3 Code

本机 Magpie（`:3425`）已经把 AWS Quick 暴露为 `aws-quick/fast`、`aws-quick/balanced`、`aws-quick/smart`、`aws-quick/advanced`。若你接受非官方逆向协议的风险并希望在 T3 Code 的 DeepSeek Harness 下拉框看到它们：

- 只需把 `aws-quick/smart` 与 `aws-quick/fast` 条目追加到 `<USER_HOME>\.t3\userdata\dsh-magpie-acp.patch.json` 的 `magpie.models` 列表中，然后重启 T3 Code 即可。
- 修改全局配置前建议先备份原文件，日常仍建议优先用 Antigravity / Codex / DeepSeek Harness 跑 T3 工程任务。
