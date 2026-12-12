import { COLOR_LABELS, TARGET_SCORE, getPlayableCards } from './engine.js';
import { authManager } from '../../../js/auth.js';
import { escapeHtml } from '../../shared/feedback.js';
import {
  CARD_PLAY_EVENT_KINDS, ACTIVE_TURN_PHASES, SKIP_TURN_EVENT_KINDS, POINTER_SWEEP_HIDE_MS,
  app, dom,
} from './state.js';
import { syncBotSpeedButton, renderEmojiBubblesOnly } from './ui.js';
import { hideTurnPointerImmediate, isHighImpactEvent, hideVerdictModal, showVerdictModal } from './effects.js';
import { dispatchPlayerAction } from './room.js';
import { renderHand } from './hand.js';
import { hashAngle, createCardElement, populateRecentCardsRail } from './cardsView.js';
import { stepAngleDirectional, stopLobbyPointerLoop } from './lobby.js';

export function getSkippedPlayerId(ev, state) {
  if (!ev || !state || state.phase !== 'PLAYING') return null;
  if (!SKIP_TURN_EVENT_KINDS.has(ev.kind) || !ev.targetId) return null;
  return state.players.some((p) => p.id === ev.targetId) ? ev.targetId : null;
}

function getSkipPillText(ev) {
  if (ev?.kind === 'skip' || ev?.kind === 'reverse') {
    return ev.isOpening ? '⊘ 开局跳过' : '⊘ 被跳过';
  }
  if (ev?.kind === 'draw2') {
    return ev.isOpening ? '⊘ 开局+2 跳过' : '⊘ 罚摸+2 跳过';
  }
  if (ev?.kind === 'draw4') {
    return '⊘ 罚摸+4 跳过';
  }
  if (ev?.kind === 'challenge_fail') {
    return '⊘ 罚摸+6 跳过';
  }
  return '⊘ 被跳过';
}

export function getTablePointerAngle(relStep, oppCount) {
  if (relStep === 0) return 180; // straight down toward self (6 o'clock)
  const total = oppCount + 1;
  return (180 + (relStep * 360) / total) % 360;
}

function getOpponentSeatSlot(oppIdx, oppCount) {
  const slotsByCount = {
    1: ['top'],
    2: ['left-upper', 'right-upper'],
    3: ['left', 'top', 'right'],
    4: ['left-lower', 'top-left', 'top-right', 'right-lower'],
    5: ['left-lower', 'left-upper', 'top', 'right-upper', 'right-lower'],
  };
  const list = slotsByCount[oppCount];
  return (list && list[oppIdx]) || 'top';
}

function createOpponentSeatElement(playerId) {
  const seat = document.createElement('div');
  seat.className = 'opp-seat';
  seat.dataset.playerId = playerId;
  seat.innerHTML = `
    <span class="emoji-bubble hidden"></span>
    <span class="opp-action-pill hidden"></span>
    <div class="opp-main">
      <div class="opp-top-row">
        <span class="opp-avatar"></span>
        <div class="opp-name"></div>
      </div>
      <div class="opp-bottom-row">
        <div class="opp-sub-meta">
          <span class="opp-score"></span>
          <span class="opp-next-tag hidden">下家</span>
        </div>
        <div class="opp-cards-badge">
          <span class="opp-cards-num"></span>
          <span class="opp-cards-unit">张</span>
        </div>
      </div>
    </div>
    <div class="recent-cards-rail opp-recent-rail" aria-label="最近出牌"></div>
  `;
  seat.querySelector('.emoji-bubble').setAttribute('data-bubble-for', playerId);
  seat.addEventListener('click', () => {
    if (seat.dataset.vulnerable === '1') {
      dispatchPlayerAction('CATCH_UNO');
    }
  });
  seat.addEventListener('keydown', (e) => {
    if (seat.dataset.vulnerable === '1' && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      dispatchPlayerAction('CATCH_UNO');
    }
  });
  return seat;
}

