# QuickAnim 2.5D Kit · 确定性科普动态图解与 2.5D 分层动画工具包

[English](./README_EN.md) | **简体中文**

本工具包用 HTML、CSS、SVG 和 JavaScript 制作科普图解和 2.5D 分层动画。场景按时间计算每帧的画面，支持透明抠图、景深拉焦和 HyperFrames 渲染。

> **当前版本**：`v0.1.0`（内含无状态时间轴核心库、抠图清洗脚本、确定性示例场景与 Node 单元测试）。

---

## 确定性 2.5D 出片管线

```mermaid
flowchart LR
    A["静态分层与抠图<br/>(scripts/cutout_clean.py)"] --> S["scenes/<scene>/index.html<br/>纯函数 renderAt(t)"]
    C["lib/stage-core.js<br/>8/12fps 抽帧 + 24fps 景深拉焦"] --> S
    S --> R["scripts/render_scene.mjs<br/>check -> render -> ffprobe -> 联系表抽帧"]
    R --> O["renders/<scene>_1920x1080_24fps.mp4<br/>+ *_contact_sheet.png"]
```

## 核心特性

- **无状态 `renderAt(t)` 纯函数时间轴**：严禁 `requestAnimationFrame` 与帧间累加状态，天然适配 HyperFrames 多进程乱序跳帧抓取（`lib/stage-core.js`）。
- **混合帧率手工质感**：人物与纸偶动效采用 `quantizeTime(t, 8)` / `12fps` 保留定格步进感，镜头推拉与 `<feGaussianBlur>` 景深拉焦（`applyRackFocus`）保持 `24fps` 丝滑过渡。
- **乱序采帧与音画同步**：`hashFrame(seed, id, frame)` 按图层和帧号生成抖动。抓帧前可等待字体就绪和图片解码。示例动画、音轨和联系表共用 `cues.json`，方便核对声音和焦点变化的时刻。
- **透明抠图与边缘去溢色**：`scripts/cutout_clean.py` 支持绿幕/纯色抠图、线性光边缘解混与环境光混合、边缘 4px 去溢色及暗底白边审计图输出。
- **一键渲染与质检**：`scripts/render_scene.mjs` 自动执行浏览器错误检查、1080p MP4 渲染、`ffprobe` 流参数校验及 4×2 联系表抽帧。
- **可选记忆与接口桥接**：提供 `scripts/ask_quick.mjs` 与零依赖 `tools/nmem-stdio-bridge.mjs`（`stdio <-> streamableHttp` 桥接器），可通过 `.env.example` 接入本地记忆服务。

## 快速开始

1. **克隆并运行单元测试**（Node >= 20，单测零外部包依赖）：
   ```bash
   git clone https://github.com/Helilyiaan3126/quickanim-25d-kit.git
   cd quickanim-25d-kit
   npm test
   ```
2. **生成合成示例音轨并渲染示例镜头**（需本机安装 `hyperframes`、`ffmpeg`、`ffprobe` 及 Python 依赖）：
   ```bash
   python scripts/generate_demo_audio.py --out scenes/demo_25d_science/demo_audio.wav
   npm run render:demo
   ```
3. **核验成片**：查看生成的 `./renders/demo_25d_science_1920x1080_24fps.mp4` 与 `./renders/demo_25d_science_contact_sheet.png`。

## 开源协议

[MIT](./LICENSE) © 2026 HeLilyian3126
