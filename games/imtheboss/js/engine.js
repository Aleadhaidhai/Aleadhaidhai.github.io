/**
 * 我是大老板 (I'm the Boss!) 纯规则引擎与效用 AI 模块
 * 零 DOM 依赖，支持浏览器端与 Node 自动化校验直接复用。
 *
 * 金额单位统一采用整数百万 ($1M = 100万)：例如 12 表示 1,200万。
 */

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 6;
export const STARTING_HAND_SIZE = 5;
export const HAND_LIMIT = 12;
export const TOTAL_DEAL_TILES = 15;
export const TOTAL_BOARD_SPACES = 16;
export const TOTAL_INFLUENCE_CARDS = 98;
export const PENDING_STOP_MS = 4500;
export const CLOSING_COUNTDOWN_MS = 5000;

export const CLAN_ORDER = ['C', 'D', 'G', 'L', 'S', 'W'];

export const CLANS = Object.freeze({
  C: Object.freeze({
    id: 'C',
    shortName: 'C氏',
    fullName: 'C小姐·凯什曼',
    enName: 'Carolyn Cashman',
    color: '#d96b1f',
    softBg: '#fff1e5',
  }),
  D: Object.freeze({
    id: 'D',
    shortName: 'D氏',
    fullName: 'D小姐·多尔蒂',
    enName: 'Debra Dougherty',
    color: '#733b9c',
    softBg: '#f4ebfb',
  }),
  G: Object.freeze({
    id: 'G',
    shortName: 'G氏',
    fullName: 'G先生·高曼',
    enName: 'George Goldman',
    color: '#1f559e',
    softBg: '#eaf1fc',
  }),
  L: Object.freeze({
    id: 'L',
    shortName: 'L氏',
    fullName: 'L先生·利布盖德',
    enName: 'Lance Liebgeld',
    color: '#1e7a4c',
    softBg: '#e8f6ee',
  }),
  S: Object.freeze({
    id: 'S',
    shortName: 'S氏',
    fullName: 'S小姐·萨克斯',
    enName: 'Stephanie Sacks',
    color: '#127e96',
    softBg: '#e7f6fa',
  }),
  W: Object.freeze({
    id: 'W',
    shortName: 'W氏',
    fullName: 'W先生·沃兹沃斯',
    enName: 'Will Wadsworth',
    color: '#b98312',
    softBg: '#fcf4df',
  }),
});

/**
 * 16 格商业版图（顺时针排布在 5x5 网格外圈）
 * 严格对称校验：六大家族各自在 mandatoryClans 中出现 5 次，在 optionalClans 中出现 5 次。
 */
export const BOARD_SPACES = Object.freeze([
  Object.freeze({ index: 0, number: 1, name: '曼哈顿地产', row: 1, col: 1, mandatoryClans: ['C', 'L'], optionalClans: [], requiredCount: 2, dividends: 2 }),
  Object.freeze({ index: 1, number: 2, name: '联合钢铁', row: 1, col: 2, mandatoryClans: ['C'], optionalClans: ['D', 'G', 'S'], requiredCount: 3, dividends: 3 }),
  Object.freeze({ index: 2, number: 3, name: '环球航运', row: 1, col: 3, mandatoryClans: ['C', 'D', 'G'], optionalClans: [], requiredCount: 3, dividends: 4 }),
  Object.freeze({ index: 3, number: 4, name: '大都会百货', row: 1, col: 4, mandatoryClans: [], optionalClans: ['C', 'D', 'G', 'L', 'S', 'W'], requiredCount: 2, dividends: 2 }),
  Object.freeze({ index: 4, number: 5, name: '太平洋石油', row: 1, col: 5, mandatoryClans: ['C', 'D', 'G', 'L'], optionalClans: [], requiredCount: 4, dividends: 5 }),
  Object.freeze({ index: 5, number: 6, name: '帝国航空', row: 2, col: 5, mandatoryClans: ['D'], optionalClans: ['G', 'L', 'W'], requiredCount: 3, dividends: 3 }),
  Object.freeze({ index: 6, number: 7, name: '华尔街信托', row: 3, col: 5, mandatoryClans: ['D', 'W'], optionalClans: [], requiredCount: 2, dividends: 3 }),
  Object.freeze({ index: 7, number: 8, name: '联邦铁路', row: 4, col: 5, mandatoryClans: ['G'], optionalClans: ['L', 'S', 'C'], requiredCount: 3, dividends: 3 }),
  Object.freeze({ index: 8, number: 9, name: '黄金海岸酒店', row: 5, col: 5, mandatoryClans: ['C', 'D', 'S', 'W'], optionalClans: [], requiredCount: 4, dividends: 5 }),
  Object.freeze({ index: 9, number: 10, name: '北美电力', row: 5, col: 4, mandatoryClans: ['L'], optionalClans: ['S', 'W', 'D'], requiredCount: 3, dividends: 3 }),
  Object.freeze({ index: 10, number: 11, name: '洲际通讯', row: 5, col: 3, mandatoryClans: ['L', 'S', 'W'], optionalClans: [], requiredCount: 3, dividends: 4 }),
  Object.freeze({ index: 11, number: 12, name: '自由港船坞', row: 5, col: 2, mandatoryClans: ['G', 'S'], optionalClans: [], requiredCount: 2, dividends: 2 }),
  Object.freeze({ index: 12, number: 13, name: '世纪影业', row: 5, col: 1, mandatoryClans: ['G', 'L', 'S', 'W'], optionalClans: [], requiredCount: 4, dividends: 5 }),
  Object.freeze({ index: 13, number: 14, name: '摩天大楼基金', row: 4, col: 1, mandatoryClans: ['S'], optionalClans: ['W', 'C', 'G'], requiredCount: 3, dividends: 3 }),
  Object.freeze({ index: 14, number: 15, name: '中央制药', row: 3, col: 1, mandatoryClans: ['W'], optionalClans: ['C', 'D', 'L'], requiredCount: 3, dividends: 3 }),
  Object.freeze({ index: 15, number: 16, name: '跨洋控股集团', row: 2, col: 1, mandatoryClans: [], optionalClans: ['C', 'D', 'G', 'L', 'S', 'W'], requiredCount: 5, dividends: 5 }),
]);

/**
 * 15 张景气成交卡（#1-#15）
 * 第 10 笔起成交后由大老板掷骰判定终局，第 15 笔成交后直接结束。
 */
export const DEAL_TILES = Object.freeze([
  Object.freeze({ number: 1, sharePrice: 2, endRollMax: 0 }),
  Object.freeze({ number: 2, sharePrice: 2, endRollMax: 0 }),
  Object.freeze({ number: 3, sharePrice: 2, endRollMax: 0 }),
  Object.freeze({ number: 4, sharePrice: 3, endRollMax: 0 }),
  Object.freeze({ number: 5, sharePrice: 3, endRollMax: 0 }),
  Object.freeze({ number: 6, sharePrice: 3, endRollMax: 0 }),
  Object.freeze({ number: 7, sharePrice: 3, endRollMax: 0 }),
  Object.freeze({ number: 8, sharePrice: 4, endRollMax: 0 }),
  Object.freeze({ number: 9, sharePrice: 4, endRollMax: 0 }),
  Object.freeze({ number: 10, sharePrice: 4, endRollMax: 1 }),
  Object.freeze({ number: 11, sharePrice: 4, endRollMax: 2 }),
  Object.freeze({ number: 12, sharePrice: 5, endRollMax: 3 }),
  Object.freeze({ number: 13, sharePrice: 5, endRollMax: 4 }),
  Object.freeze({ number: 14, sharePrice: 5, endRollMax: 5 }),
  Object.freeze({ number: 15, sharePrice: 5, endRollMax: 6 }),
]);

const CARD_SORT_RANK = {
  boss: 0,
  stop: 1,
  recruit: 2,
  travel: 3,
  clan: 4,
};

export const BOT_STYLES = Object.freeze({
  steady: Object.freeze({ label: '稳健派', greed: 0.76, sabotageBias: 0.45, bossBias: 0.5 }),
  shark: Object.freeze({ label: '激进派', greed: 0.9, sabotageBias: 0.78, bossBias: 0.85 }),
  fox: Object.freeze({ label: '圆滑派', greed: 0.68, sabotageBias: 0.55, bossBias: 0.65 }),
  gator: Object.freeze({ label: '搅局王', greed: 0.82, sabotageBias: 0.9, bossBias: 0.8 }),
  midas: Object.freeze({ label: '资本家', greed: 0.84, sabotageBias: 0.62, bossBias: 0.72 }),
});

export function formatCash(millions) {
  const n = Math.round(Number(millions) || 0);
  if (n === 0) return '0万';
  const sign = n < 0 ? '-' : '';
  return `${sign}${(Math.abs(n) * 100).toLocaleString('en-US')}万`;
}

export function formatEndRollHint(endRollMax) {
  if (!endRollMax || endRollMax <= 0) return '不掷终局骰';
  if (endRollMax >= 6) return '成交即终局';
  if (endRollMax === 1) return '掷出 1 点终局';
  return `掷出 1-${endRollMax} 点终局`;
}

export function cardLabel(card) {
  if (!card) return '';
  if (card.type === 'boss') return '我是大老板!';
  if (card.type === 'stop') return '停止!';
  if (card.type === 'recruit') return '猎头招募';
  if (card.type === 'travel') {
    return card.clan ? `${CLANS[card.clan].shortName}旅行` : '通用旅行';
  }
  if (card.type === 'clan') {
    return `${CLANS[card.clan].shortName}家族`;
  }
  return card.type;
}

export function getActiveDealTile(state) {
  if (state.dealsCompleted >= TOTAL_DEAL_TILES) {
    return DEAL_TILES[TOTAL_DEAL_TILES - 1];
  }
  return DEAL_TILES[state.dealsCompleted];
}