function syncOpponentSeatElement(seat, player, { isActive, isSkipped, isDealing, isOneCard, isLowCards, isVuln, isNextAfterMe, count, lastEv }) {
  seat.classList.toggle('is-active', isActive);
  seat.classList.toggle('is-skipped', Boolean(isSkipped));
  seat.classList.toggle('is-one-card', isOneCard);
  seat.classList.toggle('is-low-cards', !isOneCard && isLowCards);
  seat.classList.toggle('is-vulnerable', isVuln);

  let pillKind = '';
  let pillText = '';
  if (isSkipped) {
    pillKind = 'hit is-skip-call';
    pillText = getSkipPillText(lastEv);
  } else if (isDealing) {
    pillKind = 'dealing';
    pillText = '无牌 · 发牌中...';
  } else if (isActive) {
    pillKind = 'thinking';
    pillText = player.isBot ? '思考中...' : '出牌中...';
  } else if (lastEv && lastEv.targetId === player.id && lastEv.targetTag) {
    pillKind = 'hit';
    pillText = SKIP_TURN_EVENT_KINDS.has(lastEv.kind) ? getSkipPillText(lastEv) : lastEv.targetTag;
  } else if (
    lastEv &&
    lastEv.actorId === player.id &&
    lastEv.actorTag &&
    lastEv.kind !== 'play' &&
    lastEv.kind !== 'uno'
  ) {
    pillKind = isHighImpactEvent(lastEv) ? 'skill' : 'acted';
    pillText = lastEv.actorTag;
  }

  const pillEl = seat.querySelector('.opp-action-pill');
  const nextPillKey = pillText ? `${pillKind}|${pillText}` : '';
  if (pillEl.dataset.pillKey !== nextPillKey) {
    pillEl.dataset.pillKey = nextPillKey;
    if (pillText) {
      pillEl.textContent = pillText;
      pillEl.className = 'opp-action-pill hidden';
      void pillEl.offsetWidth;
      pillEl.className = `opp-action-pill ${pillKind}`;
    } else {
      pillEl.textContent = '';
      pillEl.className = 'opp-action-pill hidden';
    }
  }

  seat.querySelector('.opp-avatar').textContent = player.avatar;
  seat.querySelector('.opp-name').textContent = player.name;
  seat.querySelector('.opp-score').textContent = `${player.score}分`;
  seat.querySelector('.opp-next-tag').classList.toggle('hidden', !isNextAfterMe);
  const badgeEl = seat.querySelector('.opp-cards-badge');
  badgeEl.setAttribute('aria-label', `剩余 ${count} 张`);
  seat.querySelector('.opp-cards-num').textContent = String(count);
  populateRecentCardsRail(seat.querySelector('.opp-recent-rail'), player.playedHistory);

  const canCatch = isVuln && player.id !== app.myId;
  seat.dataset.vulnerable = canCatch ? '1' : '0';
  if (canCatch) {
    seat.title = '点击抓漏喊 UNO (+2)';
    seat.setAttribute('role', 'button');
    seat.setAttribute('tabindex', '0');
  } else {
    seat.removeAttribute('title');
    seat.removeAttribute('role');
    seat.removeAttribute('tabindex');
  }
}

