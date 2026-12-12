export const SEAT_COUNT = 3;
export const HAND_INIT_SIZE = 17;
export const BOTTOM_CARD_COUNT = 3;
export const MAX_REDEALS = 2;

export const SUITS = [
  { key: 'spade', symbol: '♠', color: 'black', order: 4 },
  { key: 'heart', symbol: '♥', color: 'red', order: 3 },
  { key: 'club', symbol: '♣', color: 'black', order: 2 },
  { key: 'diamond', symbol: '♦', color: 'red', order: 1 },
];

export const RANKS = [
  { value: 3, label: '3' },
  { value: 4, label: '4' },
  { value: 5, label: '5' },
  { value: 6, label: '6' },
  { value: 7, label: '7' },
  { value: 8, label: '8' },
  { value: 9, label: '9' },
  { value: 10, label: '10' },
  { value: 11, label: 'J' },
  { value: 12, label: 'Q' },
  { value: 13, label: 'K' },
  { value: 14, label: 'A' },
  { value: 15, label: '2' },
];

const VALUE_TO_LABEL = {
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: '10',
  11: 'J',
  12: 'Q',
  13: 'K',
  14: 'A',
  15: '2',
  16: '小王',
  17: '大王',
};

const SUIT_ORDER = {
  joker: 5,
  spade: 4,
  heart: 3,
  club: 2,
  diamond: 1,
};

export function valueLabel(val) {
  return VALUE_TO_LABEL[val] || String(val);
}

export function cardDisplayText(card) {
  if (!card) return '';
  if (card.suit === 'joker') return card.rankLabel;
  return `${card.suitSymbol}${card.rankLabel}`;
}

export function createDeck() {
  const deck = [];
  let seq = 1;
  for (const rank of RANKS) {
    for (const suit of SUITS) {
      deck.push({
        id: `d_${seq++}`,
        suit: suit.key,
        suitSymbol: suit.symbol,
        color: suit.color,
        rankLabel: rank.label,
        value: rank.value,
      });
    }
  }
  deck.push({
    id: `d_${seq++}`,
    suit: 'joker',
    suitSymbol: '🃏',
    color: 'black',
    rankLabel: '小王',
    value: 16,
  });
  deck.push({
    id: `d_${seq++}`,
    suit: 'joker',
    suitSymbol: '👑',
    color: 'red',
    rankLabel: '大王',
    value: 17,
  });
  return deck;
}

export function shuffle(list, rng = Math.random) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function sortHandDesc(cards) {
  return [...(cards || [])].sort((a, b) => {
    if (b.value !== a.value) return b.value - a.value;
    return (SUIT_ORDER[b.suit] || 0) - (SUIT_ORDER[a.suit] || 0);
  });
}

export function buildValueCounts(cards) {
  const map = new Map();
  for (const c of cards) {
    map.set(c.value, (map.get(c.value) || 0) + 1);
  }
  return map;
}

function groupCardsByValue(cards) {
  const map = new Map();
  for (const c of sortHandDesc(cards)) {
    if (!map.has(c.value)) map.set(c.value, []);
    map.get(c.value).push(c);
  }
  return map;
}

function findConsecutiveRuns(sortedAscValues, minLen) {
  const runs = [];
  if (sortedAscValues.length < minLen) return runs;
  let start = 0;
  for (let i = 1; i <= sortedAscValues.length; i += 1) {
    if (i === sortedAscValues.length || sortedAscValues[i] !== sortedAscValues[i - 1] + 1) {
      const len = i - start;
      if (len >= minLen) {
        runs.push(sortedAscValues.slice(start, i));
      }
      start = i;
    }
  }
  return runs;
}

