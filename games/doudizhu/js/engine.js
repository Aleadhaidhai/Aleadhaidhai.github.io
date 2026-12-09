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

function buildValueCounts(cards) {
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

  return dedupeCandidateHands(candidates).filter((c) => Boolean(classifyCombo(c)));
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

function emptyDisplays() {
  return [
    { kind: 'none' },
    { kind: 'none' },
    { kind: 'none' },
  ];
}

function pushLog(state, text) {
  if (!Array.isArray(state.recentLogs)) state.recentLogs = [];
  state.recentLogs.push(text);
  if (state.recentLogs.length > 24) {
    state.recentLogs = state.recentLogs.slice(-24);
  }
}

export function createMatchState({ roomCode, hostId, mode = 'classic', players = [] }) {
  return {
    roomCode,
    hostId,
    mode: mode === 'single' ? 'single' : 'classic',
    seq: 1,
    roundNumber: 0,
    dealerIndex: 0,
    phase: 'LOBBY', // LOBBY | BIDDING | PLAYING | ROUND_OVER
    currentPlayerIndex: 0,
    baseBid: 0,
    multiplier: 1,
    highestBid: 0,
    highestBidderIndex: -1,
    bidsCount: 0,
    redealCount: 0,
    landlordIndex: -1,
    bottomCards: [], // Actual 3 card instances while hidden during BIDDING
    bottomCardsView: [null, null, null], // Public face-up copies once revealed
    bottomRevealed: false,
    playedPile: [], // All cards played so far in this round (zone conservation)
    lastPlay: null, // { playerId, playerIndex, playerName, cards, combo }
    passCount: 0,
    tableDisplays: emptyDisplays(),
    roundSummary: null,
    statusText: '等待玩家入座',
    lastEvent: { seq: 0, kind: 'init', text: '房间已创建' },
    recentLogs: [],
    players: players.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar || '🃏',
      isBot: Boolean(p.isBot),
      isHost: p.id === hostId,
      connected: true,
      score: 0,
      roundsWon: 0,
      role: 'none', // none | landlord | peasant
      bid: null,
      hand: [],
      playCount: 0,
    })),
  };
}

function dealDeckIntoState(state, rng) {
  const deck = shuffle(createDeck(), rng);
  for (let i = 0; i < SEAT_COUNT; i += 1) {
    const start = i * HAND_INIT_SIZE;
    state.players[i].hand = sortHandDesc(deck.slice(start, start + HAND_INIT_SIZE));
    state.players[i].role = 'none';
    state.players[i].bid = null;
    state.players[i].playCount = 0;
  }
  state.bottomCards = deck.slice(SEAT_COUNT * HAND_INIT_SIZE);
  state.bottomCardsView = [null, null, null];
  state.bottomRevealed = false;
  state.playedPile = [];
  state.baseBid = 0;
  state.multiplier = 1;
  state.highestBid = 0;
  state.highestBidderIndex = -1;
  state.bidsCount = 0;
  state.landlordIndex = -1;
  state.lastPlay = null;
  state.passCount = 0;
  state.tableDisplays = emptyDisplays();
  state.roundSummary = null;
}

export function startRound(state, rng = Math.random, { resetScores = false } = {}) {
  if (!state || state.players.length !== SEAT_COUNT) {
    return { ok: false, error: '斗地主需要恰好 3 名玩家才能发牌' };
  }
  if (resetScores) {
    state.roundNumber = 0;
    state.dealerIndex = Math.floor(rng() * SEAT_COUNT);
    state.players.forEach((p) => {
      p.score = 0;
      p.roundsWon = 0;
    });
  } else {
    state.dealerIndex = (state.dealerIndex + 1) % SEAT_COUNT;
  }

  state.roundNumber += 1;
  state.redealCount = 0;
  dealDeckIntoState(state, rng);
  state.phase = 'BIDDING';
  state.currentPlayerIndex = state.dealerIndex;
  state.seq += 1;
  const starter = state.players[state.currentPlayerIndex];
  const text = `第 ${state.roundNumber} 局发牌完成，由 ${starter.name} 先叫分`;
  state.statusText = text;
  state.lastEvent = {
    seq: state.seq,
    kind: 'round_start',
    actorId: starter.id,
    text,
  };
  pushLog(state, text);
  return { ok: true };
}