export function renderTable(state) {
  stopLobbyPointerLoop();
  const myIndex = state.players.findIndex((p) => p.id === app.myId);
  const me = state.players[myIndex];
  const isActiveTurnPhase = ACTIVE_TURN_PHASES.has(state.phase);
  const isSkipHolding = Boolean(app.skipHoldTargetId && app.skipHoldSeq === state.seq);
  const skippedIdx = isSkipHolding
    ? state.players.findIndex((p) => p.id === app.skipHoldTargetId)
    : -1;
  const isDrawHolding = Boolean(app.drawHoldDrawerId && app.drawHoldSeq === state.seq);
  const drawHoldIdx = isDrawHolding
    ? state.players.findIndex((p) => p.id === app.drawHoldDrawerId)
    : -1;
  const isReverseHolding = Boolean(app.reverseHoldSeq === state.seq);
  const isMyTurn = myIndex === state.currentPlayerIndex;
  const isMyTurnInteractive =
    isMyTurn && !app.handoffSettling && !isSkipHolding && !isDrawHolding && !isReverseHolding;
  const checkState = { ...state, discardPile: state.discardTop || [] };
  const lastEv = state.lastEvent || null;

  // HUD
  dom.tableModeLabel.textContent = `第${state.roundNumber}局`;
  const hasBots = state.players.some((p) => p.isBot);
  dom.botSpeedBtn.classList.toggle('hidden', !(app.isHost && hasBots));
  syncBotSpeedButton();

  // Opponents arranged in spatial clockwise arch after me (reuse DOM nodes so frame transitions run smoothly)
  const n = state.players.length;
  const oppCount = Math.max(0, n - 1);
  dom.opponentsArea.dataset.oppCount = String(oppCount);
  if (dom.tableArena) {
    dom.tableArena.dataset.oppCount = String(oppCount);
  }
  dom.tableScreen.dataset.oppRows = oppCount >= 5 ? '2' : '1';
  const nextAfterMeIdx = n > 1 && myIndex !== -1 ? (myIndex + state.direction + n) % n : -1;

  const oppEntries = [];
  for (let step = 1; step < n; step++) {
    const idx = (myIndex + step) % n;
    oppEntries.push({ idx, player: state.players[idx] });
  }

  const existingSeats = Array.from(dom.opponentsArea.children);
  const canReuseSeats =
    existingSeats.length === oppEntries.length &&
    existingSeats.every((el, i) => el.dataset.playerId === oppEntries[i].player.id);

  if (!canReuseSeats) {
    dom.opponentsArea.innerHTML = '';
  }

  oppEntries.forEach(({ idx, player: p }, i) => {
    const isSkipped = isSkipHolding && p.id === app.skipHoldTargetId;
    const isDealingThisSeat = isDrawHolding && p.id === app.drawHoldDrawerId;
    const isActive =
      isDealingThisSeat ||
      (idx === state.currentPlayerIndex &&
        isActiveTurnPhase &&
        !isSkipHolding &&
        !isDrawHolding &&
        !isReverseHolding &&
        app.turnReboundPlayerId !== p.id);
    const isVuln = state.unoVulnerablePlayerId === p.id;
    const isNextAfterMe = n > 2 && idx === nextAfterMeIdx;
    const rawCount = p.handCount;
    const count = isDealingThisSeat ? Math.max(0, rawCount - 1) : rawCount;
    const isOneCard = count === 1;
    const isLowCards = count === 2;

    const seat = canReuseSeats ? existingSeats[i] : createOpponentSeatElement(p.id);
    seat.dataset.seatSlot = getOpponentSeatSlot(i, oppCount);
    syncOpponentSeatElement(seat, p, {
      isActive,
      isSkipped,
      isDealing: isDealingThisSeat,
      isOneCard,
      isLowCards,
      isVuln,
      isNextAfterMe,
      count,
      lastEv,
    });
    if (!canReuseSeats) {
      dom.opponentsArea.appendChild(seat);
    }
  });

  // Orbit Ring, Rotating Turn Compass, Direction & Current Color
  const colorKey = state.currentColor || 'neutral';
  const shownDir = app.reverseStage ? app.compassDisplayDirection : state.direction;
  const dirClass = shownDir === 1 ? 'dir-cw' : 'dir-ccw';
  const stageCls =
    app.reverseStage === 'zoom'
      ? ' reverse-stage-zoom'
      : app.reverseStage === 'flip'
        ? ' reverse-stage-flip'
        : '';
  dom.orbitRing.className = `orbit-ring color-${colorKey}`;
  if (dom.turnCompass) {
    dom.turnCompass.className = `turn-compass ${dirClass} color-${colorKey}${stageCls}`;
  }
  if (dom.turnPointerGroup) {
    if (!isActiveTurnPhase || myIndex === -1 || n < 2) {
      hideTurnPointerImmediate(true);
    } else if (isReverseHolding) {
      hideTurnPointerImmediate(false);
    } else {
      const pointerIdx =
        isSkipHolding && skippedIdx !== -1
          ? skippedIdx
          : isDrawHolding && drawHoldIdx !== -1
            ? drawHoldIdx
            : state.currentPlayerIndex;
      const nextTargetPlayer = state.players[pointerIdx];
      const nextTargetId = nextTargetPlayer ? nextTargetPlayer.id : null;

      if (nextTargetId && nextTargetId !== app.pointerTargetId) {
        let fromIdx = -1;
        if (app.pointerTargetId) {
          fromIdx = state.players.findIndex((p) => p.id === app.pointerTargetId);
        } else if (lastEv?.isOpening && state.dealerIndex !== undefined) {
          fromIdx =
            lastEv.kind === 'reverse' && n > 2 && state.dealerIndex === pointerIdx
              ? (state.dealerIndex + 1) % n
              : state.dealerIndex;
        } else if (lastEv?.actorId) {
          fromIdx = state.players.findIndex((p) => p.id === lastEv.actorId);
        }

        const hasOrigin = fromIdx !== -1 && fromIdx !== pointerIdx;
        if (!app.pointerVisible && hasOrigin) {
          const fromRel = (fromIdx - myIndex + n) % n;
          const fromNorm = getTablePointerAngle(fromRel, oppCount);
          app.tablePointerDeg = stepAngleDirectional(app.tablePointerDeg, fromNorm, state.direction);
          dom.turnPointerGroup.classList.add('no-sweep');
          dom.turnPointerGroup.style.transform = `rotate(${app.tablePointerDeg}deg)`;
          if (dom.turnCompass) void dom.turnCompass.offsetWidth;
          dom.turnPointerGroup.classList.remove('no-sweep');
        }

        const toRel = (pointerIdx - myIndex + n) % n;
        const targetDeg = getTablePointerAngle(toRel, oppCount);
        app.tablePointerDeg = stepAngleDirectional(app.tablePointerDeg, targetDeg, state.direction);
        app.pointerTargetId = nextTargetId;
        if (app.pointerHideTimer) {
          clearTimeout(app.pointerHideTimer);
          app.pointerHideTimer = null;
        }

        if (hasOrigin || isSkipHolding || app.pointerVisible) {
          app.pointerVisible = true;
          dom.turnPointerGroup.classList.add('is-visible');
          dom.turnPointerGroup.classList.toggle('is-skip-hold', isSkipHolding);
          dom.turnPointerGroup.style.transform = `rotate(${app.tablePointerDeg}deg)`;
          if (!isSkipHolding) {
            app.pointerHideTimer = setTimeout(() => {
              app.pointerHideTimer = null;
              app.pointerVisible = false;
              dom.turnPointerGroup?.classList.remove('is-visible', 'is-skip-hold');
            }, POINTER_SWEEP_HIDE_MS);
          }
        } else {
          dom.turnPointerGroup.style.transform = `rotate(${app.tablePointerDeg}deg)`;
          dom.turnPointerGroup.classList.remove('is-visible', 'is-skip-hold');
        }
      } else {
        if (isSkipHolding && !app.pointerVisible) {
          if (app.pointerHideTimer) {
            clearTimeout(app.pointerHideTimer);
            app.pointerHideTimer = null;
          }
          app.pointerVisible = true;
        }
        dom.turnPointerGroup.style.transform = `rotate(${app.tablePointerDeg}deg)`;
        dom.turnPointerGroup.classList.toggle('is-visible', app.pointerVisible);
        dom.turnPointerGroup.classList.toggle('is-skip-hold', isSkipHolding && app.pointerVisible);
      }
    }
  }
  dom.directionBadge.textContent = shownDir === 1 ? '顺时针 ↻' : '逆时针 ↺';
  dom.activeColorBadge.className = `color-badge ${colorKey}`;
  dom.activeColorName.textContent = state.currentColor
    ? `当前${COLOR_LABELS[state.currentColor]}`
    : '等待选色';

  // Draw Pile
  const playableCards = me ? getPlayableCards(checkState, myIndex) : [];
  const canDraw = isMyTurnInteractive && state.phase === 'PLAYING';
  dom.drawPileBtn.disabled = !canDraw;
  dom.drawPileBtn.classList.toggle('must-draw', canDraw && playableCards.length === 0);
  dom.drawCountTag.textContent = `摸牌 ${state.drawPileCount}`;

  // Discard Pile stack
  dom.discardStack.innerHTML = '';
  const topStack = state.discardTop || [];
  const shouldAnimateTop = Boolean(
    lastEv &&
    lastEv.seq !== app.justAnimatedEventSeq &&
    CARD_PLAY_EVENT_KINDS.has(lastEv.kind) &&
    (!lastEv.playedCard || lastEv.isOpening)
  );
  if (shouldAnimateTop && lastEv) {
    app.justAnimatedEventSeq = lastEv.seq;
  }
  topStack.forEach((card, i) => {
    const el = createCardElement(card, 'card-md');
    const isLatest = i === topStack.length - 1;
    const angle = isLatest ? Math.round(hashAngle(card.id) * 0.5) : hashAngle(card.id);
    const shiftX = (i - (topStack.length - 1)) * 2;
    el.style.setProperty('--card-x', `${shiftX}px`);
    el.style.setProperty('--card-rot', `${angle}deg`);
    if (isLatest && shouldAnimateTop) {
      el.classList.add('card-landing');
    }
    dom.discardStack.appendChild(el);
  });

  // Persistent recent action feed & history popover (large text, never overwritten by your-turn prompt)
  dom.lastActionText.textContent = lastEv?.text || state.statusText || '准备发牌';
  const isSkillEvent = isHighImpactEvent(lastEv);
  const accentCls = state.currentColor ? `accent-${state.currentColor}` : '';
  const shouldFlashBar = Boolean(lastEv && lastEv.seq !== app.justFlashedActionSeq);
  dom.lastActionBar.className = `last-action-bar ${accentCls}${isSkillEvent ? ' accent-skill' : ''}`;
  if (shouldFlashBar && lastEv) {
    app.justFlashedActionSeq = lastEv.seq;
    void dom.lastActionBar.offsetWidth;
    dom.lastActionBar.classList.add('action-bar-flash');
  }
  const logs = (state.recentLogs || []).slice().reverse();
  if (logs.length === 0) {
    dom.historyPopover.innerHTML = `<div class="history-title">本局出牌记录</div><div class="history-item">暂无记录</div>`;
  } else {
    dom.historyPopover.innerHTML =
      `<div class="history-title">最近 ${logs.length} 步出牌记录</div>` +
      logs
        .map(
          (entry, idx) =>
            `<div class="history-item${idx === 0 ? ' latest' : ''}">${idx === 0 ? '最新：' : ''}${escapeHtml(entry.text)}</div>`
        )
        .join('');
  }

  // Turn Banner & Action Buttons
  const activePlayer = state.players[state.currentPlayerIndex];
  if (isSkipHolding && skippedIdx !== -1) {
    const skippedPlayer = state.players[skippedIdx];
    const skippedLabel = skippedPlayer.id === app.myId ? '你' : skippedPlayer.name;
    const nextLabel = activePlayer ? (activePlayer.id === app.myId ? '你' : activePlayer.name) : '';
    const isPenaltySkip = Boolean(
      lastEv &&
      (lastEv.kind === 'draw2' || lastEv.kind === 'draw4' || lastEv.kind === 'challenge_fail')
    );
    dom.turnBanner.textContent = isPenaltySkip
      ? `⊘ ${skippedLabel} 罚摸并跳过，即将轮到 ${nextLabel}...`
      : `⊘ ${skippedLabel} 被跳过回合，即将轮到 ${nextLabel}...`;
    dom.turnBanner.classList.remove('my-turn', 'deal-announcing');
    dom.turnBanner.classList.add('skip-announcing');
  } else if (isDrawHolding && drawHoldIdx !== -1) {
    const drawer = state.players[drawHoldIdx];
    dom.turnBanner.textContent =
      drawer.id === app.myId
        ? '无牌可出，正在从牌堆为你发牌...'
        : `${drawer.name} 无牌可出，正在从牌堆发牌...`;
    dom.turnBanner.classList.remove('my-turn', 'skip-announcing');
    dom.turnBanner.classList.add('deal-announcing');
  } else if (isReverseHolding) {
    dom.turnBanner.textContent =
      app.reverseStage === 'flip'
        ? shownDir === 1
          ? '⇄ 旋转方向已反转，改为顺时针 ↻'
          : '↺ 旋转方向已反转，改为逆时针 ↺'
        : '⇄ 打出反转牌，即将转换出牌方向...';
    dom.turnBanner.classList.remove('my-turn', 'deal-announcing');
    dom.turnBanner.classList.add('skip-announcing');
  } else {
    dom.turnBanner.classList.remove('skip-announcing', 'deal-announcing');
    if (isMyTurn && state.phase === 'PLAYING' && playableCards.length === 0) {
      if (state.unoVulnerablePlayerId && state.unoVulnerablePlayerId !== app.myId) {
        dom.turnBanner.textContent = '无牌可出，可先点抓漏，即将自动发牌...';
      } else if (app.handoffSettling) {
        dom.turnBanner.textContent = '无牌可出，即将从牌堆为你发牌...';
      } else {
        dom.turnBanner.textContent = '无牌可出，可点摸牌堆或稍候自动发牌...';
      }
      dom.turnBanner.classList.remove('my-turn');
    } else if (isMyTurn && state.phase === 'PLAYING' && app.handoffSettling) {
      dom.turnBanner.textContent = '对手已出牌，即将轮到你...';
      dom.turnBanner.classList.remove('my-turn');
    } else if (isMyTurn && state.phase === 'PLAYING') {
      dom.turnBanner.textContent = '轮到你出牌，点击高亮手牌';
      dom.turnBanner.classList.add('my-turn');
    } else if (isMyTurn && state.phase === 'DRAWN_DECISION') {
      dom.turnBanner.textContent = '已摸到可出牌，点击高亮新牌打出或结束回合';
      dom.turnBanner.classList.add('my-turn');
    } else if (isMyTurn && state.phase === 'OPENING_WILD_COLOR') {
      dom.turnBanner.textContent = '开局翻出变色牌，请选择起始颜色';
      dom.turnBanner.classList.add('my-turn');
    } else if (isMyTurn && state.phase === 'WILD4_CHALLENGE') {
      dom.turnBanner.textContent = '对手打出王牌 +4，请选择是否质疑';
      dom.turnBanner.classList.add('my-turn');
    } else if (activePlayer) {
      dom.turnBanner.textContent = activePlayer.isBot
        ? `轮到 ${activePlayer.name} 思考出牌...`
        : `等待 ${activePlayer.name} 行动`;
      dom.turnBanner.classList.remove('my-turn');
    } else {
      dom.turnBanner.textContent = state.statusText || '';
      dom.turnBanner.classList.remove('my-turn');
    }
  }

  dom.passDrawnBtn.classList.toggle(
    'hidden',
    !(isMyTurn && state.phase === 'DRAWN_DECISION' && !isDrawHolding)
  );

  const canPreCallUno =
    me &&
    me.hand.length === 2 &&
    isMyTurn &&
    !isSkipHolding &&
    !isDrawHolding &&
    !isReverseHolding &&
    (state.phase === 'PLAYING' || state.phase === 'DRAWN_DECISION') &&
    !me.unoArmed &&
    playableCards.length > 0;
  const isSelfVulnerable = me && me.hand.length === 1 && state.unoVulnerablePlayerId === me.id;
  dom.unoCallBtn.classList.toggle('hidden', !(canPreCallUno || isSelfVulnerable));
  dom.unoCallBtn.classList.toggle('urgent', Boolean(isSelfVulnerable));
  dom.unoCallBtn.textContent = isSelfVulnerable ? '快喊 UNO!' : '预喊 UNO';

  const canCatchOpponent =
    Boolean(state.unoVulnerablePlayerId) && state.unoVulnerablePlayerId !== app.myId;
  const culprit = canCatchOpponent
    ? state.players.find((p) => p.id === state.unoVulnerablePlayerId)
    : null;
  dom.catchUnoBtn.classList.toggle('hidden', !canCatchOpponent);
  if (canCatchOpponent) {
    dom.catchUnoBtn.textContent = `抓 ${culprit ? culprit.name : ''} 漏喊 +2`;
  }

  // Self Bar & Hand Cards
  if (me) {
    const isSelfSkipped = isSkipHolding && app.skipHoldTargetId === me.id;
    const isSelfDealing = isDrawHolding && app.drawHoldDrawerId === me.id;
    const selfShownCount = isSelfDealing ? Math.max(0, me.hand.length - 1) : me.hand.length;
    const isSelfActive =
      isSelfDealing ||
      (isMyTurn &&
        isActiveTurnPhase &&
        !isSkipHolding &&
        !isDrawHolding &&
        !isReverseHolding &&
        app.optimisticTurnEndedSeq !== state.seq &&
        app.turnReboundPlayerId !== me.id);
    dom.selfBar.classList.toggle('is-active', isSelfActive);
    dom.selfBar.classList.toggle('is-skipped', isSelfSkipped);
    dom.selfBar.classList.toggle('is-one-card', selfShownCount === 1);
    if (dom.selfSkipTag) {
      dom.selfSkipTag.classList.toggle('hidden', !isSelfSkipped);
      if (isSelfSkipped) {
        dom.selfSkipTag.textContent = getSkipPillText(lastEv);
      }
    }
    dom.selfAvatar.textContent = me.avatar;
    dom.selfName.textContent = me.name;
    populateRecentCardsRail(dom.selfRecentRail, me.playedHistory);
    dom.selfScoreText.textContent = state.mode === 'points500' ? `${me.score} / ${TARGET_SCORE}` : `${me.score} 分`;
    dom.selfCountText.innerHTML = `<span class="self-count-label">余牌</span><span class="self-count-num">${selfShownCount}</span><span class="self-count-unit">张</span>`;
    dom.selfCountText.classList.toggle('is-one-card', selfShownCount === 1);
    dom.selfCountText.classList.toggle('is-low-cards', selfShownCount === 2);
    dom.selfUnoTag.classList.toggle('hidden', !(me.unoArmed || (me.hand.length === 1 && me.unoSafe)));
    dom.selfUnoTag.textContent = me.unoArmed ? '已预喊 UNO' : 'UNO';
    dom.sortHandBtn.classList.toggle('active', app.sortHand);

    renderHand(state, me, myIndex, isMyTurnInteractive, isSelfDealing, checkState);
  }
  // Opening Wild Color Picker Modal
  if (isMyTurn && state.phase === 'OPENING_WILD_COLOR') {
    app.pendingOpeningWild = true;
    app.pendingWildCard = null;
    dom.colorModalTitle.textContent = '开局变色牌：选择起始颜色';
    dom.wildBluffWarning.classList.add('hidden');
    dom.cancelColorBtn.classList.add('hidden');
    dom.colorModal.classList.remove('hidden');
  } else if (app.pendingOpeningWild) {
    app.pendingOpeningWild = false;
    dom.colorModal.classList.add('hidden');
  }
  if (
    app.pendingWildCard &&
    (!isMyTurn || (state.phase !== 'PLAYING' && state.phase !== 'DRAWN_DECISION'))
  ) {
    app.pendingWildCard = null;
    dom.colorModal.classList.add('hidden');
  }

  // Wild +4 Challenge Modal (for victim only, after brief 1.2s landing reveal)
  const showWild4 =
    state.phase === 'WILD4_CHALLENGE' &&
    state.pendingWild4 &&
    state.pendingWild4.victimId === app.myId &&
    app.wild4DelayPendingSeq !== state.seq;
  dom.wild4Modal.classList.toggle('hidden', !showWild4);
  if (showWild4) {
    const pw = state.pendingWild4;
    const prevName = COLOR_LABELS[pw.previousColor] || '上一轮颜色';
    const nextName = COLOR_LABELS[pw.chosenColor] || '新颜色';
    dom.wild4Desc.textContent = `${pw.sourceName} 打出王牌 +4 并指定${nextName}。若你怀疑对方手中有${prevName}牌，可以发起质疑查验手牌。`;
  }

  // Challenge Verdict Proof Notice (auto-dismisses after pace-aware reading window)
  const cr = state.lastChallengeResult;
  if (
    cr &&
    cr.challenged && cr.victimId === app.myId &&
    state.phase !== 'ROUND_OVER' &&
    state.phase !== 'MATCH_OVER'
  ) {
    if (cr.id !== app.lastVerdictIdSeen) {
      app.lastVerdictIdSeen = cr.id;
      showVerdictModal(cr);
    }
  } else if (app.activeVerdictId || !dom.verdictModal.classList.contains('hidden')) {
    hideVerdictModal();
  }

  // Round / Match Settlement Modal
  const isOver =
    (state.phase === 'ROUND_OVER' || state.phase === 'MATCH_OVER') &&
    state.roundSummary &&
    app.resultDelayPendingSeq !== state.seq;
  dom.resultModal.classList.toggle('hidden', !isOver);
  if (isOver) {
    renderResultModal(state);
  }

  renderEmojiBubblesOnly();
}

