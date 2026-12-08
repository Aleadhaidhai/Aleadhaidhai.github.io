export const COLORS = ['red', 'yellow', 'green', 'blue'];

export const COLOR_LABELS = {
  red: '红色',
  yellow: '黄色',
  green: '绿色',
  blue: '蓝色',
  wild: '万能',
};

export const TARGET_SCORE = 500;
export const HAND_SIZE = 7;
export const MAX_PLAYERS = 6;
export const MIN_PLAYERS = 2;

export function isValidColor(color) {
  return COLORS.includes(color);
}

export function cardPoints(card) {
  if (!card) return 0;
  if (card.type === 'number') return card.value;
  if (card.type === 'skip' || card.type === 'reverse' || card.type === 'draw2') return 20;
  if (card.type === 'wild' || card.type === 'wild4') return 50;
  return 0;
}

export function calculateHandPoints(hand) {
  return (hand || []).reduce((sum, card) => sum + cardPoints(card), 0);
}

export function cardLabel(card) {
  if (!card) return '';
  if (card.type === 'wild') return '变色牌';
  if (card.type === 'wild4') return '王牌 +4';
  const colorName = COLOR_LABELS[card.color] || '';
  if (card.type === 'number') return `${colorName} ${card.value}`;
  if (card.type === 'skip') return `${colorName} 跳过`;
  if (card.type === 'reverse') return `${colorName} 反转`;
  if (card.type === 'draw2') return `${colorName} +2`;
  return colorName;
}

export function createClassicDeck() {
  const deck = [];
  let seq = 1;
  const push = (color, type, value = null) => {
    const id = `c_${seq++}_${color}_${type}${value !== null ? '_' + value : ''}`;
    deck.push({ id, color, type, value, points: cardPoints({ type, value }) });
  };

  for (const color of COLORS) {
    // One 0 card per color (4 total)
    push(color, 'number', 0);
    // Two of each 1..9 per color (72 total -> 76 number cards)
    for (let num = 1; num <= 9; num++) {
      push(color, 'number', num);
      push(color, 'number', num);
    }
    // Two of each action card per color (24 total)
    for (let copy = 0; copy < 2; copy++) {
      push(color, 'skip');
      push(color, 'reverse');
      push(color, 'draw2');
    }
  }

  // Four Wild and four Wild Draw Four cards (8 total -> 108 total)
  for (let i = 0; i < 4; i++) {
    push('wild', 'wild');
    push('wild', 'wild4');
  }

  return deck;
}

export function shuffle(list, rng = Math.random) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function nextPlayerIndex(fromIndex, direction, count, steps = 1) {
  const offset = (direction * steps) % count;
  return (fromIndex + offset + count) % count;
}

export function createMatchState({ roomCode, hostId, mode = 'points500', players = [] }) {
  return {
    roomCode,
    hostId,
    mode: mode === 'single' ? 'single' : 'points500',
    targetScore: TARGET_SCORE,
    seq: 1,
    roundNumber: 0,
    dealerIndex: 0,
    phase: 'LOBBY', // LOBBY | OPENING_WILD_COLOR | PLAYING | DRAWN_DECISION | WILD4_CHALLENGE | ROUND_OVER | MATCH_OVER
    direction: 1, // 1 = clockwise, -1 = counter-clockwise
    currentPlayerIndex: 0,
    currentColor: null,
    drawPile: [],
    discardPile: [],
    drawnCardId: null,
    unoVulnerablePlayerId: null,
    pendingWild4: null,
    lastChallengeResult: null,
    roundSummary: null,
    matchWinnerId: null,
    statusText: '等待玩家加入房间',
    lastEvent: { seq: 0, kind: 'init', text: '房间已创建' },
    recentLogs: [],
    players: players.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar || '🎴',
      isBot: Boolean(p.isBot),
      isHost: p.id === hostId,
      connected: true,
      score: Number.isFinite(p.score) ? p.score : 0,
      hand: [],
      playedHistory: [],
      unoArmed: false,
      unoSafe: false,
    })),
  };
}

function recordEvent(state, kind, text, extra = {}) {
  const nextSeq = (state.lastEvent?.seq || 0) + 1;
  state.lastEvent = { seq: nextSeq, kind, text, ts: Date.now(), ...extra };
  if (!Array.isArray(state.recentLogs)) state.recentLogs = [];
  state.recentLogs.push({
    seq: nextSeq,
    kind,
    text,
    actorId: extra.actorId || null,
    actorTag: extra.actorTag || '',
    targetId: extra.targetId || null,
    targetTag: extra.targetTag || '',
  });
  if (state.recentLogs.length > 8) {
    state.recentLogs.shift();
  }
  state.statusText = text;
  state.seq += 1;
}