function tryClassifyAirplaneSingle(counts, n) {
  if (n < 8 || n % 4 !== 0) return null;
  const k = n / 4;
  if (k < 2) return null;
  const tripleVals = [];
  for (const [val, cnt] of counts.entries()) {
    if (cnt >= 3 && val <= 14) tripleVals.push(val);
  }
  tripleVals.sort((a, b) => a - b);
  let bestEnd = -1;
  for (let i = 0; i <= tripleVals.length - k; i += 1) {
    if (tripleVals[i + k - 1] - tripleVals[i] !== k - 1) continue;
    const rem = new Map(counts);
    for (let v = tripleVals[i]; v <= tripleVals[i + k - 1]; v += 1) {
      const left = (rem.get(v) || 0) - 3;
      if (left <= 0) rem.delete(v);
      else rem.set(v, left);
    }
    // Disallow rocket pair as kickers in airplane_single
    if ((rem.get(16) || 0) > 0 && (rem.get(17) || 0) > 0) continue;
    let remTotal = 0;
    for (const cnt of rem.values()) remTotal += cnt;
    if (remTotal === k) {
      bestEnd = tripleVals[i + k - 1];
    }
  }
  if (bestEnd === -1) return null;
  return {
    type: 'airplane_single',
    label: '飞机带单',
    mainValue: bestEnd,
    chainLength: k,
    count: n,
    isBomb: false,
  };
}

function tryClassifyAirplanePair(counts, n) {
  if (n < 10 || n % 5 !== 0) return null;
  const k = n / 5;
  if (k < 2) return null;
  const tripleVals = [];
  for (const [val, cnt] of counts.entries()) {
    if (cnt >= 3 && val <= 14) tripleVals.push(val);
  }
  tripleVals.sort((a, b) => a - b);
  let bestEnd = -1;
  for (let i = 0; i <= tripleVals.length - k; i += 1) {
    if (tripleVals[i + k - 1] - tripleVals[i] !== k - 1) continue;
    const rem = new Map(counts);
    for (let v = tripleVals[i]; v <= tripleVals[i + k - 1]; v += 1) {
      const left = (rem.get(v) || 0) - 3;
      if (left <= 0) rem.delete(v);
      else rem.set(v, left);
    }
    let allEven = true;
    let remTotal = 0;
    for (const [val, cnt] of rem.entries()) {
      if (val >= 16 || cnt % 2 !== 0) {
        allEven = false;
        break;
      }
      remTotal += cnt;
    }
    if (allEven && remTotal === k * 2) {
      bestEnd = tripleVals[i + k - 1];
    }
  }
  if (bestEnd === -1) return null;
  return {
    type: 'airplane_pair',
    label: '飞机带对',
    mainValue: bestEnd,
    chainLength: k,
    count: n,
    isBomb: false,
  };
}

function tryClassifyFourTwoSingles(counts, n) {
  if (n !== 6) return null;
  let quadVal = -1;
  for (const [val, cnt] of counts.entries()) {
    if (cnt === 4 && val > quadVal) quadVal = val;
  }
  if (quadVal === -1) return null;
  if ((counts.get(16) || 0) > 0 && (counts.get(17) || 0) > 0) return null;
  return {
    type: 'four_two_singles',
    label: '四带二',
    mainValue: quadVal,
    chainLength: 1,
    count: 6,
    isBomb: false,
  };
}

function tryClassifyFourTwoPairs(counts, n) {
  if (n !== 8) return null;
  const quads = [];
  for (const [val, cnt] of counts.entries()) {
    if (cnt === 4) quads.push(val);
  }
  if (quads.length === 0) return null;
  quads.sort((a, b) => b - a);
  for (const q of quads) {
    let ok = true;
    for (const [val, cnt] of counts.entries()) {
      if (val === q) continue;
      if (val >= 16 || cnt % 2 !== 0) {
        ok = false;
        break;
      }
    }
    if (ok) {
      return {
        type: 'four_two_pairs',
        label: '四带两对',
        mainValue: q,
        chainLength: 1,
        count: 8,
        isBomb: false,
      };
    }
  }
  return null;
}

