// 零依赖静态服务器：预览与导出共用（避免 file:// 的字体加载限制）
// 根目录 = 项目根，core/ 引擎与 poems/<id>/ 内容都在可服务范围内
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css", ".woff2": "font/woff2", ".woff": "font/woff", ".mp3": "audio/mpeg", ".png": "image/png", ".jpg": "image/jpeg", ".json": "application/json" };

function serve(port = 0) {
  const server = http.createServer((req, res) => {
    let file;
    try {
      const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
      file = p === "/" ? path.join(ROOT, "core", "index.html") : path.join(ROOT, p);
    } catch { res.writeHead(400).end(); return; }
    if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403).end(); return; }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404).end(`not found: ${req.url}`); return; }
      res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" }).end(data);
    });
  });
  return new Promise((resolve, reject) => { server.on("error", reject); server.listen(port, "127.0.0.1", () => resolve(server)); });
}
function listPoems() {
  const dir = path.join(ROOT, "poems");
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((d) => !d.startsWith("_") && fs.existsSync(path.join(dir, d, "storyboard.js")));
}
module.exports = { serve, listPoems, ROOT };
if (require.main === module) {
  const poems = listPoems();
  serve(Number(process.env.PORT) || 5173).then((s) => {
    console.log(`预览: http://127.0.0.1:${s.address().port}/?poem=${poems[0] || "<poem-id>"}`);
    console.log(`可用诗词: ${poems.join(", ") || "(poems/ 为空)"}  (竖屏加 &ratio=9:16)`);
  });
}
