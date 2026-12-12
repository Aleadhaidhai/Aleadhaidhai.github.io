import { SEAT_COUNT, formatComboSummary, cardDisplayText } from './engine.js';
import { authManager } from '../../../js/auth.js';
import { escapeHtml } from '../../shared/feedback.js';
import { dom, app } from './state.js';
import { syncBotSpeedButton, switchScreen, renderEmojiBubbles } from './ui.js';
import { cardColorClass, hintsFor, renderHand } from './hand.js';

function createPlayedCardEl(card) {
  const el = document.createElement('div');
  el.className = `played-card ${cardColorClass(card)}`;
  if (card.suit === 'joker') {
    const ch = card.value === 17 ? '大' : '小';
    el.innerHTML = `<span class="pc-joker"><span>${ch}</span><span>王</span></span><span class="pc-big-suit">${card.value === 17 ? '👑' : '🃏'}</span>`;
  } else {
    el.innerHTML = `<span class="pc-rank">${escapeHtml(card.rankLabel)}</span><span class="pc-suit">${escapeHtml(card.suitSymbol)}</span><span class="pc-big-suit">${escapeHtml(card.suitSymbol)}</span>`;
  }
  return el;
}

function renderPlayZone(container, display) {
  container.innerHTML = '';
  if (!display || display.kind === 'none') return;

  if (display.kind === 'pass') {
    const pill = document.createElement('span');
    pill.className = 'zone-speech-pill';
    pill.textContent = '不出';
    container.appendChild(pill);
    return;
  }

  if (display.kind === 'bid') {
    const pill = document.createElement('span');
    pill.className = `zone-speech-pill${display.bidScore > 0 ? ' is-bid' : ''}`;
    pill.textContent = display.bidScore > 0 ? `叫 ${display.bidScore} 分` : '不叫';
    container.appendChild(pill);
    return;
  }

  if (display.kind === 'play' && Array.isArray(display.cards)) {
    const fan = document.createElement('div');
    fan.className = 'played-fan';
    display.cards.forEach((card) => fan.appendChild(createPlayedCardEl(card)));
    container.appendChild(fan);
  }
}

function renderBottomCards(state) {
  dom.bottomCardsTray.innerHTML = '';
  const list = Array.isArray(state.bottomCardsView) && state.bottomCardsView.length === 3
    ? state.bottomCardsView
    : [null, null, null];

  list.forEach((card) => {
    const el = document.createElement('div');
    if (!card || !state.bottomRevealed) {
      el.className = 'bottom-mini-card is-back';
      el.textContent = '?';
    } else {
      el.className = `bottom-mini-card ${card.color === 'red' ? 'suit-red' : 'suit-black'}`;
      if (card.suit === 'joker') {
        el.innerHTML = `<span>${card.value === 17 ? '大' : '小'}</span><span>王</span>`;
      } else {
        el.innerHTML = `<span>${escapeHtml(card.rankLabel)}</span><span>${escapeHtml(card.suitSymbol)}</span>`;
      }
    }
    dom.bottomCardsTray.appendChild(el);
  });
}

function renderRoleBadge(el, role) {
  if (role === 'landlord') {
    el.className = 'role-badge role-landlord';
    el.textContent = '👑 地主';
  } else if (role === 'peasant') {
    el.className = 'role-badge role-peasant';
    el.textContent = '🌾 农民';
  } else {
    el.className = 'role-badge hidden';
    el.textContent = '';
  }
}

function renderOpponentPanel(prefix, player, isActive, display) {
  if (!player) return;
  const panel = dom[`${prefix}SeatPanel`];
  const avatarEl = dom[`${prefix}Avatar`];
  const nameEl = dom[`${prefix}Name`];
  const roleEl = dom[`${prefix}RoleBadge`];
  const scoreEl = dom[`${prefix}Score`];
  const countEl = dom[`${prefix}CardCount`];
  const alarmEl = dom[`${prefix}AlarmBadge`];
  const zoneEl = dom[`${prefix}PlayZone`];

  const count = Number(player.handCount ?? player.hand?.length ?? 0);
  const isAlarm = count > 0 && count <= 2;

  panel.classList.toggle('is-active', isActive);
  panel.classList.toggle('is-landlord', player.role === 'landlord');
  panel.classList.toggle('is-alarm', isAlarm);

  avatarEl.textContent = player.avatar || '🃏';
  nameEl.textContent = player.name;
  renderRoleBadge(roleEl, player.role);
  scoreEl.textContent = `${player.score >= 0 ? '+' : ''}${player.score} 分`.replace('+0 分', '0 分');
  countEl.textContent = String(count);

  alarmEl.classList.toggle('hidden', !isAlarm);
  if (isAlarm) {
    alarmEl.textContent = `剩 ${count} 张!`;
  }

  renderPlayZone(zoneEl, display);
}

