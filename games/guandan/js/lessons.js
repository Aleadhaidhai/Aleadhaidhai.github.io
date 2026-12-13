import { beats, createDeck, patterns } from './cards.js';

// 练习使用真实牌堆的花色、点数和编号，同一课中同一张牌不能出现两次。
const deck = createDeck();
function example({ hand, table, ...lesson }) {
  const dealt = new Set();
  const cards = list => list.map(([rank, suit]) => {
    const card = deck.find(c => c.rank === rank && c.suit === suit && !dealt.has(c.id));
    dealt.add(card.id);
    return card;
  });
  return { ...lesson, hand: cards(hand), table: cards(table) };
}

export const lessons = [
  {
    title: '先跟一对', level: 2,
    explain: '四人用两副牌，每人 27 张。对面是队友，你们要争取先出完。对手出了一对 6，你可以用更大的对子跟牌。',
    table: [[6,'C'], [6,'H']], hand: [[5,'D'], [8,'H'], [8,'S'], [13,'S']],
    question: '点选两张 8，再点「出牌」。', type: 'pair',
    tip: '选红桃 8 和黑桃 8。点错了再点一次即可取消。',
    success: '一对 8 压过一对 6。对子只比点数，不比花色。',
  },
  {
    title: '认识级牌', level: 2,
    explain: '第一副打 2，所有花色的 2 都是级牌。单张从大到小是大王、小王、级牌、A、K，一直排到其余小牌。',
    table: [[14,'H']], hand: [[13,'C'], [2,'S'], [8,'D']],
    question: '选一张能压住 A 的牌。', type: 'single',
    tip: '这副打 2，黑桃 2 比 A 大。', success: '对！下一副打几，那个点数就会变成级牌。',
  },
  {
    title: '三带对看三张', level: 2,
    explain: '三张同点带一个对子。只比较三张的点数，带的对子小也能赢。',
    table: [[5,'D'],[5,'S'],[5,'C'],[13,'S'],[13,'H']],
    hand: [[3,'S'],[3,'C'],[7,'D'],[7,'H'],[7,'S'],[14,'C']],
    question: '打出一手更大的三带对。', type: 'full',
    tip: '选三张 7，再加两张 3。', success: '三张 7 大过三张 5，带的 33 比 KK 小也没关系。',
  },
  {
    title: '红桃级牌可以变', level: 2,
    explain: '红桃级牌叫「逢人配」，能代替大小王以外的牌。顺子正好五张，A 可放在最前或最后，级牌在顺子里按原点数算。',
    table: [[3,'D'],[4,'S'],[5,'C'],[6,'S'],[7,'H']],
    hand: [[4,'H'],[5,'D'],[7,'S'],[8,'C'],[12,'S'],[2,'H']],
    question: '用金色的 ♥2 补缺口，凑出 4 到 8。', type: 'straight',
    tip: '选 4、5、7、8，再选 ♥2 当 6。', success: '配牌补了 6，顺子从 4 连到 8，刚好大一档。',
  },
  {
    title: '三连对与钢板', level: 2,
    explain: '三连对是连续三对，钢板是连续两组三张。两种都是六张牌，但不能互相压。',
    table: [[3,'C'],[3,'D'],[4,'C'],[4,'D'],[5,'C'],[5,'D']],
    hand: [[6,'C'],[6,'H'],[7,'C'],[7,'S'],[7,'H'],[8,'H'],[8,'S']],
    question: '从手里挑六张，组成更大的三连对。', type: 'pairs',
    tip: '选两张 6、任意两张 7 和两张 8。', success: '66、77、88 是连续三对。多出来的那张 7 留在手里。',
  },
  {
    title: '同花顺也能炸', level: 2,
    explain: '四张起可以组成同点炸弹。五张同花色的顺子比五张炸大，但小于六张炸。两大王加两小王组成的四大天王最大。',
    table: [[9,'C'],[9,'D'],[9,'H'],[9,'S'],[9,'C']],
    hand: [[4,'S'],[5,'S'],[6,'D'],[6,'S'],[7,'S'],[8,'S']],
    question: '用五张黑桃，压住对手的五张炸。', type: 'flush',
    tip: '只留下方块 6，其余五张全部选中。', success: '黑桃 4 到 8 是同花顺，可以压五张炸。',
  },
  {
    title: '把牌权留给队友', level: 2, pass: true,
    explain: '对面的搭档刚出完最后一张牌。现在你有大王，但其他人如果都过牌，下一圈将由你接风，可以自由领出。',
    table: [[14,'S']], hand: [[17,'J'],[6,'H'],[6,'C']],
    question: '保留大王，试着过牌让搭档的 A 获胜。',
    tip: '不必每次都压，点「过牌」即可。', success: '搭档走完，其他人都过牌后，你就能接风领出。',
  },
].map(example);

export function checkLesson(lesson, selected, pass) {
  if (lesson.pass) return pass ? '' : '这是队友的牌，试试把大王留下。';
  if (pass) return '这次先练习跟牌，试着压过对手。';
  if (!selected.length) return '先点选手牌，再点出牌。';
  const target = patterns(lesson.table, lesson.level)[0];
  const choices = patterns(selected, lesson.level);
  if (!choices.some(p => p.type === lesson.type)) return '牌型还不对。' + lesson.tip;
  return choices.some(p => p.type === lesson.type && beats(p, target, lesson.level))
    ? '' : '牌型正确，但还不够大。' + lesson.tip;
}
