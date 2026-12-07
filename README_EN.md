# QuickAnim 2.5D Kit

English | [简体中文](./README.md)

A **deterministic 2.5D layered animation & science explainer video kit** powered by pure HTML/CSS/SVG/JS timelines, edge-defringed transparent cutouts, Z-depth rack focus, and **HyperFrames** rendering. Designed to prevent diffusion-model text hallucinations and timing drift by compiling scenes through a pure stateless function `renderAt(t)`.

> **Status**: `v0.1.0` (Ships with pure-function timeline core, cutout cleaner, deterministic demo scene, and automated Node tests).

---

## Deterministic 2.5D Pipeline

```mermaid
flowchart LR
    A["Static Layers / Cutouts<br/>(scripts/cutout_clean.py)"] --> S["scenes/<scene>/index.html<br/>Stateless renderAt(t)"]
    C["lib/stage-core.js<br/>quantizeTime(8/12fps) + applyRackFocus(24fps)"] --> S
    S --> R["scripts/render_scene.mjs<br/>hyperframes check -> render -> ffprobe -> contact sheet"]
    R --> O["renders/<scene>_1920x1080_24fps.mp4<br/>+ *_contact_sheet.png"]
```

## Key Features

- **Pure Stateless `renderAt(t)` Timeline**: No `requestAnimationFrame` or mutable frame counters—compatible with HyperFrames' multi-process out-of-order frame capture (`lib/stage-core.js`).
- **Mixed Framerate Aesthetics**: Step character/puppet layers at `8 fps` or `12 fps` (`quantizeTime`) for tactile stop-motion feel while keeping camera pans and SVG `<feGaussianBlur>` rack focus (`applyRackFocus`) silky smooth at `24 fps`.
- **Frame sampling and timing**: `hashFrame(seed, id, frame)` reproduces layer jitter in any sampling order. Capture can wait for fonts and image decoding. The demo animation, soundtrack, and contact sheet share timing from `cues.json`.
- **Clean Cutout & Defringe Utility**: `scripts/cutout_clean.py` handles chroma/solid-background keying, linear-light edge unmixing, light wrap, 4px edge despill, and dark-backdrop white-halo audit sheets.
- **Automated Scene Verification**: `scripts/render_scene.mjs` validates zero browser console errors (`hyperframes check --json`), renders 1080p MP4, probes stream specs (`ffprobe`), and generates a 4×2 contact sheet PNG.
- **Optional LLM / Memory Bridges**: Includes `scripts/ask_quick.mjs` and zero-dependency `tools/nmem-stdio-bridge.mjs` (`stdio <-> streamableHttp`) for integrating optional local Nowledge Mem & gateway endpoints (`.env.example`).

## Quick Start

1. **Clone & run the Node test suite** (Node >= 20, zero npm deps needed for unit tests):
   ```bash
   git clone https://github.com/Helilyiaan3126/quickanim-25d-kit.git
   cd quickanim-25d-kit
   npm test
   ```
2. **Generate synthetic demo audio (Python)** and **render the demo scene** (requires `hyperframes`, `ffmpeg`, `ffprobe`, and Python `numpy`/`scipy`/`pillow`/`opencv-python`):
   ```bash
   python scripts/generate_demo_audio.py --out scenes/demo_25d_science/demo_audio.wav
   npm run render:demo
   ```
3. **Inspect outputs**: Check `./renders/demo_25d_science_1920x1080_24fps.mp4` and `./renders/demo_25d_science_contact_sheet.png`.

## Optional Integrations

- Copy `.env.example` to `.env` if using optional `NMEM_URL` / `MAGPIE_URL` endpoints.
- Copy `tools/aws-quick-mcp.example.json` to `tools/aws-quick-mcp.json` (git-ignored) and replace `<REPO_ROOT>` with your local clone path to connect `tools/nmem-stdio-bridge.mjs` to an MCP client.

## License

[MIT](./LICENSE) © 2026 HeLilyian3126