export function getTopDiscard(state) {
  if (!state.discardPile || state.discardPile.length === 0) return null;
  return state.discardPile[state.discardPile.length - 1];
}

export function drawFromPile(state, count, rng = Math.random) {
  const drawn = [];
  for (let i = 0; i < count; i++) {
    if (state.drawPile.length === 0) {
      if (state.discardPile.length <= 1) {
        break;
      }
      const top = state.discardPile[state.discardPile.length - 1];
      const recycled = state.discardPile.slice(0, -1);
      state.discardPile = [top];
      state.drawPile = shuffle(recycled, rng);
    }
    const card = state.drawPile.pop();
    if (card) drawn.push(card);
  }
  return drawn;
}

function giveCards(state, player, count, rng = Math.random) {
  const drawn = drawFromPile(state, count, rng);
  if (drawn.length > 0) {
    player.hand.push(...drawn);
    player.unoArmed = false;
    player.unoSafe = false;
  }
  return drawn;
}

export function hasMatchingColor(hand, currentColor, excludeCardId = null) {
  if (!isValidColor(currentColor)) return false;
  return (hand || []).some((c) => c.id !== excludeCardId && c.color === currentColor);
}

export function isCardMatch(card, topCard, currentColor) {
  if (!card) return false;
  if (card.color === 'wild') return true;
  if (isValidColor(currentColor) && card.color === currentColor) return true;
  if (!topCard) return false;
  if (card.type === 'number' && topCard.type === 'number' && card.value === topCard.value) {
    return true;
  }
  if (
    card.type === topCard.type &&
    (card.type === 'skip' || card.type === 'reverse' || card.type === 'draw2')
  ) {
    return true;
  }
  return false;
}

export function canPlayCard(state, playerIndex, card) {
  if (!state || !card) return false;
  if (playerIndex !== state.currentPlayerIndex) return false;
  if (state.phase === 'DRAWN_DECISION') {
    if (card.id !== state.drawnCardId) return false;
    return isCardMatch(card, getTopDiscard(state), state.currentColor);
  }
  if (state.phase !== 'PLAYING') return false;
  return isCardMatch(card, getTopDiscard(state), state.currentColor);
}

export function getPlayableCards(state, playerIndex) {
  const player = state.players[playerIndex];
  if (!player) return [];
  return player.hand.filter((card) => canPlayCard(state, playerIndex, card));
}

