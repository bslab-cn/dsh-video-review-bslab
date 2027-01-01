# BSLab · 视频精审、逐帧圈选批注与语音打点工作台 (`dsh-video-review-bslab`)

[![npm version](https://img.shields.io/npm/v/dsh-video-review-bslab?style=flat-square&color=e5b869&label=npm)](https://www.npmjs.com/package/dsh-video-review-bslab)
[![npm downloads](https://img.shields.io/npm/dm/dsh-video-review-bslab?style=flat-square&color=34d399&label=downloads)](https://www.npmjs.com/package/dsh-video-review-bslab)
[![GitHub stars](https://img.shields.io/github/stars/bslab-cn/dsh-video-review-bslab?style=flat-square&color=60a5fa)](https://github.com/bslab-cn/dsh-video-review-bslab)
[![License: MIT](https://img.shields.io/badge/license-MIT-8b5cf6?style=flat-square)](./LICENSE)

> **简体中文** | [English](./README.en.md) | 官网：[bslab.cn](https://bslab.cn)
>
> **让 AI 看懂你要改视频的哪一帧、哪一块、怎么改。**  
> 专为 DeepSeek Harness (DSH) 打造的独立视频审片工作台：边看片边逐帧画红框 / 箭头 / 序号批注、按住说话语音转文字打点、9:16 / 3:4 / 16:9 平台安全区防遮挡、双版 A/B 同屏对比、音频响度体检与修音、色彩 LUT 匹配，一键导出带精确时间码与批注截图的结构化返修单，直接交回主对话驱动 AI 精准返修。
>
> **Frame-Accurate Video Review, Markup & Voice-Note Workbench for DeepSeek Harness (DSH)** — Draw boxes/arrows/numbered callouts on paused frames, dictate voice notes with speech-to-text, check 9:16/3:4/16:9 safe zones, A/B compare versions, run loudness/denoise & LUT color matching, and hand structured revision sheets directly back to your AI assistant.

---

## 效果演示

![dsh-video-review-bslab 逐帧审片、圈选批注与一键回传返修单演示](https://raw.githubusercontent.com/bslab-cn/dsh-video-review-bslab/main/docs/assets/demo.gif)

*实时动图：逐帧精播定位穿帮 → 画框标注 → 一键回传结构化 AI 返修单*

| 逐帧圈选批注与安全区审片台 | 双版 A/B 同屏对比与 EBU R128 响度体检 |
| :---: | :---: |
| ![视频精审工作台，支持逐帧红框箭头序号批注与平台安全区](https://raw.githubusercontent.com/bslab-cn/dsh-video-review-bslab/main/docs/assets/review-workbench.png) | ![双版 A/B 对比滑块、EBU R128 响度体检与 LUT 色彩匹配](https://raw.githubusercontent.com/bslab-cn/dsh-video-review-bslab/main/docs/assets/ab-loudness.png) |
| *毫秒级 Range 206 流播、9:16/3:4/16:9 安全区与语音打点* | *V1/V2 同屏卷帘对比、响度峰值达标检测与 LUT 匹配* |

---

## 为什么用它？传统改片 vs 闭环精审

| 对比维度 | 传统发文字改片 | 闭环视频精审（`dsh-video-review-bslab`） |
| :--- | :--- | :--- |
| **定位穿帮** | “第 3 秒右上角手穿帮了”，AI 经常改错帧、改错位置 | **暂停即圈选红框 / 箭头 / ①②③**，自动双存原帧与标注帧 PNG |
| **记录反馈** | 一边暂停一边手敲时间码和修改意见，思路频繁中断 | **边看边说语音打点**，16kHz WAV 直转文字并精确附带时间码与帧号 |
| **验收新旧版** | 两个播放器来回切，看不出哪里变好、哪里退步 | **双版 A/B 同屏卷帘对比**，叠加响度体检与 LUT 色彩匹配 |
| **交回 AI 返修** | 手动截图、整理文档再贴回聊天框 | **`video_review_state` 原生工具直读**，结构化返修单一键回传主对话 |

---

## 核心亮点一览

| 能力模块 | 解决的痛点 | 核心能力 |
| :--- | :--- | :--- |
| **逐帧精播 + 快进快退 + 极速拖拽** | 审 AI 视频或剪辑成片要切外部播放器，拖进度条卡顿、反复重看找穿帮太费时 | 本地回环 RFC 7233 `Range 206` 直连流媒体，毫秒级前/后寻址零卡顿；内置**可调步长快退/快进按钮（默认 ±5s，支持 1s–30s 切换与按住连进连退）**、进度条悬停时间预览、**0.25x–4x** 多档倍速（`[` / `]` 切换），空格播放暂停、`J`/`L` 或 `Shift+←/→` 快退快进、`Alt+←/→` 细跳 1s、方向键或 `,`/`.` 逐帧步进；远程访问自动降级回宿主路由，内置 Token 与敏感路径防越权校验 |
| **帧级圈选批注 + 平台安全区** | 文字描述“第 3 秒右上角那个手穿帮了”AI 经常改错地方；短视频导出后字幕被平台 UI 挡住 | 暂停帧直接画**红框 / 椭圆 / 箭头 / 自由画笔 / ①②③ 序号**并支持橡皮擦精准擦除；自动双存原帧与标注帧 PNG；内置 **9:16（抖音/视频号）/ 3:4（小红书）/ 16:9（横屏）**安全区参考线 |
| **边看边说 · 语音打点转文字** | 看片发现 10 处穿帮，逐条手敲时间码和修改意见太累 | 浏览器端直接录制 16kHz 单声道 WAV 对接 DSH `speechToText` 语音转写，看片口述即刻落为带精确时间码与帧号的返修批注 |
| **双版 A/B 对比 + 音画后期体检** | 改完一版不知道哪里变好了、哪里又崩了；配音忽大忽小、镜头色差明显 | 同屏切换对比新旧两版视频；内置**音频响度体检、人声修音**与**色彩 LUT 匹配**，审完顺手做后期质检 |
| **五大类返修单 + 原生 AI 工具闭环** | 审完片还得手动截图、整理文档再贴给 AI，来回折腾 | 按「**画面穿帮 / 文字排版 / 动作节奏 / 声音配乐 / 合规隐私**」分类汇总返修单；注册 `video_review_open` 与 `video_review_state` 两项原生 AI 工具，对话助手可直接拉起审片台并实时读取全部帧级批注 |
| **BSLab 套件无缝联动** | 画布生成完视频或聊天里收到成片，还得自己找文件导入 | 顶部栏一键启停，同时与 `dsh-image-video-canvas-bslab`（香蕉画布）和 `dsh-compact-preview-bslab`（全能预览）原生打通，点视频卡片直接进审片台 |

---

## 典型 30 秒审片返修闭环

1. **一键开片**：点击 DSH 顶栏审片按钮，或在香蕉画布 / 聊天预览里直接拉起目标视频（也可让 AI 调用 `video_review_open` 打开）。
2. **逐帧抓穿帮**：空格暂停 + 方向键精定位，用红框/箭头/序号圈出问题区域，顺手开启 9:16 或 3:4 安全区检查字幕边距。
3. **口述打点**：直接语音录入返修意见，自动附带精确到毫秒的时间码、帧号与归类标签。
4. **交回 AI 改片**：导出结构化返修单或直接让主对话助手调用 `video_review_state` 读取所有批注与标注帧，精准返修后切双版 A/B 对比验收。

---

## 安装

在 DeepSeek Harness 中安装：

```bash
dsh plugin add dsh-video-review-bslab
```

或通过 npm 安装：

```bash
npm install dsh-video-review-bslab
```

---

## 可选环境变量

插件默认开箱即用，如需自定义扫描目录或本机媒体工具路径，可配置：

- `DSH_VIDEO_REVIEW_ROOT`：默认视频扫描根目录（默认 `~/Movies`）
- `DSH_VIDEO_REVIEW_FFMPEG` / `FFMPEG_PATH`：自定义 `ffmpeg` 可执行文件路径（默认 `ffmpeg`）
- `DSH_VIDEO_REVIEW_PYTHON`：自定义 Python 解释器路径（默认 `python3`）

---

## 开发与测试

```bash
npm test
```

## License

MIT © [BSLab](https://bslab.cn)
