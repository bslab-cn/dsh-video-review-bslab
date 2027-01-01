# BSLab · Frame-Accurate Video Review, Markup & Voice-Note Workbench (`dsh-video-review-bslab`)

[![npm version](https://img.shields.io/npm/v/dsh-video-review-bslab?style=flat-square&color=e5b869&label=npm)](https://www.npmjs.com/package/dsh-video-review-bslab)
[![npm downloads](https://img.shields.io/npm/dm/dsh-video-review-bslab?style=flat-square&color=34d399&label=downloads)](https://www.npmjs.com/package/dsh-video-review-bslab)
[![GitHub stars](https://img.shields.io/github/stars/bslab-cn/dsh-video-review-bslab?style=flat-square&color=60a5fa)](https://github.com/bslab-cn/dsh-video-review-bslab)
[![License: MIT](https://img.shields.io/badge/license-MIT-8b5cf6?style=flat-square)](./LICENSE)

> [简体中文](./README.md) | **English** | Website: [bslab.cn](https://bslab.cn)
>
> **Show your AI assistant the exact frame, region, and fix — without typing timestamps by hand.**  
> A standalone video review workbench built for DeepSeek Harness (DSH): fast local Range 206 playback, frame-level markup (boxes, circles, arrows, freehand brush, numbered callouts), speech-to-text voice notes, 9:16 / 3:4 / 16:9 platform safe-zone overlays, A/B version comparison, audio loudness check & denoise, LUT color matching, structured revision export, and native AI tools for closed-loop video iteration.

---

## Visual Showcase

![dsh-video-review-bslab live demo: frame markup and one-click AI revision handoff](https://raw.githubusercontent.com/bslab-cn/dsh-video-review-bslab/main/docs/assets/demo.gif)

*Live demo: step to the exact frame, mark issues visually, and hand a structured revision sheet back to AI.*

| Frame Markup & Safe-Zone Workbench | A/B Version Compare & EBU R128 Loudness |
| :---: | :---: |
| ![Video review workbench with frame markup and safe zones](https://raw.githubusercontent.com/bslab-cn/dsh-video-review-bslab/main/docs/assets/review-workbench.png) | ![A/B comparison slider with EBU R128 loudness and LUT matching](https://raw.githubusercontent.com/bslab-cn/dsh-video-review-bslab/main/docs/assets/ab-loudness.png) |
| *Instant Range 206 playback, 9:16/3:4/16:9 guides & voice notes* | *Side-by-side wipe compare, loudness peak checks & LUT matching* |

---

## Why Use It? Traditional Revisions vs Closed-Loop Review

| Dimension | Traditional Text Feedback | Closed-Loop Review (`dsh-video-review-bslab`) |
| :--- | :--- | :--- |
| **Pinpointing issues** | "Fix the hand around 3s" — ambiguous and error-prone | **Boxes, arrows & ①②③ callouts** saving raw + annotated PNGs |
| **Logging notes** | Pausing constantly to type timecodes by hand | **Voice-note dictation** transcribed with millisecond timecodes |
| **Verifying revisions** | Switching between two players to spot subtle changes | **A/B wipe compare** plus loudness inspection & LUT matching |
| **Handing back to AI** | Manually screenshotting and pasting back into chat | **Native `video_review_state` tool** reads every annotation directly |

---

## Key Capabilities

| Module | Problem Solved | What It Does |
| :--- | :--- | :--- |
| **Frame-Accurate Playback & Fast Seek** | Jumping to external players, sluggish scrubbing, or re-watching clips from scratch to re-check a moment | Direct loopback RFC 7233 `Range 206` streaming for instant seeking; built-in **rewind / fast-forward buttons with press-and-hold continuous seek and selectable step (1s–30s, default 5s)**, scrubber hover time preview, **0.25x–4x** playback speeds (`[` / `]`), `Space` play/pause, `J`/`L` or `Shift+←/→` jump, `Alt+←/→` ±1s, and arrow keys or `,`/`.` frame stepping; automatic remote fallback with token and sensitive-path guards |
| **Frame Markup & Safe-Zone Guides** | Text descriptions like "fix the hand around 3s" are ambiguous; subtitles get covered by short-video app UI | Draw **boxes, circles, arrows, freehand strokes, and numbered callouts** directly on paused frames with precise hit-test erasing; persists both raw and annotated PNG frames; built-in **9:16, 3:4, and 16:9** safe-zone overlays |
| **Voice-Note Timestamping** | Manually logging timecodes and notes for 10+ glitches breaks review flow | Captures 16kHz mono WAV in-browser and transcribes via DSH `speechToText`, attaching spoken feedback directly to millisecond-accurate timecodes and frame numbers |
| **A/B Version Compare & Post-Check** | Hard to spot regressions between iterations or catch uneven audio/color shifts | Side-by-side / quick-switch comparison between revisions, plus built-in **audio loudness inspection, voice cleanup, and LUT color matching** |
| **Structured Revision Export & Native AI Tools** | Copy-pasting screenshots and timestamps back into chat is tedious | Groups notes into 5 review categories (visual glitch, typography, motion/pacing, audio/music, compliance/privacy); registers `video_review_open` and `video_review_state` so your DSH agent can open clips and read every frame annotation directly |
| **BSLab Suite Integration** | Hunting for file paths after generating videos on canvas or previewing them in chat | One-click header trigger and direct handoff from `dsh-image-video-canvas-bslab` and `dsh-compact-preview-bslab` |

---

## Install

Install in DeepSeek Harness:

```bash
dsh plugin add dsh-video-review-bslab
```

Or via npm:

```bash
npm install dsh-video-review-bslab
```

---

## Optional Environment Variables

- `DSH_VIDEO_REVIEW_ROOT`: Default root directory for scanning videos (defaults to `~/Movies`)
- `DSH_VIDEO_REVIEW_FFMPEG` / `FFMPEG_PATH`: Custom `ffmpeg` binary path (defaults to `ffmpeg`)
- `DSH_VIDEO_REVIEW_PYTHON`: Custom Python interpreter path (defaults to `python3`)

---

## Test

```bash
npm test
```

## License

MIT © [BSLab](https://bslab.cn)
