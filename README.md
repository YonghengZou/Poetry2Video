# Poetry2Video · 古诗词视频确定性逐帧渲染管线（1080p / 60fps）

core 公共引擎 + poems 诗词内容库，每新增一首诗只需在 `poems/` 下建一个目录。

> 本仓库只含渲染引擎与模板；诗词正文、分镜、配音、BGM 与成片均为本地内容，不在仓库中（见 `.gitignore`）。

## 目录
```
├─ package.json              全局依赖（Playwright、字体只装一份）
├─ core/                     所有诗词共用的引擎与流程
│  ├─ renderer-engine.js     核心渲染引擎：renderFrame(frameIndex) 与全部绘图函数
│  ├─ index.html             通用预览 / 无头渲染页面（?poem=<id> 选择诗词）
│  ├─ server.js              零依赖本地静态服务（项目根为服务根）
│  ├─ export-frames.js       通用逐帧导出
│  └─ encode.js              通用 FFmpeg 合成与混音
├─ poems/<poem-id>/          每首诗一个目录（默认不进 git，用 _template 起步）
│  ├─ poem.js                正文（引擎按标点自动分列竖排）
│  ├─ storyboard.js          分镜时间轴：时长、场景、镜头、色板、文字位置
│  └─ audio/                 可选 voice.mp3、bgm.mp3
├─ poems/_template/          新诗词模板（随仓库分发）
├─ output/
│  ├─ frames/<poem-id>/      导帧时生成（按诗词隔离，可断点续渲）
│  └─ videos/<poem-id>.mp4   合成时生成
└─ scripts/build.js          一键：导帧 → 合成
```

## 1. 环境
Node 18+，FFmpeg（Windows: `winget install ffmpeg`；macOS: `brew install ffmpeg`；Ubuntu: `sudo apt install ffmpeg`）。
```bash
npm install
npm run setup          # 下载与 Playwright 版本匹配的 Chromium
```

## 2. 新增一首诗
```bash
# 复制 poems/_template/ 目录后改名，例如 poems/jiangjinjiu/
# 编辑 poem.js 粘贴正文（留空则显示"甲乙丙丁"占位字）
# 编辑 storyboard.js 调整时长、镜头、色板、文字位置（各分镜需首尾相接）
# 放入 audio/voice.mp3、bgm.mp3（可选）
node scripts/build.js jiangjinjiu
```

## 3. 预览
```bash
npm run preview        # http://127.0.0.1:5173/?poem=qinyuanchun-changsha
```
竖屏加 `&ratio=9:16`。空格播放/暂停，←/→ 单帧，Shift+←/→ 跳 1 秒，下方按钮跳分镜。
预览是实时绘制，机器跟不上时会跳帧；导出不受影响。

## 4. 逐帧导出
```bash
node core/export-frames.js <poem-id>                   # 16:9
node core/export-frames.js <poem-id> --ratio 9:16      # 竖屏
node core/export-frames.js <poem-id> --ss 2            # 2x 超采样（更慢，输出仍为 1080p）
node core/export-frames.js <poem-id> --workers 4       # 并行页面数
node core/export-frames.js <poem-id> --start 0 --end 539
```
- 帧保存在 `output/frames/<poem-id>/`，中断后重跑自动续传；正文、分镜、引擎或画幅变化时自动清掉旧帧。
- 同一诗词目录一次只放一种画幅的帧，换画幅前先把成片存档。
- 磁盘：实测 1080p60 × 72s PNG 序列约 17 GB。
- 想用系统已有的 Chromium：设置环境变量 `CHROME_PATH`。

## 5. 合成
```bash
node core/encode.js <poem-id>    # 自动识别 poems/<id>/audio/voice.mp3、bgm.mp3
```
人声出现时自动压低 BGM（sidechaincompress duck），成片输出 `output/videos/<poem-id>.mp4`。
无 NVIDIA 显卡时设环境变量 `CPU=1` 改用 libx264。

## 6. 一键构建
```bash
node scripts/build.js <poem-id> [--ratio 16:9|9:16] [--workers N] [--fresh]
                                [--skip-frames]   # 只重新合成
                                [--clean-frames]  # 合成后删帧省磁盘
```

## 调整
- 时长/镜头/色板/文字位置：`poems/<id>/storyboard.js`。
- 成片偏大主要来自胶片颗粒：调低 `core/renderer-engine.js` 中的 `0.075` / `0.2`，或用 `-crf 18`。
- 朗读与画面对齐：按录音修改各分镜 `startSec` / `durationSec`，同时改 `totalSec`。
- 逐帧一致性指同一机器、同一 Chromium 版本；跨系统的抗锯齿可能有细微差别。

## License
[MIT](LICENSE)。仅覆盖本仓库代码；诗词文本、音频素材的版权另行确认。
