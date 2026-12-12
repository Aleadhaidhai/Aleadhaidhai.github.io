import { COLORS, nextPlayerIndex, hasMatchingColor, canPlayCard, getPlayableCards } from './cards.js';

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
          // Keep control of the most plentiful color. Save a stop card for a close finish.
          const support = bot.hand.filter(card => card.color === c.color).length - 1;
          const action = c.type !== 'number';
          const closing = bot.hand.length <= 3;
          return support * 4 + (action ? (closing ? 28 : 2) : c.points);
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
