import {
  SEAT_COUNT, HAND_INIT_SIZE, MAX_REDEALS, createDeck, shuffle, sortHandDesc,
  classifyCombo, canBeat, formatComboSummary,
} from './cards.js';

export * from './cards.js';
export * from './ai.js';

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
    // Distinguish independent solo matches even when they end on the same move.
    matchKey: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`,
    hostId,
    mode: mode === 'single' ? 'single' : 'classic',
    seq: 1,
    roundNumber: 0,
    dealerIndex: 0,
    phase: 'LOBBY', // LOBBY | BIDDING | PLAYING | ROUND_OVER
    currentPlayerIndex: 0,
    baseBid: 0,
    multiplier: 1,
    doublings: [],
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
  state.doublings = [];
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
    state.doublings.push(combo.type);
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
      doublings: [...state.doublings],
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
export function sanitizeStateForBroadcast(state, viewerId = null) {
  return {
    roomCode: state.roomCode,
    matchKey: state.matchKey,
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
      ...(p.id === viewerId ? { hand: p.hand } : {}),
      handCount: p.hand.length,
      playCount: p.playCount,
    })),
  };
}
