import { districts, factions, candidates, recruits, businesses, endings, labels, weeks } from './world.js';
import { currentStory, sides, incidents } from './stories.js';

const clamp = (n, min = 0, max = 100) => Math.max(min, Math.min(max, n));
const sum = (a) => a.reduce((n, m) => n + m, 0);
export const money = (n) => (n < 0 ? '−' : '') + '$' + Math.abs(n).toLocaleString('en-US');
export const signed = (n) => (n > 0 ? '+' + n : String(n));
export const date = (week) =>
  new Date(Date.UTC(2003, 0, 6 + (week - 1) * 7)).toISOString().slice(0, 10).replaceAll('-', '.');
export const count = (s, owner = 0) => s.lots.filter((l) => l.owner === owner).length;
export const active = (s) => s.crew.filter((m) => !m.jail);
export const loyalty = (s) => Math.round(sum(s.crew.map((m) => m.loyalty)) / (s.crew.length || 1));
export const partner = (s, id) => s.pacts[id] >= s.week;
export const capacity = (s) => 2 + active(s).length * 2;
export const inDistrict = (s, i) => s.lots.slice(i * 4, i * 4 + 4);
export const lotsName = (i) => districts[Math.floor(i / 4)].places[i % 4];
export const head = (s, i) => {
  const list = inDistrict(s, i);
  const owner = list
    .map((l) => l.owner)
    .sort((a, b) => list.filter((l) => l.owner === b).length - list.filter((l) => l.owner === a).length)[0];
  return owner;
};

// 随机数状态随存档保存，查看面板不会消耗随机数。
function roll(s, max = 100) {
  s.seed = (Math.imul(1664525, s.seed) + 1013904223) >>> 0;
  return Math.floor((s.seed / 4294967296) * max);
}
function member(id) {
  return { id, loyalty: recruits[id][5], stress: 15, jail: 0 };
}
export function createGame(seed = Date.now() >>> 0) {
  return {
    version: 1,
    seed,
    id: seed + '-' + Date.now(),
    week: 1,
    ap: 3,
    cash: 2000,
    rep: 12,
    heat: 8,
    power: 0,
    trust: 50,
    crime: 40,
    jobless: 22,
    school: 50,
    fund: 50,
    press: 15,
    stock: 3,
    auto: true,
    file: 0,
    strikes: 0,
    lawyer: false,
    heir: 0,
    crew: [member(0), member(1)],
    boss: null,
    lots: districts.flatMap((d) => d.owners.map((owner) => ({ owner, level: 1, guard: 0 }))),
    gangs: [0, -15, 0, 8, -6, 5],
    pacts: [0, 0, 0, 0, 0, 0],
    assets: [],
    votes: [34, 33, 33],
    friends: [0, 0, 0],
    mayor: -1,
    used: [],
    side: -1,
    first: null,
    echoes: [],
    special: null,
    seen: [],
    decisions: [],
    choice: null,
    news: ['西区失业率攀升，榆树街最后一家老唱片店宣布歇业。', '三位市长候选人亮相，首轮选举定于第 10 周。'],
    log: [],
    history: [],
    report: null,
    ending: null,
    options: [],
  };
}

export function effects(e) {
  return Object.entries(e)
    .map(([k, n]) => {
      const id = Number(k.at(-1));
      const name =
        labels[k] ??
        (k.startsWith('gang')
          ? factions[id].name
          : candidates[id][0].split('·')[1] + (k.startsWith('vote') ? '选票' : '交情'));
      return k === 'cash' ? (n > 0 ? '+' : '') + money(n) : name + ' ' + signed(n);
    })
    .join(' · ');
}
function adjust(s, e) {
  for (const [k, n] of Object.entries(e)) {
    if (k === 'cash') s.cash += n;
    else if (k === 'stock') s.stock = Math.max(0, s.stock + n);
    else if (k === 'loyalty' || k === 'stress') s.crew.forEach((m) => (m[k] = clamp(m[k] + n)));
    else if (k.startsWith('gang')) {
      const g = k.at(-1);
      s.gangs[g] = clamp(s.gangs[g] + n, -100);
      if (s.gangs[g] < 0) s.pacts[g] = 0;
    } else if (k.startsWith('friend')) s.friends[k.at(-1)] = clamp(s.friends[k.at(-1)] + n);
    else if (k.startsWith('vote')) s.votes[k.at(-1)] += n;
    else s[k] = clamp(s[k] + n);
  }
}
export function affordable(s, e) {
  return !((e.cash < 0 && s.cash < -e.cash) || (e.stock < 0 && s.stock < -e.stock));
}
export function decide(s, index) {
  const story = currentStory(s);
  const choice = story.choices[index];
  if (
    !choice ||
    s.choice !== null ||
    s.ending !== null ||
    s.options.length ||
    s.report ||
    !affordable(s, choice[1])
  )
    return false;
  const [title, e, echo] = choice;
  s.choice = index;
  if (s.week === 1) s.first = index;
  adjust(s, e);
  if (echo) s.echoes.push({ week: s.week + 2, echo });
  s.decisions.push({ week: s.week, title: story.title, choice: title, impact: effects(e) });
  s.log.push(title + ' · ' + effects(e));
  return true;
}