/**
 * Classifies a selected array of cards into one of the 14 official Dou Dizhu combinations.
 * Accepts optional preferredType (e.g. targetCombo.type) to resolve rare dual-interpretation
 * hands such as 77778888 (four_two_pairs vs airplane_single) or 333444555666 (airplane vs airplane_single).
 */
export function classifyCombo(cards, preferredType = null) {
  if (!Array.isArray(cards) || cards.length === 0) return null;
  const n = cards.length;
  const counts = buildValueCounts(cards);
  const uniqueVals = [...counts.keys()].sort((a, b) => a - b);

  if (n === 1) {
    return {
      type: 'single',
      label: '单张',
      mainValue: uniqueVals[0],
      chainLength: 1,
      count: 1,
      isBomb: false,
    };
  }

  if (n === 2) {
    if (uniqueVals.length === 2 && uniqueVals[0] === 16 && uniqueVals[1] === 17) {
      return {
        type: 'rocket',
        label: '王炸',
        mainValue: 17,
        chainLength: 1,
        count: 2,
        isBomb: true,
      };
    }
    if (uniqueVals.length === 1) {
      return {
        type: 'pair',
        label: '对子',
        mainValue: uniqueVals[0],
        chainLength: 1,
        count: 2,
        isBomb: false,
      };
    }
    return null;
  }

  if (n === 3) {
    if (uniqueVals.length === 1) {
      return {
        type: 'triple',
        label: '三不带',
        mainValue: uniqueVals[0],
        chainLength: 1,
        count: 3,
        isBomb: false,
      };
    }
    return null;
  }

  if (n === 4) {
    if (uniqueVals.length === 1) {
      return {
        type: 'bomb',
        label: '炸弹',
        mainValue: uniqueVals[0],
        chainLength: 1,
        count: 4,
        isBomb: true,
      };
    }
    if (uniqueVals.length === 2) {
      const tripleVal = uniqueVals.find((v) => counts.get(v) === 3);
      if (tripleVal !== undefined) {
        return {
          type: 'triple_single',
          label: '三带一',
          mainValue: tripleVal,
          chainLength: 1,
          count: 4,
          isBomb: false,
        };
      }
    }
    return null;
  }

  if (n === 5) {
    if (uniqueVals.length === 2) {
      const tripleVal = uniqueVals.find((v) => counts.get(v) === 3);
      const pairVal = uniqueVals.find((v) => counts.get(v) === 2);
      if (tripleVal !== undefined && pairVal !== undefined && pairVal <= 15) {
        return {
          type: 'triple_pair',
          label: '三带一对',
          mainValue: tripleVal,
          chainLength: 1,
          count: 5,
          isBomb: false,
        };
      }
    }
  }

  // Straight (5..12 consecutive singles, 3..A)
  if (
    n >= 5 &&
    n <= 12 &&
    uniqueVals.length === n &&
    uniqueVals[n - 1] <= 14 &&
    uniqueVals[n - 1] - uniqueVals[0] === n - 1
  ) {
    return {
      type: 'straight',
      label: '顺子',
      mainValue: uniqueVals[n - 1],
      chainLength: n,
      count: n,
      isBomb: false,
    };
  }

  // Pair straight (3..10 consecutive pairs, 3..A)
  if (
    n >= 6 &&
    n % 2 === 0 &&
    uniqueVals.length === n / 2 &&
    uniqueVals.every((v) => counts.get(v) === 2) &&
    uniqueVals[uniqueVals.length - 1] <= 14 &&
    uniqueVals[uniqueVals.length - 1] - uniqueVals[0] === uniqueVals.length - 1
  ) {
    return {
      type: 'pair_straight',
      label: '连对',
      mainValue: uniqueVals[uniqueVals.length - 1],
      chainLength: uniqueVals.length,
      count: n,
      isBomb: false,
    };
  }

  const pureAirplane =
    n >= 6 &&
    n % 3 === 0 &&
    uniqueVals.length === n / 3 &&
    uniqueVals.every((v) => counts.get(v) === 3) &&
    uniqueVals[uniqueVals.length - 1] <= 14 &&
    uniqueVals[uniqueVals.length - 1] - uniqueVals[0] === uniqueVals.length - 1
      ? {
          type: 'airplane',
          label: '飞机',
          mainValue: uniqueVals[uniqueVals.length - 1],
          chainLength: uniqueVals.length,
          count: n,
          isBomb: false,
        }
      : null;

  // Respect preferredType when resolving dual-valid shapes
  if (preferredType === 'airplane_single') {
    const as = tryClassifyAirplaneSingle(counts, n);
    if (as) return as;
  }
  if (preferredType === 'four_two_pairs') {
    const f2p = tryClassifyFourTwoPairs(counts, n);
    if (f2p) return f2p;
  }
  if (preferredType === 'airplane' && pureAirplane) {
    return pureAirplane;
  }

  if (pureAirplane) return pureAirplane;

  const fourTwoSingles = tryClassifyFourTwoSingles(counts, n);
  if (fourTwoSingles) return fourTwoSingles;

  const airplanePair = tryClassifyAirplanePair(counts, n);
  if (airplanePair) return airplanePair;

  const airplaneSingle = tryClassifyAirplaneSingle(counts, n);
  if (airplaneSingle) return airplaneSingle;

  const fourTwoPairs = tryClassifyFourTwoPairs(counts, n);
  if (fourTwoPairs) return fourTwoPairs;

  return null;
}

