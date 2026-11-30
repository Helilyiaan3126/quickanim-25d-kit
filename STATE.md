# STATE.md — quickanim-25d-kit

最后更新：2026-11-28

## 当前状态
- **阶段**：已完成工作区初始化、核心工具链、Nowledge Mem 桥接与 2.5D 科普示例出片验证，已初始化纯本地 Git 并接入 T3 Code。
- **T3 Code 项目名**：`Obj011 科普与2.5D动画`（根目录 `<REPO_ROOT>`）。

## 已完成与实测台账
1. **零界面命令行直连 AWS Quick + Nowledge Mem（新增，推荐绕开 Quick 桌面端 UI）**：
   - `scripts/ask_quick.mjs` + `scripts/ask_quick.test.mjs` + `04_scripts/ask-quick.ps1`：自动向本机 Nowledge Mem（`127.0.0.1:14242/mcp`）检索习惯记忆后，以纯文本（严格不带 `tools`，规避 Opus 5.5 拦截）调用 Magpie `aws-quick/smart`，并支持 `--mode science|25d|chat` 与 `--out` 落盘。
2. **Nowledge Mem 本地桥接（若仍需在 Amazon Quick 桌面端 UI 内使用）**：
   - `tools/nmem-stdio-bridge.mjs`（零依赖 Node 24 `stdio ↔ streamableHttp` 桥接器）+ `tools/aws-quick-mcp.example.json`（一键导入/粘贴 JSON 配置）。
   - `node --test lib/*.test.mjs tools/*.test.mjs scripts/*.test.mjs` 通过 11 项单测与实时 `127.0.0.1:14242/mcp` 握手、`memory_search` 调用。
3. **确定性时间轴与出片底座**：
   - `lib/stage-core.js` + `lib/stage-core.test.mjs`：无状态 `renderAt(t)`、8fps/12fps 抽帧步进、2.5D Z 轴景深 `applyRackFocus`、科普描边/计数原语；乱序 seek 单元测试通过。
   - `scripts/cutout_clean.py`：支持绿幕/纯色底透明抠图、边缘 4px 去溢色与暗底白边审计图输出。
   - `scripts/render_scene.mjs`：自动同步 `stage-core.js` 至场景目录并执行 `hyperframes check --json` → `hyperframes render` → `ffprobe` 规格核验 → `ffmpeg` 4×2 联系表抽帧。
4. **示例样片《焦点如何移动》**：
   - 场景源码：[scenes/demo_25d_science/index.html](./scenes/demo_25d_science/index.html)
   - 成片输出：[renders/demo_25d_science_1920x1080_24fps.mp4](./renders/demo_25d_science_1920x1080_24fps.mp4)（1920×1080 H.264 @ 24fps 4.0s + 48kHz 立体声 AAC）
   - 视觉联系表：[renders/demo_25d_science_contact_sheet.png](./renders/demo_25d_science_contact_sheet.png)（近→中→远焦点迁移与 30–90 cm 读数已目视确认）。

## 可选的桌面按钮操作（仅不用零界面脚本时才需要）
1. 如果你不想碰 `Amazon Quick.exe` 复杂界面：只需让它保持登录留在后台即可，直接用 `04_scripts/ask-quick.ps1` 或在 T3 Code 里使用内置引擎。
2. 若仍想在 `Amazon Quick.exe` 窗口内连接：`自定义` → `连接器` → `创建` → `MCP 服务器` → `导入`/`粘贴 JSON` 载入 `tools/aws-quick-mcp.example.json`；对话右上角文件夹图标 → `管理文件夹` → `添加本地文件夹` 加入 `<REPO_ROOT>`。
3. 在 T3 Code 中打开本项目后按 `Ctrl + Shift + B` →「操作 ▾ → From t3.example.json」导入 3 个一键按钮（因 `projectSettingsFolded: true` 机制需要从 UI 导入一次）。