export function getSpaceClans(space) {
  return [...space.mandatoryClans, ...space.optionalClans];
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

export function rollDie(rng = Math.random) {
  return Math.floor(rng() * 6) + 1;
}

export function sortHand(hand) {
  return [...hand].sort((a, b) => {
    const ra = CARD_SORT_RANK[a.type] ?? 9;
    const rb = CARD_SORT_RANK[b.type] ?? 9;
    if (ra !== rb) return ra - rb;
    const ca = a.clan ? CLAN_ORDER.indexOf(a.clan) + 1 : 0;
    const cb = b.clan ? CLAN_ORDER.indexOf(b.clan) + 1 : 0;
    if (ca !== cb) return ca - cb;
    const na = Number.parseInt(String(a.id).slice(2), 10) || 0;
    const nb = Number.parseInt(String(b.id).slice(2), 10) || 0;
    return na - nb;
  });
}

/**
 * 构建 98 张官方影响力行动卡：
 * - 24 张家族卡（6 家族各 4 张）
 * - 21 张旅行卡（6 家族各 3 张 + 3 张通用旅行卡）
 * - 33 张猎头招募卡（需 3 张一组打出）
 * - 10 张停止卡（反制旅行、招募、我是大老板卡）
 * - 10 张我是大老板卡（夺取当前交易主持权）
 */
export function buildInfluenceDeck() {
  const cards = [];
  let seq = 1;
  const push = (type, clan = null) => {
    cards.push({ id: `c_${seq}`, type, clan });
    seq += 1;
  };

  for (const clan of CLAN_ORDER) {
    for (let i = 0; i < 4; i += 1) push('clan', clan);
  }
  for (const clan of CLAN_ORDER) {
    for (let i = 0; i < 3; i += 1) push('travel', clan);
  }
  for (let i = 0; i < 3; i += 1) push('travel', null);
  for (let i = 0; i < 33; i += 1) push('recruit', null);
  for (let i = 0; i < 10; i += 1) push('stop', null);
  for (let i = 0; i < 10; i += 1) push('boss', null);

  return cards;
}

function pushLog(state, text, kind = 'info') {
  if (!Array.isArray(state.recentLogs)) state.recentLogs = [];
  state.recentLogs.push({ id: state.seq + 1, text, kind });
  if (state.recentLogs.length > 24) {
    state.recentLogs.splice(0, state.recentLogs.length - 24);
  }
}

function bump(state, event, statusText = '') {
  state.seq += 1;
  if (statusText) state.statusText = statusText;
  state.lastEvent = { seq: state.seq, ...event };
  return { ok: true, event: state.lastEvent };
}

function fail(error) {
  return { ok: false, error };
}

function isValidSeat(state, seat) {
  return Number.isInteger(seat) && seat >= 0 && seat < state.players.length;
}

function findClanOwnerSeat(state, clan) {
  for (let i = 0; i < state.players.length; i += 1) {
    if (state.players[i].ownedClans.includes(clan)) return i;
  }
  return -1;
}

function getNextTurnSeat(state) {
  return (state.turnSeat + 1) % state.players.length;
}

function clampInt(val, min, max) {
  const n = Math.round(Number(val) || 0);
  if (n < min) return min;
  if (n > max) return max;
  return n;
}

function getLeaderSeat(state) {
  let best = 0;
  for (let i = 1; i < state.players.length; i += 1) {
    if (state.players[i].cash > state.players[best].cash) {
      best = i;
    }
  }
  return best;
}

function drawCardsIntoHand(state, seat, count, rng = Math.random) {
  const player = state.players[seat];
  let drawn = 0;
  let reshuffled = false;
  for (let i = 0; i < count; i += 1) {
    if (state.deck.length === 0) {
      if (state.discardPile.length === 0) break;
      state.deck = shuffle(state.discardPile, rng);
      state.discardPile = [];
      reshuffled = true;
    }
    const card = state.deck.pop();
    if (!card) break;
    player.hand.push(card);
    drawn += 1;
  }
  player.hand = sortHand(player.hand);
  return { drawn, reshuffled };
}

function removeCardsFromHand(player, cardIds) {
  const idSet = new Set(cardIds);
  if (idSet.size !== cardIds.length) return null;
  const removed = [];
  const kept = [];
  for (const card of player.hand) {
    if (idSet.has(card.id)) removed.push(card);
    else kept.push(card);
  }
  if (removed.length !== cardIds.length) return null;
  player.hand = kept;
  return removed;
}

export function createMatchState({ roomCode = 'SOLO', hostId = '', seats = [], mode = 'classic' } = {}) {
  if (!Array.isArray(seats) || seats.length < MIN_PLAYERS || seats.length > MAX_PLAYERS) {
    throw new Error(`玩家人数必须为 ${MIN_PLAYERS} 至 ${MAX_PLAYERS} 人`);
  }
  const styleKeys = Object.keys(BOT_STYLES);
  return {
    roomCode,
    hostId,
    mode,
    matchNumber: 0,
    seq: 0,
    phase: 'lobby',
    players: seats.map((s, idx) => ({
      id: s.id,
      name: s.name || `大亨${idx + 1}`,
      avatar: s.avatar || '🦁',
      isBot: Boolean(s.isBot),
      isHost: Boolean(s.isHost),
      connected: s.connected !== false,
      botStyle: s.botStyle || styleKeys[idx % styleKeys.length],
      cash: 0,
      ownedClans: [],
      hand: [],
      dealsWon: 0,
      dealsBossCount: 0,
      matchesWon: Number(s.matchesWon) || 0,
    })),
    sideboardClans: [],
    deck: [],
    discardPile: [],
    closedSpaces: Array(TOTAL_BOARD_SPACES).fill(null),
    dealsCompleted: 0,
    markerIndex: 0,
    turnSeat: 0,
    lastDie: null,
    consecutiveFailedDeals: 0,
    deal: null,
    pendingAction: null,
    endgameAudit: null,
    matchSummary: null,
    statusText: '等待开局',
    lastEvent: null,
    recentLogs: [],
  };
}

export function startMatch(state, rng = Math.random) {
  const count = state.players.length;
  if (count < MIN_PLAYERS || count > MAX_PLAYERS) {
    return fail(`需要 ${MIN_PLAYERS} 至 ${MAX_PLAYERS} 位玩家才能开局`);
  }

  state.matchNumber += 1;
  state.closedSpaces = Array(TOTAL_BOARD_SPACES).fill(null);
  state.dealsCompleted = 0;
  state.markerIndex = 0;
  state.lastDie = null;
  state.consecutiveFailedDeals = 0;
  state.deal = null;
  state.pendingAction = null;
  state.endgameAudit = null;
  state.matchSummary = null;
  state.discardPile = [];
  state.recentLogs = [];

  const shuffledClans = shuffle(CLAN_ORDER, rng);
  const perPlayer = count === 3 ? 2 : 1;
  let cursor = 0;

  for (const p of state.players) {
    p.cash = 0;
    p.hand = [];
    p.dealsWon = 0;
    p.dealsBossCount = 0;
    p.ownedClans = shuffledClans.slice(cursor, cursor + perPlayer).sort(
      (a, b) => CLAN_ORDER.indexOf(a) - CLAN_ORDER.indexOf(b)
    );
    cursor += perPlayer;
  }
  state.sideboardClans = shuffledClans.slice(cursor).sort(
    (a, b) => CLAN_ORDER.indexOf(a) - CLAN_ORDER.indexOf(b)
  );

  state.deck = shuffle(buildInfluenceDeck(), rng);
  for (let s = 0; s < count; s += 1) {
    drawCardsIntoHand(state, s, STARTING_HAND_SIZE, rng);
  }

  // 官方规则：持有字母顺序最靠前财团牌的玩家先手
  let firstSeat = 0;
  for (const clan of CLAN_ORDER) {
    const owner = findClanOwnerSeat(state, clan);
    if (owner >= 0) {
      firstSeat = owner;
      break;
    }
  }
  state.turnSeat = firstSeat;
  state.phase = 'turn_start';

  const starter = state.players[firstSeat];
  const firstClan = starter.ownedClans[0];
  const sideNote =
    state.sideboardClans.length > 0
      ? `，${state.sideboardClans.map((c) => CLANS[c].shortName).join('、')}暂置待招揽区`
      : '';
  const msg = `第 ${state.matchNumber} 局开盘！${starter.name} 持有 ${CLANS[firstClan].shortName} 先手行动${sideNote}`;
  pushLog(state, msg, 'system');
  return bump(state, { kind: 'match_start', turnSeat: firstSeat }, msg);
}

/**
 * 列出当前交易格子上所有可用的投资代表（未去度假的玩家总裁牌 + 已打到桌面的家族卡）
 */
export function getAvailableRepsForDeal(state) {
  if (!state.deal) return [];
  const space = BOARD_SPACES[state.deal.spaceIndex];
  const allowed = new Set(getSpaceClans(space));
  const traveling = new Set(state.deal.travelingClans);
  const reps = [];

  for (let s = 0; s < state.players.length; s += 1) {
    for (const clan of state.players[s].ownedClans) {
      if (!allowed.has(clan)) continue;
      if (traveling.has(clan)) continue;
      reps.push({
        repId: `placard:${clan}`,
        source: 'placard',
        clan,
        ownerSeat: s,
        cardId: null,
        isMandatory: space.mandatoryClans.includes(clan),
      });
    }
  }

  for (const item of state.deal.committedClanCards) {
    const clan = item.card.clan;
    if (!allowed.has(clan)) continue;
    reps.push({
      repId: `card:${item.card.id}`,
      source: 'clan_card',
      clan,
      ownerSeat: item.ownerSeat,
      cardId: item.card.id,
      isMandatory: space.mandatoryClans.includes(clan),
    });
  }

  return reps;
}

/**
 * 列出当前所有可被旅行卡送去度假的目标代表（不限于当前格子？官方规则可送走任意未度假总裁牌或已出家族卡）
 */
export function getValidTravelTargets(state, travelClan = null) {
  if (!state.deal) return [];
  const traveling = new Set(state.deal.travelingClans);
  const targets = [];

  for (let s = 0; s < state.players.length; s += 1) {
    for (const clan of state.players[s].ownedClans) {
      if (traveling.has(clan)) continue;
      if (travelClan && clan !== travelClan) continue;
      targets.push({
        repId: `placard:${clan}`,
        source: 'placard',
        clan,
        ownerSeat: s,
        cardId: null,
      });
    }
  }

  for (const item of state.deal.committedClanCards) {
    if (travelClan && item.card.clan !== travelClan) continue;
    targets.push({
      repId: `card:${item.card.id}`,
      source: 'clan_card',
      clan: item.card.clan,
      ownerSeat: item.ownerSeat,
      cardId: item.card.id,
    });
  }

  return targets;
}

export function getValidRecruitTargets(state, actorSeat) {
  if (state.sideboardClans.length > 0) {
    return state.sideboardClans.map((clan) => ({ clan, ownerSeat: -1, fromSideboard: true }));
  }
  const list = [];
  for (let s = 0; s < state.players.length; s += 1) {
    if (s === actorSeat) continue;
    for (const clan of state.players[s].ownedClans) {
      list.push({ clan, ownerSeat: s, fromSideboard: false });
    }
  }
  return list;
}

export function validateDealRoster(state, selectedRepIds = null) {
  if (!state.deal) {
    return { valid: false, complete: false, missingMandatory: [], neededMore: 0, partnerSeats: [], reps: [], reason: '当前没有进行中的交易' };
  }
  const space = BOARD_SPACES[state.deal.spaceIndex];
  const ids = Array.isArray(selectedRepIds) ? selectedRepIds : state.deal.selectedRepIds;
  const available = getAvailableRepsForDeal(state);
  const byId = new Map(available.map((r) => [r.repId, r]));

  const usedClans = new Set();
  const chosenReps = [];
  for (const id of ids) {
    const rep = byId.get(id);
    if (!rep) {
      return { valid: false, complete: false, missingMandatory: space.mandatoryClans, neededMore: space.requiredCount, partnerSeats: [], reps: [], reason: '包含已失效或度假中的代表' };
    }
    if (usedClans.has(rep.clan)) {
      return { valid: false, complete: false, missingMandatory: [], neededMore: 0, partnerSeats: [], reps: [], reason: `同一财团 ${CLANS[rep.clan].shortName} 不能重复计入` };
    }
    usedClans.add(rep.clan);
    chosenReps.push(rep);
  }

  if (chosenReps.length > space.requiredCount) {
    return { valid: false, complete: false, missingMandatory: [], neededMore: 0, partnerSeats: [], reps: chosenReps, reason: `最多只需 ${space.requiredCount} 个财团参与` };
  }

  const missingMandatory = space.mandatoryClans.filter((c) => !usedClans.has(c));
  const neededMore = Math.max(0, space.requiredCount - chosenReps.length);
  const complete = missingMandatory.length === 0 && neededMore === 0;

  const partnerSet = new Set();
  for (const rep of chosenReps) {
    if (rep.ownerSeat !== state.deal.bossSeat) {
      partnerSet.add(rep.ownerSeat);
    }
  }
  const partnerSeats = [...partnerSet].sort((a, b) => a - b);

  let reason = '';
  if (missingMandatory.length > 0) {
    reason = `缺少必选财团：${missingMandatory.map((c) => CLANS[c].shortName).join('、')}`;
  } else if (neededMore > 0) {
    reason = `还需选择 ${neededMore} 个可选财团`;
  }

  return {
    valid: true,
    complete,
    missingMandatory,
    neededMore,
    partnerSeats,
    reps: chosenReps,
    reason,
  };
}

export function buildDefaultRoster(state, bossSeat) {
  const space = BOARD_SPACES[state.deal.spaceIndex];
  const available = getAvailableRepsForDeal(state);

  const pickBestForClan = (clan) => {
    const candidates = available.filter((r) => r.clan === clan);
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => {
      const aSelf = a.ownerSeat === bossSeat ? 0 : 1;
      const bSelf = b.ownerSeat === bossSeat ? 0 : 1;
      if (aSelf !== bSelf) return aSelf - bSelf;
      // 优先总裁牌保留家族卡，若为对手则优先资产较少者
      const aCash = state.players[a.ownerSeat].cash;
      const bCash = state.players[b.ownerSeat].cash;
      if (a.ownerSeat === bossSeat && b.ownerSeat === bossSeat) {
        return a.source === 'placard' ? -1 : 1;
      }
      if (aCash !== bCash) return aCash - bCash;
      return a.source === 'placard' ? -1 : 1;
    });
    return candidates[0];
  };

  const selected = [];
  const chosenClans = new Set();

  for (const clan of space.mandatoryClans) {
    const best = pickBestForClan(clan);
    if (best) {
      selected.push(best.repId);
      chosenClans.add(clan);
    }
  }

  const remainingNeeded = space.requiredCount - selected.length;
  if (remainingNeeded > 0) {
    const optCandidates = [];
    for (const clan of space.optionalClans) {
      if (chosenClans.has(clan)) continue;
      const best = pickBestForClan(clan);
      if (best) optCandidates.push(best);
    }
    // 优先大老板自己持有的财团，其次已入局合伙人的财团（减少分钱人数），最后选现金较少的对手
    const existingPartners = new Set(
      selected
        .map((id) => available.find((r) => r.repId === id)?.ownerSeat)
        .filter((s) => s !== undefined && s !== bossSeat)
    );
    optCandidates.sort((a, b) => {
      const aSelf = a.ownerSeat === bossSeat ? 0 : 1;
      const bSelf = b.ownerSeat === bossSeat ? 0 : 1;
      if (aSelf !== bSelf) return aSelf - bSelf;
      const aReuse = existingPartners.has(a.ownerSeat) ? 0 : 1;
      const bReuse = existingPartners.has(b.ownerSeat) ? 0 : 1;
      if (aReuse !== bReuse) return aReuse - bReuse;
      return state.players[a.ownerSeat].cash - state.players[b.ownerSeat].cash;
    });
    for (const rep of optCandidates.slice(0, remainingNeeded)) {
      selected.push(rep.repId);
      chosenClans.add(rep.clan);
    }
  }

  return selected;
}