export function canBeat(candidate, target) {
  if (!candidate) return false;
  if (!target) return true;
  if (candidate.type === 'rocket') return true;
  if (target.type === 'rocket') return false;
  if (candidate.type === 'bomb') {
    if (target.type !== 'bomb') return true;
    return candidate.mainValue > target.mainValue;
  }
  if (target.type === 'bomb') return false;
  return (
    candidate.type === target.type &&
    candidate.count === target.count &&
    candidate.chainLength === target.chainLength &&
    candidate.mainValue > target.mainValue
  );
}

export function formatComboSummary(combo) {
  if (!combo) return '';
  if (combo.type === 'rocket') return '王炸';
  if (combo.type === 'bomb') return `炸弹 ${valueLabel(combo.mainValue)}`;
  if (combo.type === 'single') return `单张 ${valueLabel(combo.mainValue)}`;
  if (combo.type === 'pair') return `对 ${valueLabel(combo.mainValue)}`;
  if (combo.type === 'triple') return `三个 ${valueLabel(combo.mainValue)}`;
  if (combo.type === 'triple_single') return `三带一 (${valueLabel(combo.mainValue)})`;
  if (combo.type === 'triple_pair') return `三带一对 (${valueLabel(combo.mainValue)})`;
  if (combo.type === 'straight') return `${combo.chainLength}张顺子`;
  if (combo.type === 'pair_straight') return `${combo.chainLength}连对`;
  if (combo.type === 'airplane') return `${combo.chainLength}连飞机`;
  if (combo.type === 'airplane_single') return `飞机带单`;
  if (combo.type === 'airplane_pair') return `飞机带对`;
  if (combo.type === 'four_two_singles') return `四带二 (${valueLabel(combo.mainValue)})`;
  if (combo.type === 'four_two_pairs') return `四带两对 (${valueLabel(combo.mainValue)})`;
  return combo.label || '出牌';
}