export function startRound(state, rng = Math.random, options = {}) {
  if (state.players.length < MIN_PLAYERS) {
    return { ok: false, error: '至少需要 2 名玩家才能开始发牌' };
  }
  if (state.players.length > MAX_PLAYERS) {
    return { ok: false, error: '每个房间最多支持 6 名玩家' };
  }

  if (options.resetScores) {
    state.roundNumber = 0;
    state.matchWinnerId = null;
    for (const p of state.players) {
      p.score = 0;
    }
  }

  const n = state.players.length;
  state.roundNumber += 1;
  state.dealerIndex =
    state.roundNumber === 1
      ? Math.floor(rng() * n) % n
      : (state.dealerIndex + 1) % n;

  state.direction = 1;
  state.drawnCardId = null;
  state.unoVulnerablePlayerId = null;
  state.pendingWild4 = null;
  state.lastChallengeResult = null;
  state.roundSummary = null;
  state.matchWinnerId = null;
  state.recentLogs = [];

  const deck = options.fixedDeck ? [...options.fixedDeck] : shuffle(createClassicDeck(), rng);
  state.drawPile = deck;
  state.discardPile = [];

  for (const p of state.players) {
    p.hand = [];
    p.playedHistory = [];
    p.unoArmed = false;
    p.unoSafe = false;
  }

  // Deal 7 cards each, one by one starting left of dealer
  for (let c = 0; c < HAND_SIZE; c++) {
    for (let step = 1; step <= n; step++) {
      const idx = (state.dealerIndex + step) % n;
      const card = state.drawPile.pop();
      if (card) state.players[idx].hand.push(card);
    }
  }

  // Flip opening discard card; reshuffle if Wild Draw Four
  let top = state.drawPile.pop();
  let guard = 0;
  while (top && top.type === 'wild4' && guard < 20) {
    state.drawPile.unshift(top);
    state.drawPile = shuffle(state.drawPile, rng);
    top = state.drawPile.pop();
    guard += 1;
  }
  state.discardPile.push(top);

  const firstIdx = nextPlayerIndex(state.dealerIndex, 1, n, 1);
  const firstPlayer = state.players[firstIdx];
  const dealerPlayer = state.players[state.dealerIndex];

  if (top.type === 'wild') {
    state.currentColor = null;
    state.phase = 'OPENING_WILD_COLOR';
    state.currentPlayerIndex = firstIdx;
    recordEvent(
      state,
      'round_start',
      `第 ${state.roundNumber} 局开局翻出变色牌，请 ${firstPlayer.name} 选择起始颜色`
    );
  } else if (top.type === 'skip') {
    state.currentColor = top.color;
    state.phase = 'PLAYING';
    state.currentPlayerIndex = nextPlayerIndex(firstIdx, 1, n, 1);
    const starter = state.players[state.currentPlayerIndex];
    recordEvent(
      state,
      'skip',
      `第 ${state.roundNumber} 局翻出${cardLabel(top)}，${firstPlayer.name} 跳过，轮到 ${starter.name}`,
      { isOpening: true, targetId: firstPlayer.id, targetTag: '开局跳过' }
    );
  } else if (top.type === 'reverse') {
    state.currentColor = top.color;
    state.phase = 'PLAYING';
    if (n === 2) {
      state.direction = -1;
      state.currentPlayerIndex = state.dealerIndex;
      recordEvent(
        state,
        'reverse',
        `第 ${state.roundNumber} 局翻出${cardLabel(top)}，两人局等同跳过，由 ${dealerPlayer.name} 先出`,
        { isOpening: true, targetId: firstPlayer.id, targetTag: '开局跳过' }
      );
    } else {
      state.direction = -1;
      state.currentPlayerIndex = state.dealerIndex;
      recordEvent(
        state,
        'reverse',
        `第 ${state.roundNumber} 局翻出${cardLabel(top)}，改为逆时针，由 ${dealerPlayer.name} 先出`,
        { isOpening: true }
      );
    }
  } else if (top.type === 'draw2') {
    state.currentColor = top.color;
    state.phase = 'PLAYING';
    giveCards(state, firstPlayer, 2, rng);
    state.currentPlayerIndex = nextPlayerIndex(firstIdx, 1, n, 1);
    const starter = state.players[state.currentPlayerIndex];
    recordEvent(
      state,
      'draw2',
      `第 ${state.roundNumber} 局翻出${cardLabel(top)}，${firstPlayer.name} 罚摸 2 张并跳过，轮到 ${starter.name}`,
      { isOpening: true, targetId: firstPlayer.id, targetTag: '开局 +2' }
    );
  } else {
    state.currentColor = top.color;
    state.phase = 'PLAYING';
    state.currentPlayerIndex = firstIdx;
    recordEvent(
      state,
      'round_start',
      `第 ${state.roundNumber} 局开始，起始牌 ${cardLabel(top)}，轮到 ${firstPlayer.name}`,
      { isOpening: true }
    );
  }

  return { ok: true, state, event: state.lastEvent };
}

export function chooseOpeningColor(state, playerId, color) {
  if (state.phase !== 'OPENING_WILD_COLOR') {
    return { ok: false, error: '当前不需要选择开局颜色' };
  }
  const active = state.players[state.currentPlayerIndex];
  if (!active || active.id !== playerId) {
    return { ok: false, error: '当前不是你的操作回合' };
  }
  if (!isValidColor(color)) {
    return { ok: false, error: '请选择红、黄、绿、蓝之一' };
  }
  state.currentColor = color;
  state.phase = 'PLAYING';
  recordEvent(state, 'wild', `${active.name} 指定起始颜色为${COLOR_LABELS[color]}，继续出牌`, {
    actorId: active.id,
    actorTag: `选${COLOR_LABELS[color]}`,
  });
  return { ok: true, state, event: state.lastEvent };
}

function finalizeRoundWin(state, winner, playedCard = null) {
  const breakdown = state.players.map((p) => {
    const pts = p.id === winner.id ? 0 : calculateHandPoints(p.hand);
    return {
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      remainingCount: p.hand.length,
      pointsContributed: pts,
      cards: [...p.hand],
    };
  });

  const roundPoints = breakdown.reduce((sum, item) => sum + item.pointsContributed, 0);
  winner.score += roundPoints;

  state.unoVulnerablePlayerId = null;
  state.pendingWild4 = null;
  state.drawnCardId = null;

  const isMatchWin = state.mode === 'single' || winner.score >= state.targetScore;
  state.phase = isMatchWin ? 'MATCH_OVER' : 'ROUND_OVER';
  state.matchWinnerId = isMatchWin ? winner.id : null;

  state.roundSummary = {
    roundNumber: state.roundNumber,
    winnerId: winner.id,
    winnerName: winner.name,
    roundPoints,
    winnerTotalScore: winner.score,
    isMatchWin,
    breakdown,
  };

  const msg = isMatchWin
    ? `${winner.name} 赢得整场比赛，累计 ${winner.score} 分`
    : `${winner.name} 赢下第 ${state.roundNumber} 局，获得 ${roundPoints} 分`;
  recordEvent(state, 'win', msg, {
    actorId: winner.id,
    winnerId: winner.id,
    playedCard,
    roundPoints,
    isMatchWin,
  });
  return { ok: true, state, event: state.lastEvent };
}

