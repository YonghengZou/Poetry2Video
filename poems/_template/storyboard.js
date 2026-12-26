/* 数据驱动分镜。camera: z=缩放(≥1), x/y=位移(逻辑像素)。
 * layout: 竖排文字块锚点 [中心x, 顶部y]（画幅比例），size=最大字号。 */
(function (root) {
  const LINES = typeof require === "function" ? require("./poem.js") : root.POEM_LINES;
  const PLACEHOLDER = ["甲乙丙丁，甲乙丙丁，甲乙丙丁。", "甲乙丙丁戊，甲乙丙丁；甲乙丙丁，甲乙丙丁。",
    "甲乙丙丁，甲乙丙丁，甲乙丙丁戊己庚？", "甲乙丙，甲乙丙丁，甲乙丙丁？",
    "甲乙丙丁戊己，甲乙丙丁戊己庚。甲乙丙丁，甲乙丙丁；甲乙丙丁，甲乙丙丁。",
    "甲乙丙丁，甲乙丙丁，甲乙丙丁戊己庚。", "甲乙丙，甲乙丙丁戊，甲乙丙丁？"];
  const S = (i, id, startSec, durationSec, sceneType, camera, palette, layout) => ({
    id, text: LINES[i] || PLACEHOLDER[i], isPlaceholder: !LINES[i],
    startSec, durationSec, sceneType, camera, palette, layout });
  const cam = (z0, x0, y0, z1, x1, y1) => ({ from: { z: z0, x: x0, y: y0 }, to: { z: z1, x: x1, y: y1 } });

  const STORYBOARD = {
    fps: 60, totalSec: 72,
    title: "沁园春·长沙", signature: "毛泽东 · 一九二五年", seal: "橘洲秋色",
    scenes: [
      S(0, "isle", 0, 9, "riverIsle", cam(1.00, 0, 0, 1.12, -24, 8),
        { sky: ["#b9c6c8", "#ece6d6"], ink: "#24363b", accent: "#c4702f", text: "#1c2a2e", halo: "#f3efe2" },
        { wide: [0.80, 0.11, 92], tall: [0.66, 0.09, 96] }),
      S(1, "maple", 9, 12, "mapleRiver", cam(1.05, 50, 0, 1.12, -50, -6),
        { sky: ["#f1d3a6", "#f7ead0"], ink: "#5a1710", accent: "#b8301f", water: "#2f6f6a", text: "#fff3dc", halo: "#3a0e08" },
        { wide: [0.77, 0.07, 80], tall: [0.5, 0.07, 86] }),
      S(2, "skyfish", 21, 10, "eagleFish", cam(1.10, -30, -20, 1.02, 20, 10),
        { sky: ["#8fb0ba", "#e9e2cc"], ink: "#14262c", accent: "#e0913f", water: "#163f48", text: "#10232a", halo: "#eef0e2" },
        { wide: [0.82, 0.07, 76], tall: [0.64, 0.07, 82] }),
      S(3, "vast", 31, 8, "inkVoid", cam(1.30, 0, -60, 1.00, 0, 0),
        { sky: ["#efe9da", "#e3dac6"], ink: "#1d1c1a", accent: "#c79a3b", text: "#a8741c", halo: "#fff6d8" },
        { wide: [0.5, 0.17, 108], tall: [0.5, 0.2, 116] }),
      S(4, "memory", 39, 12, "memories", cam(1.02, 30, 10, 1.10, -30, -14),
        { sky: ["#3b2616", "#8a6035"], ink: "#24150b", accent: "#e8b465", text: "#fbe9c4", halo: "#1c0f06" },
        { wide: [0.5, 0.15, 76], tall: [0.5, 0.11, 78] }),
      S(5, "seal", 51, 11, "sealWaves", cam(1.00, 40, 0, 1.14, -40, 0),
        { sky: ["#e9dfc8", "#d8c8a8"], ink: "#181613", accent: "#b3261b", text: "#141210", halo: "#f4ecda" },
        { wide: [0.68, 0.10, 100], tall: [0.56, 0.08, 104] }),
      S(6, "wave", 62, 10, "giantWave", cam(1.14, -20, 14, 1.02, 0, 0),
        { sky: ["#0c1c25", "#4e6d76"], ink: "#06141b", accent: "#d9b56a", text: "#f4efdf", halo: "#051016" },
        { wide: [0.76, 0.09, 96], tall: [0.64, 0.08, 100] }),
    ],
  };
  if (typeof module !== "undefined") module.exports = STORYBOARD;
  else root.STORYBOARD = STORYBOARD;
})(this);
