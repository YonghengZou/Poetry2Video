#!/usr/bin/env node
// FFmpeg 合成：自动识别 poems/<id>/audio/voice.mp3 与 bgm.mp3 → output/videos/<id>.mp4
// 用法: node core/encode.js <poem-id>
const fs = require("fs"), path = require("path"), { spawnSync } = require("child_process");
const { ROOT } = require("./server");
const poemId = process.argv[2];
if (!poemId) { console.error("用法: node core/encode.js <poem-id>"); process.exit(1); }
const poemDir = path.join(ROOT, "poems", poemId);
const framesDir = path.join(ROOT, "output", "frames", poemId);
let SB; try { SB = require(path.join(poemDir, "storyboard.js")); }
catch { console.error(`poems/${poemId}/storyboard.js 不存在`); process.exit(1); }
const total = SB.fps * SB.totalSec, sec = SB.totalSec;
const missing = [];
for (let f = 0; f < total; f++) if (!fs.existsSync(path.join(framesDir, `frame_${String(f).padStart(5, "0")}.png`))) missing.push(f);
if (missing.length) { console.error(`缺少 ${missing.length} 帧（首个 ${missing[0]}），请先运行 core/export-frames.js ${poemId}`); process.exit(1); }

const voice = path.join(poemDir, "audio", "voice.mp3"), bgm = path.join(poemDir, "audio", "bgm.mp3");
const out = path.join(ROOT, "output", "videos", `${poemId}.mp4`);
fs.mkdirSync(path.dirname(out), { recursive: true });
const hasV = fs.existsSync(voice), hasB = fs.existsSync(bgm);
const fmt = "aformat=sample_rates=48000:channel_layouts=stereo";
const fade = `afade=t=in:d=1.5,afade=t=out:st=${sec - 3}:d=3`;
const a = ["-y", "-framerate", "60", "-start_number", "0", "-i", path.join(framesDir, "frame_%05d.png")];
let filter = "";
if (hasV) a.push("-i", voice);
if (hasB) a.push("-stream_loop", "-1", "-i", bgm);
if (hasV && hasB) filter =
  `[1:a]${fmt},apad,asplit=2[key][vox];[2:a]${fmt},volume=0.35,${fade}[bg];` +
  `[bg][key]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=400[duck];` +
  `[duck][vox]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[aout]`;
else if (hasV) filter = `[1:a]${fmt},apad[aout]`;
else if (hasB) filter = `[1:a]${fmt},volume=0.6,${fade}[aout]`;

const vf = "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p";
if (filter) a.push("-filter_complex", filter, "-map", "0:v", "-map", "[aout]", "-c:a", "aac", "-b:a", "256k");
const enc = process.env.CPU ? ["-c:v", "libx264", "-preset", "slow", "-crf", "16", "-threads", "8"]
  : ["-c:v", "h264_nvenc", "-preset", "p7", "-tune", "hq", "-rc", "constqp", "-qp", "18"];
a.push("-vf", vf, ...enc, "-pix_fmt", "yuv420p", "-r", "60",
  "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
  "-t", String(sec), "-movflags", "+faststart", out);
console.log(`${poemId} → ${path.relative(ROOT, out)} | 音频: voice=${hasV} bgm=${hasB}`);
const r = spawnSync("ffmpeg", a, { stdio: "inherit" });
if (r.error) console.error("找不到 ffmpeg，请先安装并加入 PATH");
process.exit(r.status ?? 1);