export function playCard(
  state,
  playerId,
  cardId,
  chosenColor = null,
  preCalledUno = false,
  rng = Math.random
) {
  if (state.phase !== 'PLAYING' && state.phase !== 'DRAWN_DECISION') {
    return { ok: false, error: '当前阶段不能出牌' };
  }
  const pIdx = state.players.findIndex((p) => p.id === playerId);
  if (pIdx === -1) return { ok: false, error: '玩家不在房间中' };
  if (pIdx !== state.currentPlayerIndex) {
    return { ok: false, error: '还没轮到你出牌' };
  }

  const player = state.players[pIdx];
  const cardIdx = player.hand.findIndex((c) => c.id === cardId);
  if (cardIdx === -1) return { ok: false, error: '手牌中没有这张牌' };
  const card = player.hand[cardIdx];

  if (!canPlayCard(state, pIdx, card)) {
    return { ok: false, error: '这张牌不符合出牌规则' };
  }

  const isLastCard = player.hand.length === 1;
  let resolvedColor = card.color;
  if (card.color === 'wild') {
    if (isValidColor(chosenColor)) {
      resolvedColor = chosenColor;
    } else if (isLastCard) {
      resolvedColor = isValidColor(state.currentColor) ? state.currentColor : 'red';
    } else {
      return { ok: false, error: '打出万能牌必须指定接下来的颜色' };
    }
  }

  // Next player took an action: previous UNO catch window closes.
  state.unoVulnerablePlayerId = null;
  state.lastChallengeResult = null;
  state.drawnCardId = null;

  const previousColor = state.currentColor;
  const hadMatchingColor =
    card.type === 'wild4' ? hasMatchingColor(player.hand, previousColor, card.id) : false;

  // Remove card and push onto discard pile
  player.hand.splice(cardIdx, 1);
  state.discardPile.push(card);

  const playedEntry = {
    id: card.id,
    color: card.color,
    type: card.type,
    value: card.value,
    chosenColor: card.color === 'wild' ? resolvedColor : null,
  };
  if (!Array.isArray(player.playedHistory)) player.playedHistory = [];
  player.playedHistory.push(playedEntry);
  if (player.playedHistory.length > 5) {
    player.playedHistory.splice(0, player.playedHistory.length - 5);
  }

  const snapshotHand = card.type === 'wild4' ? [...player.hand] : [];

  // Immediate round win when last card is played
  if (player.hand.length === 0) {
    state.currentColor = resolvedColor;
    return finalizeRoundWin(state, player, playedEntry);
  }

  // UNO 1-card check
  let unoSuffix = '';
  if (player.hand.length === 1) {
    if (preCalledUno || player.unoArmed) {
      player.unoSafe = true;
      player.unoArmed = false;
      unoSuffix = '，并喊出 UNO';
    } else {
      player.unoSafe = false;
      player.unoArmed = false;
      state.unoVulnerablePlayerId = player.id;
    }
  } else {
    player.unoSafe = false;
    player.unoArmed = false;
  }

  const unoMeta =
    player.hand.length === 1
      ? {
          unoAlertPlayerId: player.id,
          unoAlertPlayerName: player.name,
          unoAlertCalled: Boolean(player.unoSafe),
          unoAlertVulnerable: state.unoVulnerablePlayerId === player.id,
        }
      : {};

  const n = state.players.length;
  state.currentColor = resolvedColor;

  if (card.type === 'number') {
    state.currentPlayerIndex = nextPlayerIndex(pIdx, state.direction, n, 1);
    state.phase = 'PLAYING';
    recordEvent(state, 'play', `${player.name} 打出${cardLabel(card)}${unoSuffix}`, {
      actorId: player.id,
      actorTag: `出 ${cardLabel(card)}`,
      playedCard: playedEntry,
      ...unoMeta,
    });
  } else if (card.type === 'skip') {
    const skipped = state.players[nextPlayerIndex(pIdx, state.direction, n, 1)];
    state.currentPlayerIndex = nextPlayerIndex(pIdx, state.direction, n, 2);
    state.phase = 'PLAYING';
    recordEvent(
      state,
      'skip',
      `${player.name} 打出${cardLabel(card)}${unoSuffix}，${skipped.name} 跳过回合`,
      {
        actorId: player.id,
        actorTag: `出 ${cardLabel(card)}`,
        targetId: skipped.id,
        targetTag: '被跳过',
        playedCard: playedEntry,
        ...unoMeta,
      }
    );
  } else if (card.type === 'reverse') {
    if (n === 2) {
      const skipped = state.players[nextPlayerIndex(pIdx, state.direction, n, 1)];
      state.direction *= -1;
      state.currentPlayerIndex = pIdx;
      state.phase = 'PLAYING';
      recordEvent(
        state,
        'reverse',
        `${player.name} 打出${cardLabel(card)}${unoSuffix}，${skipped.name} 跳过回合`,
        {
          actorId: player.id,
          actorTag: '反转跳过',
          targetId: skipped.id,
          targetTag: '被跳过',
          playedCard: playedEntry,
          ...unoMeta,
        }
      );
    } else {
      state.direction *= -1;
      state.currentPlayerIndex = nextPlayerIndex(pIdx, state.direction, n, 1);
      state.phase = 'PLAYING';
      const dirText = state.direction === 1 ? '顺时针' : '逆时针';
      recordEvent(
        state,
        'reverse',
        `${player.name} 打出${cardLabel(card)}${unoSuffix}，改为${dirText}`,
        {
          actorId: player.id,
          actorTag: state.direction === 1 ? '反转 ↻' : '反转 ↺',
          playedCard: playedEntry,
          ...unoMeta,
        }
      );
    }
  } else if (card.type === 'draw2') {
    const victimIdx = nextPlayerIndex(pIdx, state.direction, n, 1);
    const victim = state.players[victimIdx];
    const drawn = giveCards(state, victim, 2, rng);
    state.currentPlayerIndex = nextPlayerIndex(pIdx, state.direction, n, 2);
    state.phase = 'PLAYING';
    recordEvent(
      state,
      'draw2',
      `${player.name} 打出${cardLabel(card)}${unoSuffix}，${victim.name} 罚摸 ${drawn.length} 张并跳过`,
      {
        actorId: player.id,
        actorTag: `出 ${cardLabel(card)}`,
        targetId: victim.id,
        targetTag: `罚摸 +${drawn.length}`,
        playedCard: playedEntry,
        drawnCount: drawn.length,
        ...unoMeta,
      }
    );
  } else if (card.type === 'wild') {
    state.currentPlayerIndex = nextPlayerIndex(pIdx, state.direction, n, 1);
    state.phase = 'PLAYING';
    recordEvent(
      state,
      'wild',
      `${player.name} 打出变色牌，改为${COLOR_LABELS[resolvedColor]}${unoSuffix}`,
      {
        actorId: player.id,
        actorTag: `变${COLOR_LABELS[resolvedColor]}`,
        playedCard: playedEntry,
        ...unoMeta,
      }
    );
  } else if (card.type === 'wild4') {
    const victimIdx = nextPlayerIndex(pIdx, state.direction, n, 1);
    const victim = state.players[victimIdx];
    state.phase = 'WILD4_CHALLENGE';
    state.currentPlayerIndex = victimIdx;
    state.pendingWild4 = {
      sourceIndex: pIdx,
      sourceId: player.id,
      sourceName: player.name,
      victimIndex: victimIdx,
      victimId: victim.id,
      victimName: victim.name,
      previousColor,
      chosenColor: resolvedColor,
      hadMatchingColor,
      snapshotHand,
    };
    recordEvent(
      state,
      'wild4',
      `${player.name} 打出王牌 +4 指定${COLOR_LABELS[resolvedColor]}${unoSuffix}，等待 ${victim.name} 选择是否质疑`,
      {
        actorId: player.id,
        actorTag: `+4 变${COLOR_LABELS[resolvedColor]}`,
        targetId: victim.id,
        targetTag: '被 +4',
        playedCard: playedEntry,
        ...unoMeta,
      }
    );
  }

  return { ok: true, state, event: state.lastEvent };
}