function finalizeLandlord(state, landlordIdx, bidValue, forced = false) {
  state.landlordIndex = landlordIdx;
  state.baseBid = bidValue;
  state.multiplier = 1;
  const revealed = sortHandDesc(state.bottomCards);
  state.bottomCardsView = revealed.map((c) => ({ ...c }));
  state.bottomRevealed = true;
  const landlord = state.players[landlordIdx];
  landlord.hand = sortHandDesc([...landlord.hand, ...state.bottomCards]);
  state.bottomCards = [];

  for (let i = 0; i < SEAT_COUNT; i += 1) {
    state.players[i].role = i === landlordIdx ? 'landlord' : 'peasant';
  }

  state.phase = 'PLAYING';
  state.currentPlayerIndex = landlordIdx;
  state.lastPlay = null;
  state.passCount = 0;
  state.tableDisplays = emptyDisplays();
  state.seq += 1;

  const text = forced
    ? `连续无人叫分，由 ${landlord.name} 自动成为地主（底分 ${bidValue} 分）`
    : `${landlord.name} 以 ${bidValue} 分抢到地主，获得 3 张底牌`;
  state.statusText = `${landlord.name} 成为地主，请率先出牌`;
  state.lastEvent = {
    seq: state.seq,
    kind: 'landlord',
    actorId: landlord.id,
    bidScore: bidValue,
    text,
  };
  pushLog(state, text);
}

export function bidScore(state, playerId, score, rng = Math.random) {
  if (!state || state.phase !== 'BIDDING') {
    return { ok: false, error: '当前不在叫分阶段' };
  }
  const pIdx = state.players.findIndex((p) => p.id === playerId);
  if (pIdx === -1 || pIdx !== state.currentPlayerIndex) {
    return { ok: false, error: '还没轮到你叫分' };
  }
  const numericScore = Number(score);
  if (![0, 1, 2, 3].includes(numericScore)) {
    return { ok: false, error: '叫分必须为 0、1、2 或 3 分' };
  }
  if (numericScore > 0 && numericScore <= state.highestBid) {
    return { ok: false, error: `必须叫高于 ${state.highestBid} 分或不叫` };
  }

  const player = state.players[pIdx];
  player.bid = numericScore;
  state.bidsCount += 1;
  state.tableDisplays[pIdx] = { kind: 'bid', bidScore: numericScore };

  if (numericScore > state.highestBid) {
    state.highestBid = numericScore;
    state.highestBidderIndex = pIdx;
  }

  const bidText = numericScore === 0 ? `${player.name} 不叫` : `${player.name} 叫 ${numericScore} 分`;
  pushLog(state, bidText);

  if (numericScore === 3) {
    finalizeLandlord(state, pIdx, 3, false);
    return { ok: true };
  }

  if (state.bidsCount >= SEAT_COUNT) {
    if (state.highestBidderIndex !== -1) {
      finalizeLandlord(state, state.highestBidderIndex, state.highestBid, false);
      return { ok: true };
    }
    // All 3 passed
    if (state.redealCount < MAX_REDEALS) {
      state.redealCount += 1;
      state.dealerIndex = (state.dealerIndex + 1) % SEAT_COUNT;
      dealDeckIntoState(state, rng);
      state.phase = 'BIDDING';
      state.currentPlayerIndex = state.dealerIndex;
      state.seq += 1;
      const starter = state.players[state.currentPlayerIndex];
      const text = `无人叫分，重新发牌！由 ${starter.name} 先叫分`;
      state.statusText = text;
      state.lastEvent = {
        seq: state.seq,
        kind: 'redeal',
        actorId: starter.id,
        text,
      };
      pushLog(state, text);
      return { ok: true };
    }
    finalizeLandlord(state, state.dealerIndex, 1, true);
    return { ok: true };
  }

  state.currentPlayerIndex = (pIdx + 1) % SEAT_COUNT;
  state.seq += 1;
  const nextPlayer = state.players[state.currentPlayerIndex];
  state.statusText = `${bidText}，轮到 ${nextPlayer.name} 叫分`;
  state.lastEvent = {
    seq: state.seq,
    kind: numericScore === 0 ? 'pass' : 'bid',
    actorId: player.id,
    bidScore: numericScore,
    text: bidText,
  };
  return { ok: true };
}