function pickLowestKickersSingle(groups, excludedVals, count) {
  const excluded = new Set(excludedVals);
  const avail = [];
  const ascVals = [...groups.keys()].sort((a, b) => a - b);

  // First pass: pure singletons (avoid breaking pairs/triples/bombs/rocket)
  const hasRocket = groups.has(16) && groups.has(17);
  for (const v of ascVals) {
    if (excluded.has(v)) continue;
    if (hasRocket && (v === 16 || v === 17)) continue;
    const list = groups.get(v);
    if (list.length === 1) avail.push(list[0]);
  }
  // Second pass: pairs (take 1 card from pair, then second)
  for (const v of ascVals) {
    if (excluded.has(v)) continue;
    const list = groups.get(v);
    if (list.length === 2) avail.push(...list);
  }
  // Third pass: triples (avoid breaking bombs first)
  for (const v of ascVals) {
    if (excluded.has(v)) continue;
    const list = groups.get(v);
    if (list.length === 3) avail.push(...list);
  }
  // Fourth pass: bombs or single joker if needed
  for (const v of ascVals) {
    if (excluded.has(v)) continue;
    const list = groups.get(v);
    if (list.length === 4) avail.push(...list.slice(0, 2));
  }
  if (hasRocket && count === 1) {
    avail.push(groups.get(16)[0]);
  }

  const picked = avail.slice(0, count);
  if (picked.length < count) return null;
  if (picked.some((c) => c.value === 16) && picked.some((c) => c.value === 17)) return null;
  return picked;
}

function pickLowestKickersPair(groups, excludedVals, pairCount) {
  const excluded = new Set(excludedVals);
  const ascVals = [...groups.keys()].sort((a, b) => a - b);
  const pairs = [];
  // Prefer pure pairs first, then split triples, then bombs (avoid jokers)
  for (const targetLen of [2, 3, 4]) {
    for (const v of ascVals) {
      if (v >= 16 || excluded.has(v)) continue;
      const list = groups.get(v);
      if (list.length === targetLen) {
        pairs.push(list.slice(0, 2));
        if (targetLen === 4 && pairs.length < pairCount) {
          pairs.push(list.slice(2, 4));
        }
      }
    }
  }
  if (pairs.length < pairCount) return null;
  return pairs.slice(0, pairCount).flat();
}

function collectBombsAndRocket(groups, minBombValue = 0) {
  const results = [];
  const ascVals = [...groups.keys()].sort((a, b) => a - b);
  for (const v of ascVals) {
    const list = groups.get(v);
    if (list.length === 4 && v > minBombValue) {
      results.push(list.slice(0, 4));
    }
  }
  if (groups.has(16) && groups.has(17)) {
    results.push([groups.get(17)[0], groups.get(16)[0]]);
  }
  return results;
}

function dedupeCandidateHands(list) {
  const seen = new Set();
  const out = [];
  for (const cards of list) {
    const sorted = sortHandDesc(cards);
    const key = sorted.map((c) => c.value).join(',');
    if (!seen.has(key)) {
      seen.add(key);
      out.push(sorted);
    }
  }
  return out;
}