export function renderLobby(state) {
  dom.resultModal.classList.add('hidden');
  dom.guestLobbyNotice.textContent = '已入座，等待房主开始发牌';
  switchScreen('lobby');
  dom.lobbyRoomCode.textContent = state.roomCode || '----';
  dom.seatCountText.textContent = `${state.players.length} / ${SEAT_COUNT}`;

  dom.lobbyModeSwitch.querySelectorAll('.mini-mode-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === state.mode);
    btn.disabled = !app.isHost;
  });

  dom.seatGrid.innerHTML = '';
  for (let i = 0; i < SEAT_COUNT; i += 1) {
    const p = state.players[i];
    const tile = document.createElement('div');
    if (!p) {
      tile.className = 'lobby-seat-tile is-empty';
      tile.innerHTML = `
        <span class="lobby-seat-avatar">🪑</span>
        <span class="lobby-seat-name">空位 ${i + 1}</span>
        <span class="lobby-seat-tag">等待加入</span>
      `;
    } else {
      tile.className = `lobby-seat-tile${p.id === app.myId ? ' is-me' : ''}`;
      const tagText = p.isHost ? '房主' : p.isBot ? '电脑' : '玩家';
      tile.innerHTML = `
        <span class="lobby-seat-avatar">${escapeHtml(p.avatar)}</span>
        <span class="lobby-seat-name">${escapeHtml(p.name)}</span>
        <span class="lobby-seat-tag">${tagText}</span>
      `;
      if (app.isHost && p.id !== app.myId) {
        const rm = document.createElement('button');
        rm.type = 'button';
        rm.className = 'lobby-remove-btn';
        rm.textContent = '✕';
        rm.setAttribute('aria-label', `移除 ${p.name}`);
        rm.dataset.removePlayer = p.id;
        tile.appendChild(rm);
      }
    }
    dom.seatGrid.appendChild(tile);
  }

  dom.hostLobbyControls.classList.toggle('hidden', !app.isHost);
  dom.guestLobbyNotice.classList.toggle('hidden', app.isHost);
  dom.addBotBtn.disabled = state.players.length >= SEAT_COUNT;
}

function renderResultModal(state) {
  const s = state.roundSummary;
  if (!s) return;

  const me = state.players.find((p) => p.id === app.myId);
  const myDelta = me ? s.deltas[me.id] || 0 : 0;
  const iWon = me && ((s.winnerSide === 'landlord' && me.role === 'landlord') || (s.winnerSide === 'peasant' && me.role === 'peasant'));

  // Record to shared Game Center cloud + local stats (deduped)
  if (app.lastRecordedRoundSeq !== state.lastEvent.seq) {
    app.lastRecordedRoundSeq = state.lastEvent.seq;
    authManager.recordGameResult({
      gameId: 'doudizhu',
      matchKey: state.matchKey || state.roomCode,
      roundNumber: s.roundNumber,
      seq: state.lastEvent.seq,
      wonRound: Boolean(iWon),
      wonMatch: false,
      pointsEarned: Math.max(0, myDelta),
    });
  }

  dom.resultTitle.textContent = s.winnerSide === 'landlord' ? '👑 地主获胜' : '🌾 农民获胜';
  dom.resultSubtitle.textContent = iWon
    ? `恭喜你赢得第 ${s.roundNumber} 局！本局得分 +${myDelta}`
    : `第 ${s.roundNumber} 局结束，本局得分 ${myDelta}`;

  const chips = [
    `<span class="result-chip">底分 ${s.baseBid}</span>`,
    `<span class="result-chip is-gold">总倍数 x${s.multiplier}</span>`,
  ];
  for (const [kind, label] of [['bomb', '炸弹'], ['rocket', '王炸']]) {
    const count = s.doublings?.filter(entry => entry === kind).length;
    if (count) chips.push(`<span class="result-chip">${label} ${count} 次 ×${2 ** count}</span>`);
  }
  if (s.springType === 'spring') {
    chips.push('<span class="result-chip is-gold">🌸 春天翻倍</span>');
  } else if (s.springType === 'anti_spring') {
    chips.push('<span class="result-chip is-gold">⚡ 反春翻倍</span>');
  }
  dom.resultMetaRow.innerHTML = chips.join('');

  dom.resultList.innerHTML = '';
  s.revealedHands.forEach((row) => {
    const isWinRow =
      (s.winnerSide === 'landlord' && row.role === 'landlord') ||
      (s.winnerSide === 'peasant' && row.role === 'peasant');
    const div = document.createElement('div');
    div.className = `result-row${isWinRow ? ' is-winner' : ''}`;
    const roleText = row.role === 'landlord' ? '👑 地主' : '🌾 农民';
    const deltaSign = row.delta >= 0 ? `+${row.delta}` : String(row.delta);
    const remHtml =
      row.remainingCards.length === 0
        ? '<span>已出完</span>'
        : row.remainingCards
            .map((c) => `<span class="rem-card-tag ${c.color === 'red' ? 'suit-red' : ''}">${escapeHtml(cardDisplayText(c))}</span>`)
            .join('');

    div.innerHTML = `
      <div class="result-row-top">
        <span class="result-player-id">${escapeHtml(row.avatar)} ${escapeHtml(row.name)} <span class="role-badge ${row.role === 'landlord' ? 'role-landlord' : 'role-peasant'}">${roleText}</span></span>
        <span class="result-delta ${row.delta >= 0 ? 'is-pos' : 'is-neg'}">${deltaSign} 分 (总 ${row.score})</span>
      </div>
      <div class="result-rem-cards">${remHtml}</div>
    `;
    dom.resultList.appendChild(div);
  });

  const canNext = app.isHost;
  dom.resultActions.classList.toggle('hidden', !canNext);
  dom.guestResultWait.classList.toggle('hidden', canNext);
  dom.nextRoundBtn.textContent = state.mode === 'single' ? '重新开局' : '再来一局';
  dom.backLobbyResultBtn.textContent = app.isSolo ? '返回斗地主大厅' : '返回房间大厅';
  dom.resultModal.classList.remove('hidden');
}