export function buildDefaultPayouts(state, bossSeat, selectedRepIds, totalPot, mode = 'boss_lead') {
  const n = state.players.length;
  const payouts = Array(n).fill(0);
  const available = getAvailableRepsForDeal(state);
  const byId = new Map(available.map((r) => [r.repId, r]));

  const slotCountBySeat = new Map();
  let externalSlots = 0;
  for (const id of selectedRepIds) {
    const rep = byId.get(id);
    if (!rep) continue;
    if (rep.ownerSeat === bossSeat) continue;
    slotCountBySeat.set(rep.ownerSeat, (slotCountBySeat.get(rep.ownerSeat) || 0) + 1);
    externalSlots += 1;
  }

  if (externalSlots === 0) {
    payouts[bossSeat] = totalPot;
    return payouts;
  }

  const partners = [...slotCountBySeat.keys()].sort((a, b) => a - b);
  let distributed = 0;

  if (mode === 'even') {
    const participants = partners.length + 1;
    const base = Math.floor(totalPot / participants);
    for (const s of partners) {
      payouts[s] = base;
      distributed += base;
    }
    payouts[bossSeat] = totalPot - distributed;
    return payouts;
  }

  // boss_lead：按参与席位给出合理初报价，大老板保留主持溢价
  const participants = partners.length + 1;
  const fairPerSeat = totalPot / participants;
  for (const s of partners) {
    const weight = slotCountBySeat.get(s) || 1;
    const suggested = Math.max(1, Math.round(fairPerSeat * (weight > 1 ? 0.92 : 0.72)));
    const maxAffordable = Math.max(0, totalPot - distributed - 1);
    const give = Math.min(suggested, maxAffordable);
    payouts[s] = give;
    distributed += give;
  }
  payouts[bossSeat] = totalPot - distributed;
  return payouts;
}

/**
 * 在大老板份额与目标玩家份额之间划转整数百万，始终保持总分红等于 totalPot。
 */
export function transferBossPayout(payouts, bossSeat, targetSeat, delta) {
  if (!Array.isArray(payouts) || targetSeat === bossSeat) return [...payouts];
  const next = [...payouts];
  const d = Math.round(Number(delta) || 0);
  if (d === 0) return next;
  if (d > 0) {
    const actual = Math.min(d, next[bossSeat]);
    next[targetSeat] += actual;
    next[bossSeat] -= actual;
  } else {
    const actual = Math.min(-d, next[targetSeat]);
    next[targetSeat] -= actual;
    next[bossSeat] += actual;
  }
  return next;
}

export function getOpenSpaceIndices(state) {
  const open = [];
  for (let i = 0; i < TOTAL_BOARD_SPACES; i += 1) {
    if (state.closedSpaces[i] === null) open.push(i);
  }
  return open;
}

export function rollAndMoveMarker(state, seat, forcedDie = null, rng = Math.random) {
  if (state.phase !== 'turn_start') return fail('当前阶段不能掷骰移动');
  if (seat !== state.turnSeat) return fail('还未轮到你行动');

  const openCount = getOpenSpaceIndices(state).length;
  if (openCount === 0) return fail('没有未成交的商业格子');

  const die =
    Number.isInteger(forcedDie) && forcedDie >= 1 && forcedDie <= 6
      ? forcedDie
      : rollDie(rng);

  let idx = state.markerIndex;
  let steps = 0;
  let guard = 0;
  while (steps < die && guard < TOTAL_BOARD_SPACES * 8) {
    idx = (idx + 1) % TOTAL_BOARD_SPACES;
    guard += 1;
    if (state.closedSpaces[idx] === null) {
      steps += 1;
    }
  }

  state.lastDie = die;
  state.markerIndex = idx;
  state.phase = 'post_roll';

  const space = BOARD_SPACES[idx];
  const actor = state.players[seat];
  const msg = `${actor.name} 掷出 ${die} 点，移至 #${space.number} ${space.name}（${space.dividends} 股）`;
  pushLog(state, msg, 'move');
  return bump(state, { kind: 'roll_move', seat, die, spaceIndex: idx }, msg);
}

export function drawThreeAndEndTurn(state, seat, rng = Math.random) {
  if (state.phase !== 'post_roll') return fail('必须先掷骰移动后才能摸 3 张牌');
  if (seat !== state.turnSeat) return fail('还未轮到你行动');

  const actor = state.players[seat];
  const { drawn, reshuffled } = drawCardsIntoHand(state, seat, 3, rng);
  const reshuffleNote = reshuffled ? '（已重洗弃牌堆）' : '';

  if (actor.hand.length > HAND_LIMIT) {
    const excess = actor.hand.length - HAND_LIMIT;
    state.phase = 'discard_excess';
    const msg = `${actor.name} 摸了 ${drawn} 张卡${reshuffleNote}，手牌超出 ${HAND_LIMIT} 张上限，需弃掉 ${excess} 张`;
    pushLog(state, msg, 'draw');
    return bump(state, { kind: 'draw_three_excess', seat, drawn, excess }, msg);
  }

  const nextSeat = getNextTurnSeat(state);
  state.turnSeat = nextSeat;
  state.phase = 'turn_start';
  const msg = `${actor.name} 放弃谈判，摸了 ${drawn} 张影响力卡${reshuffleNote}；轮到 ${state.players[nextSeat].name}`;
  pushLog(state, msg, 'draw');
  return bump(state, { kind: 'draw_three', seat, drawn, nextSeat }, msg);
}

export function discardExcessCards(state, seat, cardIds) {
  if (state.phase !== 'discard_excess') return fail('当前不需要弃牌');
  if (seat !== state.turnSeat) return fail('只需当前回合玩家弃牌');

  const actor = state.players[seat];
  const need = actor.hand.length - HAND_LIMIT;
  if (!Array.isArray(cardIds) || cardIds.length !== need) {
    return fail(`请选择恰好 ${need} 张手牌弃置`);
  }

  const removed = removeCardsFromHand(actor, cardIds);
  if (!removed) return fail('包含无效或重复的手牌编号');

  state.discardPile.push(...removed);
  const nextSeat = getNextTurnSeat(state);
  state.turnSeat = nextSeat;
  state.phase = 'turn_start';

  const msg = `${actor.name} 弃置 ${removed.length} 张手牌至上限 ${HAND_LIMIT} 张；轮到 ${state.players[nextSeat].name}`;
  pushLog(state, msg, 'info');
  return bump(state, { kind: 'discard_excess', seat, count: removed.length, nextSeat }, msg);
}