export function resolveWild4Challenge(state, playerId, challenge, rng = Math.random) {
  if (state.phase !== 'WILD4_CHALLENGE' || !state.pendingWild4) {
    return { ok: false, error: '当前没有可响应的 +4 质疑' };
  }
  const pending = state.pendingWild4;
  if (pending.victimId !== playerId) {
    return { ok: false, error: '只有被 +4 指定的下家可以响应' };
  }

  const n = state.players.length;
  const source = state.players[pending.sourceIndex];
  const victim = state.players[pending.victimIndex];

  // Victim acting closes any open UNO catch window
  state.unoVulnerablePlayerId = null;
  state.pendingWild4 = null;
  state.phase = 'PLAYING';

  if (!challenge) {
    const drawn = giveCards(state, victim, 4, rng);
    state.currentPlayerIndex = nextPlayerIndex(pending.victimIndex, state.direction, n, 1);
    state.lastChallengeResult = {
      id: Date.now() * 1000 + ((state.seq + 1) % 1000),
      challenged: false,
      success: false,
      sourceId: source.id,
      sourceName: source.name,
      victimId: victim.id,
      victimName: victim.name,
      previousColor: pending.previousColor,
      penaltyCount: drawn.length,
      snapshotHand: [],
    };
    recordEvent(
      state,
      'draw4',
      `${victim.name} 接受罚摸 ${drawn.length} 张并跳过回合`,
      {
        actorId: victim.id,
        actorTag: `摸 ${drawn.length} 张`,
        targetId: victim.id,
        targetTag: `罚摸 +${drawn.length}`,
        drawnCount: drawn.length,
      }
    );
    return { ok: true, state, event: state.lastEvent };
  }

  if (pending.hadMatchingColor) {
    // Challenge SUCCEEDS: bluffer held a matching color card -> bluffer draws 4, victim keeps turn!
    const drawn = giveCards(state, source, 4, rng);
    state.currentPlayerIndex = pending.victimIndex;
    state.lastChallengeResult = {
      id: Date.now() * 1000 + ((state.seq + 1) % 1000),
      challenged: true,
      success: true,
      sourceId: source.id,
      sourceName: source.name,
      victimId: victim.id,
      victimName: victim.name,
      previousColor: pending.previousColor,
      penaltyCount: drawn.length,
      snapshotHand: pending.snapshotHand,
    };
    recordEvent(
      state,
      'challenge_win',
      `${victim.name} 质疑成功，${source.name} 手中有${COLOR_LABELS[pending.previousColor]}牌，改罚摸 ${drawn.length} 张`,
      {
        actorId: victim.id,
        actorTag: '质疑成功',
        targetId: source.id,
        targetTag: `偷跑 +${drawn.length}`,
        drawnCount: drawn.length,
      }
    );
  } else {
    // Challenge FAILS: +4 was legal -> victim draws 6 and skips turn!
    const drawn = giveCards(state, victim, 6, rng);
    state.currentPlayerIndex = nextPlayerIndex(pending.victimIndex, state.direction, n, 1);
    state.lastChallengeResult = {
      id: Date.now() * 1000 + ((state.seq + 1) % 1000),
      challenged: true,
      success: false,
      sourceId: source.id,
      sourceName: source.name,
      victimId: victim.id,
      victimName: victim.name,
      previousColor: pending.previousColor,
      penaltyCount: drawn.length,
      snapshotHand: pending.snapshotHand,
    };
    recordEvent(
      state,
      'challenge_fail',
      `${victim.name} 质疑失败，${source.name} 合法出牌，${victim.name} 罚摸 ${drawn.length} 张并跳过`,
      {
        actorId: victim.id,
        actorTag: '质疑失败',
        targetId: victim.id,
        targetTag: `罚摸 +${drawn.length}`,
        drawnCount: drawn.length,
      }
    );
  }

  return { ok: true, state, event: state.lastEvent };
}