export function renderTable(state) {
  switchScreen('table');
  const myIdx = Math.max(0, state.players.findIndex((p) => p.id === app.myId));
  const me = state.players[myIdx];
  const rightIdx = (myIdx + 1) % SEAT_COUNT;
  const leftIdx = (myIdx + 2) % SEAT_COUNT;

  const hasBots = state.players.some((p) => p.isBot);
  dom.botSpeedBtn.classList.toggle('hidden', !(app.isHost && hasBots));
  syncBotSpeedButton();

  renderBottomCards(state);
  dom.hudBaseBid.textContent = state.baseBid > 0 ? String(state.baseBid) : state.highestBid > 0 ? `${state.highestBid}?` : '-';
  dom.hudMultiplier.textContent = `x${state.multiplier}`;

  if (state.multiplier > app.lastMultiplierSeen) {
    dom.hudMultiplier.parentElement.classList.remove('is-pop');
    void dom.hudMultiplier.parentElement.offsetWidth;
    dom.hudMultiplier.parentElement.classList.add('is-pop');
  }
  app.lastMultiplierSeen = state.multiplier;

  const activeIdx = state.phase === 'BIDDING' || state.phase === 'PLAYING' ? state.currentPlayerIndex : -1;
  renderOpponentPanel('left', state.players[leftIdx], activeIdx === leftIdx, state.tableDisplays?.[leftIdx]);
  renderOpponentPanel('right', state.players[rightIdx], activeIdx === rightIdx, state.tableDisplays?.[rightIdx]);

  // Self identity & play zone
  const isMyTurn = activeIdx === myIdx;
  dom.selfBar.classList.toggle('is-active', isMyTurn);
  renderRoleBadge(dom.selfRoleBadge, me.role);
  dom.selfAvatar.textContent = me.avatar || app.myAvatar;
  dom.selfName.textContent = me.name || app.myName;
  dom.selfScoreText.textContent = `${me.score >= 0 ? '+' : ''}${me.score} 分`.replace('+0 分', '0 分');
  dom.selfCountText.textContent = `余 ${me.hand.length} 张`;
  renderPlayZone(dom.selfPlayZone, state.tableDisplays?.[myIdx]);

  // Action controls
  const showBid = state.phase === 'BIDDING' && isMyTurn;
  const showPlay = state.phase === 'PLAYING' && isMyTurn;
  dom.biddingControls.classList.toggle('hidden', !showBid);
  dom.playingControls.classList.toggle('hidden', !showPlay);

  if (showBid) {
    dom.biddingControls.querySelectorAll('.bid-btn').forEach((btn) => {
      const val = Number(btn.dataset.bid);
      btn.disabled = val > 0 && val <= state.highestBid;
    });
  }

  // Turn prompt clarity
  dom.turnPrompt.classList.remove('is-my-turn', 'is-cant-beat');
  if (showBid) {
    dom.turnPrompt.textContent = state.highestBid > 0
      ? `轮到你叫分（当前最高 ${state.highestBid} 分）`
      : '轮到你叫分抢地主';
    dom.turnPrompt.classList.add('is-my-turn');
  } else if (showPlay) {
    const isFreeLead = !state.lastPlay || state.lastPlay.playerId === app.myId;
    if (isFreeLead) {
      dom.turnPrompt.textContent = '轮到你自由出牌，可单选或滑动连选';
      dom.turnPrompt.classList.add('is-my-turn');
    } else {
      const hints = hintsFor(state, me, state.lastPlay.combo);
      if (hints.length === 0) {
        dom.turnPrompt.textContent = '没有能管住上家的牌，请点不出';
        dom.turnPrompt.classList.add('is-cant-beat');
      } else {
        dom.turnPrompt.textContent = `轮到你压制 ${state.lastPlay.playerName} 的 ${formatComboSummary(state.lastPlay.combo)}`;
        dom.turnPrompt.classList.add('is-my-turn');
      }
    }
  } else {
    dom.turnPrompt.textContent = state.statusText || '对局进行中';
  }

  renderHand(state, me);
  renderEmojiBubbles();

  if (state.phase === 'ROUND_OVER') {
    renderResultModal(state);
  } else {
    dom.resultModal.classList.add('hidden');
  }
}
