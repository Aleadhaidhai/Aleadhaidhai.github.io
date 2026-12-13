const SUITS = ['S', 'H', 'C', 'D'];
const RANKS = Array.from({ length: 13 }, (_, i) => i + 2);
const ALL_RANKS = [...RANKS, 16, 17];
const FACES = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A', 16: '小王', 17: '大王' };
const NAMES = {
  single: '单张', pair: '对子', triple: '三张', full: '三带对',
  straight: '顺子', pairs: '三连对', plate: '钢板', flush: '同花顺',
};

export function createDeck() {
  const deck = [];
  for (let pack = 0; pack < 2; pack++) {
    for (const rank of RANKS) {
      for (const suit of SUITS) deck.push({ id: deck.length, rank, suit });
    }
    for (const rank of [16, 17]) deck.push({ id: deck.length, rank, suit: 'J' });
  }
  return deck;
}

export function rankText(rank) {
  return FACES[rank] || String(rank);
}

export function strength(rank, level) {
  return rank === level ? 15 : rank;
}

export function isWild(card, level) {
  return card.suit === 'H' && card.rank === level;
}

// 连续牌只能在最前面把 A 当 1。以最高点数标识一段，级牌在连续牌里不升点。
const RUNS = [];
for (const [type, length, copies] of [['straight', 5, 1], ['pairs', 3, 2], ['plate', 2, 3]]) {
  for (let high = length; high <= 14; high++) {
    const ranks = Array.from({ length }, (_, i) => high - length + i + 1);
    if (ranks[0] === 1) ranks[0] = 14;
    RUNS.push({ type, high, ranks, copies, size: length * copies });
  }
}

function tier(type, size) {
  if (type === 'kings') return 11;
  if (type === 'flush') return 5.5;
  return type === 'bomb' ? size : 0;
}

function point({ type, rank }, level) {
  return ['straight', 'pairs', 'plate', 'flush'].includes(type) ? rank : strength(rank, level);
}

export function beats(pattern, target, level) {
  if (!pattern) return false;
  if (!target) return true;
  const power = tier(pattern.type, pattern.size) - tier(target.type, target.size);
  if (power !== 0) return power > 0;
  return pattern.type === target.type && pattern.size === target.size && point(pattern, level) > point(target, level);
}

function label(type, rank, size) {
  if (type === 'kings') return '四大天王';
  const name = type === 'bomb' ? size + ' 张炸' : NAMES[type];
  return name + ' · ' + rankText(rank);
}

// 判牌和提示共用同一套规则。判牌要求用尽所选牌，提示只按牌型所需的点数取牌，
// 相同牌型、强度和张数保留一个尽量少用红桃级牌的组合，不枚举整手牌的子集。
function collect(cards, level, target, exact) {
  const groups = Array.from({ length: 18 }, () => []);
  const wild = [];
  for (const card of cards) {
    if (isWild(card, level)) wild.push(card);
    else groups[card.rank].push(card);
  }
  const result = new Map();
  function accepts(type, size) {
    if (exact ? size !== cards.length : size > cards.length) return false;
    return !target || type === target.type || tier(type, size) > tier(target.type, target.size);
  }
  function offer(type, rank, size, natural) {
    const missing = size - natural.length;
    if (missing > wild.length) return;
    const key = type + ':' + rank + ':' + size;
    if (result.get(key)?.missing <= missing) return;
    const pattern = { type, rank, size, label: label(type, rank, size) };
    if (!beats(pattern, target, level)) return;
    const chosen = missing ? natural.concat(wild.slice(0, missing)) : natural;
    result.set(key, { cards: chosen, pattern, missing });
  }

  const available = (rank) => groups[rank].length + (rank <= 14 ? wild.length : 0);
  for (const rank of ALL_RANKS) {
    const count = available(rank);
    const natural = groups[rank];
    // 配牌不搭其他实牌时，单张和纯双配都按本级点数出。
    if (natural.length || rank === level) {
      if (accepts('single', 1) && count >= 1) offer('single', rank, 1, natural.slice(0, 1));
      if (accepts('pair', 2) && count >= 2) offer('pair', rank, 2, natural.slice(0, 2));
    }
    if (rank > 14 || count < 3) continue;
    if (accepts('triple', 3)) offer('triple', rank, 3, natural.slice(0, 3));
    for (let size = 4; size <= Math.min(count, 10); size++) {
      if (accepts('bomb', size)) offer('bomb', rank, size, natural.slice(0, size));
    }
    if (accepts('full', 5)) {
      const triple = natural.slice(0, 3);
      for (const other of ALL_RANKS) {
        if (other === rank || available(other) < 2) continue;
        offer('full', rank, 5, triple.concat(groups[other].slice(0, 2)));
      }
    }
  }

  for (const { type, high, ranks, copies, size } of RUNS) {
    const ordinary = accepts(type, size);
    const flush = type === 'straight' && accepts('flush', size);
    if (!ordinary && !flush) continue;
    const chosen = [];
    for (const rank of ranks) chosen.push(...groups[rank].slice(0, copies));
    if (chosen.length + wild.length < size) continue;
    if (flush) {
      for (const suit of SUITS) {
        const suited = ranks.map((rank) => groups[rank].find((c) => c.suit === suit)).filter(Boolean);
        offer('flush', high, size, suited);
      }
    }
    if (!ordinary) continue;
    if (type === 'straight' && chosen.length === size && chosen.every((c) => c.suit === chosen[0].suit)) {
      // 同花的五张实牌只能算同花顺。另有杂色替牌或配牌时，也能提示普通顺子。
      const other = ranks.flatMap((rank) => groups[rank]).find((c) => c.suit !== chosen[0].suit);
      if (other) chosen[ranks.indexOf(other.rank)] = other;
      else if (wild.length) chosen.pop();
      else continue;
    }
    offer(type, high, size, chosen);
  }

  if (accepts('kings', 4) && groups[16].length === 2 && groups[17].length === 2) {
    offer('kings', 17, 4, groups[16].concat(groups[17]));
  }
  return Array.from(result.values(), ({ cards, pattern }) => ({ cards, pattern }));
}

export function patterns(cards, level) {
  if (!Array.isArray(cards) || !cards.length || cards.length > 10) return [];
  if (!cards.every((card) => ALL_RANKS.includes(card?.rank))) return [];
  const ids = cards.map((card) => card.id).filter((id) => id != null);
  if (new Set(ids).size !== ids.length) return [];
  return collect(cards, level, null, true)
    .map(({ pattern }) => pattern)
    .sort((a, b) => tier(b.type, b.size) - tier(a.type, a.size) || point(b, level) - point(a, level));
}

export function hints(hand, level, target = null) {
  if (!hand.length || target?.type === 'kings') return [];
  return collect(hand, level, target, false).sort(({ pattern: a }, { pattern: b }) =>
    tier(a.type, a.size) - tier(b.type, b.size) || a.size - b.size || point(a, level) - point(b, level),
  );
}
