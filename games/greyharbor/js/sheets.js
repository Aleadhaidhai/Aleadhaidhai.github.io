import {
  districts,
  factions,
  free,
  recruits,
  candidates,
  businesses,
  endings,
  labels,
  weeks,
} from './world.js';
import {
  count,
  forecast,
  date,
  money,
  sales,
  inDistrict,
  affordable,
  actions,
  block,
  capacity,
  partner,
  loyalty,
  trialChance,
  active,
  effects,
} from './engine.js';
import { currentStory } from './stories.js';
import { btn, face, season, cash, pad } from './view.js';
import { icon } from './icons.js';
import { localOnly } from './storage.js';

const hint = (text) => `<p class="hint">${text}</p>`;
const row = (name, value) => `<p class="pair"><span>${name}</span><b>${value}</b></p>`;
const wrap = (content) => `<div class="entry">${content}</div>`;
const primary = (cmd, text) => btn(cmd, text, text, 'primary');
const secondary = (cmd, text) => btn(cmd, text, text, 'outline');
const heading = (name, tag) => `<h3>${name}<span>${tag}</span></h3>`;
const sub = (title) => `<h4>${title}</h4>`;
const atlas = (i, body) => `<div class="person">${face(i)}<div>${body}</div></div>`;
const name = (id) => recruits[id][0];
const item = (title, amount) => `<div><small>${title}</small><b>${amount}</b></div>`;
const metrics = (entries) => '<div class="metrics">' + entries.map(([k, v]) => item(k, v)).join('') + '</div>';
const section = (title, content, footer = '', wide = false) => ({ title, content, footer, wide });