export function openDeal(state, seat) {
  if (state.phase !== 'turn_start' && state.phase !== 'post_roll') {
    return fail('当前阶段不能发起交易');
  }
  if (seat !== state.turnSeat) return fail('还未轮到你行动');
  if (state.closedSpaces[state.markerIndex] !== null) {
    return fail('当前格子已成交，请先掷骰移动至新格子');
  }

  const space = BOARD_SPACES[state.markerIndex];
  const tile = getActiveDealTile(state);
  const totalPot = space.dividends * tile.sharePrice;

  state.deal = {
    spaceIndex: space.index,
    dealNumber: tile.number,
    sharePrice: tile.sharePrice,
    dividends: space.dividends,
    totalPot,
    endRollMax: tile.endRollMax,
    bossSeat: seat,
    travelingClans: [],
    committedClanCards: [],
    selectedRepIds: [],
    payouts: Array(state.players.length).fill(0),
    approvals: {},
    counterOffers: {},
    countdownPassedSeats: [],
    countdownEndsAt: 0,
    bossLocked: false,
    revision: 1,
    botAttempts: 0,
    actionCount: 0,
    bossTakeovers: 0,
    sabotageCount: 0,
    clanPlayedBySeat: {},
  };

  state.deal.selectedRepIds = buildDefaultRoster(state, seat);
  state.deal.payouts = buildDefaultPayouts(state, seat, state.deal.selectedRepIds, totalPot, 'boss_lead');
  state.phase = 'negotiating';

  const actor = state.players[seat];
  const msg = `${actor.name} 担任大老板，开启 #${space.number} ${space.name}（第 ${tile.number} 笔，总盘 ${formatCash(totalPot)}）`;
  pushLog(state, msg, 'deal');
  return bump(state, { kind: 'open_deal', seat, spaceIndex: space.index, totalPot, dealNumber: tile.number }, msg);
}

export function updateDealProposal(state, seat, { selectedRepIds = null, payouts = null } = {}) {
  if (state.phase !== 'negotiating' && state.phase !== 'closing_countdown') {
    return fail('当前没有进行中的交易');
  }
  if (!state.deal || seat !== state.deal.bossSeat) {
    return fail('只有当前大老板可以调整名单与分红方案');
  }

  const prevPayouts = [...state.deal.payouts];
  const prevRoster = new Set(state.deal.selectedRepIds);
  const nextRoster = selectedRepIds !== null ? [...selectedRepIds] : [...state.deal.selectedRepIds];

  const check = validateDealRoster(state, nextRoster);
  if (!check.valid) return fail(check.reason);

  let nextPayouts = payouts !== null ? payouts.map((v) => Math.round(Number(v))) : [...state.deal.payouts];
  if (nextPayouts.length !== state.players.length) {
    return fail('分红数组长度与玩家数不符');
  }
  let sum = 0;
  for (const v of nextPayouts) {
    if (!Number.isInteger(v) || v < 0) return fail('分红金额必须为非负整数百万');
    sum += v;
  }
  if (sum !== state.deal.totalPot) {
    return fail(`分红总额必须等于 ${formatCash(state.deal.totalPot)}`);
  }

  state.deal.selectedRepIds = nextRoster;
  state.deal.payouts = nextPayouts;
  state.deal.revision += 1;
  state.deal.actionCount += 1;
  state.deal.bossLocked = false;

  const rosterChanged =
    nextRoster.length !== prevRoster.size || nextRoster.some((id) => !prevRoster.has(id));
  const partnerSet = new Set(check.partnerSeats);

  // 清除不再是合伙人的审批，或份额减少者的审批
  for (let s = 0; s < state.players.length; s += 1) {
    if (!partnerSet.has(s)) {
      delete state.deal.approvals[s];
    } else if (nextPayouts[s] < prevPayouts[s] || rosterChanged) {
      delete state.deal.approvals[s];
    }
    if (
      state.deal.counterOffers[s] !== undefined &&
      nextPayouts[s] >= state.deal.counterOffers[s]
    ) {
      delete state.deal.counterOffers[s];
    }
  }

  if (state.phase === 'closing_countdown') {
    state.phase = 'negotiating';
    state.deal.countdownPassedSeats = [];
    state.deal.countdownEndsAt = 0;
  }

  const boss = state.players[seat];
  const msg = `${boss.name} 更新了分红方案（大老板自留 ${formatCash(nextPayouts[seat])}）`;
  return bump(state, { kind: 'update_proposal', seat, revision: state.deal.revision }, msg);
}

export function approveDeal(state, seat, approved = true) {
  if (state.phase !== 'negotiating') return fail('当前不在谈判表态阶段');
  if (!state.deal || !isValidSeat(state, seat)) return fail('无效座位');
  if (seat === state.deal.bossSeat) return fail('大老板请直接点击拍板成交');

  const check = validateDealRoster(state);
  if (!check.partnerSeats.includes(seat)) {
    return fail('你当前不在大老板选定的合作名单中');
  }

  state.deal.approvals[seat] = Boolean(approved);
  state.deal.actionCount += 1;
  if (approved) {
    delete state.deal.counterOffers[seat];
  }

  const actor = state.players[seat];
  const amount = state.deal.payouts[seat];
  const msg = approved
    ? `${actor.name} 同意签约（分红 ${formatCash(amount)}）`
    : `${actor.name} 撤回了签约同意`;
  pushLog(state, msg, approved ? 'agree' : 'info');
  return bump(state, { kind: 'approve_deal', seat, approved: Boolean(approved), amount }, msg);
}

export function proposeCounterOffer(state, seat, askAmount) {
  if (state.phase !== 'negotiating') return fail('当前不在谈判喊价阶段');
  if (!state.deal || !isValidSeat(state, seat)) return fail('无效座位');
  if (seat === state.deal.bossSeat) return fail('大老板请直接调整分红方案');

  const ask = clampInt(askAmount, 1, state.deal.totalPot);
  state.deal.counterOffers[seat] = ask;
  state.deal.approvals[seat] = false;
  state.deal.actionCount += 1;

  const actor = state.players[seat];
  const msg = `${actor.name} 喊价：至少分 ${formatCash(ask)} 才签约`;
  pushLog(state, msg, 'counter');
  return bump(state, { kind: 'counter_offer', seat, ask }, msg);
}

export function bossConfirmClose(state, seat, nowMs = Date.now()) {
  if (state.phase !== 'negotiating') return fail('当前不在谈判阶段');
  if (!state.deal || seat !== state.deal.bossSeat) return fail('只有当前大老板可以拍板成交');

  const check = validateDealRoster(state);
  if (!check.complete) return fail(check.reason || '尚未凑齐该生意所需财团');

  const unapproved = check.partnerSeats.filter((s) => !state.deal.approvals[s]);
  if (unapproved.length > 0) {
    const names = unapproved.map((s) => state.players[s].name).join('、');
    return fail(`等待合伙人同意签约：${names}`);
  }

  state.deal.bossLocked = true;
  state.deal.countdownPassedSeats = [seat];
  state.deal.countdownEndsAt = nowMs + CLOSING_COUNTDOWN_MS;
  state.phase = 'closing_countdown';

  const boss = state.players[seat];
  const msg = `各方已签字！${boss.name} 发起 5 秒落槌倒计时，场外玩家仍可拍卡捣乱或篡位`;
  pushLog(state, msg, 'countdown');
  return bump(state, { kind: 'countdown_start', seat, endsAt: state.deal.countdownEndsAt }, msg);
}

export function passCountdown(state, seat) {
  if (state.phase !== 'closing_countdown' || !state.deal) return fail('当前不在落槌倒计时中');
  if (!isValidSeat(state, seat)) return fail('无效座位');

  if (!state.deal.countdownPassedSeats.includes(seat)) {
    state.deal.countdownPassedSeats.push(seat);
  }

  if (state.deal.countdownPassedSeats.length >= state.players.length) {
    return finalizeDealClose(state);
  }
  return bump(state, { kind: 'pass_countdown', seat });
}

export function finalizeDealClose(state) {
  if (state.phase !== 'closing_countdown' || !state.deal) {
    return fail('当前不在落槌倒计时中');
  }

  const deal = state.deal;
  const check = validateDealRoster(state);
  if (!check.complete) {
    state.phase = 'negotiating';
    deal.bossLocked = false;
    deal.countdownPassedSeats = [];
    return fail('合作名单已失效，返回谈判阶段');
  }

  // 发放分红现金
  const payoutSummary = [];
  for (let s = 0; s < state.players.length; s += 1) {
    const amt = deal.payouts[s] || 0;
    if (amt > 0) {
      state.players[s].cash += amt;
      state.players[s].dealsWon += 1;
      payoutSummary.push(`${state.players[s].name}+${formatCash(amt)}`);
    }
  }
  state.players[deal.bossSeat].dealsBossCount += 1;

  // 结算桌面家族卡：入选者弃牌，未入选者退回手牌
  const selectedSet = new Set(deal.selectedRepIds);
  for (const item of deal.committedClanCards) {
    if (selectedSet.has(`card:${item.card.id}`)) {
      state.discardPile.push(item.card);
    } else {
      state.players[item.ownerSeat].hand.push(item.card);
      state.players[item.ownerSeat].hand = sortHand(state.players[item.ownerSeat].hand);
    }
  }
  deal.committedClanCards = [];
  deal.travelingClans = [];

  // 用景气卡覆盖该格子
  state.closedSpaces[deal.spaceIndex] = deal.dealNumber;
  state.dealsCompleted += 1;
  state.consecutiveFailedDeals = 0;

  const space = BOARD_SPACES[deal.spaceIndex];
  const tile = DEAL_TILES[state.dealsCompleted - 1];
  const baseMsg = `第 ${deal.dealNumber} 笔成交！#${space.number} ${space.name}（${payoutSummary.join('，')}）`;
  pushLog(state, baseMsg, 'closed');

  if (state.dealsCompleted >= TOTAL_DEAL_TILES) {
    return finishMatch(state, `第 ${TOTAL_DEAL_TILES} 笔终极交易圆满落槌，商战正式收官！`, deal.payouts);
  }

  if (tile.endRollMax > 0) {
    state.phase = 'endgame_roll';
    state.endgameAudit = {
      dealNumber: tile.number,
      rollerSeat: deal.bossSeat,
      endRollMax: tile.endRollMax,
      payouts: [...deal.payouts],
      spaceIndex: deal.spaceIndex,
    };
    const roller = state.players[deal.bossSeat];
    const rollMsg = `${baseMsg}。请 ${roller.name} 掷终局判定骰（${formatEndRollHint(tile.endRollMax)}）`;
    return bump(
      state,
      {
        kind: 'deal_closed_need_roll',
        dealNumber: deal.dealNumber,
        spaceIndex: deal.spaceIndex,
        payouts: [...deal.payouts],
        rollerSeat: deal.bossSeat,
        endRollMax: tile.endRollMax,
      },
      rollMsg
    );
  }

  const nextSeat = getNextTurnSeat(state);
  const closedPayouts = [...deal.payouts];
  state.deal = null;
  state.turnSeat = nextSeat;
  state.phase = 'turn_start';
  return bump(
    state,
    {
      kind: 'deal_closed',
      dealNumber: deal.dealNumber,
      spaceIndex: deal.spaceIndex,
      payouts: closedPayouts,
      nextSeat,
    },
    `${baseMsg}；轮到 ${state.players[nextSeat].name}`
  );
}

