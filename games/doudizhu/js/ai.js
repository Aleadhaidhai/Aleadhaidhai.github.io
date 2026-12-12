import { SEAT_COUNT, buildValueCounts, classifyCombo, getPlayableHints } from './cards.js';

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

      // Pass the lead to a partner with one card without looking at their face values.
      if (!nextIsEnemy && nextPlayer?.hand.length === 1) {
        const low = pool.find(cards => cards.length === 1 && cards[0].value <= 10);
        if (low) return { kind: 'PLAY', cardIds: [low[0].id] };
      }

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
      const blockSingle = targetCombo.type === 'single' && lastPlayer.hand.length === 1;
      const choice = blockSingle ? nonBombs.reduce((a, b) => a[0].value > b[0].value ? a : b) : nonBombs[0];
      return { kind: 'PLAY', cardIds: choice.map((c) => c.id) };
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
