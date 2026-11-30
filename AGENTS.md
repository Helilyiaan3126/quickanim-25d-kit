# AGENTS.md — quickanim-25d-kit

无论你是 Antigravity、Codex、DeepSeek Harness (`dsh`)、Claude Code 还是 Amazon Quick，在本工作区操作前必须先读本文件与 [STATE.md](./STATE.md)。

## 1. 沟通与技术规范

1. 默认使用简体中文。解释技术机制或排障结论时遵循「地图先行、高难度不降智、英文缩写首现中文翻译、大白话收束」。
2. 零密钥与零隐私外泄：严禁读取、打印或写入任何 API Key、Token、密码、Cookie、私钥、`auth.json`、私聊原文或个人凭据。
3. 严禁修改代理、TUN、DNS、防火墙或系统环境变量（本机由 UU 远程维护）。
4. 干净仓推送与大文件红线：大体积视频、音频与原始高分辨率缓存（`renders/*.mp4`、`renders/*.wav`、`assets/raw/`）以及 `.env` 一律保持在 `.gitignore` 中，提交前必须通过 `scripts/check_hygiene.py` 与 pre-commit 扫描。

## 2. 两条核心视频路线

### 轨道 A：科普动态图解视频
- 场景元素以精准 SVG 矢量、标注引导线、分步卡片、数据柱状/曲线图与中文字幕为主。
- 严禁依赖扩散生视频模型去“画文字”或“猜物理过程”，保证文字零幻觉与毫秒级卡点。

### 轨道 B：2.5D 分层纸芝居动画
- 采用“静图生成 -> 透明抠图与边缘去溢色 -> 三片轻量分层（背景 / 主体 / 前景遮挡） -> 纯函数时间轴”路线。
- 抠图必须运行 `python scripts/cutout_clean.py`，并在暗底核验图上确认无白边/绿边残留后再进合成。
- 人物/纸偶动作采用 `8fps` 或 `12fps` 抽帧步进保留定格手工感，镜头推进与 `feGaussianBlur` 景深拉焦（`blur = k * |z - focusZ(t)|`）保持 `24fps` 平滑过渡。

## 3. 时间轴与渲染硬铁律

1. **禁止 `requestAnimationFrame` 与状态累加**：HyperFrames 会多进程乱序跳帧抓取画面，所有场景必须通过 `lib/stage-core.js` 暴露纯函数 `renderAt(t)`，输出仅由输入时间 `t` 决定。
2. **禁止直传未校验的相对乱跳路径**：所有场景统一放在 `scenes/<scene_name>/`，经 `node scripts/render_scene.mjs --scene scenes/<scene_name>` 完成 `hyperframes check --json`、MP4 渲染、FFprobe 参数校验与联系表抽帧导出。
3. **成片交付必须看图**：每次出片后必须生成关键帧联系表 PNG 并实际查看画面，不能只报“命令返回 0”。

## 4. AWS Quick 与 T3 Code 协作分工

1. **Amazon Quick 桌面端（`Amazon Quick.exe`）负责上游创作**：
   - 将本目录 `<REPO_ROOT>` 加入 Quick 桌面端的 Local Folders。
   - 通过 `tools/nmem-stdio-bridge.mjs` 将 Nowledge Mem 接入 Quick 桌面端，确保 Quick 能检索你的历史经验、画风偏好与已踩过的坑。
   - 让 Quick 产出科普研究提纲、分镜律表 JSON（Dope Sheet）与单个 `scenes/<scene_name>/` 静态结构草稿。
2. **T3 Code 多引擎负责本地工程实现与出片验收**：
   - 第一次使用 `delegate_task` 前先调用 `orchestrator_capabilities`，并永远显式传入 `target`。
   - **Codex (`gpt-6.2-sol`)**：编写与修改 `lib/`、`scripts/`、场景时间轴及单元测试。
   - **DeepSeek Harness (`["magpie","group/dsv4.1flash"]`)**：目录只读扫描、日志排查、FFmpeg/音频批处理脚本。
   - **Antigravity (`gemini-4-hydrogen` / `gemini-4-neon`)**：分镜统筹、视觉联系表审片、架构把关与最终验收。
   - 不要让 `codex` 执行系统级或桌面软件操作；超过 8–10 秒的任务一律走 `delegate_task(mode: "async")`。
