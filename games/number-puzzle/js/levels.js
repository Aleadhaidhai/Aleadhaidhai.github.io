import { adjacent } from './engine.js';

// 固定开局方便重玩和比较纪录，steps 是最短解长度，不是步数上限。
export const LEVELS = [
  { initial: [1, 2, 3, 5, 6, 0, 4, 7, 8], steps: 5 },
  { initial: [1, 6, 2, 4, 0, 3, 7, 5, 8], steps: 6 },
  { initial: [1, 2, 3, 0, 7, 5, 8, 4, 6], steps: 7 },
  { initial: [1, 2, 3, 8, 5, 6, 4, 7, 0], steps: 8 },
  { initial: [1, 0, 2, 4, 5, 6, 7, 3, 8], steps: 9 },
  { initial: [1, 3, 0, 4, 8, 5, 7, 6, 2], steps: 10 },
  { initial: [1, 3, 6, 0, 5, 8, 4, 2, 7], steps: 11 },
  { initial: [0, 1, 2, 8, 7, 3, 4, 6, 5], steps: 12 },
  { initial: [2, 0, 5, 4, 6, 3, 7, 1, 8], steps: 13 },
  { initial: [1, 2, 3, 4, 6, 5, 0, 8, 7], steps: 14 },
  { initial: [8, 7, 3, 2, 4, 5, 1, 0, 6], steps: 15 },
  { initial: [3, 6, 4, 2, 0, 5, 1, 7, 8], steps: 16 },
];

const cells = Array.from({ length: 9 }, (_, i) => i);
const neighbors = cells.map((i) => cells.filter((j) => adjacent(i, j, 3)));
const distance = cells.map((target) => cells.map((i) =>
  Math.abs(i % 3 - target % 3) + Math.abs(Math.floor(i / 3) - Math.floor(target / 3)),
));

// IDA* 只保留当前搜索路径。每块数字到目标的曼哈顿距离之和是剩余步数的下界。
export function hintTile(board) {
  if (!Array.isArray(board) || board.length !== 9 || !cells.every((n) => board.includes(n))) return null;
  const tiles = [...board];
  const estimate = tiles.reduce((sum, n, i) => sum + (n ? distance[n - 1][i] : 0), 0);
  if (!estimate) return null;

  function search(blank, previous, lowerBound, remaining) {
    for (const from of neighbors[blank]) {
      if (from === previous) continue;
      const tile = tiles[from];
      const costs = distance[tile - 1];
      const next = lowerBound - costs[from] + costs[blank];
      if (next >= remaining) continue;
      if (next === 0) return tile;
      tiles[blank] = tile;
      tiles[from] = 0;
      if (search(from, blank, next, remaining - 1)) return tile;
      tiles[from] = tile;
      tiles[blank] = 0;
    }
    return null;
  }

  // 每次滑动都会改变距离和的奇偶性。3×3 可解棋盘最远 31 步，测试用反向 BFS 验证。
  const blank = tiles.indexOf(0);
  for (let limit = estimate; limit <= 31; limit += 2) {
    const tile = search(blank, -1, estimate, limit);
    if (tile) return tile;
  }
  return null;
}