export function sales(s, i) {
  const economy = 100 + (s.trust - 50) * 0.34 + (40 - s.crime) * 0.33 + (22 - s.jobless) * 0.5;
  return Math.round(((districts[Math.floor(i / 4)].base * economy) / 100) * (1 + 0.28 * (s.lots[i].level - 1)));
}
export function forecast(s) {
  const sites = s.lots
    .map((l, i) => (l.owner === 0 ? sales(s, i) : 0))
    .filter(Boolean)
    .sort((a, b) => b - a);
  const units = Math.min(capacity(s), sites.length, s.stock);
  const salesTotal = sum(sites.slice(0, units));
  const legal = Math.round(sum(s.assets.map((i) => businesses[i][2])) * (s.mayor === 2 ? 1.25 : 1));
  const salary = 80 + s.crew.length * 150 + Math.max(0, sites.length - 1) * 145;
  const supply = s.auto ? units * (s.mayor === 1 ? 275 : 240) : 0;
  const balance = salesTotal + legal - salary - supply;
  return { units, salesTotal, legal, salary, supply, balance };
}

// 同一组行动对象提供条件、费用、结果说明及执行函数，避免界面与结算各算一次。
function action(label, cost, detail, run, blocked = '', ap = 1) {
  return { label, cost, detail, run, blocked, ap };
}
export function lotActions(s, i) {
  const lot = s.lots[i],
    g = lot.owner,
    n = count(s);
  const gang = factions[g];
  const protectedNow = lot.guard >= s.week;
  const price = 500 + 300 * n + Math.round((districts[Math.floor(i / 4)].base - 750) / 5);
  const capture = () => {
    lot.owner = 0;
    lot.guard = s.week + 1;
  };
  if (g === 0)
    return [
      action(
        '改善经营',
        lot.level * 650,
        '营业额提升 28% 基础值',
        () => {
          lot.level++;
        },
        lot.level >= 3 ? '已满级' : '',
      ),
      action(
        '稳固地盘',
        300,
        '本周及之后 3 周免受争夺',
        () => {
          lot.guard = s.week + 3;
        },
        lot.guard >= s.week + 3 ? '已稳固' : '',
      ),
      action(
        '转让退出',
        0,
        '现金 +$450，警方关注 −5',
        () => {
          lot.owner = -1;
          lot.guard = 0;
          adjust(s, { cash: 450, heat: -5 });
        },
        n <= 1 ? '最后一处' : '',
      ),
    ];
  if (g === -1)
    return [
      action('接管地盘', price, '威望 +4，警方关注 +3，保护两周', () => {
        capture();
        adjust(s, { rep: 4, heat: 3 });
      }),
    ];
  const skill = sum(active(s).map((m) => recruits[m.id][3] * (m.loyalty / 100)));
  const chance = clamp(Math.round(45 + skill / 9 + s.rep / 3 - gang.aggression / 6 - lot.level * 3), 25, 94);
  return [
    action(
      '争夺地盘',
      Math.round(price * 0.65),
      `胜算 ${chance}% · 关注 +12，关系 −22，失败也扣费`,
      () => {
        const win = roll(s) < chance;
        adjust(s, { heat: 12, crime: 5, trust: -3, rep: win ? 9 : -4, stress: win ? 3 : 9, ['gang' + g]: -22 });
        if (win) capture();
        return win ? '争夺成功，已接管' + lotsName(i) : '争夺失利，' + gang.name + '守住了' + lotsName(i);
      },
      partner(s, g) ? '盟约期内' : protectedNow ? '对方已设防' : '',
    ),
    action(
      '谈判接手',
      Math.floor(price * (partner(s, g) ? 1.1 : 1.55)),
      '需关系 20 · 和平交接，关系 −12',
      () => {
        capture();
        adjust(s, { rep: 5, ['gang' + g]: -12 });
      },
      s.gangs[g] < 20 ? '关系不足' : '',
    ),
  ];
}
export function actions(s, group, id) {
  switch (group) {
    case 'lot':
      return lotActions(s, id);
    case 'district':
      return [
        action('资助社区', 480, '民心 +8，教育 +4，犯罪率 −3', () =>
          adjust(s, { trust: 8, school: 4, crime: -3 }),
        ),
        action('整顿街区', 0, '警方关注 −8，压力 −5，威望 −2', () =>
          adjust(s, { heat: -8, stress: -5, rep: -2 }),
        ),
      ];
    case 'gang': {
      const allied = partner(s, id);
      return [
        action('会谈', 300, '关系 +18，犯罪率 −2', () => adjust(s, { ['gang' + id]: 18, crime: -2 })),
        allied
          ? action('联合经营', 0, '现金 +$650，关系 −8', () => adjust(s, { cash: 650, ['gang' + id]: -8 }))
          : action(
              '缔结盟约',
              650,
              '关系 25 可结盟 6 周，影响力 +6',
              () => {
                s.pacts[id] = s.week + 5;
                adjust(s, { power: 6 });
              },
              s.gangs[id] < 25 ? '关系不足' : '',
            ),
        action(
          '停战',
          850,
          '负面关系重置为 0，威望 −4',
          () => {
            s.gangs[id] = 0;
            adjust(s, { rep: -4, crime: -4 });
          },
          s.gangs[id] >= 0 ? '暂无敌意' : '',
        ),
      ];
    }
    case 'hire':
      return [
        action(
          '招募',
          520 + 50 * id,
          '每周工资 $150，经营上限 +2 处',
          () => {
            s.crew.push(member(id));
            if (s.heir === null) s.heir = id;
          },
          s.crew.some((m) => m.id === id) || s.boss === id ? '已加入' : s.crew.length >= 10 ? '已满员' : '',
        ),
      ];
    case 'crew': {
      const m = s.crew.find((c) => c.id === id);
      if (!m) return [];
      if (m.jail)
        return [
          action('申请保释', 1250, '立即归队，忠诚 +8', () => {
            m.jail = 0;
            m.loyalty = clamp(m.loyalty + 8);
          }),
        ];
      return [
        action('发奖金', 400, '忠诚 +18，压力 −12', () => {
          m.loyalty = clamp(m.loyalty + 18);
          m.stress = clamp(m.stress - 12);
        }),
        action(
          '指定副手',
          0,
          '受审时代理组织，忠诚 +8',
          () => {
            s.heir = id;
            m.loyalty = clamp(m.loyalty + 8);
          },
          s.heir === id ? '现任副手' : '',
        ),
      ];
    }
    case 'stock':
      return [
        action('补充 8 份', 1400, '用库存支撑更多街角', () => {
          s.stock += 8;
        }),
        action(
          s.auto ? '关闭自动补货' : '开启自动补货',
          0,
          '结算后按售出数量补回',
          () => {
            s.auto = !s.auto;
          },
          '',
          0,
        ),
        action('全员休假', 300, '压力 −18，忠诚 +5', () => adjust(s, { stress: -18, loyalty: 5 })),
      ];
    case 'asset':
      return [
        action(
          '投资',
          businesses[id][1],
          '每周收入 ' + money(businesses[id][2]),
          () => {
            s.assets.push(id);
            adjust(s, { jobless: -2, trust: 2, fund: 3 });
          },
          s.assets.includes(id) ? '已持有' : '',
        ),
      ];
    case 'vote':
      return [
        action(
          '公开站台',
          550,
          '选票 +15，交情 +12，影响力 +4，媒体 +4',
          () => {
            adjust(s, { ['vote' + id]: 15, ['friend' + id]: 12, power: 4, press: 4 });
          },
          s.week > 40 ? '选举已结束' : '',
        ),
        action(
          '政策交易',
          800,
          '交情 −15，影响力 +10，落实一项提案',
          () => {
            adjust(s, {
              ['friend' + id]: -15,
              power: 10,
              ...[
                { crime: -10, heat: -4 },
                { school: 10, trust: 6 },
                { cash: 2000, jobless: -5 },
              ][id],
            });
          },
          s.friends[id] < 15 ? '需交情 15' : '',
        ),
      ];
    case 'law':
      return [
        action(
          '聘请律师',
          950,
          '案情 −18，本周开庭胜算 +35%',
          () => {
            s.lawyer = true;
            adjust(s, { file: -18 });
          },
          s.lawyer ? '本周已聘请' : '',
        ),
        action('接受问询', 0, '关注 −12，压力 +5，威望 −3', () => adjust(s, { heat: -12, stress: 5, rep: -3 })),
        action('公开道歉', 350, '媒体 −18，民心 +6，威望 −4', () =>
          adjust(s, { press: -18, trust: 6, rep: -4 }),
        ),
      ];
    default:
      return [];
  }
}
export function block(s, a) {
  if (s.ending !== null) return '已结局';
  return a.blocked || (a.ap > s.ap ? '行动点不足' : a.cost > 0 && s.cash < a.cost ? '资金不足' : '');
}
export function act(s, group, id, index) {
  if (s.ending !== null || s.options.length || s.report) return false;
  const a = actions(s, group, id)[index];
  if (!a || block(s, a)) return false;
  s.ap -= a.ap;
  s.cash -= a.cost;
  const result = a.run();
  const target = {
    lot: lotsName(id),
    gang: factions[id]?.name,
    asset: businesses[id]?.[0],
    crew: recruits[id]?.[0],
    hire: recruits[id]?.[0],
    vote: candidates[id]?.[0],
  }[group];
  const message =
    typeof result === 'string'
      ? result
      : [target, a.label, a.cost ? money(-a.cost) : ''].filter(Boolean).join(' · ');
  if (a.ap) s.log.push(message);
  return message;
}

