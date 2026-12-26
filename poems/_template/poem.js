/* 新诗词模板：复制整个目录为 poems/<poem-id>/ 后开始编辑。
 * 1. 把正文按分镜顺序粘贴进 POEM_LINES（保留标点，引擎按标点分列竖排），留空则显示占位字；
 * 2. 在 storyboard.js 中改 title/signature/scenes（时长、镜头、色板、文字位置）；
 * 3. 把配音、背景音乐放到 audio/voice.mp3、audio/bgm.mp3（可选）。 */
(function (root) {
  const POEM_LINES = [
    "", // 1 · 分镜 1 正文
    "", // 2 · 分镜 2 正文
    "", // 3 · 分镜 3 正文
    "", // 4 · 分镜 4 正文
    "", // 5 · 分镜 5 正文
    "", // 6 · 分镜 6 正文
    "", // 7 · 分镜 7 正文
  ];
  if (typeof module !== "undefined") module.exports = POEM_LINES;
  else root.POEM_LINES = POEM_LINES;
})(this);
