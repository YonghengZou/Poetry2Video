#!/usr/bin/env node
// 一键构建：导帧 → 合成视频。
// 用法: node scripts/build.js <poem-id> [--ratio 16:9|9:16] [--workers N] [--fresh] [--skip-frames] [--clean-frames]
//   --skip-frames   跳过导帧，只用现有帧重新合成视频
//   --clean-frames  合成成功后删除该诗词的序列帧
const path = require("path"), { spawnSync } = require("child_process");
const ROOT = path.join(__dirname, "..");
const args = process.argv.slice(2);
const FLAGVAL = new Set(["ratio", "ss", "workers", "start", "end"]);
const positional = [], passthrough = [];
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith("--")) {
    const flag = args[i].slice(2);
    if (FLAGVAL.has(flag)) { passthrough.push(args[i], args[++i]); }
    else if (flag !== "skip-frames" && flag !== "clean-frames") passthrough.push(args[i]);
  } else positional.push(args[i]);
}
const poemId = positional[0];
if (!poemId) { console.error("用法: node scripts/build.js <poem-id> [--ratio 16:9|9:16] [--workers N] [--fresh] [--skip-frames] [--clean-frames]"); process.exit(1); }
const run = (script) => {
  console.log(`\n=== ${script} ${poemId} ===`);
  const r = spawnSync(process.execPath, [path.join(ROOT, "core", script), poemId, ...passthrough], { stdio: "inherit", cwd: ROOT });
  if (r.status !== 0) process.exit(r.status ?? 1);
};
if (!args.includes("--skip-frames")) run("export-frames.js");
run("encode.js");
if (args.includes("--clean-frames")) {
  const dir = path.join(ROOT, "output", "frames", poemId);
  require("fs").rmSync(dir, { recursive: true, force: true });
  console.log(`已清理 ${path.relative(ROOT, dir)}`);
}
console.log(`\n完成 → output/videos/${poemId}.mp4`);
