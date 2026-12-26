#!/usr/bin/env node
// 通用逐帧导出。
// 用法: node core/export-frames.js <poem-id> [--ratio 16:9|9:16] [--ss 1|2] [--workers N] [--start F] [--end F] [--fresh]
const fs = require("fs"), path = require("path"), os = require("os"), crypto = require("crypto");
const { chromium } = require("playwright");
const { serve, ROOT } = require("./server");

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf("--" + name); return i < 0 ? def : args[i + 1]; };
const FLAGVAL = new Set(["ratio", "ss", "workers", "start", "end"]);
const positional = [];
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith("--")) { if (FLAGVAL.has(args[i].slice(2))) i++; }
  else positional.push(args[i]);
}
const poemId = positional[0];
const poemDir = path.join(ROOT, "poems", poemId || "");
const ratio = opt("ratio", "16:9");
const ss = Number(opt("ss", 1));
const workers = Math.max(1, Number(opt("workers", Math.min(8, os.cpus().length))));
const dir = path.join(ROOT, "output", "frames", poemId || "unknown");
const name = (f) => path.join(dir, `frame_${String(f).padStart(5, "0")}.png`);
const hms = (s) => new Date(Math.max(0, s) * 1000).toISOString().slice(11, 19);

(async () => {
  if (!poemId || !fs.existsSync(path.join(poemDir, "storyboard.js")))
    throw new Error(`用法: node core/export-frames.js <poem-id> [--ratio 16:9|9:16] ...  (poems/<poem-id>/storyboard.js 不存在)`);
  if (!["16:9", "9:16"].includes(ratio)) throw new Error("--ratio 只支持 16:9 或 9:16");
  const poem = require(path.join(poemDir, "poem.js"));
  if (poem.some((l) => !l)) console.warn("⚠ poem.js 尚有空行，对应分镜将渲染占位字。");

  // 源码/参数变化时清掉旧帧，避免断点续渲时新旧混杂（index.html 仅是加载器，不影响像素）
  const hash = crypto.createHash("sha1").update(ratio + ss);
  for (const f of ["poem.js", "storyboard.js"]) hash.update(fs.readFileSync(path.join(poemDir, f)));
  hash.update(fs.readFileSync(path.join(__dirname, "renderer-engine.js")));
  const stamp = hash.digest("hex");
  fs.mkdirSync(dir, { recursive: true });
  const stampFile = path.join(dir, ".stamp");
  const old = fs.existsSync(stampFile) ? fs.readFileSync(stampFile, "utf8") : "";
  if (old !== stamp || args.includes("--fresh"))
    for (const f of fs.readdirSync(dir)) if (/^frame_\d{5}\.png(\.tmp)?$/.test(f)) fs.unlinkSync(path.join(dir, f));
  fs.writeFileSync(stampFile, stamp);

  const server = await serve(0);
  const url = `http://127.0.0.1:${server.address().port}/?poem=${poemId}&headless=1&ratio=${ratio}&ss=${ss}`;
  const size = ratio === "9:16" ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 };
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ["--disable-gpu", "--force-color-profile=srgb", "--font-render-hinting=none", "--disable-background-timer-throttling"],
  });
  try {
    const openPage = async () => {
      const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      page.on("pageerror", (e) => console.error("\n页面错误:", e.message));
      await page.goto(url);
      await page.waitForFunction(() => window.READY === true || window.READY_FAIL, null, { timeout: 60000 });
      const fail = await page.evaluate(() => window.READY_FAIL);
      if (fail) throw new Error("页面初始化失败: " + fail);
      if (!(await page.evaluate(() => window.FONTS_OK))) throw new Error("字体未加载，请先执行 npm install");
      return page;
    };
    const first = await openPage();
    const total = await first.evaluate(() => window.VIDEO.totalFrames);
    const start = Number(opt("start", 0)), end = Math.min(total - 1, Number(opt("end", total - 1)));
    const todo = [];
    for (let f = start; f <= end; f++) if (!fs.existsSync(name(f))) todo.push(f);
    console.log(`${poemId} | ${size.width}x${size.height} | ss=${ss} | 待渲染 ${todo.length} 帧 | ${workers} 并行`);

    let next = 0, done = 0;
    const t0 = Date.now(); // 只用于估算剩余时间，不进入画面
    const work = async (page) => {
      while (next < todo.length) {
        const f = todo[next++];
        const b64 = await page.evaluate((n) => {
          window.renderFrame(n);
          return document.getElementById("stage").toDataURL("image/png").slice(22);
        }, f);
        fs.writeFileSync(name(f) + ".tmp", Buffer.from(b64, "base64"));
        fs.renameSync(name(f) + ".tmp", name(f));
        done++;
        if (done % 10 === 0 || done === todo.length) {
          const fps = done / ((Date.now() - t0) / 1000);
          process.stdout.write(`\r${done}/${todo.length} (${((done / todo.length) * 100).toFixed(1)}%) ${fps.toFixed(1)} 帧/s 剩余 ${hms((todo.length - done) / fps)}   `);
        }
      }
    };
    const pages = [first];
    while (pages.length < workers) pages.push(await openPage());
    await Promise.all(pages.map(work));
    console.log(`\n导出完成 → output/frames/${poemId}/`);
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => { console.error(e.message || e); process.exit(1); });