function controls(s, group, id = 0) {
  const opts = actions(s, group, id);
  return (
    '<div class="commands">' +
    opts
      .map((a, i) => {
        const reason = block(s, a);
        return `<button data-do="act:${group}:${id}:${i}" ${reason ? 'disabled' : ''} title="${a.detail}">
      <strong>${a.label} <em>${reason || [a.cost ? money(a.cost) : '', a.ap ? '◆ ' + a.ap : ''].filter(Boolean).join(' ')}</em></strong>
      <small>${a.detail}</small></button>`;
      })
      .join('') +
    '</div>'
  );
}
function accounts(b) {
  return (
    row('街角营业额 · ' + b.units + ' 份', cash(b.salesTotal)) +
    row('合法产业', cash(b.legal)) +
    row('工资及管理费', cash(-b.salary)) +
    row('自动补货', cash(-b.supply)) +
    row('经营净收入', cash(b.balance))
  );
}
function lots(s, ui) {
  const d = districts[ui.area];
  return section(
    d.name + ' · 地盘管理',
    '<div class="tabs">' +
      districts.map((a, i) => btn('switch:' + i, a.name, a.name, i === ui.area ? 'selected' : '')).join('') +
      '</div>' +
      hint('每周一处地盘消耗一份库存，优先经营高收入街角。标注金额是费用，◆ 表示行动点。') +
      inDistrict(s, ui.area)
        .map((l, j) => {
          const i = ui.area * 4 + j;
          const f = factions[l.owner] || free;
          return wrap(
            heading(
              d.places[j] + ' <em>Lv.' + l.level + '</em>',
              `<span style="color:${f.color}">${f.name}</span>`,
            ) +
              hint(
                '营业额 ' +
                  money(sales(s, i)) +
                  ' / 周' +
                  (l.guard >= s.week ? '　保护至第 ' + l.guard + ' 周' : ''),
              ) +
              controls(s, 'lot', i),
          );
        })
        .join('') +
      sub('街区事务') +
      controls(s, 'district', ui.area),
    '',
    true,
  );
}
function team(s, ui) {
  const hired = s.crew.map((m) => m.id);
  const lineup = ui.recruit
    ? recruits
        .map((p, id) =>
          hired.includes(id) || id === s.boss
            ? ''
            : wrap(
                heading(p[0], '忠诚 ' + p[5]) +
                  hint(p[1]) +
                  hint('管理 ' + p[2] + '　胆量 ' + p[3] + '　野心 ' + p[4]) +
                  controls(s, 'hire', id),
              ),
        )
        .join('')
    : s.crew
        .map((m) => {
          const p = recruits[m.id];
          return wrap(
            atlas(
              m.id < 3 ? m.id : 12,
              heading(p[0], (m.jail ? '羁押 ' + m.jail + ' 周 · ' : '') + (m.id === s.heir ? '副手' : '成员')) +
                hint(p[1]),
            ) +
              metrics([
                ['忠诚', m.loyalty],
                ['压力', m.stress],
                ['管理', p[2]],
                ['胆量', p[3]],
                ['野心', p[4]],
              ]) +
              controls(s, 'crew', m.id),
          );
        })
        .join('');
  return section(
    '组织成员',
    heading('负责人 · ' + (s.boss === null ? '你' : name(s.boss)), s.crew.length + '/10 名部下') +
      hint(
        '管理越高越可能节省开支，忠诚与胆量影响争夺。威望低于 35 时，高野心成员会逐渐失去耐心。忠诚归零或压力达到 100 就会离队。',
      ) +
      metrics([
        ['在岗', active(s).length],
        ['平均忠诚', loyalty(s)],
        ['经营上限', capacity(s) + ' 处'],
      ]) +
      '<div class="tabs">' +
      ['现有班底', '招募新人']
        .map((title, i) => btn('recruit:' + i, title, title, i === ui.recruit ? 'selected' : ''))
        .join('') +
      '</div>' +
      lineup,
  );
}
function ties(s) {
  // 徽记之间的连线表示关系正负及强度。
  return (
    '<div class="bonds"><svg aria-hidden="true" viewBox="0 0 500 100" preserveAspectRatio="none">' +
    factions
      .slice(1)
      .map((f, i) => {
        const rel = s.gangs[i + 1];
        const color = rel < 0 ? '#ef817a' : rel > 0 ? '#84ceaa' : '#9ba4ac';
        return `<path d="M250 5 L${50 + i * 100} 95" stroke="${color}" stroke-width="${1 + Math.abs(rel) / 24}" ${partner(s, i + 1) ? '' : 'stroke-dasharray="5 4"'}/>`;
      })
      .join('') +
    '</svg><b>我的势力</b>' +
    factions
      .slice(1)
      .map(
        (f, i) =>
          `<button data-do="relation:${i + 1}"><i style="color:${f.color}">${icon(f.icon, 18)}</i>${f.name}<em>${s.gangs[i + 1]}</em></button>`,
      )
      .join('') +
    '</div>'
  );
}
function gang(s) {
  return section(
    '帮派外交',
    ties(s) +
      hint('关系达到 20 可谈判接手地盘。结盟后双方停止争夺，关系降至负数时盟约破裂。') +
      factions
        .slice(1)
        .map((f, i) => {
          const id = i + 1,
            owned = count(s, id);
          return wrap(
            atlas(
              i + 4,
              heading('<b style="color:' + f.color + '">' + f.name + '</b>', owned + ' 处地盘') +
                hint(
                  f.boss +
                    ' · ' +
                    (partner(s, id) ? '盟约至第 ' + s.pacts[id] + ' 周' : s.gangs[id] < 0 ? '敌对' : '中立') +
                    ' · 关系 ' +
                    s.gangs[id],
                ),
            ) +
              hint('“' + f.motto + '”') +
              (owned ? controls(s, 'gang', id) : hint('已失去在灰港的全部地盘。')),
          );
        })
        .join(''),
    '',
    true,
  );
}
function trade(s) {
  return section(
    '经营产业',
    metrics([
      ['库存', s.stock + ' 份'],
      ['地盘', count(s) + ' 处'],
      ['经营上限', capacity(s) + ' 处'],
    ]) +
      sub('本周预计收支') +
      accounts(forecast(s)) +
      hint(
        '每周售出数量取决于地盘、经营上限和库存。自动补货只补回已售数量。工资每人 $150，固定支出 $80，每多一块地盘增加 $145。',
      ) +
      controls(s, 'stock') +
      sub('合法产业 · 永久持有') +
      businesses
        .map(([title, price, amount, ic], id) =>
          wrap(
            heading(icon(ic, 17) + ' ' + title, money(price)) +
              (s.assets.includes(id) ? hint('已持有 · 每周 ' + money(amount)) : controls(s, 'asset', id)),
          ),
        )
        .join(''),
    '',
    true,
  );
}
function vote(s) {
  const next = Math.ceil(s.week / 10) * 10;
  return section(
    '市政选举',
    heading('在任市长', s.mayor < 0 ? '临时市政委员会' : candidates[s.mayor][0]) +
      hint(
        (next > weeks ? '本届是最后一届。' : '第 ' + next + ' 周末开票，票数最高者执政十周。') +
          '支持胜者且交情达到 20 可获 10 点额外影响力。',
      ) +
      candidates
        .map(([who, policy, desc], i) =>
          wrap(
            atlas(
              i + 9,
              heading(who, policy) +
                hint('交情 ' + s.friends[i] + (next <= weeks ? '　预计 ' + s.votes[i] + ' 票' : '')),
            ) +
              hint('执政期间 · ' + desc) +
              hint(
                '提案 · ' +
                  [
                    '社区巡访，犯罪 −10、关注 −4',
                    '教育拨款，教育 +10、民心 +6',
                    '开发合同，现金 +$2,000、失业 −5',
                  ][i],
              ) +
              controls(s, 'vote', i),
          ),
        )
        .join(''),
  );
}
function law(s) {
  return section(
    '警局档案',
    atlas(3, heading('弗兰克·邓恩', '重案组警探') + hint('“你盯着自己的账本。我也有一本。”')) +
      metrics([
        ['警方关注', s.heat],
        ['案情', s.file],
        ['判刑次数', s.strikes + ' / 2'],
      ]) +
      hint('关注达到 40 时，案情逐周累积。达到 55 时，部下可能被捕。关注或案情达到 100 时开庭。') +
      wrap(
        row('若本周开庭，预计无罪概率', trialChance(s) + '%') +
          hint(
            '民心、政治影响力和律师能改善辩护结果。首次判刑扣 $1,800，由在岗副手或其他成员接棒。无人接替或第二次判刑，故事结束。',
          ),
      ) +
      controls(s, 'law') +
      sub('羁押记录') +
      (s.crew
        .filter((m) => m.jail)
        .map((m) => row(name(m), m.jail + ' 周'))
        .join('') || hint('暂无成员被捕。')) +
      secondary('team', '管理成员与保释'),
  );
}
function ledger(s) {
  const cashFlow = [2000, ...s.history.map((r) => r.cash)];
  if (cashFlow.length < 2) return '';
  const high = Math.max(...cashFlow),
    low = Math.min(...cashFlow);
  const path = cashFlow
    .map((n, i) =>
      [(i * 400) / (cashFlow.length - 1), 76 - ((n - low) / Math.max(1, high - low)) * 70].join(','),
    )
    .join(' ');
  return (
    sub('现金走势 · 开局至第 ' + s.history.length + ' 周') +
    `<svg role="img" aria-label="各周期末现金" width="100%" viewBox="0 0 400 84" fill="none">
      <path d="M0 8H400M0 42H400M0 76H400" stroke="#ffffff22" stroke-dasharray="4 4"/>
      <polygon points="0,84 ${path} 400,84" fill="#84ceaa18"/>
      <polyline points="${path}" stroke="#84ceaa" stroke-width="2.4" stroke-linejoin="round"/>
    </svg>` +
    row('最低 ' + money(low), '最高 ' + money(high))
  );
}
function journal(s) {
  return section(
    '灰港日报 · ' + date(s.week),
    metrics(['trust', 'crime', 'jobless', 'school', 'fund', 'press'].map((key) => [labels[key], s[key]])) +
      hint('民心、犯罪和失业影响营业额。教育影响就业，财政紧张会消耗民心，过度曝光会加大警务压力。') +
      sub('最新消息') +
      s.news.map((n) => wrap(n)).join('') +
      ledger(s) +
      sub('每周纪事') +
      (s.history.length
        ? s.history
            .slice()
            .reverse()
            .map(
              (r) =>
                `<details><summary>第 ${pad(r.week)} 周　${s.decisions[r.week - 1].title}　${cash(r.book.balance)}</summary>
      ${[...r.log, ...r.news].map(hint).join('')}${row('结余', money(r.cash))}</details>`,
            )
            .join('')
        : hint('第一周结束后，抉择与经营记录将保存在这里。')),
  );
}
export function slotSheet(entries) {
  return section(
    '存档管理',
    hint(
      localOnly()
        ? '当前浏览器禁用存储，刷新后存档会丢失。'
        : '进度只保存在本机浏览器。每次行动都会更新自动档，手动档可用于保留剧情分支。',
    ) +
      entries
        .map((r, i) =>
          wrap(
            heading(
              i ? '手动存档 0' + i : '自动存档',
              r?.damaged ? '无法读取' : r ? '第 ' + r.game.week + ' 周' : '空',
            ) +
              (r?.game
                ? hint(
                    season(r.game) +
                      ' · ' +
                      money(r.game.cash) +
                      '　' +
                      new Date(r.time).toLocaleString('zh-CN'),
                  )
                : '') +
              (i ? secondary('save:' + i, r ? '覆盖存档' : '保存至此') : '') +
              (r?.game ? secondary('load:' + i, '读取存档') : ''),
          ),
        )
        .join(''),
  );
}
export function sheetFor(which, s, ui, arg) {
  switch (which) {
    case 'lots':
      return lots(s, ui);
    case 'team':
      return team(s, ui);
    case 'gang':
      return gang(s);
    case 'trade':
      return trade(s);
    case 'vote':
      return vote(s);
    case 'law':
      return law(s);
    case 'journal':
      return journal(s);
    case 'ask': {
      const story = currentStory(s);
      const [title, e] = story.choices[arg];
      const poor = !affordable(s, e);
      return section(
        story.title,
        hint('“' + story.text + '”') +
          wrap(heading(title, '') + hint(effects(e))) +
          hint(
            poor ? '现金或库存不足，请先经营或改选其他回应。' : '剧情选择不消耗行动点，确认后本周不能改选。',
          ),
        secondary('close', '返回') + (poor ? '' : primary('decide:' + arg, '确认回应')),
      );
    }
    case 'action': {
      const [group, id, i] = arg.split(':');
      const a = actions(s, group, +id)[+i];
      return section(
        a.label,
        wrap(hint(a.detail) + row('行动点', '−' + a.ap) + row('现金', money(-a.cost))) +
          hint('冲突会增加压力和犯罪率，损失民心，失利同样扣除费用。'),
        secondary('lots', '取消') + primary('commit:' + arg, '确认争夺'),
      );
    }
    case 'end':
      return section(
        '结算第 ' + s.week + ' 周',
        s.choice === null
          ? hint('还有一件事等你回应。请先选择「' + currentStory(s).title + '」的处理方式。')
          : accounts(forecast(s)) +
              hint(s.ap ? '还有 ' + s.ap + ' 点行动力。结束本周后，剩余点数将清空。' : '城市各方即将行动。'),
        s.choice === null
          ? primary('focus', '处理本周事件')
          : secondary('close', '再想想') + primary('advance', '确认结算'),
      );
    case 'report': {
      const r = s.history.at(-1);
      return section(
        '第 ' + pad(r.week) + ' 周 · 城市周报',
        accounts(r.book) +
          row('期末现金（含事件）', money(r.cash)) +
          sub('城市动向') +
          r.news.map((n) => wrap(n)).join('') +
          (s.options.length ? '' : hint('下周 · ' + season(s) + '　' + currentStory(s).title)),
        primary('continue', s.options.length ? '揭晓结局' : '进入第 ' + s.week + ' 周'),
      );
    }
    case 'ending':
      return section(
        '终章 · 你留下的灰港',
        metrics([
          ['现金', money(s.cash)],
          ['地盘', count(s)],
          ['威望', s.rep],
        ]) +
          (s.ending === null
            ? s.options
                .map((id) =>
                  wrap(
                    heading(endings[id][0], '') +
                      hint(id === 4 && s.strikes === 2 ? '法院定罪，组织已用尽接棒的机会。' : endings[id][2]) +
                      primary('finish:' + id, '走向这个结局'),
                  ),
                )
                .join('')
            : wrap(
                heading(endings[s.ending][0], '第 ' + s.week + ' 周') + '<p>' + endings[s.ending][1] + '</p>',
              )),
        s.ending === null ? '' : secondary('saves', '存档管理') + primary('restart', '再开一局'),
      );
    case 'settings':
      return section(
        '游戏设置',
        wrap(
          heading('声音', ui.muted ? '已静音' : '开启') +
            secondary('sound', ui.muted ? '开启音效' : '关闭音效'),
        ) +
          wrap(
            heading('深夜电台', '雨声与爵士钢琴') +
              secondary('music', ui.music ? '关闭电台' : '开启电台与声音'),
          ) +
          wrap(
            heading('游戏进度', season(s)) + secondary('saves', '存档管理') + secondary('restart', '重新开始'),
          ) +
          secondary('help', '玩法指南') +
          '<a class="outline" href="../../">返回大厅</a>',
      );
    case 'help':
      return section(
        '灰港生存指南',
        hint(
          '2003 年，你是西区刚起步的毒贩。带着两个伙伴和两千美元，从榆树街口开始。七季共 42 周，每周先后顺序由你安排。',
        ) +
          wrap(
            heading('01　选一处街区', '地图') +
              hint(
                '图标下四格分别代表四处地盘的归属。金色星标表示你在此有地盘。选中后再点一次可管理。开局可以接管西区的杰克逊街。',
              ),
          ) +
          wrap(
            heading('02　分配行动', '每周 3 点') +
              hint(
                '投资产业、招募成员、管理地盘、谈判或参与竞选。留意库存、警方关注与忠诚。每周回应一个事件，不花行动点。',
              ),
          ) +
          wrap(
            heading('03　结束本周', '城市结算') +
              hint(
                '营业、发薪、各方行动、案件与选举依次发生。余额低于 −$3,000 或失去全部部下将提前结束。每次操作自动存档。',
              ),
          ) +
          sub('结局条件 · 达成多项时可以挑选') +
          endings.map((e) => heading(e[0], e[2])).join('') +
          hint('终局案情达到 80 视为重案。高风险结局优先判定。游戏中的城市、人物及交易均属虚构。'),
      );
    case 'restart':
      return section(
        '重新开始',
        hint('将以全新城市替换自动档。已有手动档将保留。'),
        secondary('saves', '先保存') + primary('new', '确认重开'),
      );
    case 'overwrite':
      return section(
        '覆盖手动档 0' + arg,
        hint('这个位置的旧进度将被替换。'),
        secondary('saves', '返回') + primary('write:' + arg, '确认覆盖'),
      );
    case 'restore':
      return section(
        '读取存档',
        hint('将用该存档替换当前自动进度，手动档会保留。'),
        secondary('saves', '返回') + primary('restore:' + arg, '确认读取'),
      );
  }
}