export function drawCardAction(state, playerId, rng = Math.random) {
  if (state.phase !== 'PLAYING') {
    return { ok: false, error: '当前阶段不能摸牌' };
  }
  const pIdx = state.players.findIndex((p) => p.id === playerId);
  if (pIdx === -1 || pIdx !== state.currentPlayerIndex) {
    return { ok: false, error: '还没轮到你摸牌' };
  }

  // Next player took an action: previous UNO catch window closes
  state.unoVulnerablePlayerId = null;
  state.lastChallengeResult = null;

  const player = state.players[pIdx];
  player.unoArmed = false;
  player.unoSafe = false;

  const drawn = drawFromPile(state, 1, rng);
  if (drawn.length === 0) {
    state.currentPlayerIndex = nextPlayerIndex(pIdx, state.direction, state.players.length, 1);
    recordEvent(state, 'draw', `牌堆已空，${player.name} 跳过回合`);
    return { ok: true, state, event: state.lastEvent, drawnCard: null, playable: false };
  }

  const card = drawn[0];
  player.hand.push(card);

  const playable = isCardMatch(card, getTopDiscard(state), state.currentColor);
  if (playable) {
    state.phase = 'DRAWN_DECISION';
    state.drawnCardId = card.id;
    recordEvent(state, 'draw', `${player.name} 摸了 1 张牌，可立即打出或结束回合`, {
      actorId: player.id,
      actorTag: '摸 1 张',
      drawerId: player.id,
      drawnCount: 1,
      playable: true,
    });
  } else {
    state.phase = 'PLAYING';
    state.drawnCardId = null;
    state.currentPlayerIndex = nextPlayerIndex(pIdx, state.direction, state.players.length, 1);
    recordEvent(state, 'draw', `${player.name} 摸了 1 张牌，无法打出并结束回合`, {
      actorId: player.id,
      actorTag: '摸牌 过',
      drawerId: player.id,
      drawnCount: 1,
      playable: false,
    });
  }

  return { ok: true, state, event: state.lastEvent, drawnCard: card, playable };
}