export function rollEndgameDie(state, seat, forcedDie = null, rng = Math.random) {
  if (state.phase !== 'endgame_roll' || !state.endgameAudit) {
    return fail('当前不在终局骰子判定阶段');
  }
  if (seat !== state.endgameAudit.rollerSeat) {
    return fail('应由本笔交易的大老板掷终局骰');
  }

  const die =
    Number.isInteger(forcedDie) && forcedDie >= 1 && forcedDie <= 6
      ? forcedDie
      : rollDie(rng);
  state.lastDie = die;

  const { dealNumber, endRollMax } = state.endgameAudit;
  const roller = state.players[seat];

  if (die <= endRollMax) {
    const reason = `${roller.name} 在第 ${dealNumber} 笔后掷出 ${die} 点（命中 1-${endRollMax}），商战提前终局！`;
    pushLog(state, reason, 'system');
    state.endgameAudit = null;
    state.deal = null;
    return finishMatch(state, reason, null, die);
  }

  const nextSeat = getNextTurnSeat(state);
  state.endgameAudit = null;
  state.deal = null;
  state.turnSeat = nextSeat;
  state.phase = 'turn_start';
  const msg = `${roller.name} 掷出 ${die} 点（安全逃脱 1-${endRollMax}），商战继续！轮到 ${state.players[nextSeat].name}`;
  pushLog(state, msg, 'move');
  return bump(state, { kind: 'endgame_roll_continue', seat, die, endRollMax, nextSeat }, msg);
}

export function failDeal(state, seat) {
  if (state.phase !== 'negotiating' || !state.deal) {
    return fail('当前没有可放弃的谈判');
  }
  if (seat !== state.deal.bossSeat) {
    return fail('只有当前大老板可以宣布谈崩流局');
  }

  const deal = state.deal;
  for (const item of deal.committedClanCards) {
    state.players[item.ownerSeat].hand.push(item.card);
    state.players[item.ownerSeat].hand = sortHand(state.players[item.ownerSeat].hand);
  }

  const space = BOARD_SPACES[deal.spaceIndex];
  const boss = state.players[seat];
  const nextSeat = getNextTurnSeat(state);
  state.deal = null;
  state.consecutiveFailedDeals += 1;
  state.turnSeat = nextSeat;
  state.phase = 'turn_start';

  const msg = `${boss.name} 宣布 #${space.number} ${space.name} 谈判破裂流局（未成交家族卡已退回手牌）；轮到 ${state.players[nextSeat].name}`;
  pushLog(state, msg, 'fail');
  return bump(state, { kind: 'deal_failed', seat, spaceIndex: space.index, nextSeat }, msg);
}

export function playClanCard(state, seat, cardId) {
  if (state.phase !== 'negotiating' || !state.deal) {
    return fail('只能在交易谈判期间派出家族代表卡');
  }
  if (!isValidSeat(state, seat)) return fail('无效座位');

  const player = state.players[seat];
  const card = player.hand.find((c) => c.id === cardId);
  if (!card || card.type !== 'clan') return fail('该牌不是有效的家族卡');

  const space = BOARD_SPACES[state.deal.spaceIndex];
  const allowed = getSpaceClans(space);
  if (!allowed.includes(card.clan)) {
    return fail(`当前生意不需要 ${CLANS[card.clan].shortName} 财团`);
  }

  removeCardsFromHand(player, [cardId]);
  state.deal.committedClanCards.push({ card, ownerSeat: seat });
  state.deal.clanPlayedBySeat[seat] = (state.deal.clanPlayedBySeat[seat] || 0) + 1;
  state.deal.actionCount += 1;
  state.deal.revision += 1;

  // 若该财团在当前选定名单里缺失且尚未满额，自动帮大老板勾选进名单
  const available = getAvailableRepsForDeal(state);
  const byId = new Map(available.map((r) => [r.repId, r]));
  const selectedClans = new Set(
    state.deal.selectedRepIds.map((id) => byId.get(id)?.clan).filter(Boolean)
  );
  if (!selectedClans.has(card.clan) && state.deal.selectedRepIds.length < space.requiredCount) {
    state.deal.selectedRepIds.push(`card:${card.id}`);
    state.deal.approvals = {};
    state.deal.bossLocked = false;
  }

  const msg = `${player.name} 派出 ${CLANS[card.clan].shortName} 家族代表入局！`;
  pushLog(state, msg, 'card');
  return bump(state, { kind: 'play_clan', seat, clan: card.clan, cardId: card.id }, msg);
}

export function playTravelCard(state, seat, cardId, targetRepId, nowMs = Date.now()) {
  if (state.phase !== 'negotiating' && state.phase !== 'closing_countdown') {
    return fail('只能在交易谈判或落槌倒计时期间打出旅行卡');
  }
  if (!state.deal || !isValidSeat(state, seat)) return fail('无效座位');

  const player = state.players[seat];
  const card = player.hand.find((c) => c.id === cardId);
  if (!card || card.type !== 'travel') return fail('该牌不是有效的旅行卡');

  const targets = getValidTravelTargets(state, card.clan);
  const target = targets.find((t) => t.repId === targetRepId);
  if (!target) return fail('目标投资人不可被此旅行卡送走');

  const removed = removeCardsFromHand(player, [cardId]);
  if (!removed) return fail('手牌移除失败');

  const resumePhase = state.phase;
  state.deal.sabotageCount += 1;
  state.deal.actionCount += 1;
  state.pendingAction = {
    id: `pa_${state.seq + 1}`,
    type: 'travel',
    actorSeat: seat,
    cards: removed,
    targetRepId: target.repId,
    targetSource: target.source,
    targetClan: target.clan,
    targetOwnerSeat: target.ownerSeat,
    resumePhase,
    passedSeats: [seat],
    expiresAt: nowMs + PENDING_STOP_MS,
  };
  state.phase = 'pending_stop';

  const ownerName = state.players[target.ownerSeat].name;
  const targetDesc = target.source === 'clan_card' ? `${ownerName} 的 ${CLANS[target.clan].shortName} 家族卡` : `${ownerName} 的 ${CLANS[target.clan].shortName} 总裁`;
  const msg = `${player.name} 打出${cardLabel(card)}，准备把 ${targetDesc} 送去度假！`;
  pushLog(state, msg, 'sabotage');
  return bump(state, { kind: 'pending_travel', seat, clan: target.clan, targetRepId: target.repId, targetOwnerSeat: target.ownerSeat }, msg);
}

export function playRecruitmentSet(state, seat, cardIds, targetClan, nowMs = Date.now()) {
  const allowedPhases = new Set(['turn_start', 'post_roll', 'discard_excess', 'negotiating', 'closing_countdown']);
  if (!allowedPhases.has(state.phase)) return fail('当前阶段不能打出猎头招募卡');
  if (!isValidSeat(state, seat)) return fail('无效座位');

  if (
    (state.phase === 'turn_start' || state.phase === 'post_roll' || state.phase === 'discard_excess') &&
    seat !== state.turnSeat
  ) {
    return fail('非谈判期间仅当前回合玩家可发动招募');
  }

  if (!Array.isArray(cardIds) || cardIds.length !== 3) {
    return fail('猎头招募卡必须恰好 3 张一组同时打出');
  }

  const player = state.players[seat];
  const uniqueIds = new Set(cardIds);
  if (uniqueIds.size !== 3) return fail('不能重复选择同一张招募卡');

  for (const id of cardIds) {
    const found = player.hand.find((c) => c.id === id);
    if (!found || found.type !== 'recruit') {
      return fail('所选 3 张牌必须全部为猎头招募卡');
    }
  }

  const legalTargets = getValidRecruitTargets(state, seat);
  const target = legalTargets.find((t) => t.clan === targetClan);
  if (!target) {
    return fail(
      state.sideboardClans.length > 0
        ? '必须优先招募待招揽区的无主财团总裁'
        : '请选择其他玩家持有的财团总裁'
    );
  }

  const removed = removeCardsFromHand(player, cardIds);
  if (!removed) return fail('手牌移除失败');

  const resumePhase = state.phase;
  if (state.deal) {
    state.deal.actionCount += 1;
  }
  state.pendingAction = {
    id: `pa_${state.seq + 1}`,
    type: 'recruit',
    actorSeat: seat,
    cards: removed,
    targetClan: target.clan,
    fromOwnerSeat: target.ownerSeat,
    fromSideboard: target.fromSideboard,
    resumePhase,
    passedSeats: [seat],
    expiresAt: nowMs + PENDING_STOP_MS,
  };
  state.phase = 'pending_stop';

  const sourceText = target.fromSideboard
    ? '待招揽区'
    : `${state.players[target.ownerSeat].name} 手中`;
  const msg = `${player.name} 拍出 3 张招募卡，试图从${sourceText}挖走 ${CLANS[target.clan].shortName} 总裁！`;
  pushLog(state, msg, 'sabotage');
  return bump(state, { kind: 'pending_recruit', seat, targetClan: target.clan, fromOwnerSeat: target.ownerSeat }, msg);
}

export function playBossCard(state, seat, cardId, nowMs = Date.now()) {
  if (state.phase !== 'negotiating' && state.phase !== 'closing_countdown') {
    return fail('只能在交易谈判或倒计时期间打出「我是大老板!」');
  }
  if (!state.deal || !isValidSeat(state, seat)) return fail('无效座位');
  if (seat === state.deal.bossSeat) return fail('你已经是当前交易的大老板了');

  const player = state.players[seat];
  const card = player.hand.find((c) => c.id === cardId);
  if (!card || card.type !== 'boss') return fail('该牌不是「我是大老板!」卡');

  const removed = removeCardsFromHand(player, [cardId]);
  if (!removed) return fail('手牌移除失败');

  const resumePhase = state.phase;
  const oldBoss = state.deal.bossSeat;
  state.deal.bossTakeovers += 1;
  state.deal.actionCount += 1;
  state.pendingAction = {
    id: `pa_${state.seq + 1}`,
    type: 'boss',
    actorSeat: seat,
    previousBossSeat: oldBoss,
    cards: removed,
    resumePhase,
    passedSeats: [seat],
    expiresAt: nowMs + PENDING_STOP_MS,
  };
  state.phase = 'pending_stop';

  const msg = `${player.name} 拍桌高喊「我是大老板！」，试图夺取 ${state.players[oldBoss].name} 的主持权！`;
  pushLog(state, msg, 'boss');
  return bump(state, { kind: 'pending_boss', seat, previousBossSeat: oldBoss }, msg);
}

export function playStopCard(state, seat, cardId) {
  if (state.phase !== 'pending_stop' || !state.pendingAction) {
    return fail('当前没有可反制的行动卡');
  }
  if (!isValidSeat(state, seat)) return fail('无效座位');
  if (seat === state.pendingAction.actorSeat) {
    return fail('不能用停止卡拦截自己刚打出的牌');
  }

  const player = state.players[seat];
  const card = player.hand.find((c) => c.id === cardId);
  if (!card || card.type !== 'stop') return fail('该牌不是停止卡');

  const removed = removeCardsFromHand(player, [cardId]);
  if (!removed) return fail('手牌移除失败');

  const pending = state.pendingAction;
  state.discardPile.push(...pending.cards, ...removed);
  state.pendingAction = null;

  if (pending.resumePhase === 'closing_countdown' && state.deal) {
    state.phase = 'negotiating';
    state.deal.bossLocked = false;
    state.deal.countdownPassedSeats = [];
    state.deal.countdownEndsAt = 0;
  } else {
    state.phase = pending.resumePhase;
  }

  const actorName = state.players[pending.actorSeat].name;
  const actionTitle =
    pending.type === 'boss'
      ? '夺权卡'
      : pending.type === 'travel'
        ? '旅行卡'
        : '猎头招募';
  const msg = `✋ ${player.name} 打出停止卡！直接拦截了 ${actorName} 的${actionTitle}！`;
  pushLog(state, msg, 'stop');
  return bump(
    state,
    { kind: 'action_stopped', blockerSeat: seat, blockedSeat: pending.actorSeat, blockedType: pending.type },
    msg
  );
}