export function playCards(state, playerId, cardIds) {
  if (!state || state.phase !== 'PLAYING') {
    return { ok: false, error: '当前不在出牌阶段' };
  }
  const pIdx = state.players.findIndex((p) => p.id === playerId);
  if (pIdx === -1 || pIdx !== state.currentPlayerIndex) {
    return { ok: false, error: '还没轮到你出牌' };
  }
  if (!Array.isArray(cardIds) || cardIds.length === 0) {
    return { ok: false, error: '请先选择要打出的牌' };
  }

  const player = state.players[pIdx];
  const uniqueIds = new Set(cardIds);
  if (uniqueIds.size !== cardIds.length) {
    return { ok: false, error: '存在重复选中的牌' };
  }

  const selected = [];
  for (const id of cardIds) {
    const found = player.hand.find((c) => c.id === id);
    if (!found) return { ok: false, error: '所选牌不在你的手牌中' };
    selected.push(found);
  }

  const targetCombo = state.lastPlay && state.lastPlay.playerId !== playerId ? state.lastPlay.combo : null;
  const combo = classifyCombo(selected, targetCombo?.type || null);
  if (!combo) {
    return { ok: false, error: '所选牌型不符合斗地主规则' };
  }
  if (targetCombo && !canBeat(combo, targetCombo)) {
    return { ok: false, error: '所选牌型无法管住上家' };
  }

  // If starting a fresh trick (leading freely), clear previous trick's displays first
  if (!targetCombo) {
    state.tableDisplays = emptyDisplays();
  }

  const sortedSelected = sortHandDesc(selected);
  player.hand = player.hand.filter((c) => !uniqueIds.has(c.id));
  state.playedPile.push(...sortedSelected);
  player.playCount += 1;

  state.lastPlay = {
    playerId: player.id,
    playerIndex: pIdx,
    playerName: player.name,
    cards: sortedSelected,
    combo,
  };
  state.passCount = 0;
  state.tableDisplays[pIdx] = {
    kind: 'play',
    cards: sortedSelected,
    combo,
  };

  if (combo.isBomb) {
    state.multiplier *= 2;
  }

  const summary = formatComboSummary(combo);
  const playText = `${player.name} 打出 ${summary}`;
  pushLog(state, playText);

  const remainingCount = player.hand.length;
  const alarmCount = remainingCount === 1 || remainingCount === 2 ? remainingCount : 0;

  let eventKind = 'play';
  if (combo.type === 'rocket') eventKind = 'rocket';
  else if (combo.type === 'bomb') eventKind = 'bomb';
  else if (
    combo.type === 'straight' ||
    combo.type === 'pair_straight' ||
    combo.type.startsWith('airplane') ||
    combo.type.startsWith('four_')
  ) {
    eventKind = 'combo';
  }

  // Check round victory
  if (remainingCount === 0) {
    const landlordWon = player.role === 'landlord';
    let springType = '';
    if (landlordWon) {
      const peasantsPlayed = state.players.some((p) => p.role === 'peasant' && p.playCount > 0);
      if (!peasantsPlayed) {
        springType = 'spring';
        state.multiplier *= 2;
      }
    } else {
      const landlord = state.players[state.landlordIndex];
      if (landlord && landlord.playCount <= 1) {
        springType = 'anti_spring';
        state.multiplier *= 2;
      }
    }

    const unit = state.baseBid * state.multiplier;
    const deltas = {};
    for (const p of state.players) {
      const isWinner = landlordWon ? p.role === 'landlord' : p.role === 'peasant';
      let delta = 0;
      if (p.role === 'landlord') {
        delta = landlordWon ? 2 * unit : -2 * unit;
      } else {
        delta = landlordWon ? -unit : unit;
      }
      p.score += delta;
      if (isWinner) p.roundsWon += 1;
      deltas[p.id] = delta;
    }

    state.phase = 'ROUND_OVER';
    state.seq += 1;
    const winLabel = landlordWon ? '地主获胜' : '农民获胜';
    const springLabel = springType === 'spring' ? '（春天翻倍）' : springType === 'anti_spring' ? '（反春翻倍）' : '';
    const endText = `${player.name} 出完手牌，${winLabel}${springLabel}`;

    state.roundSummary = {
      roundNumber: state.roundNumber,
      winnerId: player.id,
      winnerName: player.name,
      winnerSide: landlordWon ? 'landlord' : 'peasant',
      baseBid: state.baseBid,
      multiplier: state.multiplier,
      unit,
      springType,
      deltas,
      revealedHands: state.players.map((p) => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        role: p.role,
        delta: deltas[p.id],
        score: p.score,
        remainingCards: [...p.hand],
      })),
    };
    state.statusText = endText;
    state.lastEvent = {
      seq: state.seq,
      kind: 'win',
      playKind: eventKind,
      actorId: player.id,
      combo,
      springType,
      text: endText,
    };
    pushLog(state, endText);
    return { ok: true };
  }

  state.currentPlayerIndex = (pIdx + 1) % SEAT_COUNT;
  state.seq += 1;
  const nextPlayer = state.players[state.currentPlayerIndex];
  state.statusText = `${playText}，轮到 ${nextPlayer.name}`;
  state.lastEvent = {
    seq: state.seq,
    kind: eventKind,
    actorId: player.id,
    combo,
    alarmCount,
    text: playText,
  };
  return { ok: true };
}