function renderResultModal(state) {
  const sum = state.roundSummary;
  const mySeat = state.players.find((p) => p.id === app.myId);
  if (mySeat && sum && app.lastRecordedRoundSeq !== state.lastEvent.seq) {
    app.lastRecordedRoundSeq = state.lastEvent.seq;
    const wonRound = sum.winnerId === app.myId;
    const wonMatch = Boolean(sum.isMatchWin && wonRound);
    const pointsEarned = wonRound ? Number(sum.roundPoints) || 0 : 0;
    authManager.recordRoundResult({
      matchKey: state.matchKey || state.roomCode,
      roundNumber: sum.roundNumber || 1,
      seq: state.lastEvent.seq,
      wonRound,
      wonMatch,
      pointsEarned,
    });
  }
  if (sum.isMatchWin) {
    dom.resultTitle.textContent = `${sum.winnerName} 获得最终胜利`;
    dom.resultSubtitle.textContent =
      state.mode === 'single'
        ? `本局赢得 ${sum.roundPoints} 分`
        : `第 ${sum.roundNumber} 局赢下 ${sum.roundPoints} 分，累计 ${sum.winnerTotalScore} 分达成 500 分目标`;
  } else {
    dom.resultTitle.textContent = `第 ${sum.roundNumber} 局：${sum.winnerName} 获胜`;
    dom.resultSubtitle.textContent = `本局获得对手剩余手牌 ${sum.roundPoints} 分，累计 ${sum.winnerTotalScore} / ${TARGET_SCORE} 分`;
  }

  const sortedPlayers = [...state.players].sort((a, b) => b.score - a.score);
  dom.leaderboardList.innerHTML = '';
  sortedPlayers.forEach((p) => {
    const bd = sum.breakdown.find((x) => x.id === p.id);
    const pct = Math.min(100, Math.round((p.score / TARGET_SCORE) * 100));
    const row = document.createElement('div');
    row.className = `lb-row${p.id === sum.winnerId ? ' winner' : ''}`;
    const subText =
      p.id === sum.winnerId
        ? `本局最先出完手牌，加 ${sum.roundPoints} 分`
        : `剩余 ${bd?.remainingCount || 0} 张，贡献 ${bd?.pointsContributed || 0} 分`;
    row.innerHTML = `
      <div class="lb-head">
        <span class="lb-player">${escapeHtml(p.avatar)} ${escapeHtml(p.name)}</span>
        <span class="lb-score">${p.score} 分</span>
      </div>
      ${state.mode === 'points500' ? `<div class="lb-bar"><div class="lb-bar-fill" style="width:${pct}%"></div></div>` : ''}
      <div class="lb-sub">${subText}</div>
    `;
    dom.leaderboardList.appendChild(row);
  });

  if (app.isHost) {
    dom.resultActions.classList.remove('hidden');
    dom.guestResultWait.classList.add('hidden');
    dom.nextRoundBtn.textContent = sum.isMatchWin ? '再来一场' : '开始下一局';
    dom.backLobbyResultBtn.textContent = app.isSolo ? '返回首页' : '返回房间大厅';
  } else {
    dom.resultActions.classList.add('hidden');
    dom.guestResultWait.classList.remove('hidden');
    dom.guestResultWait.textContent = sum.isMatchWin
      ? '等待房主开启新比赛'
      : '等待房主开始下一局';
  }
}
