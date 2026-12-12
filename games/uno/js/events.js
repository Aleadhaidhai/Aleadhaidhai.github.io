import { dealCards } from '../../shared/animation.js';
import { cardLabel, getPlayableCards } from './engine.js';
import { sfx } from '../../../js/sfx.js';
import { showToast } from '../../shared/feedback.js';
import {
  SELF_PENALTY_KINDS, ACTIVE_TURN_PHASES, PENALTY_DRAW_DELAY_MS, DRAW_DEAL_HOLD_MS,
  REVERSE_ZOOM_DELAY_MS, REVERSE_FLIP_DELAY_MS, REVERSE_HOLD_END_MS, app,
  dom,
} from './state.js';
import { getBotPace, switchScreen } from './ui.js';
import {
  clearActiveFlights, clearDrawHoldState, clearReverseAnimState, pulseBadgeReceiving,
  hideTurnPointerImmediate, launchCardPlayAnimation, launchCardDrawAnimation,
  isHighImpactEvent, hideSkillBanner, hideVerdictModal, showSkillBanner,
} from './effects.js';
import { dispatchPlayerAction } from './room.js';
import { renderLobby } from './lobby.js';
import { getSkippedPlayerId, getTablePointerAngle, renderTable } from './view.js';

export function applyViewState(state) {
  app.viewState = state;

  const ev = state.lastEvent;
  const isNewEvent = Boolean(ev && ev.seq > app.lastEventSeqSeen);
  if (app.optimisticTurnEndedSeq !== -1 && state.seq !== app.optimisticTurnEndedSeq) {
    app.optimisticTurnEndedSeq = -1;
  }

  // Trigger audio feedback, center skill banner, and key toasts for fresh game events
  if (isNewEvent) {
    app.lastEventSeqSeen = ev.seq;
    if (app.skipHoldTimer) {
      clearTimeout(app.skipHoldTimer);
      app.skipHoldTimer = null;
    }
    app.skipHoldTargetId = null;
    app.skipHoldSeq = -1;
    clearDrawHoldState();
    clearReverseAnimState(null);
    app.justLandedDrawnCardId = null;
    if (app.penaltyDrawAnimTimer) {
      clearTimeout(app.penaltyDrawAnimTimer);
      app.penaltyDrawAnimTimer = null;
    }
    if (ev.isOpening) {
      hideTurnPointerImmediate(true);
      if (state.dealerIndex !== undefined) {
        const myIdx = state.players.findIndex((p) => p.id === app.myId);
        const n = state.players.length;
        if (myIdx !== -1 && n >= 2) {
          app.tablePointerDeg = getTablePointerAngle((state.dealerIndex - myIdx + n) % n, n - 1);
        }
      }
    }
    const skippedId = getSkippedPlayerId(ev, state);
    if (app.turnReboundTimer) {
      clearTimeout(app.turnReboundTimer);
      app.turnReboundTimer = null;
    }
    app.turnReboundPlayerId = null;
    if (!skippedId && !ev.isOpening && ev.playedCard && ACTIVE_TURN_PHASES.has(state.phase)) {
      const nextActive = state.players[state.currentPlayerIndex];
      if (nextActive && ev.actorId && nextActive.id === ev.actorId) {
        const reboundId = ev.actorId;
        const targetSeq = state.seq;
        app.turnReboundPlayerId = reboundId;
        app.turnReboundTimer = setTimeout(() => {
          app.turnReboundTimer = null;
          if (app.turnReboundPlayerId !== reboundId) return;
          app.turnReboundPlayerId = null;
          if (app.viewState && app.viewState.seq === targetSeq) {
            renderTable(app.viewState);
          }
        }, 260);
      }
    }
    sfx.play(ev.kind);
    if (ev.unoAlertPlayerId) {
      setTimeout(() => {
        if (app.viewState === state) sfx.play('uno_alert');
      }, ev.kind === 'play' ? 140 : 200);
    }
    const hasChallengeVerdict = Boolean(
      (ev.kind === 'challenge_win' || ev.kind === 'challenge_fail') &&
      state.lastChallengeResult &&
      state.lastChallengeResult.challenged
    );
    if (hasChallengeVerdict) {
      hideSkillBanner();
    } else if (isHighImpactEvent(ev)) {
      showSkillBanner(ev, state);
    }
    const isDrawDeal = ev.kind === 'draw' && Number(ev.drawnCount) > 0 && state.phase !== 'LOBBY';
    const isReversePlay = ev.kind === 'reverse' && state.phase === 'PLAYING';
    let selfDrawToast = null;

    if (ev.kind === 'catch') {
      showToast(ev.text, 'error');
    } else if (ev.targetId === app.myId && SELF_PENALTY_KINDS.has(ev.kind) && !hasChallengeVerdict) {
      showToast(ev.text, 'uno');
    } else if (ev.kind === 'draw' && ev.drawerId === app.myId) {
      const me = state.players.find((p) => p.id === app.myId);
      const drawnCard = me && me.hand && me.hand.length > 0 ? me.hand[me.hand.length - 1] : null;
      app.lastSelfDrawnCardId = drawnCard ? drawnCard.id : null;
      const prefix = app.lastDrawWasAuto ? '无牌可出，已自动摸到' : '已摸到';
      app.lastDrawWasAuto = false;
      if (drawnCard) {
        if (ev.playable) {
          selfDrawToast = { text: `${prefix}${cardLabel(drawnCard)}，可立即打出`, type: 'success' };
        } else {
          selfDrawToast = { text: `${prefix}${cardLabel(drawnCard)}，无法打出`, type: undefined };
        }
        if (!isDrawDeal) {
          showToast(selfDrawToast.text, selfDrawToast.type);
        }
      }
    }

    if (ev.kind !== 'draw' && ev.kind !== 'uno') {
      app.lastSelfDrawnCardId = null;
      app.justScrolledDrawnId = null;
    }

    if (isReversePlay) {
      const prevDir = app.lastDirectionSeen === state.direction ? -state.direction : app.lastDirectionSeen;
      app.compassDisplayDirection = prevDir;
      app.lastDirectionSeen = state.direction;
      app.reverseStage = 'pending';
      const zoomAt = ev.isOpening ? 180 : REVERSE_ZOOM_DELAY_MS;
      const flipAt = ev.isOpening ? 560 : REVERSE_FLIP_DELAY_MS;
      const endAt = ev.isOpening ? 1240 : REVERSE_HOLD_END_MS;
      const targetSeq = state.seq;
      const isStandaloneReverse = !skippedId;
      if (isStandaloneReverse) {
        app.reverseHoldSeq = targetSeq;
      }

      const tZoom = setTimeout(() => {
        if (!app.viewState || app.viewState.seq !== targetSeq) return;
        app.reverseStage = 'zoom';
        sfx.play('reverse_zoom');
        renderTable(app.viewState);
      }, zoomAt);

      const tFlip = setTimeout(() => {
        if (!app.viewState || app.viewState.seq !== targetSeq) return;
        app.reverseStage = 'flip';
        app.compassDisplayDirection = app.viewState.direction;
        sfx.play('reverse_flip');
        if (dom.compassReverseLabel) {
          dom.compassReverseLabel.textContent =
            app.viewState.direction === 1 ? '↻ 转为顺时针' : '↺ 转为逆时针';
          dom.compassReverseLabel.classList.remove('hidden');
        }
        if (dom.directionBadge) {
          dom.directionBadge.classList.remove('badge-flip-pop');
          void dom.directionBadge.offsetWidth;
          dom.directionBadge.classList.add('badge-flip-pop');
          setTimeout(() => dom.directionBadge?.classList.remove('badge-flip-pop'), 500);
        }
        renderTable(app.viewState);
      }, flipAt);

      const tEnd = setTimeout(() => {
        app.reverseTimers = [];
        app.reverseStage = '';
        app.reverseHoldSeq = -1;
        dom.compassReverseLabel?.classList.add('hidden');
        if (!app.viewState || app.viewState.seq !== targetSeq) return;
        if (isStandaloneReverse) {
          const myIdx = app.viewState.players.findIndex((p) => p.id === app.myId);
          if (myIdx !== -1 && myIdx === app.viewState.currentPlayerIndex && app.viewState.phase === 'PLAYING') {
            sfx.play('your_turn');
          } else if (app.viewState.phase === 'PLAYING') {
            sfx.play('turn_step');
          }
          renderTable(app.viewState);
          scheduleAutoDraw(app.viewState);
        } else {
          renderTable(app.viewState);
        }
      }, endAt);

      app.reverseTimers = [tZoom, tFlip, tEnd];
    } else {
      app.compassDisplayDirection = state.direction;
      app.lastDirectionSeen = state.direction;
    }

    // Add a brief settle beat when an opponent's move hands the turn back to you
    const myIndex = state.players.findIndex((p) => p.id === app.myId);
    const isNowMyPlay = myIndex === state.currentPlayerIndex && state.phase === 'PLAYING';
    const cameFromOpponent = Boolean(ev.actorId && ev.actorId !== app.myId);

    if (app.handoffTimer) {
      clearTimeout(app.handoffTimer);
      app.handoffTimer = null;
    }

    if (skippedId) {
      const pace = getBotPace();
      const targetSeq = state.seq;
      app.handoffSettling = false;
      app.skipHoldTargetId = skippedId;
      app.skipHoldSeq = targetSeq;
      app.skipHoldTimer = setTimeout(() => {
        app.skipHoldTimer = null;
        app.skipHoldTargetId = null;
        app.skipHoldSeq = -1;
        if (!app.viewState || app.viewState.seq !== targetSeq) return;
        const myIdx = app.viewState.players.findIndex((p) => p.id === app.myId);
        if (myIdx !== -1 && myIdx === app.viewState.currentPlayerIndex && app.viewState.phase === 'PLAYING') {
          sfx.play('your_turn');
        } else if (app.viewState.phase === 'PLAYING') {
          sfx.play('turn_step');
        }
        renderTable(app.viewState);
        scheduleAutoDraw(app.viewState);
      }, pace.skipHoldMs);
    } else if (isDrawDeal) {
      const targetSeq = state.seq;
      const drawerId = ev.drawerId || ev.actorId;
      const wasPlayable = Boolean(ev.playable);
      app.handoffSettling = false;
      app.drawHoldDrawerId = drawerId;
      app.drawHoldSeq = targetSeq;
      app.drawHoldTimer = setTimeout(() => {
        app.drawHoldTimer = null;
        app.drawHoldDrawerId = null;
        app.drawHoldSeq = -1;
        if (!app.viewState || app.viewState.seq !== targetSeq) return;
        sfx.play('card_land');
        if (drawerId === app.myId) {
          app.justLandedDrawnCardId = app.lastSelfDrawnCardId;
          if (selfDrawToast) {
            showToast(selfDrawToast.text, selfDrawToast.type);
          }
        }
        if (!wasPlayable) {
          const myIdx = app.viewState.players.findIndex((p) => p.id === app.myId);
          if (myIdx !== -1 && myIdx === app.viewState.currentPlayerIndex && app.viewState.phase === 'PLAYING') {
            sfx.play('your_turn');
          } else if (app.viewState.phase === 'PLAYING') {
            sfx.play('turn_step');
          }
        }
        renderTable(app.viewState);
        pulseBadgeReceiving(drawerId);
        scheduleAutoDraw(app.viewState);
      }, DRAW_DEAL_HOLD_MS);
    } else if (app.reverseHoldSeq === state.seq) {
      app.handoffSettling = false;
    } else if (isNowMyPlay && cameFromOpponent) {
      const pace = getBotPace();
      const settleMs = isHighImpactEvent(ev) ? pace.skillHandoffMs : pace.handoffMs;
      const targetSeq = state.seq;
      app.handoffSettling = true;
      app.handoffTimer = setTimeout(() => {
        app.handoffTimer = null;
        if (!app.handoffSettling) return;
        app.handoffSettling = false;
        if (app.viewState && app.viewState.seq === targetSeq && app.viewState.phase === 'PLAYING') {
          sfx.play('your_turn');
          renderTable(app.viewState);
        }
      }, settleMs);
    } else {
      app.handoffSettling = false;
    }

    // Give victim 1.2s to see the +4 card land and read the skill banner before covering screen with modal
    if (app.wild4ModalTimer) {
      clearTimeout(app.wild4ModalTimer);
      app.wild4ModalTimer = null;
    }
    if (
      state.phase === 'WILD4_CHALLENGE' &&
      state.pendingWild4 &&
      state.pendingWild4.victimId === app.myId
    ) {
      const targetSeq = state.seq;
      app.wild4DelayPendingSeq = targetSeq;
      app.wild4ModalTimer = setTimeout(() => {
        app.wild4ModalTimer = null;
        if (app.wild4DelayPendingSeq === targetSeq) {
          app.wild4DelayPendingSeq = -1;
          if (app.viewState && app.viewState.seq === targetSeq) {
            renderTable(app.viewState);
          }
        }
      }, 1300);
    } else {
      app.wild4DelayPendingSeq = -1;
    }

    // Let players watch the winning last card land before covering the screen with settlement modal
    if (app.resultModalTimer) {
      clearTimeout(app.resultModalTimer);
      app.resultModalTimer = null;
    }
    if (ev.kind === 'win' && (state.phase === 'ROUND_OVER' || state.phase === 'MATCH_OVER')) {
      const targetSeq = state.seq;
      app.resultDelayPendingSeq = targetSeq;
      app.resultModalTimer = setTimeout(() => {
        app.resultModalTimer = null;
        if (app.resultDelayPendingSeq === targetSeq) {
          app.resultDelayPendingSeq = -1;
          if (app.viewState && app.viewState.seq === targetSeq) {
            renderTable(app.viewState);
          }
        }
      }, 1280);
    } else {
      app.resultDelayPendingSeq = -1;
    }
  }

  if (state.phase === 'LOBBY') {
    app.handoffSettling = false;
    app.resultDelayPendingSeq = -1;
    app.optimisticTurnEndedSeq = -1;
    if (app.turnReboundTimer) {
      clearTimeout(app.turnReboundTimer);
      app.turnReboundTimer = null;
    }
    app.turnReboundPlayerId = null;
    if (app.skipHoldTimer) {
      clearTimeout(app.skipHoldTimer);
      app.skipHoldTimer = null;
    }
    app.skipHoldTargetId = null;
    app.skipHoldSeq = -1;
    if (app.penaltyDrawAnimTimer) {
      clearTimeout(app.penaltyDrawAnimTimer);
      app.penaltyDrawAnimTimer = null;
    }
    clearDrawHoldState();
    clearReverseAnimState(1);
    app.justLandedDrawnCardId = null;
    dom.selfBar.classList.remove('is-active', 'is-skipped');
    dom.selfSkipTag?.classList.add('hidden');
    hideTurnPointerImmediate(true);
    dom.opponentsArea.innerHTML = '';
    clearActiveFlights();
    cancelAutoDraw();
    hideSkillBanner();
    dom.colorModal.classList.add('hidden');
    dom.wild4Modal.classList.add('hidden');
    hideVerdictModal();
    dom.resultModal.classList.add('hidden');
    dom.historyPopover.classList.add('hidden');
    switchScreen('lobby');
    renderLobby(state);
    return;
  }

  switchScreen('table');
  renderTable(state);
  if (isNewEvent && (ev.isOpening || ev.kind === 'round_start')) {
    dealCards(dom.handTray.querySelectorAll('.card-hand'));
  }
  if (isNewEvent && !ev.isOpening) {
    if (ev.playedCard) {
      launchCardPlayAnimation(ev);
      if (ev.drawnCount > 0) {
        const targetSeq = state.seq;
        app.penaltyDrawAnimTimer = setTimeout(() => {
          app.penaltyDrawAnimTimer = null;
          if (app.viewState && app.viewState.seq === targetSeq) {
            launchCardDrawAnimation(ev);
          }
        }, PENALTY_DRAW_DELAY_MS);
      }
    } else if (ev.drawnCount > 0) {
      launchCardDrawAnimation(ev);
    }
  }
  scheduleAutoDraw(state);
}