export function passAfterDraw(state, playerId) {
  if (state.phase !== 'DRAWN_DECISION') {
    return { ok: false, error: '当前不能跳过回合' };
  }
  const pIdx = state.players.findIndex((p) => p.id === playerId);
  if (pIdx === -1 || pIdx !== state.currentPlayerIndex) {
    return { ok: false, error: '还没轮到你操作' };
  }
  const player = state.players[pIdx];
  state.drawnCardId = null;
  state.lastChallengeResult = null;
  state.phase = 'PLAYING';
  state.currentPlayerIndex = nextPlayerIndex(pIdx, state.direction, state.players.length, 1);
  recordEvent(state, 'pass', `${player.name} 保留摸到的牌并结束回合`, {
    actorId: player.id,
    actorTag: '保留 过',
  });
  return { ok: true, state, event: state.lastEvent };
}

export function callUno(state, playerId) {
  const pIdx = state.players.findIndex((p) => p.id === playerId);
  if (pIdx === -1) return { ok: false, error: '玩家不在房间中' };
  const player = state.players[pIdx];

  // Post-play call while vulnerable with 1 card
  if (player.hand.length === 1 && state.unoVulnerablePlayerId === player.id) {
    state.unoVulnerablePlayerId = null;
    player.unoSafe = true;
    player.unoArmed = false;
    recordEvent(state, 'uno', `${player.name} 喊出了 UNO`, {
      actorId: player.id,
      actorTag: '喊 UNO',
      playerId: player.id,
    });
    return { ok: true, state, event: state.lastEvent };
  }

  // Pre-call on your turn with 2 cards before playing penultimate card
  if (
    player.hand.length === 2 &&
    pIdx === state.currentPlayerIndex &&
    (state.phase === 'PLAYING' || state.phase === 'DRAWN_DECISION')
  ) {
    if (player.unoArmed) {
      return { ok: true, state, event: state.lastEvent };
    }
    player.unoArmed = true;
    recordEvent(state, 'uno', `${player.name} 预喊了 UNO`, {
      actorId: player.id,
      actorTag: '预喊 UNO',
      playerId: player.id,
    });
    return { ok: true, state, event: state.lastEvent };
  }

  return { ok: false, error: '仅在剩 2 张准备出牌或剩 1 张未喊时可喊 UNO' };
}

export function catchUno(state, catcherId, rng = Math.random) {
  if (!state.unoVulnerablePlayerId) {
    return { ok: false, error: '当前没有可抓的未喊 UNO 玩家' };
  }
  if (catcherId === state.unoVulnerablePlayerId) {
    return { ok: false, error: '不能抓自己，请点击喊 UNO' };
  }
  const catcher = state.players.find((p) => p.id === catcherId);
  const target = state.players.find((p) => p.id === state.unoVulnerablePlayerId);
  if (!catcher || !target) {
    return { ok: false, error: '玩家不存在' };
  }

  const drawn = giveCards(state, target, 2, rng);
  state.unoVulnerablePlayerId = null;
  target.unoSafe = false;
  target.unoArmed = false;

  recordEvent(
    state,
    'catch',
    `${catcher.name} 抓到 ${target.name} 忘记喊 UNO，罚摸 ${drawn.length} 张`,
    {
      actorId: catcher.id,
      actorTag: `抓漏 +${drawn.length}`,
      catcherId: catcher.id,
      targetId: target.id,
      targetTag: `漏喊 +${drawn.length}`,
      drawnCount: drawn.length,
    }
  );
  return { ok: true, state, event: state.lastEvent };
}

export function pickDominantColor(hand, rng = Math.random) {
  const counts = { red: 0, yellow: 0, green: 0, blue: 0 };
  for (const card of hand || []) {
    if (counts[card.color] !== undefined) counts[card.color] += 1;
  }
  let best = COLORS[0];
  let max = -1;
  const ties = [];
  for (const c of COLORS) {
    if (counts[c] > max) {
      max = counts[c];
      best = c;
      ties.length = 0;
      ties.push(c);
    } else if (counts[c] === max) {
      ties.push(c);
    }
  }
  if (ties.length > 1) {
    return ties[Math.floor(rng() * ties.length)];
  }
  return best;
}

