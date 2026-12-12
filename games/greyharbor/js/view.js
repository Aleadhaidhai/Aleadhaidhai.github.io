import { seasons, districts, factions, free, voices, roles } from './world.js';
import { count, forecast, date, money, sales, head, inDistrict, effects } from './engine.js';
import { currentStory } from './stories.js';
import { icon } from './icons.js';

export const $ = (id) => document.getElementById(id);
export const pad = (n) => String(n).padStart(2, '0');
export const btn = (cmd, title, content, cls = '') =>
  `<button class="${cls}" data-do="${cmd}" aria-label="${title}" title="${title}">${content}</button>`;
export const face = (i) =>
  i < 12
    ? `<span class="face" style="--x:${((i % 4) * 100) / 3}%;--y:${Math.floor(i / 4) * 50}%"></span>`
    : `<span class="face monogram">${icon('people')}</span>`;
export const season = (s) =>
  '第' + '一二三四五六七'[Math.floor((s.week - 1) / 6)] + '季 · ' + seasons[Math.floor((s.week - 1) / 6)];
export const cash = (n) => `<span class="${n < 0 ? 'red' : 'green'}">${n > 0 ? '+' : ''}${money(n)}</span>`;

const menu = [
  ['map', 'map', '城市地图'],
  ['team', 'people', '组织成员'],
  ['gang', 'deal', '帮派外交'],
  ['trade', 'case', '经营产业'],
  ['vote', 'hall', '市政选举'],
  ['law', 'police', '警局档案'],
  ['journal', 'paper', '城市日报'],
];
export function setupMap() {
  $('world').innerHTML = `<div class="city"></div>
    <svg class="outlines" viewBox="0 0 1000 700" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 155 70 174 98 169 126 182 199 157 235 135 295 157 322 185 384 156 420 172 514 143 555 109 608 92 693 112 731 70 822 54 866 0M295 157 312 192 285 226 299 253 278 282 281 325 227 377 175 371 99 413 41 395 0 428M227 377 220 426 268 469 251 500 275 531 301 534 321 580M281 325 345 354 382 349 452 395 506 378 543 423M726 210 775 224 813 199 856 216 919 194 953 211 1000 196M703 380 766 363 838 401 927 354 1000 382"/>
    </svg>
    <div id="markers"></div>`;
  $('zoom').innerHTML =
    btn('zoom:1', '放大地图', icon('plus')) +
    btn('zoom:-1', '缩小地图', icon('minus')) +
    btn('zoom:0', '地图复位', icon('center'));
  $('rail').innerHTML =
    menu
      .map(([id, ic, name]) =>
        btn(id, name, icon(ic, 24) + '<span>' + name + '</span>', id === 'map' ? 'selected' : ''),
      )
      .join('') +
    '<div class="spacer"></div>' +
    btn('help', '玩法指南', icon('help', 22) + '<span>玩法指南</span>') +
    '<a href="../../" title="返回大厅" aria-label="返回大厅">' +
    icon('exit', 22) +
    '<span>返回大厅</span></a>';
}