export function passTurn(state, playerId) {
  if (!state || state.phase !== 'PLAYING') {
    return { ok: false, error: '当前不在出牌阶段' };
  }
  const pIdx = state.players.findIndex((p) => p.id === playerId);
  if (pIdx === -1 || pIdx !== state.currentPlayerIndex) {
    return { ok: false, error: '还没轮到你操作' };
  }
  if (!state.lastPlay || state.lastPlay.playerId === playerId) {
    return { ok: false, error: '当前由你领出，不能不出' };
  }

  const player = state.players[pIdx];
  state.tableDisplays[pIdx] = { kind: 'pass' };
  state.passCount += 1;

  const passText = `${player.name} 不出`;
  pushLog(state, passText);

  const nextIdx = (pIdx + 1) % SEAT_COUNT;
  let trickCleared = false;
  if (state.passCount >= SEAT_COUNT - 1) {
    // Both other players passed; trick returns cleanly to lastPlay owner
    state.lastPlay = null;
    state.passCount = 0;
    state.tableDisplays = emptyDisplays();
    trickCleared = true;
  }

  state.currentPlayerIndex = nextIdx;
  state.seq += 1;
  const nextPlayer = state.players[nextIdx];
  state.statusText = trickCleared
    ? `两家不出，轮到 ${nextPlayer.name} 自由出牌`
    : `${passText}，轮到 ${nextPlayer.name}`;
  state.lastEvent = {
    seq: state.seq,
    kind: 'pass',
    actorId: player.id,
    trickCleared,
    text: passText,
  };
  return { ok: true };
}

function evaluateBiddingStrength(hand) {
  const counts = buildValueCounts(hand);
  let score = 0;
  if (counts.has(17)) score += 2.6;
  if (counts.has(16)) score += 1.9;
  if (counts.has(16) && counts.has(17)) score += 1.8; // rocket bonus
  score += (counts.get(15) || 0) * 1.25;
  score += (counts.get(14) || 0) * 0.55;
  for (const [val, cnt] of counts.entries()) {
    if (cnt === 4) score += 3.2;
    else if (cnt === 3 && val >= 11) score += 0.65;
  }
  return score;
}