function rivals(s, news) {
  // 各帮派优先争本区。只有存在的势力能行动，每周最多发生两次地盘易手。
  const order = [1, 2, 3, 4, 5];
  for (let i = 4; i > 0; i--) {
    const j = roll(s, i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  let fights = 0;
  for (const id of order) {
    const f = factions[id];
    if (!count(s, id)) continue;
    if (roll(s) < f.aggression / 2 && fights < 2) {
      const targets = [];
      s.lots.forEach((lot, i) => {
        if (lot.guard >= s.week || lot.owner === id || (lot.owner === -1 && s.week < 4)) return;
        if (lot.owner === 0 && (s.week < 4 || partner(s, id) || s.gangs[id] >= 20 || count(s) <= 1)) return;
        const home = Math.floor(i / 4) === f.home;
        const weight = 1 + (home ? 4 : 0) + (lot.owner === 0 && s.gangs[id] < -20 ? 4 : 0);
        for (let k = 0; k < weight; k++) targets.push(i);
      });
      if (!targets.length) continue;
      const i = targets[roll(s, targets.length)],
        lot = s.lots[i];
      if (lot.owner === 0) {
        const defense = clamp(20 + active(s).length * 6 + lot.level * 7 + s.rep / 4, 30, 85);
        if (roll(s) < defense) {
          news.push('你守住了' + lotsName(i) + '，' + f.name + '撤走了。');
          adjust(s, { rep: 3, stress: 3 });
          continue;
        }
        adjust(s, { rep: -5, stress: 6, ['gang' + id]: -6 });
      }
      news.push(f.name + '接管了' + (lot.owner === 0 ? '你的地盘「' : '「') + lotsName(i) + '」。');
      lot.owner = id;
      lot.guard = s.week + 1;
      fights++;
    }
  }
  adjust(s, { crime: fights - 1, trust: fights === 2 ? -1 : 0 });
}
function election(s, news) {
  s.votes = s.votes.map((v) => Math.max(1, v + roll(s, 9) - 4));
  if (s.week % 10) return;
  s.mayor = s.votes.indexOf(Math.max(...s.votes));
  const c = candidates[s.mayor];
  news.unshift(c[0] + '以 ' + s.votes[s.mayor] + ' 票当选市长，推行「' + c[1] + '」。');
  if (s.friends[s.mayor] >= 20) {
    adjust(s, { power: 10 });
    news.push('新市长记住了你的支持，影响力 +10。');
  }
  s.votes = [34, 33, 33];
}
function team(s, news) {
  for (const m of s.crew) {
    if (m.jail) {
      if (!--m.jail) news.push(recruits[m.id][0] + '刑满归队。');
      continue;
    }
    const [name, , management, , ambition] = recruits[m.id];
    if (roll(s) < management / 10) {
      s.cash += 200;
      news.push(name + '节省了 $200 开支。');
    }
    m.stress = clamp(
      m.stress + (s.heat >= 50 ? 4 : 1) + (count(s) > capacity(s) ? 5 : 0) - Number(m.id === s.heir),
    );
    m.loyalty = clamp(
      m.loyalty - (m.stress >= 65 ? 4 : 0) - (ambition > 70 && s.rep < 35 ? 2 : 0) - (s.cash < 0 ? 9 : 0),
    );
    if (!m.loyalty || m.stress === 100) {
      news.unshift(name + '带着不满离开了组织。');
      s.crew = s.crew.filter((c) => c !== m);
    }
  }
  if (!s.crew.some((m) => m.id === s.heir)) s.heir = s.crew[0]?.id ?? null;
}
export function trialChance(s) {
  return clamp(Math.round(10 + s.trust / 5 + s.power / 5 + (s.lawyer ? 35 : 0)), 10, 90);
}
function justice(s, news) {
  adjust(s, { file: s.heat >= 40 ? Math.ceil(s.heat / 9) + (s.press >= 65 ? 4 : 0) : -2 });
  const available = active(s);
  if (s.heat >= 55 && available.length && roll(s) < 22) {
    const m = available[roll(s, available.length)];
    m.jail = 3;
    news.unshift(recruits[m.id][0] + '被捕，将羁押三周。可在组织中申请保释。');
  }
  if (s.file >= 100 || s.heat >= 100) {
    if (roll(s) < trialChance(s)) {
      news.unshift('陪审团宣读无罪裁决。法庭外站满了记者。');
    } else {
      s.strikes++;
      s.cash -= 1800;
      const heir = available.find((m) => m.id === s.heir && !m.jail) || active(s)[0];
      if (heir && s.strikes === 1) {
        s.crew = s.crew.filter((m) => m !== heir);
        s.boss = heir.id;
        s.heir = s.crew[0]?.id ?? null;
        news.unshift('你被判入狱，' + recruits[heir.id][0] + '接棒。罚金 $1,800，家族仍有一次机会。');
      } else {
        s.strikes = 2;
        news.unshift('法官落槌，没有人能再替你扛下这份判决。');
      }
    }
    s.file = 15;
    s.heat = 28;
  }
  s.lawyer = false;
}
export function outcomes(s) {
  if (s.strikes >= 2 || (s.week === weeks && s.file >= 80)) return [4];
  if (!s.crew.length || (s.week === weeks && loyalty(s) < 25)) return [5];
  if (s.cash < -3000) return [6];
  if (s.week < weeks) return [];
  const ids = [];
  if (count(s) >= 14 && s.rep >= 75) ids.push(0);
  if (s.power >= 75 && s.friends[s.mayor] >= 60) ids.push(1);
  if (s.assets.length >= 4 && s.cash >= 15000) ids.push(2);
  if (s.cash >= 12000 && s.heat < 50 && s.trust >= 55) ids.push(3);
  return ids.length ? ids : [6];
}
export function finish(s, id) {
  if (!s.options.includes(id) || !endings[id] || s.ending !== null) return false;
  s.ending = id;
  s.options = [];
  return true;
}
export function advance(s) {
  if (s.choice === null || s.report || s.ending !== null || s.options.length) return false;
  const book = forecast(s),
    news = [];
  s.cash += book.balance;
  if (!s.auto) s.stock -= book.units;
  const strain = Math.max(0, book.units - 1);
  adjust(s, {
    heat: Math.ceil(strain / 2) - 1 + (s.press >= 75 ? 3 : 0),
    press: -2,
    jobless: s.school >= 65 ? -1 : s.school < 35 ? 1 : 0,
    trust: s.fund < 25 ? -2 : 0,
  });
  if (s.mayor >= 0)
    adjust(
      s,
      [
        { crime: -3, heat: 3 },
        { school: 2, trust: 2 },
        { jobless: -2, trust: -1 },
      ][s.mayor],
    );
  team(s, news);
  rivals(s, news);
  election(s, news);
  justice(s, news);
  const w = s.week;
  s.options = outcomes(s);
  if (!s.options.length) {
    s.week++;
    s.choice = null;
    s.ap = 3;
    const season = Math.floor((s.week - 1) / 6);
    s.special = null;
    if (s.week % 6 === 1) s.used = [];
    if ([2, 4, 5].includes(s.week % 6)) {
      const pool = sides[season].map((_, i) => i).filter((i) => !s.used.includes(i));
      s.side = pool[roll(s, pool.length)];
      const incident = incidents.findIndex((event, i) => !s.seen.includes(i) && event.when(s));
      if (incident < 0) s.used.push(s.side);
      else {
        s.special = incident;
        s.seen.push(incident);
      }
    }
    for (const { week, echo } of s.echoes) {
      if (week === s.week) {
        adjust(s, echo[1]);
        news.unshift(echo[0] + ' ' + effects(echo[1]));
      }
    }
    s.echoes = s.echoes.filter((e) => e.week > s.week);
  }
  if (!news.length) news.push('灰港度过了平静的一周，市议会公布了最新预算。');
  s.news = news;
  s.history.push({ week: w, book, news, log: s.log, cash: s.cash });
  s.log = [];
  s.report = w;
  return true;
}