export function passPendingStop(state, seat) {
  if (state.phase !== 'pending_stop' || !state.pendingAction) {
    return fail('当前不在反制响应窗口');
  }
  if (!isValidSeat(state, seat)) return fail('无效座位');

  if (!state.pendingAction.passedSeats.includes(seat)) {
    state.pendingAction.passedSeats.push(seat);
  }

  if (state.pendingAction.passedSeats.length >= state.players.length) {
    return resolvePendingAction(state);
  }
  return bump(state, { kind: 'pass_pending', seat });
}

export function resolvePendingAction(state) {
  if (state.phase !== 'pending_stop' || !state.pendingAction) {
    return fail('当前没有待结算的行动卡');
  }

  const pending = state.pendingAction;
  state.discardPile.push(...pending.cards);
  state.pendingAction = null;

  const actor = state.players[pending.actorSeat];

  if (pending.type === 'travel' && state.deal) {
    const deal = state.deal;
    if (pending.targetSource === 'clan_card') {
      const idx = deal.committedClanCards.findIndex(
        (item) => `card:${item.card.id}` === pending.targetRepId
      );
      if (idx >= 0) {
        const [hit] = deal.committedClanCards.splice(idx, 1);
        state.discardPile.push(hit.card);
      }
    } else if (!deal.travelingClans.includes(pending.targetClan)) {
      deal.travelingClans.push(pending.targetClan);
    }

    deal.selectedRepIds = deal.selectedRepIds.filter((id) => id !== pending.targetRepId);
    deal.approvals = {};
    deal.bossLocked = false;
    deal.countdownPassedSeats = [];
    deal.countdownEndsAt = 0;
    deal.revision += 1;
    state.phase = 'negotiating';

    const msg =
      pending.targetSource === 'clan_card'
        ? `✈️ 旅行生效！${CLANS[pending.targetClan].shortName} 家族卡已被弃置，交易需重新协商`
        : `✈️ 旅行生效！${CLANS[pending.targetClan].shortName} 总裁本轮出差离席，交易需重新协商`;
    pushLog(state, msg, 'travel');
    return bump(
      state,
      { kind: 'travel_resolved', seat: pending.actorSeat, clan: pending.targetClan, targetSource: pending.targetSource },
      msg
    );
  }

  if (pending.type === 'recruit') {
    const clan = pending.targetClan;
    if (pending.fromSideboard) {
      state.sideboardClans = state.sideboardClans.filter((c) => c !== clan);
    } else if (isValidSeat(state, pending.fromOwnerSeat)) {
      state.players[pending.fromOwnerSeat].ownedClans = state.players[
        pending.fromOwnerSeat
      ].ownedClans.filter((c) => c !== clan);
    }
    if (!actor.ownedClans.includes(clan)) {
      actor.ownedClans.push(clan);
      actor.ownedClans.sort((a, b) => CLAN_ORDER.indexOf(a) - CLAN_ORDER.indexOf(b));
    }

    const fromLabel = pending.fromSideboard
      ? '待招揽区'
      : `${state.players[pending.fromOwnerSeat].name}`;
    const msg = `🤝 招募成功！${actor.name} 从 ${fromLabel} 永久签下 ${CLANS[clan].fullName}`;
    pushLog(state, msg, 'recruit');

    if (state.deal) {
      state.deal.approvals = {};
      state.deal.counterOffers = {};
      state.deal.bossLocked = false;
      state.deal.countdownPassedSeats = [];
      state.deal.countdownEndsAt = 0;
      state.deal.revision += 1;
      state.phase = 'negotiating';
    } else if (
      pending.resumePhase === 'discard_excess' &&
      state.players[state.turnSeat].hand.length <= HAND_LIMIT
    ) {
      const nextSeat = getNextTurnSeat(state);
      state.turnSeat = nextSeat;
      state.phase = 'turn_start';
    } else {
      state.phase = pending.resumePhase;
    }

    return bump(
      state,
      { kind: 'recruit_resolved', seat: pending.actorSeat, targetClan: clan, fromOwnerSeat: pending.fromOwnerSeat },
      msg
    );
  }

  if (pending.type === 'boss' && state.deal) {
    const deal = state.deal;
    deal.bossSeat = pending.actorSeat;
    deal.approvals = {};
    deal.counterOffers = {};
    deal.bossLocked = false;
    deal.countdownPassedSeats = [];
    deal.countdownEndsAt = 0;
    deal.botAttempts = 0;
    deal.revision += 1;
    deal.selectedRepIds = buildDefaultRoster(state, pending.actorSeat);
    deal.payouts = buildDefaultPayouts(
      state,
      pending.actorSeat,
      deal.selectedRepIds,
      deal.totalPot,
      'boss_lead'
    );
    state.phase = 'negotiating';

    const msg = `👔 篡位成功！${actor.name} 成为新任大老板，重新主持分红谈判！`;
    pushLog(state, msg, 'boss');
    return bump(
      state,
      { kind: 'boss_resolved', newBossSeat: pending.actorSeat, previousBossSeat: pending.previousBossSeat },
      msg
    );
  }

  state.phase = pending.resumePhase;
  return bump(state, { kind: 'pending_resolved', type: pending.type });
}

function finishMatch(state, reason, lastPayouts = null, endDie = null) {
  const rankings = state.players
    .map((p, seatIndex) => ({
      seatIndex,
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      isBot: p.isBot,
      cash: p.cash,
      dealsWon: p.dealsWon,
      dealsBossCount: p.dealsBossCount,
      ownedClans: [...p.ownedClans],
    }))
    .sort((a, b) => {
      if (b.cash !== a.cash) return b.cash - a.cash;
      if (b.dealsBossCount !== a.dealsBossCount) return b.dealsBossCount - a.dealsBossCount;
      if (b.ownedClans.length !== a.ownedClans.length) return b.ownedClans.length - a.ownedClans.length;
      return a.seatIndex - b.seatIndex;
    });

  const topCash = rankings[0].cash;
  const winnerSeats = rankings.filter((r) => r.cash === topCash).map((r) => r.seatIndex);
  for (const s of winnerSeats) {
    state.players[s].matchesWon += 1;
  }

  state.phase = 'finished';
  state.deal = null;
  state.pendingAction = null;
  state.endgameAudit = null;
  state.matchSummary = {
    reason,
    dealsCompleted: state.dealsCompleted,
    endDie,
    lastPayouts,
    winnerSeats,
    winnerNames: winnerSeats.map((s) => state.players[s].name),
    topCash,
    rankings,
  };

  const winLine = `🏆 ${state.matchSummary.winnerNames.join('、')} 以 ${formatCash(topCash)} 荣膺商界霸主！`;
  pushLog(state, winLine, 'win');
  return bump(
    state,
    { kind: 'match_finished', winnerSeats, topCash, endDie, reason },
    winLine
  );
}

/* ============================================================================
 * Utility AI（行为树外层 + 归一化效用评分内层）
 * ========================================================================== */

function countOpenClanDemand(state, clan) {
  let score = 0;
  for (const sp of BOARD_SPACES) {
    if (state.closedSpaces[sp.index] !== null) continue;
    if (sp.mandatoryClans.includes(clan)) score += sp.dividends * 1.4;
    else if (sp.optionalClans.includes(clan)) score += sp.dividends * 0.45;
  }
  return score;
}

