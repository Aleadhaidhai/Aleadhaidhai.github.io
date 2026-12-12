import { COLOR_LABELS } from './engine.js';
import { sfx } from '../../../js/sfx.js';
import { prefersReducedMotion } from '../../shared/feedback.js';
import {
  CARD_SHOWCASE_GLOW, IMPACT_EVENT_KINDS, CARD_PLAY_SHOWCASE_MS, DRAW_DEAL_FLIGHT_MS,
  app, dom,
} from './state.js';
import { getBotPace } from './ui.js';
import { hashAngle, createCardElement } from './cardsView.js';

export function clearActiveFlights() {
  for (const cleanup of Array.from(app.activeFlightCleanups)) {
    cleanup(false);
  }
  app.activeFlightCleanups.clear();
  if (dom.cardFlightLayer) {
    dom.cardFlightLayer.innerHTML = '';
  }
}

export function clearDrawHoldState() {
  if (app.drawHoldTimer) {
    clearTimeout(app.drawHoldTimer);
    app.drawHoldTimer = null;
  }
  app.drawHoldDrawerId = null;
  app.drawHoldSeq = -1;
}

export function clearReverseAnimState(syncDir = null) {
  if (Array.isArray(app.reverseTimers)) {
    app.reverseTimers.forEach((id) => clearTimeout(id));
    app.reverseTimers = [];
  }
  app.reverseStage = '';
  app.reverseHoldSeq = -1;
  dom.turnCompass?.classList.remove('reverse-stage-zoom', 'reverse-stage-flip', 'reverse-flash');
  dom.compassReverseLabel?.classList.add('hidden');
  dom.directionBadge?.classList.remove('badge-flip-pop');
  if (syncDir === 1 || syncDir === -1) {
    app.compassDisplayDirection = syncDir;
    app.lastDirectionSeen = syncDir;
  }
}

export function pulseBadgeReceiving(playerId) {
  let target = null;
  if (playerId === app.myId) {
    target = dom.selfCountText;
  } else {
    const seatEl = findOpponentSeatElement(playerId);
    target = seatEl ? seatEl.querySelector('.opp-cards-badge') : null;
  }
  if (!target) return;
  target.classList.remove('badge-receiving');
  void target.offsetWidth;
  target.classList.add('badge-receiving');
  setTimeout(() => target.classList.remove('badge-receiving'), 400);
}

export function hideTurnPointerImmediate(resetTarget = true) {
  if (app.pointerHideTimer) {
    clearTimeout(app.pointerHideTimer);
    app.pointerHideTimer = null;
  }
  app.pointerVisible = false;
  if (resetTarget) {
    app.pointerTargetId = null;
  }
  dom.turnPointerGroup?.classList.remove('is-visible', 'is-skip-hold', 'no-sweep');
}

function findOpponentSeatElement(playerId) {
  if (!dom.opponentsArea || !playerId) return null;
  const seats = dom.opponentsArea.querySelectorAll('.opp-seat');
  for (const el of seats) {
    if (el.dataset.playerId === playerId) return el;
  }
  return null;
}

function triggerDiscardImpact() {
  if (!dom.discardStack) return;
  dom.discardStack.classList.remove('pile-impact');
  void dom.discardStack.offsetWidth;
  dom.discardStack.classList.add('pile-impact');
  setTimeout(() => {
    dom.discardStack?.classList.remove('pile-impact');
  }, 380);
}

