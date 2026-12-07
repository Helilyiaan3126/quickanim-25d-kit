# CHANGELOG.md — quickanim-25d-kit

## 2026-12-07
- 抠图脚本在线性光空间分离边缘颜色并混合环境光，减少半透明边缘的底色残留。
- 按种子、图层 ID 和帧号计算抖动；抓帧时可等待字体就绪和图片解码。示例动画、音轨与联系表共用 `cues.json`，联系表优先抽取声音和焦点变化帧。
- 合并 PR #2 与主线的文档调整，中文入口为 `README.md`，英文入口为 `README_EN.md`。
- 验证：Node 测试 13/13 通过；两项仓库卫生检查各扫描 31 个文件，均无问题；Gitleaks 工作树扫描未发现泄露。

## 2026-11-28
- 初始化 `<REPO_ROOT>` 科普视频与 2.5D 分层动画工作区。
- 新增 `tools/nmem-stdio-bridge.mjs` 与 `tools/aws-quick-mcp.example.json`，打通 Amazon Quick 桌面端连接本地 Nowledge Mem 的 `stdio` 协议桥。
- 落地确定性纯函数时间轴 `lib/stage-core.js`、透明抠图清洗 `scripts/cutout_clean.py`、统一出片质检 `scripts/render_scene.mjs` 与示例镜头 `scenes/demo_25d_science/`。
- 新增零界面直连工具 `scripts/ask_quick.mjs`、`scripts/ask_quick.test.mjs` 与 `04_scripts/ask-quick.ps1`，支持在不操作 Amazon Quick 桌面界面情况下检索 Nowledge Mem 并调用 Magpie `aws-quick/smart` 生成科普/2.5D 分镜；同步补充中文桌面端准确按钮路径说明。
- 配置 `t3.example.json` 与 `04_scripts/` 一键脚本，初始化纯本地 Git 仓库并接入 T3 Code。
