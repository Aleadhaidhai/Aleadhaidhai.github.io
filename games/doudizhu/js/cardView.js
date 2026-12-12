import { escapeHtml } from '../../shared/feedback.js';

// Each pip has its own outline so symbols have the same weight across platforms.
const SUITS = {
  spade: {
    label: '黑桃',
    path: 'M20 1C16 9 1 14 1 25C1 36 13 38 18 30Q18 37 12 42H28Q22 37 22 30C27 38 39 36 39 25C39 14 24 9 20 1Z',
  },
  heart: {
    label: '红桃',
    path: 'M20 42C15 35 1 25 1 14C1 1 15 0 20 10C25 0 39 1 39 14C39 25 25 35 20 42Z',
  },
  club: {
    label: '梅花',
    path: 'M17 29C12 39 0 34 0 25C0 17 8 14 13 18C6 11 11 1 20 1C29 1 34 11 27 18C32 14 40 17 40 25C40 34 28 39 23 29Q23 37 28 42H12Q17 37 17 29Z',
  },
  diamond: {
    label: '方块',
    path: 'M20 0Q28 13 38 22Q28 31 20 44Q12 31 2 22Q12 13 20 0Z',
  },
};

function faceMarkup(card) {
  if (card.suit === 'joker') {
    const big = card.value === 17;
    return `<span class="joker-title">${big ? '大王' : '小王'}</span>
      <img class="joker-cat" alt="" draggable="false" src="./assets/joker-${big ? 'red' : 'black'}.svg">`;
  }

  const suit = SUITS[card.suit];
  const pip = `<svg class="poker-pip" viewBox="0 0 40 44" fill="currentColor"><path d="${suit.path}"/></svg>`;
  const index = `<span class="poker-index"><span class="poker-rank">${escapeHtml(card.rankLabel)}</span>${pip}</span>`;
  return `${index}<span class="poker-center">${pip}</span>${index}`;
}

// The visible window follows the card spacing. Covered corners and art stay
// out of the exposed strip, while the whole button remains a pointer target.
export function createPokerCard(card, variant) {
  const hand = variant === 'hand-card';
  const el = document.createElement(hand ? 'button' : 'span');
  el.className = 'poker-card ' + variant;
  if (!hand) el.setAttribute('role', 'img');
  if (!card) {
    el.classList.add('is-back');
    el.setAttribute('aria-label', '未翻开的底牌');
    return el;
  }

  const joker = card.suit === 'joker';
  if (joker) el.classList.add('is-joker');
  if (card.value === 10) el.classList.add('is-ten');
  el.classList.add(card.color === 'red' ? 'suit-red' : 'suit-black');
  if (hand) {
    el.type = 'button';
    el.dataset.cardId = card.id;
  }
  const label = joker ? card.rankLabel : SUITS[card.suit].label + card.rankLabel;
  el.setAttribute('aria-label', label);
  el.innerHTML = `<span class="card-window" aria-hidden="true">${faceMarkup(card)}</span>`;
  return el;
}
