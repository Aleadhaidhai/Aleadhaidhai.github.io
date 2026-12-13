import { rankText, isWild } from './cards.js';
import { escapeHtml } from '../../shared/feedback.js';

const suits = { H: '♥', D: '♦', S: '♠', C: '♣', J: '' };
const suitNames = { H: '红桃', D: '方块', S: '黑桃', C: '梅花', J: '' };

export function cardName(card) {
  return suitNames[card.suit] + rankText(card.rank);
}

// 保留实体牌的编号和原点数，把红桃配牌放在所补的位置，并注明它代表的点数。
export function orderedPlay({ cards, pattern }, level) {
  const { type, rank } = pattern;
  if (type === 'kings') return cards;
  const copies = { straight: 1, flush: 1, pairs: 2, plate: 3 }[type];
  const real = cards.filter(c => !isWild(c, level));
  const wild = cards.filter(c => isWild(c, level));
  let targets = cards.map(() => rank);
  if (copies) {
    targets = cards.map((_, i) => {
      const value = rank - Math.floor((cards.length - 1 - i) / copies);
      return value === 1 ? 14 : value;
    });
  } else if (type === 'full') {
    const pair = real.find(c => c.rank !== rank)?.rank ?? (level !== rank ? level : rank === 2 ? 3 : 2);
    targets = [rank, rank, rank, pair, pair];
  }
  return targets.map(target => {
    const i = real.findIndex(c => c.rank === target);
    return i >= 0 ? real.splice(i, 1)[0] : { ...wild.shift(), as: target };
  });
}

// 可选手牌和桌面展示使用同样的牌面，重叠时保留左侧点数与花色。
export function cardRow(cards, level, playable = false) {
  const html = cards.map(card => {
    const wild = isWild(card, level);
    const joker = card.suit === 'J';
    const rank = escapeHtml(rankText(card.rank));
    const suit = suits[card.suit];
    const red = card.suit === 'H' || card.suit === 'D' || card.rank === 17;
    const tone = wild ? 'wild' : card.rank === level ? 'level' : '';
    const badge = wild ? card.as ? '作' + escapeHtml(rankText(card.as)) : '配' : '级';
    const name = escapeHtml(cardName(card)) + (wild ? ' 逢人配' + (card.as ? badge : '') : tone ? ' 级牌' : '');
    const face = `<span class="face ${red ? 'crimson' : ''} ${tone} ${joker ? 'joker' : ''}">
      <b>${rank}</b><i>${suit}</i><em>${joker ? '♛' : suit}</em>
      ${tone ? '<small>' + badge + '</small>' : ''}
    </span>`;
    return playable
      ? `<button type="button" class="card" data-id="${Number(card.id)}" aria-label="${name}" aria-pressed="false">${face}</button>`
      : `<span class="card" aria-label="${name}">${face}</span>`;
  }).join('');
  return '<div class="card-row">' + html + '</div>';
}