export function launchCardPlayAnimation(ev) {
  if (prefersReducedMotion() || !dom.cardFlightLayer || !dom.discardStack || !ev?.playedCard) {
    return;
  }
  const actorId = ev.actorId || ev.winnerId;
  const destRect = dom.discardStack.getBoundingClientRect();
  if (!destRect || destRect.width === 0 || destRect.height === 0) return;

  let originRect = null;
  let seatEl = null;
  if (actorId === app.myId) {
    const saved = app.lastPlayedOrigin;
    if (saved && saved.cardId === ev.playedCard.id && Date.now() - saved.ts < 15000) {
      originRect = saved.rect;
      app.lastPlayedOrigin = null;
    } else if (dom.handScroll) {
      originRect = dom.handScroll.getBoundingClientRect();
    }
  } else {
    seatEl = findOpponentSeatElement(actorId);
    if (seatEl) {
      const anchor = seatEl.querySelector('.opp-cards-badge') || seatEl;
      originRect = anchor.getBoundingClientRect();
      seatEl.classList.remove('is-throwing');
      void seatEl.offsetWidth;
      seatEl.classList.add('is-throwing');
      const throwingSeat = seatEl;
      setTimeout(() => throwingSeat.classList.remove('is-throwing'), 650);
    }
  }

  if (!originRect || originRect.width === 0 || originRect.height === 0) return;

  const landedEl = dom.discardStack.lastElementChild;
  if (landedEl) {
    landedEl.classList.add('flight-pending');
  }

  const flyer = createCardElement(ev.playedCard, 'card-md');
  flyer.classList.add('flying-card', 'is-play-showcase');
  if (
    ev.playedCard.color === 'wild' &&
    ev.playedCard.chosenColor &&
    COLOR_LABELS[ev.playedCard.chosenColor]
  ) {
    const wildTag = document.createElement('span');
    wildTag.className = `flying-wild-tag tag-${ev.playedCard.chosenColor}`;
    wildTag.textContent = `改${COLOR_LABELS[ev.playedCard.chosenColor]}`;
    flyer.appendChild(wildTag);
  }
  flyer.style.left = `${destRect.left}px`;
  flyer.style.top = `${destRect.top}px`;
  flyer.style.width = `${destRect.width}px`;
  flyer.style.height = `${destRect.height}px`;
  flyer.style.setProperty('--card-w', `${destRect.width}px`);
  flyer.style.setProperty('--card-h', `${destRect.height}px`);
  dom.cardFlightLayer.appendChild(flyer);

  const arenaEl = dom.orbitRing || dom.tableArena || dom.tableScreen;
  const arenaRect =
    arenaEl && typeof arenaEl.getBoundingClientRect === 'function'
      ? arenaEl.getBoundingClientRect()
      : null;
  const centerX =
    arenaRect && arenaRect.width > 0
      ? arenaRect.left + arenaRect.width / 2
      : ((typeof window !== 'undefined' && window.innerWidth) || 390) / 2;
  const centerY =
    arenaRect && arenaRect.height > 0
      ? arenaRect.top + arenaRect.height / 2
      : ((typeof window !== 'undefined' && window.innerHeight) || 844) * 0.44;

  const destCx = destRect.left + destRect.width / 2;
  const destCy = destRect.top + destRect.height / 2;
  const startDx = originRect.left + originRect.width / 2 - destCx;
  const startDy = originRect.top + originRect.height / 2 - destCy;
  const midDx = centerX - destCx;
  const midDy = centerY - destCy;

  const targetShowcaseW = Math.min(188, Math.max(126, destRect.width * 1.75));
  const showcaseScale = Number(
    Math.min(2.05, Math.max(1.58, targetShowcaseW / destRect.width)).toFixed(3)
  );
  const peakScale = Number((showcaseScale * 1.05).toFixed(3));
  const startScale = actorId === app.myId ? 0.92 : 0.56;
  const startRot = startDx < -20 ? -16 : startDx > 20 ? 16 : -6;
  const tiltRot = startDx < -20 ? -3 : startDx > 20 ? 3 : -2;
  const targetRot = Math.round(hashAngle(ev.playedCard.id) * 0.5);
  const auraKey =
    ev.playedCard.color === 'wild' ? ev.playedCard.chosenColor : ev.playedCard.color;
  const glowColor = CARD_SHOWCASE_GLOW[auraKey] || 'rgba(255, 232, 130, 0.76)';

  let done = false;
  let anim = null;
  let fallbackTimer = null;

  const finish = (fromFinish = true) => {
    if (done) return;
    done = true;
    if (fallbackTimer) {
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    if (!fromFinish && anim) {
      try {
        anim.cancel();
      } catch {
        // ignore
      }
    }
    flyer.remove();
    if (landedEl && landedEl.isConnected) {
      landedEl.classList.remove('flight-pending');
    }
    app.activeFlightCleanups.delete(finish);
    if (fromFinish) {
      triggerDiscardImpact();
      sfx.play('discard_land');
    }
  };

  app.activeFlightCleanups.add(finish);

  if (typeof flyer.animate !== 'function') {
    finish(true);
    return;
  }

  anim = flyer.animate(
    [
      {
        offset: 0,
        opacity: 0.94,
        transform: `translate(${startDx}px, ${startDy}px) scale(${startScale}) rotate(${startRot}deg)`,
        boxShadow: '0 10px 22px rgba(0, 0, 0, 0.44)',
      },
      {
        offset: 0.34,
        opacity: 1,
        transform: `translate(${midDx}px, ${midDy - 4}px) scale(${peakScale}) rotate(${tiltRot}deg)`,
        boxShadow: `0 0 0 3.5px rgba(255, 255, 255, 0.96), 0 0 34px ${glowColor}, 0 26px 48px rgba(0, 0, 0, 0.68)`,
      },
      {
        offset: 0.65,
        opacity: 1,
        transform: `translate(${midDx}px, ${midDy - 6}px) scale(${showcaseScale}) rotate(0deg)`,
        boxShadow: `0 0 0 3px rgba(255, 255, 255, 0.94), 0 0 28px ${glowColor}, 0 24px 44px rgba(0, 0, 0, 0.64)`,
      },
      {
        offset: 1,
        opacity: 1,
        transform: `translate(0px, 0px) scale(1) rotate(${targetRot}deg)`,
        boxShadow: '0 8px 16px rgba(0, 0, 0, 0.38)',
      },
    ],
    {
      duration: CARD_PLAY_SHOWCASE_MS,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      fill: 'forwards',
    }
  );
  anim.onfinish = () => finish(true);
  anim.oncancel = () => finish(false);
  fallbackTimer = setTimeout(() => finish(true), CARD_PLAY_SHOWCASE_MS + 70);
}

export function launchCardDrawAnimation(ev) {
  if (prefersReducedMotion() || !dom.cardFlightLayer || !dom.drawPileBtn || !ev?.drawnCount) {
    return;
  }
  dom.drawPileBtn.classList.remove('pile-dealing');
  void dom.drawPileBtn.offsetWidth;
  dom.drawPileBtn.classList.add('pile-dealing');
  setTimeout(() => dom.drawPileBtn?.classList.remove('pile-dealing'), 380);

  const sourceCard = dom.drawPileBtn.querySelector('.uno-card') || dom.drawPileBtn;
  const srcRect = sourceCard.getBoundingClientRect();
  if (!srcRect || srcRect.width === 0 || srcRect.height === 0) return;

  const isSingleDeal = ev.kind === 'draw' && Number(ev.drawnCount) === 1;
  const targetId = ev.drawerId || ev.targetId || ev.actorId;
  let dstRect = null;
  if (targetId === app.myId) {
    let slotEl = null;
    if (isSingleDeal && app.lastSelfDrawnCardId && dom.handTray) {
      slotEl = Array.from(dom.handTray.children).find(
        (el) => el.dataset?.cardId === app.lastSelfDrawnCardId
      ) || null;
    }
    const slotRect = slotEl && typeof slotEl.getBoundingClientRect === 'function'
      ? slotEl.getBoundingClientRect()
      : null;
    if (slotRect && slotRect.width > 0 && slotRect.height > 0) {
      dstRect = slotRect;
    } else {
      dstRect = dom.handScroll ? dom.handScroll.getBoundingClientRect() : null;
    }
  } else {
    const seatEl = findOpponentSeatElement(targetId);
    if (seatEl) {
      const anchor = seatEl.querySelector('.opp-cards-badge') || seatEl;
      dstRect = anchor.getBoundingClientRect();
    }
  }
  if (!dstRect || dstRect.width === 0 || dstRect.height === 0) return;

  const count = Math.max(1, Math.min(3, Number(ev.drawnCount) || 1));
  const dx = dstRect.left + dstRect.width / 2 - (srcRect.left + srcRect.width / 2);
  const dy = dstRect.top + dstRect.height / 2 - (srcRect.top + srcRect.height / 2);
  const endScale = targetId === app.myId ? (isSingleDeal ? 0.92 : 0.85) : (isSingleDeal ? 0.52 : 0.45);
  const duration = isSingleDeal ? DRAW_DEAL_FLIGHT_MS : 540;

  for (let i = 0; i < count; i++) {
    const delay = isSingleDeal ? 0 : i * 95;
    const isLastCard = i === count - 1;
    const flyer = document.createElement('div');
    flyer.className = 'uno-card card-back card-md flying-card';
    flyer.style.left = `${srcRect.left}px`;
    flyer.style.top = `${srcRect.top}px`;
    flyer.style.width = `${srcRect.width}px`;
    flyer.style.height = `${srcRect.height}px`;
    flyer.style.setProperty('--card-w', `${srcRect.width}px`);
    flyer.style.setProperty('--card-h', `${srcRect.height}px`);
    flyer.innerHTML = `
      <div class="card-rim">
        <div class="card-oval back-oval"><span class="card-logo-sm">UNO</span></div>
      </div>
    `;
    dom.cardFlightLayer.appendChild(flyer);

    let done = false;
    let anim = null;
    let fallbackTimer = null;

    const finish = (fromFinish = true) => {
      if (done) return;
      done = true;
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      if (!fromFinish && anim) {
        try {
          anim.cancel();
        } catch {
          // ignore
        }
      }
      flyer.remove();
      app.activeFlightCleanups.delete(finish);
      if (fromFinish && !isSingleDeal && isLastCard) {
        pulseBadgeReceiving(targetId);
      }
    };

    app.activeFlightCleanups.add(finish);

    if (typeof flyer.animate !== 'function') {
      finish(true);
      continue;
    }

    const keyframes = isSingleDeal
      ? [
          {
            offset: 0,
            opacity: 1,
            transform: 'translate(0px, 0px) scale(1) rotate(0deg)',
            boxShadow: '0 10px 20px rgba(0, 0, 0, 0.42)',
          },
          {
            offset: 0.44,
            opacity: 1,
            transform: `translate(${dx * 0.44}px, ${dy * 0.44 - 28}px) scale(1.12) rotate(${dx < 0 ? -8 : 8}deg)`,
            boxShadow: '0 24px 36px rgba(0, 0, 0, 0.58)',
          },
          {
            offset: 1,
            opacity: 0.98,
            transform: `translate(${dx}px, ${dy}px) scale(${endScale}) rotate(0deg)`,
            boxShadow: '0 6px 14px rgba(0, 0, 0, 0.35)',
          },
        ]
      : [
          {
            offset: 0,
            opacity: 0.98,
            transform: 'translate(0px, 0px) scale(0.98) rotate(0deg)',
          },
          {
            offset: 0.45,
            opacity: 1,
            transform: `translate(${dx * 0.48}px, ${dy * 0.48 - 20}px) scale(0.92) rotate(${(i - (count - 1) / 2) * 10}deg)`,
          },
          {
            offset: 1,
            opacity: 0.9,
            transform: `translate(${dx}px, ${dy}px) scale(${endScale}) rotate(${(i - (count - 1) / 2) * 14}deg)`,
          },
        ];

    anim = flyer.animate(keyframes, {
      duration,
      delay,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      fill: 'both',
    });
    anim.onfinish = () => finish(true);
    anim.oncancel = () => finish(false);
    fallbackTimer = setTimeout(() => finish(true), duration + delay + 80);
  }
}

// Host Authoritative Actions & Broadcasting
export function isHighImpactEvent(ev) {
  return Boolean(ev && IMPACT_EVENT_KINDS.has(ev.kind));
}

export function hideSkillBanner() {
  if (app.skillBannerTimer) {
    clearTimeout(app.skillBannerTimer);
    app.skillBannerTimer = null;
  }
  if (dom.skillBanner) {
    dom.skillBanner.classList.add('hidden');
  }
}

export function hideVerdictModal() {
  if (app.verdictFadeTimer) {
    clearTimeout(app.verdictFadeTimer);
    app.verdictFadeTimer = null;
  }
  if (app.verdictModalTimer) {
    clearTimeout(app.verdictModalTimer);
    app.verdictModalTimer = null;
  }
  app.verdictAutoHideAt = 0;
  app.activeVerdictId = 0;
  if (dom.verdictModal) {
    dom.verdictModal.classList.remove('is-closing');
    dom.verdictModal.classList.add('hidden');
  }
}

export function showVerdictModal(cr) {
  if (!dom.verdictModal || !cr) return;
  hideVerdictModal();
  app.activeVerdictId = cr.id;
  const durationMs = getBotPace().verdictMs || 3200;

  dom.verdictTitle.textContent = cr.success ? '质疑成功' : '质疑失败';
  const prevColorLabel = COLOR_LABELS[cr.previousColor] || '';
  dom.verdictDesc.textContent = cr.success
    ? `${cr.sourceName} 当时手牌里确实有${prevColorLabel}牌，改罚摸 ${cr.penaltyCount} 张，由 ${cr.victimName} 继续出牌。`
    : `${cr.sourceName} 手牌里没有${prevColorLabel}牌，出牌合法。${cr.victimName} 罚摸 ${cr.penaltyCount} 张并跳过回合。`;
  if (dom.verdictSheet) {
    dom.verdictSheet.classList.toggle('is-verdict-win', Boolean(cr.success));
    dom.verdictSheet.classList.toggle('is-verdict-fail', !cr.success);
    dom.verdictSheet.style.setProperty('--verdict-ms', `${durationMs}ms`);
  }
  dom.verdictCards.innerHTML = '';
  (cr.snapshotHand || []).forEach((c) => {
    dom.verdictCards.appendChild(createCardElement(c, 'card-mini'));
  });
  if (dom.verdictTimerBar) {
    dom.verdictTimerBar.classList.remove('is-running');
    void dom.verdictTimerBar.offsetWidth;
    dom.verdictTimerBar.classList.add('is-running');
  }
  dom.verdictModal.classList.remove('hidden', 'is-closing');

  app.verdictAutoHideAt = Date.now() + durationMs;
  const fadeDelay = Math.max(0, durationMs - 200);
  app.verdictFadeTimer = setTimeout(() => {
    app.verdictFadeTimer = null;
    dom.verdictModal?.classList.add('is-closing');
  }, fadeDelay);
  app.verdictModalTimer = setTimeout(() => {
    hideVerdictModal();
  }, durationMs);
}

export function showSkillBanner(ev, state) {
  if (!dom.skillBanner || !ev) return;
  const colorName = COLOR_LABELS[state.currentColor] || '';
  const hitMe = ev.targetId === app.myId;
  const targetPlayer = ev.targetId ? state.players.find((p) => p.id === ev.targetId) : null;
  const targetLabel = hitMe ? '你' : targetPlayer?.name || '下家';
  const nextPlayer = state.players[state.currentPlayerIndex];
  const nextLabel = nextPlayer ? (nextPlayer.id === app.myId ? '你' : nextPlayer.name) : '';
  const actorPlayer = ev.actorId ? state.players.find((p) => p.id === ev.actorId) : null;
  const actorLabel = actorPlayer ? (actorPlayer.id === app.myId ? '你' : actorPlayer.name) : '';
  let head = '';
  let sub = ev.text || '';
  const tone = hitMe ? 'tone-danger' : `tone-${state.currentColor || 'yellow'}`;

  if (ev.kind === 'skip') {
    head = hitMe ? '⊘ 你被跳过回合!' : `⊘ ${targetLabel} 被跳过回合!`;
    sub = ev.isOpening
      ? `开局翻出跳过牌 · 接下来轮到 ${nextLabel}`
      : `${actorLabel} 打出跳过牌 · 接下来轮到 ${nextLabel}`;
  } else if (ev.kind === 'reverse') {
    if (state.players.length === 2) {
      head = hitMe ? '⇄ 你被跳过回合!' : `⇄ ${targetLabel} 被跳过回合!`;
      sub = ev.isOpening
        ? `两人局反转等同跳过 · 由 ${nextLabel} 先出`
        : `${actorLabel} 打出反转牌 · 继续由 ${nextLabel} 出牌`;
    } else {
      head = state.direction === 1 ? '⇄ 方向反转 · 顺时针 ↻' : '⇄ 方向反转 · 逆时针 ↺';
    }
  } else if (ev.kind === 'draw2') {
    head = hitMe ? '+2 你罚摸 2 张并被跳过!' : `+2 ${targetLabel} 罚摸 2 张并跳过!`;
    sub = ev.isOpening
      ? `开局翻出 +2 · 接下来轮到 ${nextLabel}`
      : `${actorLabel} 打出 +2 · 接下来轮到 ${nextLabel}`;
  } else if (ev.kind === 'wild') {
    head = colorName ? `变色 · 改为${colorName}!` : '打出变色牌';
  } else if (ev.kind === 'wild4') {
    head = hitMe
      ? `王牌 +4 · 改为${colorName}!`
      : `王牌 +4 · 改为${colorName}`;
  } else if (ev.kind === 'draw4') {
    head = hitMe ? '+4 你罚摸 4 张并被跳过!' : `+4 ${targetLabel} 罚摸 4 张并跳过!`;
    sub = nextLabel ? `${ev.text} · 接下来轮到 ${nextLabel}` : sub;
  } else if (ev.kind === 'challenge_win') {
    head = '质疑成功 · 抓到偷跑!';
  } else if (ev.kind === 'challenge_fail') {
    head = hitMe
      ? '质疑失败 · 你罚摸 6 张并跳过!'
      : `质疑失败 · ${targetLabel} 罚摸 6 张并跳过!`;
  } else if (ev.kind === 'catch') {
    head = hitMe ? '被抓漏喊 UNO · +2!' : '抓漏成功 · 罚摸 2 张!';
  } else {
    return;
  }

  dom.skillBannerHead.textContent = head;
  dom.skillBannerSub.textContent = sub;
  dom.skillBanner.className = `skill-banner ${tone}`;
  void dom.skillBanner.offsetWidth;

  if (app.skillBannerTimer) clearTimeout(app.skillBannerTimer);
  const pace = getBotPace();
  const durationMs = Math.min(3800, Math.max(2600, pace.playMs + 500));
  app.skillBannerTimer = setTimeout(() => {
    app.skillBannerTimer = null;
    dom.skillBanner.classList.add('hidden');
  }, durationMs);
}