function pickBestRecruitClanForBot(state, seat) {
  const targets = getValidRecruitTargets(state, seat);
  if (targets.length === 0) return null;

  const leaderSeat = getLeaderSeat(state);
  const currentSpace = state.deal
    ? BOARD_SPACES[state.deal.spaceIndex]
    : state.closedSpaces[state.markerIndex] === null
      ? BOARD_SPACES[state.markerIndex]
      : null;

  let best = targets[0];
  let bestScore = -1;
  for (const t of targets) {
    let score = countOpenClanDemand(state, t.clan);
    if (currentSpace?.mandatoryClans.includes(t.clan)) score += 16;
    else if (currentSpace?.optionalClans.includes(t.clan)) score += 6;
    if (!t.fromSideboard && t.ownerSeat === leaderSeat) score += 8;
    if (!t.fromSideboard) score += state.players[t.ownerSeat].ownedClans.length * 3;
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best.clan;
}

function evaluateSpaceForBot(state, seat, spaceIndex) {
  if (state.closedSpaces[spaceIndex] !== null) {
    return { feasible: false, score: 0, ownCount: 0, missingMandatory: 9 };
  }
  const space = BOARD_SPACES[spaceIndex];
  const player = state.players[seat];
  const ownedAnywhere = new Set();
  for (const p of state.players) {
    for (const c of p.ownedClans) ownedAnywhere.add(c);
  }
  const botClanCards = new Set(
    player.hand.filter((c) => c.type === 'clan').map((c) => c.clan)
  );
  const botOwned = new Set(player.ownedClans);

  const reachable = new Set([...ownedAnywhere, ...botClanCards]);
  const missingMandatory = space.mandatoryClans.filter((c) => !reachable.has(c)).length;
  const reachablePool = getSpaceClans(space).filter((c) => reachable.has(c)).length;
  const feasible = missingMandatory === 0 && reachablePool >= space.requiredCount;

  let ownCount = 0;
  for (const c of getSpaceClans(space)) {
    if (botOwned.has(c)) ownCount += 1;
  }
  let botCardCover = 0;
  for (const c of space.mandatoryClans) {
    if (!ownedAnywhere.has(c) && botClanCards.has(c)) botCardCover += 1;
  }

  const tile = getActiveDealTile(state);
  const totalPot = space.dividends * tile.sharePrice;
  const externalNeeded = Math.max(0, space.requiredCount - ownCount - botCardCover);
  const score = feasible ? totalPot / (externalNeeded + 1) + ownCount * 1.4 : -5;
  return { feasible, score, ownCount, missingMandatory, totalPot };
}

function computePartnerReservation(state, seat) {
  const deal = state.deal;
  const space = BOARD_SPACES[deal.spaceIndex];
  const player = state.players[seat];
  const style = BOT_STYLES[player.botStyle] || BOT_STYLES.steady;
  const check = validateDealRoster(state);
  const available = getAvailableRepsForDeal(state);

  const myReps = check.reps.filter((r) => r.ownerSeat === seat);
  if (myReps.length === 0) return 0;

  let hasMonopolyMandatory = false;
  let usesClanCard = false;
  for (const rep of myReps) {
    if (rep.source === 'clan_card') usesClanCard = true;
    if (space.mandatoryClans.includes(rep.clan)) {
      const alt = available.some((a) => a.clan === rep.clan && a.ownerSeat !== seat);
      if (!alt) hasMonopolyMandatory = true;
    }
  }

  const participantCount = Math.max(2, check.partnerSeats.length + 1);
  const fairShare = deal.totalPot / participantCount;
  const slotBoost = myReps.length > 1 ? 1.18 : 1;
  const cardCost = usesClanCard ? 0.5 : 0;
  const leaderSeat = getLeaderSeat(state);
  const leaderTax = deal.bossSeat === leaderSeat && state.dealsCompleted >= 7 ? 0.1 : 0;

  // 谈判轮次越多或连续流局越多，心理底价略微松动以便成交
  const patienceDiscount = Math.min(0.28, deal.botAttempts * 0.08 + state.consecutiveFailedDeals * 0.05);

  const baseRatio = hasMonopolyMandatory
    ? style.greed + leaderTax - patienceDiscount
    : Math.max(0.42, style.greed - 0.22 + leaderTax - patienceDiscount);

  const raw = Math.round(fairShare * slotBoost * baseRatio + cardCost);
  const maxReasonable = Math.max(1, deal.totalPot - Math.max(1, check.partnerSeats.length));
  return clampInt(raw, 1, maxReasonable);
}

function pickCardToDiscard(state, seat) {
  const player = state.players[seat];
  const recruitCount = player.hand.filter((c) => c.type === 'recruit').length;
  const scored = player.hand.map((card) => {
    let keepVal = 0;
    if (card.type === 'boss') keepVal = 92;
    else if (card.type === 'stop') keepVal = 84;
    else if (card.type === 'recruit') {
      keepVal = recruitCount >= 3 ? 95 : recruitCount === 2 ? 72 : 34;
    } else if (card.type === 'travel') {
      keepVal = card.clan ? 46 + countOpenClanDemand(state, card.clan) * 0.45 : 78;
    } else if (card.type === 'clan') {
      const isSideboard = state.sideboardClans.includes(card.clan);
      keepVal = 40 + countOpenClanDemand(state, card.clan) * 0.5 + (isSideboard ? 18 : 0);
    }
    return { card, keepVal };
  });
  scored.sort((a, b) => a.keepVal - b.keepVal);
  return scored;
}

export function computeBotAction(state, seat, rng = Math.random) {
  if (!isValidSeat(state, seat)) return null;
  const player = state.players[seat];
  const style = BOT_STYLES[player.botStyle] || BOT_STYLES.steady;

  // 1. 终局骰子判定
  if (state.phase === 'endgame_roll') {
    if (state.endgameAudit && state.endgameAudit.rollerSeat === seat) {
      return { action: 'roll_endgame' };
    }
    return null;
  }

  // 2. 停止卡反制响应窗口
  if (state.phase === 'pending_stop' && state.pendingAction) {
    const pa = state.pendingAction;
    if (pa.passedSeats.includes(seat)) return null;
    const stopCard = player.hand.find((c) => c.type === 'stop');
    if (stopCard && seat !== pa.actorSeat) {
      let shouldStop = false;
      if (pa.type === 'recruit' && pa.fromOwnerSeat === seat) {
        shouldStop = true;
      } else if (pa.type === 'boss' && state.deal && state.deal.bossSeat === seat && state.deal.totalPot >= 8) {
        shouldStop = true;
      } else if (pa.type === 'boss' && state.deal && (state.deal.payouts[seat] || 0) >= 5) {
        shouldStop = rng() < 0.65;
      } else if (pa.type === 'travel' && state.deal) {
        const myCut = state.deal.payouts[seat] || 0;
        if (state.deal.bossSeat === seat && state.deal.totalPot >= 9) shouldStop = true;
        else if (pa.targetOwnerSeat === seat && myCut >= 4) shouldStop = true;
        else if (myCut >= 5 && state.deal.approvals[seat]) shouldStop = rng() < 0.6;
      }
      if (shouldStop) {
        return { action: 'play_stop', cardId: stopCard.id };
      }
    }
    return { action: 'pass_pending' };
  }

  // 3. 回合起点
  if (state.phase === 'turn_start') {
    if (seat !== state.turnSeat) return null;
    const recruits = player.hand.filter((c) => c.type === 'recruit');
    if (recruits.length >= 3) {
      const targetClan = pickBestRecruitClanForBot(state, seat);
      if (targetClan) {
        return {
          action: 'play_recruit',
          cardIds: recruits.slice(0, 3).map((c) => c.id),
          targetClan,
        };
      }
    }

    if (state.closedSpaces[state.markerIndex] === null) {
      const ev = evaluateSpaceForBot(state, seat, state.markerIndex);
      const wantCards = player.hand.length <= 2 && state.dealsCompleted < 11;
      if (ev.feasible && !wantCards && (ev.ownCount > 0 || ev.score >= 3.2 || state.consecutiveFailedDeals >= 2)) {
        return { action: 'open_deal' };
      }
    }
    return { action: 'roll_move' };
  }

  // 4. 掷骰移动后
  if (state.phase === 'post_roll') {
    if (seat !== state.turnSeat) return null;
    const recruits = player.hand.filter((c) => c.type === 'recruit');
    if (recruits.length >= 3) {
      const targetClan = pickBestRecruitClanForBot(state, seat);
      if (targetClan) {
        return {
          action: 'play_recruit',
          cardIds: recruits.slice(0, 3).map((c) => c.id),
          targetClan,
        };
      }
    }

    const ev = evaluateSpaceForBot(state, seat, state.markerIndex);
    const lowHand = player.hand.length <= 3 && state.deck.length + state.discardPile.length >= 3;
    const fullHand = player.hand.length >= 9;
    if (ev.feasible && (fullHand || !lowHand || ev.ownCount > 0 || state.dealsCompleted >= 9)) {
      return { action: 'open_deal' };
    }
    if (state.deck.length + state.discardPile.length === 0 && ev.feasible) {
      return { action: 'open_deal' };
    }
    return { action: 'draw_three' };
  }

  // 5. 手牌超限弃牌
  if (state.phase === 'discard_excess') {
    if (seat !== state.turnSeat) return null;
    const recruits = player.hand.filter((c) => c.type === 'recruit');
    if (recruits.length >= 3) {
      const targetClan = pickBestRecruitClanForBot(state, seat);
      if (targetClan) {
        return {
          action: 'play_recruit',
          cardIds: recruits.slice(0, 3).map((c) => c.id),
          targetClan,
        };
      }
    }
    const excess = player.hand.length - HAND_LIMIT;
    const ordered = pickCardToDiscard(state, seat);
    return {
      action: 'discard_excess',
      cardIds: ordered.slice(0, excess).map((x) => x.card.id),
    };
  }

  // 6. 谈判阶段
  if (state.phase === 'negotiating' && state.deal) {
    const deal = state.deal;
    const space = BOARD_SPACES[deal.spaceIndex];
    const check = validateDealRoster(state);

    // 6a. 若手握 3 张招募卡且待招揽区还有本局必需财团，优先抢下
    const recruits = player.hand.filter((c) => c.type === 'recruit');
    if (recruits.length >= 3 && deal.actionCount < 18) {
      const targetClan = pickBestRecruitClanForBot(state, seat);
      if (targetClan && (state.sideboardClans.includes(targetClan) || seat !== deal.bossSeat)) {
        if (space.mandatoryClans.includes(targetClan) || state.sideboardClans.length > 0) {
          return {
            action: 'play_recruit',
            cardIds: recruits.slice(0, 3).map((c) => c.id),
            targetClan,
          };
        }
      }
    }

    // 6b. 合伙人表态
    if (seat !== deal.bossSeat && check.partnerSeats.includes(seat)) {
      if (deal.approvals[seat]) return null;
      const ask = computePartnerReservation(state, seat);
      const offer = deal.payouts[seat] || 0;
      if (offer >= ask) {
        return { action: 'approve_deal', approved: true };
      }
      if (deal.counterOffers[seat] !== ask) {
        return { action: 'counter_offer', askAmount: ask };
      }
      return null;
    }

    // 6c. 场外玩家：若缺少某财团且自己有对应家族卡，派出入局分一杯羹
    if (seat !== deal.bossSeat && !check.partnerSeats.includes(seat)) {
      const playedAlready = deal.clanPlayedBySeat[seat] || 0;
      if (playedAlready === 0 && deal.actionCount < 16) {
        const missingNeed = check.missingMandatory;
        const matchCard =
          player.hand.find((c) => c.type === 'clan' && missingNeed.includes(c.clan)) ||
          (check.neededMore > 0
            ? player.hand.find((c) => c.type === 'clan' && space.optionalClans.includes(c.clan))
            : null);
        if (matchCard) {
          return { action: 'play_clan', cardId: matchCard.id };
        }
      }
      return null;
    }

    // 6d. 大老板 AI 主持谈判
    if (seat === deal.bossSeat) {
      if (deal.actionCount >= 24 || deal.botAttempts >= 5) {
        return { action: 'fail_deal' };
      }

      if (!check.complete) {
        // 先尝试用已有的桌面代表重组名单
        const rebuilt = buildDefaultRoster(state, seat);
        const rebuiltCheck = validateDealRoster(state, rebuilt);
        if (rebuiltCheck.complete) {
          const nextPay = buildDefaultPayouts(state, seat, rebuilt, deal.totalPot, 'boss_lead');
          deal.botAttempts += 1;
          return { action: 'update_proposal', selectedRepIds: rebuilt, payouts: nextPay };
        }

        // 若手牌有缺失家族卡，派出来补齐
        const clanCard =
          player.hand.find((c) => c.type === 'clan' && check.missingMandatory.includes(c.clan)) ||
          (check.neededMore > 0
            ? player.hand.find((c) => c.type === 'clan' && getSpaceClans(space).includes(c.clan) && !check.reps.some((r) => r.clan === c.clan))
            : null);
        if (clanCard) {
          return { action: 'play_clan', cardId: clanCard.id };
        }

        // 给场外玩家/AI 一次派出家族卡的机会，否则体面流局
        if (deal.botAttempts >= 1) {
          return { action: 'fail_deal' };
        }
        deal.botAttempts += 1;
        return { action: 'wait' };
      }

      // 名单已齐：检查所有合伙人是否已同意
      const pendingPartners = check.partnerSeats.filter((s) => !deal.approvals[s]);
      if (pendingPartners.length === 0) {
        return { action: 'boss_confirm_close' };
      }

      // 检查是否有人提出加价喊价
      const hasCounter = pendingPartners.some((s) => deal.counterOffers[s] !== undefined);
      if (!hasCounter) {
        // 等待人类或 AI 合伙人表态；若对方一直未改，bot 会在下轮检查
        return null;
      }

      const nextPayouts = Array(state.players.length).fill(0);
      let used = 0;
      for (const s of check.partnerSeats) {
        const current = deal.payouts[s] || 0;
        const want = deal.approvals[s] ? current : Math.max(current, deal.counterOffers[s] || current);
        nextPayouts[s] = want;
        used += want;
      }

      const minBossKeep = deal.totalPot <= 4 ? 1 : Math.max(1, Math.floor(deal.totalPot * 0.2));
      if (deal.totalPot - used >= minBossKeep) {
        nextPayouts[seat] = deal.totalPot - used;
        const changed = nextPayouts.some((v, idx) => v !== deal.payouts[idx]);
        if (changed) {
          deal.botAttempts += 1;
          return { action: 'update_proposal', selectedRepIds: deal.selectedRepIds, payouts: nextPayouts };
        }
      }

      // 尝试压价到均分上限（仍留给大老板至少 100 万）
      if (deal.botAttempts < 3) {
        const alt = buildDefaultPayouts(state, seat, deal.selectedRepIds, deal.totalPot, 'even');
        const changed = alt.some((v, idx) => v !== deal.payouts[idx]);
        if (changed) {
          deal.botAttempts += 1;
          return { action: 'update_proposal', selectedRepIds: deal.selectedRepIds, payouts: alt };
        }
      }

      // 实在谈不拢：宣布流局避免死锁
      return { action: 'fail_deal' };
    }
  }

  // 7. 5 秒落槌倒计时：场外玩家最后搞破坏或放行
  if (state.phase === 'closing_countdown' && state.deal) {
    const deal = state.deal;
    if (deal.countdownPassedSeats.includes(seat)) return null;

    const myCut = deal.payouts[seat] || 0;
    const leaderSeat = getLeaderSeat(state);
    const leaderCut = deal.payouts[leaderSeat] || 0;

    // 拍「我是大老板!」夺权
    if (seat !== deal.bossSeat && myCut <= 1 && deal.totalPot >= 12 && deal.bossTakeovers < 2) {
      const bossCard = player.hand.find((c) => c.type === 'boss');
      if (bossCard && rng() < style.bossBias * 0.7) {
        return { action: 'play_boss', cardId: bossCard.id };
      }
    }

    // 拍「旅行卡」破坏领先者的大生意
    if (seat !== deal.bossSeat && myCut === 0 && deal.sabotageCount < 2 && (leaderCut >= 6 || deal.totalPot >= 15)) {
      const travelCards = player.hand.filter((c) => c.type === 'travel');
      if (travelCards.length > 0 && rng() < style.sabotageBias * 0.65) {
        const selectedSet = new Set(deal.selectedRepIds);
        for (const tc of travelCards) {
          const valid = getValidTravelTargets(state, tc.clan).filter(
            (t) => selectedSet.has(t.repId) && t.ownerSeat !== seat
          );
          if (valid.length > 0) {
            return { action: 'play_travel', cardId: tc.id, targetRepId: valid[0].repId };
          }
        }
      }
    }

    return { action: 'pass_countdown' };
  }

  return null;
}

/**
 * 统一执行器，便于多人房主分发和自动化模拟测试调用。
 */
export function applyPlayerAction(state, seat, cmd, opts = {}) {
  const rng = opts.rng || Math.random;
  const nowMs = opts.nowMs ?? Date.now();
  if (!cmd || !cmd.action) return fail('缺少行动类型');

  switch (cmd.action) {
    case 'roll_move':
      return rollAndMoveMarker(state, seat, cmd.forcedDie ?? null, rng);
    case 'open_deal':
      return openDeal(state, seat);
    case 'draw_three':
      return drawThreeAndEndTurn(state, seat, rng);
    case 'discard_excess':
      return discardExcessCards(state, seat, cmd.cardIds);
    case 'update_proposal':
      return updateDealProposal(state, seat, {
        selectedRepIds: cmd.selectedRepIds ?? null,
        payouts: cmd.payouts ?? null,
      });
    case 'approve_deal':
      return approveDeal(state, seat, cmd.approved !== false);
    case 'counter_offer':
      return proposeCounterOffer(state, seat, cmd.askAmount);
    case 'boss_confirm_close':
      return bossConfirmClose(state, seat, nowMs);
    case 'pass_countdown':
      return passCountdown(state, seat);
    case 'fail_deal':
      return failDeal(state, seat);
    case 'play_clan':
      return playClanCard(state, seat, cmd.cardId);
    case 'play_travel':
      return playTravelCard(state, seat, cmd.cardId, cmd.targetRepId, nowMs);
    case 'play_recruit':
      return playRecruitmentSet(state, seat, cmd.cardIds, cmd.targetClan, nowMs);
    case 'play_boss':
      return playBossCard(state, seat, cmd.cardId, nowMs);
    case 'play_stop':
      return playStopCard(state, seat, cmd.cardId);
    case 'pass_pending':
      return passPendingStop(state, seat);
    case 'roll_endgame':
      return rollEndgameDie(state, seat, cmd.forcedDie ?? null, rng);
    default:
      return fail(`未知行动类型：${cmd.action}`);
  }
}

/**
 * 严格守恒不变量校验：
 * 1. 98 张影响力卡唯一 ID (c_1..c_98) 恰好各出现一次，分布在唯一区域。
 * 2. 6 张财团总裁牌 (C, D, G, L, S, W) 恰好各出现一次。
 * 3. 若有活跃交易，payouts 非负整数且总和严格等于 totalPot。
 */
export function assertGameInvariants(state) {
  const seenCards = new Set();
  const addCard = (card, zone) => {
    if (!card || typeof card.id !== 'string') {
      throw new Error(`发现非法卡牌对象于区域 ${zone}`);
    }
    if (seenCards.has(card.id)) {
      throw new Error(`卡牌重复：${card.id} 同时出现在 ${zone}`);
    }
    seenCards.add(card.id);
  };

  for (const c of state.deck) addCard(c, 'deck');
  for (const c of state.discardPile) addCard(c, 'discardPile');
  for (let s = 0; s < state.players.length; s += 1) {
    for (const c of state.players[s].hand) addCard(c, `player[${s}].hand`);
  }
  if (state.deal) {
    for (const item of state.deal.committedClanCards) {
      addCard(item.card, 'deal.committedClanCards');
    }
    const sum = state.deal.payouts.reduce((acc, v) => acc + v, 0);
    if (sum !== state.deal.totalPot) {
      throw new Error(`分红总和 ${sum} 不等于交易总盘 ${state.deal.totalPot}`);
    }
    for (const v of state.deal.payouts) {
      if (!Number.isInteger(v) || v < 0) {
        throw new Error(`发现非法分红额 ${v}`);
      }
    }
  }
  if (state.pendingAction) {
    for (const c of state.pendingAction.cards) addCard(c, 'pendingAction.cards');
  }

  if (seenCards.size !== TOTAL_INFLUENCE_CARDS) {
    throw new Error(`卡牌总数守恒破坏：期望 ${TOTAL_INFLUENCE_CARDS}，实际 ${seenCards.size}`);
  }
  for (let i = 1; i <= TOTAL_INFLUENCE_CARDS; i += 1) {
    const id = `c_${i}`;
    if (!seenCards.has(id)) {
      throw new Error(`缺少卡牌 ${id}`);
    }
  }

  const seenClans = new Set();
  for (const c of state.sideboardClans) {
    if (seenClans.has(c)) throw new Error(`财团牌重复：${c}`);
    seenClans.add(c);
  }
  for (const p of state.players) {
    for (const c of p.ownedClans) {
      if (seenClans.has(c)) throw new Error(`财团牌重复：${c}`);
      seenClans.add(c);
    }
  }
  if (seenClans.size !== CLAN_ORDER.length) {
    throw new Error(`财团牌守恒破坏：期望 ${CLAN_ORDER.length}，实际 ${seenClans.size}`);
  }
  for (const c of CLAN_ORDER) {
    if (!seenClans.has(c)) throw new Error(`缺少财团牌 ${c}`);
  }

  return true;
}

/**
 * 联机广播脱敏：剥离牌堆与弃牌堆完整列表（仅暴露数量与弃牌堆顶牌），大幅缩减 MQTT 负载。
 */
export function sanitizeStateForBroadcast(state) {
  return {
    roomCode: state.roomCode,
    hostId: state.hostId,
    mode: state.mode,
    matchNumber: state.matchNumber,
    seq: state.seq,
    phase: state.phase,
    deckCount: state.deck.length,
    discardCount: state.discardPile.length,
    topDiscard: state.discardPile.length > 0 ? state.discardPile[state.discardPile.length - 1] : null,
    sideboardClans: [...state.sideboardClans],
    closedSpaces: [...state.closedSpaces],
    dealsCompleted: state.dealsCompleted,
    markerIndex: state.markerIndex,
    turnSeat: state.turnSeat,
    lastDie: state.lastDie,
    consecutiveFailedDeals: state.consecutiveFailedDeals,
    deal: state.deal
      ? {
          spaceIndex: state.deal.spaceIndex,
          dealNumber: state.deal.dealNumber,
          sharePrice: state.deal.sharePrice,
          dividends: state.deal.dividends,
          totalPot: state.deal.totalPot,
          endRollMax: state.deal.endRollMax,
          bossSeat: state.deal.bossSeat,
          travelingClans: [...state.deal.travelingClans],
          committedClanCards: state.deal.committedClanCards.map((x) => ({
            card: x.card,
            ownerSeat: x.ownerSeat,
          })),
          selectedRepIds: [...state.deal.selectedRepIds],
          payouts: [...state.deal.payouts],
          approvals: { ...state.deal.approvals },
          counterOffers: { ...state.deal.counterOffers },
          countdownPassedSeats: [...state.deal.countdownPassedSeats],
          countdownEndsAt: state.deal.countdownEndsAt,
          bossLocked: state.deal.bossLocked,
          revision: state.deal.revision,
        }
      : null,
    pendingAction: state.pendingAction
      ? {
          id: state.pendingAction.id,
          type: state.pendingAction.type,
          actorSeat: state.pendingAction.actorSeat,
          previousBossSeat: state.pendingAction.previousBossSeat ?? null,
          cards: state.pendingAction.cards,
          targetRepId: state.pendingAction.targetRepId ?? null,
          targetSource: state.pendingAction.targetSource ?? null,
          targetClan: state.pendingAction.targetClan ?? null,
          targetOwnerSeat: state.pendingAction.targetOwnerSeat ?? null,
          fromOwnerSeat: state.pendingAction.fromOwnerSeat ?? null,
          fromSideboard: Boolean(state.pendingAction.fromSideboard),
          resumePhase: state.pendingAction.resumePhase,
          passedSeats: [...state.pendingAction.passedSeats],
          expiresAt: state.pendingAction.expiresAt,
        }
      : null,
    endgameAudit: state.endgameAudit ? { ...state.endgameAudit } : null,
    matchSummary: state.matchSummary ? { ...state.matchSummary } : null,
    statusText: state.statusText,
    lastEvent: state.lastEvent ? { ...state.lastEvent } : null,
    recentLogs: (state.recentLogs || []).slice(-18),
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      isBot: p.isBot,
      isHost: p.isHost,
      connected: p.connected,
      botStyle: p.botStyle,
      cash: p.cash,
      ownedClans: [...p.ownedClans],
      hand: p.hand,
      handCount: p.hand.length,
      dealsWon: p.dealsWon,
      dealsBossCount: p.dealsBossCount,
      matchesWon: p.matchesWon,
    })),
  };
}