export function hud(s, muted) {
  const stat = (cmd, ic, name, n, cls) =>
    btn(
      cmd,
      name,
      `<i>${icon(ic, 25)}</i><span><small>${name}</small><strong>${n}</strong></span>`,
      'stat ' + cls,
    );
  $('hud').innerHTML = `
    <div class="brand"><img src="./assets/mark.svg" alt=""><h1>灰港往事<small>GREY HARBOR</small></h1></div>
    <div class="stats">
      ${stat('journal', 'time', '第 ' + pad(s.week) + ' 周', date(s.week), 'calendar')}
      ${stat('trade', 'cash', '现金', money(s.cash), s.cash < 0 ? 'red' : 'green')}
      ${stat('lots', 'flag', '地盘', count(s) + '<em> / 32</em>', 'gold')}
      ${stat('team', 'crown', '威望', s.rep, 'gold')}
      ${stat('law', 'heat', '警方关注', s.heat + '<em> / 100</em>', 'red')}
      ${stat('vote', 'hall', '影响力', s.power, 'blue political')}
    </div><div class="tools">
      ${btn('sound', muted ? '开启声音' : '关闭声音', icon(muted ? 'mute' : 'sound'))}
      ${btn('saves', '存档管理', icon('save'))}
      ${btn('settings', '游戏设置', icon('gear', 22))}
    </div>`;
}
export function drawMap(s, ui) {
  $('layers').innerHTML = [
    ['layers', '势力分布'],
    ['cash', '街区收益'],
  ]
    .map(([ic, title], i) => btn('layer:' + i, title, icon(ic, 16) + title, ui.layer === i ? 'selected' : ''))
    .join('');
  $('markers').innerHTML = districts
    .map((d, i) => {
      const lots = inDistrict(s, i);
      const mine = lots.filter((l) => l.owner === 0).length;
      const dominant = head(s, i);
      const faction = mine ? factions[0] : factions[dominant] || free;
      const total = lots.reduce((v, _, j) => v + sales(s, i * 4 + j), 0);
      const dots = lots.map((l) => `<i style="background:${(factions[l.owner] || free).color}"></i>`).join('');
      return `<button class="marker ${i === ui.area ? 'active' : ''}" data-do="area:${i}" aria-pressed="${i === ui.area}" aria-label="${d.name}，已控 ${mine} 处"
      style="--c:${faction.color};left:${d.x}%;top:${d.y}%">
      <span class="medal">${icon(d.icon, 24)}${mine ? '<b>' + icon('star', 12) + '</b>' : ''}</span>
      <span class="maplabel">${d.name}<span class="dots">${ui.layer ? money(total) : dots}</span></span>
    </button>`;
    })
    .join('');
  $('key').innerHTML = ui.layer
    ? '<span>每区 4 处地盘的周营业额合计</span>'
    : factions
        .map((f, i) => btn(i ? 'gang' : 'lots', f.name, `<i style="color:${f.color}"></i>${f.name}`))
        .join('') +
      '<span><i style="color:' +
      free.color +
      '"></i>空置</span>';
}
export function panel(s, ui) {
  const d = districts[ui.area],
    lots = inDistrict(s, ui.area);
  const mine = lots.filter((l) => l.owner === 0).length;
  const income = lots.reduce((v, l, j) => v + (l.owner === 0 ? sales(s, ui.area * 4 + j) : 0), 0);
  const story = currentStory(s);
  const pick = s.choice === null ? null : story.choices[s.choice];
  const end = s.ending !== null || s.options.length;
  $('intel').innerHTML = `
    <div class="details">
      <button class="scene" data-do="lots" aria-label="查看${d.name}地盘">
        <span class="street" style="--x:${(ui.area % 2) * 100}%;--y:${(Math.floor(ui.area / 2) * 100) / 3}%"></span>
        <span class="location"><small>${icon('pin', 14)} ${d.en}</small><strong>${d.name}</strong></span>
      </button>
      <div class="territory">
        <div><small>我的地盘</small><b>${mine} <em>/ 4</em></b></div>
        <div><small>周营业额</small><b class="green">${money(income)}</b></div>
        ${btn('lots', '管理地盘', '管理地盘' + icon('arrow', 15), 'outline')}
      </div>
      <section class="story">
        <div class="kicker"><strong><i></i>${pick ? '本周决议' : '本周事件'}</strong><small>${season(s)}<span> / </span>EP.${pad(((s.week - 1) % 6) + 1)}</small></div>
        <div class="speaker">${face(story.who)}<div><h2>${story.title}</h2><p>${icon('phone', 14)}${voices[story.who]} · ${roles[story.who]}</p></div></div>
        ${
          pick
            ? `<p class="quote resolved">${icon('check', 18)}${pick[0]}</p><p class="changes">${effects(pick[1])}</p>
          <div class="review"><p>预计本周净收入 <b>${cash(forecast(s).balance)}</b></p>
          ${s.log
            .slice(1)
            .map((m) => '<small>' + m + '</small>')
            .join('')}
          ${s.ap ? btn('lots', '安排地盘行动', '安排地盘行动' + icon('arrow', 16), 'outline') : '<small>本周行动点已用完</small>'}</div>`
            : `<p class="quote">“${story.text}”</p><div class="choices">${story.choices
                .map(([title, e], i) =>
                  btn('ask:' + i, title, `<b>${'ABC'[i]}</b>${title}${icon('arrow', 16)}`, 'choice'),
                )
                .join('')}</div>`
        }
      </section>
    </div>
    <div class="turn">
      ${btn('help', '每周可用 3 个行动点', `<span>行动点 <b>${s.ap}/3</b></span><span class="pips">${[0, 1, 2].map((i) => '<i class="' + (s.ap > i ? 'on' : '') + '"></i>').join('')}</span>`, 'energy')}
      ${btn('end', end ? '查看结局' : '结束本周', (end ? '查看结局' : '结束本周') + icon('next', 21), 'primary')}
    </div>`;
  $('news').innerHTML =
    btn('journal', '阅读灰港日报', icon('radio', 18) + '灰港日报', 'newsbrand') +
    '<button data-do="journal" class="headline">' +
    s.news.join('　 ·　 ') +
    '</button>' +
    btn('journal', '查看日报', icon('arrow', 15));
}
