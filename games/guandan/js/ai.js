import { hints, isWild } from './cards.js';

const bomb = ({ pattern }) => ['bomb', 'flush', 'kings'].includes(pattern.type);
const pass = () => ({ kind: 'PASS', args: {} });
const play = ({ cards, pattern }) => ({ kind: 'PLAY', args: { cardIds: cards.map(c => c.id), pattern } });

// 只读本座手牌和公开信息。hints 在同型内从弱到强排列，优先保留大牌。
export function computeBotMove(st) {
  if (st.phase !== 'PLAYING') return null;
  const { players, turn, top, level } = st;
  const { hand } = players[turn];
  const choices = hints(hand, level, top?.pattern);
  if (!choices.length) return pass();
  const finish = choices.find(c => c.cards.length === hand.length);
  if (finish) return play(finish);
  const partner = (turn + 2) % 4;
  if (top?.seat === partner) return pass();

  // 保护天然炸弹、同花顺和四大天王，不把配牌可能组成的所有炸弹都锁死。
  const bombs = choices.filter(bomb);
  const reserve = new Set();
  for (const { cards, pattern } of bombs) {
    if (cards.some(c => isWild(c, level) && c.rank !== pattern.rank)) continue;
    for (const card of cards) reserve.add(card.id);
  }
  const ordinary = choices.filter(c => !bomb(c) && !c.cards.some(card => reserve.has(card.id)));
  const next = players[(turn + 1) % 4];
  if (!ordinary.length) {
    // 对手有余牌时不浪费炸弹，临近收尾再争取牌权。
    if (top && players[top.seat].count > 5 && hand.length > 6 && next.count !== 1) return pass();
    // 同点五张起也能按四炸打出，优先整组出，避免把余下的一张拆成单牌。
    const whole = bombs.find(({ pattern }) => pattern.type !== 'bomb' ||
      hand.filter(c => c.rank === pattern.rank).length <= pattern.size);
    return play(whole ?? bombs[0] ?? choices[0]);
  }

  // 下家已走完时，可直接给手里只剩一两张牌的搭档送小牌。
  if (!top && !next.count && [1, 2].includes(players[partner].count)) {
    const feed = ordinary.find(c => c.cards.length === players[partner].count);
    if (feed) return play(feed);
  }
  if (next.count === 1 && ordinary.every(c => c.cards.length === 1)) {
    return play(ordinary.at(-1));
  }

  // 领出时优先长牌，同长度优先自然组合，跟牌时尽量节省配牌。
  const score = ({ cards }) => cards.length * 3 - cards.filter(c => isWild(c, level)).length * 2;
  return play(ordinary.reduce((best, choice) => score(choice) > score(best) ? choice : best));
}