export function computeBotMove(state, botId, rng = Math.random) {
  const pIdx = state.players.findIndex((p) => p.id === botId);
  if (pIdx === -1 || pIdx !== state.currentPlayerIndex) return null;
  const bot = state.players[pIdx];

  if (state.phase === 'OPENING_WILD_COLOR') {
    return { kind: 'CHOOSE_OPENING_COLOR', color: pickDominantColor(bot.hand, rng) };
  }

  if (state.phase === 'WILD4_CHALLENGE' && state.pendingWild4?.victimId === botId) {
    const source = state.players[state.pendingWild4.sourceIndex];
    const sourceCards = source ? source.hand.length : 0;
    // More likely to suspect a bluff when opponent still holds many cards
    const challengeProb = sourceCards >= 5 ? 0.45 : sourceCards >= 3 ? 0.3 : 0.18;
    return { kind: 'WILD4_DECISION', challenge: rng() < challengeProb };
  }

  if (state.phase === 'DRAWN_DECISION') {
    const drawn = bot.hand.find((c) => c.id === state.drawnCardId);
    if (drawn && canPlayCard(state, pIdx, drawn)) {
      const remaining = bot.hand.filter((c) => c.id !== drawn.id);
      const color = drawn.color === 'wild' ? pickDominantColor(remaining, rng) : null;
      const preCall = bot.hand.length === 2 && rng() < 0.82;
      return { kind: 'PLAY_CARD', cardId: drawn.id, chosenColor: color, preCalledUno: preCall };
    }
    return { kind: 'PASS_DRAWN' };
  }

  if (state.phase === 'PLAYING') {
    const playable = getPlayableCards(state, pIdx);
    if (playable.length === 0) {
      return { kind: 'DRAW_CARD' };
    }

    const nextIdx = nextPlayerIndex(pIdx, state.direction, state.players.length, 1);
    const nextLow = state.players[nextIdx] && state.players[nextIdx].hand.length <= 2;
    const hasColor = hasMatchingColor(bot.hand, state.currentColor);

    const nonWilds = playable.filter((c) => c.color !== 'wild');
    const wilds = playable.filter((c) => c.type === 'wild');
    const wild4s = playable.filter((c) => c.type === 'wild4');

    let chosen = null;

    if (nonWilds.length > 0) {
      const sorted = [...nonWilds].sort((a, b) => {
        const score = (c) => {
          if (nextLow && (c.type === 'draw2' || c.type === 'skip' || c.type === 'reverse')) {
            return 100 + c.points;
          }
          if (c.type === 'draw2' || c.type === 'skip' || c.type === 'reverse') return 40 + c.points;
          return c.points;
        };
        return score(b) - score(a);
      });
      chosen = sorted[0];
      // Occasional strategic bluff if next player is about to win
      if (nextLow && wild4s.length > 0 && rng() < 0.16) {
        chosen = wild4s[0];
      }
    } else if (wild4s.length > 0 && (!hasColor || rng() < 0.15)) {
      chosen = wild4s[0];
    } else if (wilds.length > 0) {
      chosen = wilds[0];
    } else {
      chosen = playable[0];
    }

    const remaining = bot.hand.filter((c) => c.id !== chosen.id);
    const chosenColor = chosen.color === 'wild' ? pickDominantColor(remaining, rng) : null;
    const preCalledUno = bot.hand.length === 2 && rng() < 0.82;
    return { kind: 'PLAY_CARD', cardId: chosen.id, chosenColor, preCalledUno };
  }

  return null;
}

export function sanitizeStateForBroadcast(state) {
  const discardTop = state.discardPile.slice(-4);
  return {
    roomCode: state.roomCode,
    hostId: state.hostId,
    mode: state.mode,
    targetScore: state.targetScore,
    seq: state.seq,
    roundNumber: state.roundNumber,
    dealerIndex: state.dealerIndex,
    phase: state.phase,
    direction: state.direction,
    currentPlayerIndex: state.currentPlayerIndex,
    currentColor: state.currentColor,
    drawPileCount: state.drawPile.length,
    discardTop,
    discardCount: state.discardPile.length,
    drawnCardId: state.drawnCardId,
    unoVulnerablePlayerId: state.unoVulnerablePlayerId,
    pendingWild4: state.pendingWild4
      ? {
          sourceIndex: state.pendingWild4.sourceIndex,
          sourceId: state.pendingWild4.sourceId,
          sourceName: state.pendingWild4.sourceName,
          victimIndex: state.pendingWild4.victimIndex,
          victimId: state.pendingWild4.victimId,
          victimName: state.pendingWild4.victimName,
          previousColor: state.pendingWild4.previousColor,
          chosenColor: state.pendingWild4.chosenColor,
        }
      : null,
    lastChallengeResult: state.lastChallengeResult,
    roundSummary: state.roundSummary,
    matchWinnerId: state.matchWinnerId,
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
      hand: p.hand,
      handCount: p.hand.length,
      playedHistory: Array.isArray(p.playedHistory) ? p.playedHistory.slice(-5) : [],
      unoArmed: p.unoArmed,
      unoSafe: p.unoSafe,
    })),
  };
}