function findLeadCandidates(hand) {
  const sorted = sortHandDesc(hand);
  const groups = groupCardsByValue(sorted);
  const ascVals = [...groups.keys()].sort((a, b) => a - b);
  const candidates = [];

  // 1. If the entire hand can be cleared in one legal play, put it first!
  const wholeCombo = classifyCombo(sorted);
  if (wholeCombo) {
    candidates.push(sorted);
  }

  // 2. Non-bomb multi-card natural structures (longest/lowest first)
  const seqVals = ascVals.filter((v) => v <= 14 && groups.get(v).length < 4);
  const straightRuns = findConsecutiveRuns(seqVals, 5);
  for (const run of straightRuns) {
    candidates.push(run.map((v) => groups.get(v)[0]));
  }

  const pairVals = ascVals.filter((v) => v <= 14 && groups.get(v).length >= 2 && groups.get(v).length < 4);
  const pairRuns = findConsecutiveRuns(pairVals, 3);
  for (const run of pairRuns) {
    candidates.push(run.flatMap((v) => groups.get(v).slice(0, 2)));
  }

  const tripleVals = ascVals.filter((v) => v <= 14 && groups.get(v).length === 3);
  const airRuns = findConsecutiveRuns(tripleVals, 2);
  for (const run of airRuns) {
    const body = run.flatMap((v) => groups.get(v).slice(0, 3));
    const singleKickers = pickLowestKickersSingle(groups, run, run.length);
    if (singleKickers) candidates.push([...body, ...singleKickers]);
    const pairKickers = pickLowestKickersPair(groups, run, run.length);
    if (pairKickers) candidates.push([...body, ...pairKickers]);
    candidates.push(body);
  }

  // Triples with kickers or pure triples
  for (const v of ascVals) {
    if (groups.get(v).length !== 3) continue;
    const tri = groups.get(v).slice(0, 3);
    const sk = pickLowestKickersSingle(groups, [v], 1);
    if (sk) candidates.push([...tri, ...sk]);
    const pk = pickLowestKickersPair(groups, [v], 1);
    if (pk) candidates.push([...tri, ...pk]);
    candidates.push(tri);
  }

  // Pure pairs ascending
  for (const v of ascVals) {
    if (groups.get(v).length === 2) {
      candidates.push(groups.get(v).slice(0, 2));
    }
  }

  // Pure singles ascending (avoiding splitting rocket first)
  const hasRocket = groups.has(16) && groups.has(17);
  for (const v of ascVals) {
    if (groups.get(v).length === 1 && !(hasRocket && (v === 16 || v === 17))) {
      candidates.push([groups.get(v)[0]]);
    }
  }

  // Remaining split singles if hand only has bombs/rocket
  for (const v of ascVals) {
    candidates.push([groups.get(v)[0]]);
  }

  // Bombs and rocket last
  candidates.push(...collectBombsAndRocket(groups, 0));

  // Prefer long combinations, but do not dismantle a triple or a bomb to lead a straight.
  const cost = cards => {
    if (cards.length === hand.length) return -100;
    const combo = classifyCombo(cards);
    const used = buildValueCounts(cards);
    let penalty = combo.isBomb ? 32 : 0;
    for (const [value, n] of used) {
      const count = groups.get(value).length;
      if (n < count) penalty += count === 4 ? 40 : count === 3 ? 8 : 2;
      if (value >= 16 && groups.has(33 - value) && !combo.isBomb) penalty += 40;
    }
    return penalty - cards.length * 2 + combo.mainValue / 20;
  };
  return dedupeCandidateHands(candidates).filter(c => classifyCombo(c))
    .map(cards => ({ cards, cost: cost(cards) })).sort((a, b) => a.cost - b.cost).map(item => item.cards);
}

/**
 * Returns an ordered array of legal candidate plays (Card[][]) from hand that beat targetCombo.
 * When targetCombo is null (free lead), returns smart lead options.
 */
