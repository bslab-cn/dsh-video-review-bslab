# dsh-video-review-bslab

DSH 视频精审与语音打点插件（BSLab Suite）：面向 DeepSeek Harness (DSH) 的独立视频审片工作台，提供直连 RFC 7233 Range 206 流媒体播放、帧级画笔/红框/箭头/序号批注、语音打点转写、双版对比、响度体检、修音与色彩 LUT 匹配、返修单导出及原生 AI 工具联动。

## 核心能力

- **直连 Range 206 流媒体服务**：本地回环直传视频流，支持毫秒级前进/后退拖拽寻址，远程访问自动降级回宿主路由，内置 Token 与敏感路径防越权校验。
- **帧级视觉批注与安全区参考**：支持红框、圆形、箭头、画笔、序号标记、橡皮擦以及 9:16 / 3:4 / 16:9 常见画幅安全区参考线，批注原帧与标注帧持久化落盘。
- **语音打点与转写**：浏览器端采集 16kHz 单声道 WAV 并直接对接 DSH 语音转写服务，边看片边口述返修意见。
- **双版对比与后期辅助**：支持同屏对比新旧版本、音频响度体检、修音处理与色彩 LUT 匹配。
- **返修单导出与原生 AI 工具**：结构化汇总画面穿帮、文字排版、动作节奏、声音配乐、合规隐私五大类批注，通过 SSE 与 2 项原生 AI 工具直接交给当前会话执行返修。

## 安装

在 DeepSeek Harness 中安装：

```bash
dsh plugin add dsh-video-review-bslab
```

或使用 npm：

```bash
npm install dsh-video-review-bslab
```

## 环境变量（可选）

- `DSH_VIDEO_REVIEW_ROOT`：默认视频扫描根目录（默认 `~/Movies`）
- `DSH_VIDEO_REVIEW_FFMPEG` / `FFMPEG_PATH`：自定义 `ffmpeg` 可执行文件路径（默认 `ffmpeg`）
- `DSH_VIDEO_REVIEW_PYTHON`：自定义 Python 解释器路径（默认 `python3`）

## 开发与测试

```bash
npm test
```

## License

MIT © BSLab (https://bslab.cn)
