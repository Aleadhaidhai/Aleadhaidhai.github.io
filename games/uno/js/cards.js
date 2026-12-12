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