export function getPlayableHints(hand, targetCombo) {
  if (!Array.isArray(hand) || hand.length === 0) return [];
  if (!targetCombo) return findLeadCandidates(hand);
  if (targetCombo.type === 'rocket') return [];

  const sorted = sortHandDesc(hand);
  const groups = groupCardsByValue(sorted);
  const ascVals = [...groups.keys()].sort((a, b) => a - b);
  const candidates = [];

  if (targetCombo.type === 'bomb') {
    return dedupeCandidateHands(collectBombsAndRocket(groups, targetCombo.mainValue));
  }

  const t = targetCombo.type;
  const minVal = targetCombo.mainValue;
  const k = targetCombo.chainLength;

  if (t === 'single') {
    const hasRocket = groups.has(16) && groups.has(17);
    // Prefer exact singletons, then pairs, then triples, avoiding bombs/rocket unless needed
    for (const exactLen of [1, 2, 3]) {
      for (const v of ascVals) {
        if (v <= minVal) continue;
        if (exactLen === 1 && hasRocket && (v === 16 || v === 17)) continue;
        if (groups.get(v).length === exactLen) {
          candidates.push([groups.get(v)[0]]);
        }
      }
    }
    if (hasRocket) {
      if (16 > minVal) candidates.push([groups.get(16)[0]]);
      if (17 > minVal) candidates.push([groups.get(17)[0]]);
    }
  } else if (t === 'pair') {
    for (const exactLen of [2, 3]) {
      for (const v of ascVals) {
        if (v <= minVal || v >= 16) continue;
        if (groups.get(v).length === exactLen) {
          candidates.push(groups.get(v).slice(0, 2));
        }
      }
    }
  } else if (t === 'triple' || t === 'triple_single' || t === 'triple_pair') {
    for (const v of ascVals) {
      if (v <= minVal || v >= 16) continue;
      if (groups.get(v).length === 3) {
        const tri = groups.get(v).slice(0, 3);
        if (t === 'triple') {
          candidates.push(tri);
        } else if (t === 'triple_single') {
          const sk = pickLowestKickersSingle(groups, [v], 1);
          if (sk) candidates.push([...tri, ...sk]);
        } else {
          const pk = pickLowestKickersPair(groups, [v], 1);
          if (pk) candidates.push([...tri, ...pk]);
        }
      }
    }
  } else if (t === 'straight') {
    const maxStart = 14 - k + 1;
    const minStart = Math.max(3, minVal - k + 2);
    for (let s = minStart; s <= maxStart; s += 1) {
      let ok = true;
      const run = [];
      for (let v = s; v < s + k; v += 1) {
        const list = groups.get(v);
        if (!list || list.length === 0) {
          ok = false;
          break;
        }
        run.push(list[0]);
      }
      if (ok) candidates.push(run);
    }
  } else if (t === 'pair_straight') {
    const maxStart = 14 - k + 1;
    const minStart = Math.max(3, minVal - k + 2);
    for (let s = minStart; s <= maxStart; s += 1) {
      let ok = true;
      const run = [];
      for (let v = s; v < s + k; v += 1) {
        const list = groups.get(v);
        if (!list || list.length < 2) {
          ok = false;
          break;
        }
        run.push(...list.slice(0, 2));
      }
      if (ok) candidates.push(run);
    }
  } else if (t === 'airplane' || t === 'airplane_single' || t === 'airplane_pair') {
    const maxStart = 14 - k + 1;
    const minStart = Math.max(3, minVal - k + 2);
    for (let s = minStart; s <= maxStart; s += 1) {
      let ok = true;
      const bodyVals = [];
      const body = [];
      for (let v = s; v < s + k; v += 1) {
        const list = groups.get(v);
        if (!list || list.length < 3) {
          ok = false;
          break;
        }
        bodyVals.push(v);
        body.push(...list.slice(0, 3));
      }
      if (!ok) continue;
      if (t === 'airplane') {
        candidates.push(body);
      } else if (t === 'airplane_single') {
        const sk = pickLowestKickersSingle(groups, bodyVals, k);
        if (sk) candidates.push([...body, ...sk]);
      } else {
        const pk = pickLowestKickersPair(groups, bodyVals, k);
        if (pk) candidates.push([...body, ...pk]);
      }
    }
  } else if (t === 'four_two_singles' || t === 'four_two_pairs') {
    for (const v of ascVals) {
      if (v <= minVal || v >= 16) continue;
      if (groups.get(v).length === 4) {
        const quad = groups.get(v).slice(0, 4);
        if (t === 'four_two_singles') {
          const sk = pickLowestKickersSingle(groups, [v], 2);
          if (sk) candidates.push([...quad, ...sk]);
        } else {
          const pk = pickLowestKickersPair(groups, [v], 2);
          if (pk) candidates.push([...quad, ...pk]);
        }
      }
    }
  }

  // Always include bombs and rocket at the end of beating options
  candidates.push(...collectBombsAndRocket(groups, 0));

  return dedupeCandidateHands(candidates).filter((cards) => {
    const combo = classifyCombo(cards, targetCombo.type);
    return canBeat(combo, targetCombo);
  });
}