export function cancelAutoDraw() {
  if (app.autoDrawTimer) {
    clearTimeout(app.autoDrawTimer);
    app.autoDrawTimer = null;
  }
  app.autoDrawScheduledSeq = -1;
}

function scheduleAutoDraw(state) {
  if (!state || state.phase !== 'PLAYING') {
    cancelAutoDraw();
    return;
  }
  if (app.skipHoldTargetId && app.skipHoldSeq === state.seq) {
    cancelAutoDraw();
    return;
  }
  if ((app.drawHoldDrawerId && app.drawHoldSeq === state.seq) || app.reverseHoldSeq === state.seq) {
    cancelAutoDraw();
    return;
  }
  const myIndex = state.players.findIndex((p) => p.id === app.myId);
  if (myIndex === -1 || myIndex !== state.currentPlayerIndex) {
    cancelAutoDraw();
    return;
  }
  const checkState = { ...state, discardPile: state.discardTop || [] };
  const playable = getPlayableCards(checkState, myIndex);
  if (playable.length > 0 || app.autoDrawTriggeredSeq === state.seq) {
    cancelAutoDraw();
    return;
  }
  if (app.autoDrawTimer && app.autoDrawScheduledSeq === state.seq) {
    return;
  }

  cancelAutoDraw();
  const pace = getBotPace();
  const lastKind = state.lastEvent?.kind;
  const isOpening = Boolean(state.lastEvent?.isOpening) || lastKind === 'round_start';
  const isSkill = isHighImpactEvent(state.lastEvent);
  let delayMs;
  if (state.unoVulnerablePlayerId) {
    delayMs = Math.max(3600, pace.unoWindowMs - 600);
  } else if (isOpening) {
    delayMs = isSkill ? pace.roundStartMs + 900 : 2500;
  } else if (isSkill) {
    delayMs = (app.handoffSettling ? pace.skillHandoffMs : 0) + 1250;
  } else {
    delayMs = (app.handoffSettling ? pace.handoffMs : 0) + 1150;
  }
  if (app.verdictModalTimer) {
    const verdictRemain = Math.max(0, app.verdictAutoHideAt - Date.now());
    delayMs = Math.max(delayMs, verdictRemain + 350);
  }

  const targetSeq = state.seq;
  app.autoDrawScheduledSeq = targetSeq;
  app.autoDrawTimer = setTimeout(() => {
    app.autoDrawTimer = null;
    app.autoDrawScheduledSeq = -1;
    if (!app.viewState || app.viewState.seq !== targetSeq || app.viewState.phase !== 'PLAYING') {
      return;
    }
    const idx = app.viewState.players.findIndex((p) => p.id === app.myId);
    if (idx === -1 || idx !== app.viewState.currentPlayerIndex) return;
    const cs = { ...app.viewState, discardPile: app.viewState.discardTop || [] };
    if (getPlayableCards(cs, idx).length > 0) return;

    app.autoDrawTriggeredSeq = targetSeq;
    app.lastDrawWasAuto = true;
    dispatchPlayerAction('DRAW_CARD');
  }, delayMs);
}