export function computeBotMove(state, botId) {
  if (!state) return null;
  const pIdx = state.players.findIndex((p) => p.id === botId);
  if (pIdx === -1 || pIdx !== state.currentPlayerIndex) return null;
  const bot = state.players[pIdx];

  if (state.phase === 'BIDDING') {
    const strength = evaluateBiddingStrength(bot.hand);
    let desired = 0;
    if (strength >= 7.6) desired = 3;
    else if (strength >= 5.2) desired = 2;
    else if (strength >= 3.3) desired = 1;
    const bid = desired > state.highestBid ? desired : 0;
    return { kind: 'BID', score: bid };
  }

  if (state.phase === 'PLAYING') {
    const isFreeLead = !state.lastPlay || state.lastPlay.playerId === bot.id;
    const targetCombo = isFreeLead ? null : state.lastPlay.combo;
    const hints = getPlayableHints(bot.hand, targetCombo);

    if (isFreeLead) {
      if (hints.length === 0) return null;
      // 1. Check if we can clear the entire hand right now
      const fullWin = hints.find((c) => c.length === bot.hand.length);
      if (fullWin) {
        return { kind: 'PLAY', cardIds: fullWin.map((c) => c.id) };
      }

      const nextPlayer = state.players[(pIdx + 1) % SEAT_COUNT];
      const nextIsEnemy = nextPlayer && nextPlayer.role !== bot.role;
      const nonBombs = hints.filter((c) => !classifyCombo(c)?.isBomb);
      const pool = nonBombs.length > 0 ? nonBombs : hints;

      // If next player is an enemy with 1 card left, avoid feeding a tiny single; prefer multi-card or high single
      if (nextIsEnemy && nextPlayer.hand.length === 1) {
        const multi = pool.find((c) => c.length >= 2);
        if (multi) return { kind: 'PLAY', cardIds: multi.map((c) => c.id) };
        const singles = pool.filter((c) => c.length === 1);
        if (singles.length > 0) {
          const highestSingle = singles[singles.length - 1];
          return { kind: 'PLAY', cardIds: highestSingle.map((c) => c.id) };
        }
      }

      // Otherwise prefer structured combos (straights, airplanes, triples, pairs) before low singles
      const structured = pool.find((c) => c.length >= 2);
      const chosen = structured || pool[0];
      return { kind: 'PLAY', cardIds: chosen.map((c) => c.id) };
    }

    // Following an existing play
    if (hints.length === 0) {
      return { kind: 'PASS' };
    }

    // Always play immediately if it empties our hand
    const winPlay = hints.find((c) => c.length === bot.hand.length);
    if (winPlay) {
      return { kind: 'PLAY', cardIds: winPlay.map((c) => c.id) };
    }

    const lastPlayer = state.players[state.lastPlay.playerIndex];
    const isTeammate = Boolean(lastPlayer && lastPlayer.role === bot.role);

    if (isTeammate) {
      // Never bomb a peasant teammate; let teammate keep control when they played strong or are nearly out
      if (lastPlayer.hand.length <= 4 || targetCombo.mainValue >= 12 || targetCombo.isBomb) {
        return { kind: 'PASS' };
      }
      // Only take over from teammate with a gentle non-bomb low-medium card if they played a tiny card
      const gentle = hints.find((cards) => {
        const c = classifyCombo(cards, targetCombo.type);
        return c && !c.isBomb && c.mainValue <= 13;
      });
      if (gentle && bot.hand.length <= 6) {
        return { kind: 'PLAY', cardIds: gentle.map((c) => c.id) };
      }
      return { kind: 'PASS' };
    }

    // Enemy played: prefer smallest non-bomb beating combo first
    const nonBombs = hints.filter((cards) => {
      const c = classifyCombo(cards, targetCombo.type);
      return c && !c.isBomb;
    });
    if (nonBombs.length > 0) {
      return { kind: 'PLAY', cardIds: nonBombs[0].map((c) => c.id) };
    }

    // Only bomb/rocket when enemy is dangerous (<= 5 cards) or bot can finish soon (<= 6 cards)
    const enemyDanger = lastPlayer && lastPlayer.hand.length <= 5;
    const botNearWin = bot.hand.length <= 6;
    if (enemyDanger || botNearWin) {
      return { kind: 'PLAY', cardIds: hints[0].map((c) => c.id) };
    }

    return { kind: 'PASS' };
  }

  return null;
}

export function sanitizeStateForBroadcast(state) {
  return {
    roomCode: state.roomCode,
    hostId: state.hostId,
    mode: state.mode,
    seq: state.seq,
    roundNumber: state.roundNumber,
    dealerIndex: state.dealerIndex,
    phase: state.phase,
    currentPlayerIndex: state.currentPlayerIndex,
    baseBid: state.baseBid,
    multiplier: state.multiplier,
    highestBid: state.highestBid,
    highestBidderIndex: state.highestBidderIndex,
    bidsCount: state.bidsCount,
    landlordIndex: state.landlordIndex,
    bottomRevealed: state.bottomRevealed,
    bottomCardsView: state.bottomRevealed ? state.bottomCardsView : [null, null, null],
    lastPlay: state.lastPlay,
    passCount: state.passCount,
    tableDisplays: state.tableDisplays,
    roundSummary: state.roundSummary,
    statusText: state.statusText,
    lastEvent: state.lastEvent,
    recentLogs: state.recentLogs || [],
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      isBot: p.isBot,
      isHost: p.isHost,
      connected: p.connected,
      score: p.score,
      roundsWon: p.roundsWon,
      role: p.role,
      bid: p.bid,
      hand: p.hand,
      handCount: p.hand.length,
      playCount: p.playCount,
    })),
  };
}
