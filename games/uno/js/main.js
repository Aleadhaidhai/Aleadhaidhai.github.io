import { normalizeRoomCode } from '../../../js/net.js';
import { sfx } from '../../../js/sfx.js';
import { authManager } from '../../../js/auth.js';
import { showToast, getInviteUrl, copyText } from '../../shared/feedback.js';
import { STORAGE_BROKER, saveValue, app, dom } from './state.js';
import {
  syncBotSpeedButton, cycleBotPace, syncSoundButtons, updateUnoPassActionHref,
  applyAuthState, sendEmoji,
} from './ui.js';
import { hideVerdictModal } from './effects.js';
import {
  bindRoomView, scheduleBotAutomation, hostRemoveSeat,
  leaveCurrentRoom, createOnlineRoom, joinOnlineRoom, dispatchPlayerAction,
  startSoloGame, hostAddBot, hostSetMode, hostStartRound, hostReturnToLobby,
} from './room.js';
import { renderTable } from './view.js';
import { applyViewState, cancelAutoDraw } from './events.js';

function init() {
  bindRoomView(applyViewState);
  dom.seatGrid.addEventListener('click', event => {
    const button = event.target.closest('[data-remove-player]');
    if (button) hostRemoveSeat(button.dataset.removePlayer);
  });
  dom.customBrokerInput.value = app.customBroker;
  syncSoundButtons();
  syncBotSpeedButton();

  dom.homeModeToggle.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      app.homeMode = btn.dataset.mode;
      dom.homeModeToggle.querySelectorAll('.mode-btn').forEach((b) => {
        b.classList.toggle('active', b === btn);
        b.setAttribute('aria-pressed', String(b === btn));
      });
      sfx.play('tap');
    });
  });

  dom.createRoomBtn.addEventListener('click', createOnlineRoom);
  dom.joinRoomBtn.addEventListener('click', () => joinOnlineRoom(dom.roomCodeInput.value));
  dom.roomCodeInput.addEventListener('input', () => {
    dom.roomCodeInput.value = normalizeRoomCode(dom.roomCodeInput.value);
    updateUnoPassActionHref();
  });
  dom.unoPassActionLink.addEventListener('click', () => {
    updateUnoPassActionHref();
  });
  dom.roomCodeInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') joinOnlineRoom(dom.roomCodeInput.value);
  });
  dom.soloPlayBtn.addEventListener('click', startSoloGame);

  // Lobby events
  dom.leaveLobbyBtn.addEventListener('click', () => leaveCurrentRoom());
  dom.copyInviteBtn.addEventListener('click', () =>
    copyText(getInviteUrl(app.roomCode), '邀请链接已复制，发给好友即可加入')
  );
  dom.copyCodeBtn.addEventListener('click', () =>
    copyText(app.roomCode, `房号 ${app.roomCode} 已复制`)
  );
  dom.addBotBtn.addEventListener('click', hostAddBot);
  dom.startMatchBtn.addEventListener('click', () => hostStartRound(true));
  dom.lobbyModeSwitch.querySelectorAll('.mini-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => hostSetMode(btn.dataset.mode));
  });

  // Table events
  dom.exitTableBtn.addEventListener('click', () => leaveCurrentRoom());
  dom.tableRoomBtn.addEventListener('click', () => {
    if (!app.isSolo && app.roomCode) {
      copyText(getInviteUrl(app.roomCode), `邀请链接已复制，房号 ${app.roomCode}`);
    }
  });
  dom.drawPileBtn.addEventListener('click', () => {
    dom.historyPopover.classList.add('hidden');
    cancelAutoDraw();
    if (app.viewState) {
      app.autoDrawTriggeredSeq = app.viewState.seq;
    }
    app.lastDrawWasAuto = false;
    dispatchPlayerAction('DRAW_CARD');
  });
  dom.botSpeedBtn.addEventListener('click', () => {
    cycleBotPace();
    if (app.isHost) scheduleBotAutomation();
  });
  dom.lastActionBar.addEventListener('click', (e) => {
    e.stopPropagation();
    dom.historyPopover.classList.toggle('hidden');
    dom.tableEmojiBar.classList.add('hidden');
  });
  document.addEventListener('click', (e) => {
    if (
      !dom.historyPopover.classList.contains('hidden') &&
      !dom.historyPopover.contains(e.target) &&
      e.target !== dom.lastActionBar
    ) {
      dom.historyPopover.classList.add('hidden');
    }
    if (
      !dom.tableEmojiBar.classList.contains('hidden') &&
      !dom.tableEmojiBar.contains(e.target) &&
      e.target !== dom.tableEmojiToggleBtn
    ) {
      dom.tableEmojiBar.classList.add('hidden');
    }
  });
  dom.passDrawnBtn.addEventListener('click', () => {
    dispatchPlayerAction('PASS_DRAWN');
  });
  dom.unoCallBtn.addEventListener('click', () => {
    dispatchPlayerAction('CALL_UNO');
  });
  dom.catchUnoBtn.addEventListener('click', () => {
    dispatchPlayerAction('CATCH_UNO');
  });
  dom.sortHandBtn.addEventListener('click', () => {
    app.sortHand = !app.sortHand;
    sfx.play('tap');
    if (app.viewState) renderTable(app.viewState);
  });

  // Emoji buttons
  dom.tableEmojiToggleBtn.addEventListener('click', () => {
    dom.tableEmojiBar.classList.toggle('hidden');
  });
  document.querySelectorAll('.emoji-btn').forEach((btn) => {
    btn.addEventListener('click', () => sendEmoji(btn.dataset.emoji));
  });

  // Wild Color Picker
  dom.colorModal.querySelectorAll('.color-choice').forEach((btn) => {
    btn.addEventListener('click', () => {
      const color = btn.dataset.color;
      dom.colorModal.classList.add('hidden');
      if (app.pendingOpeningWild) {
        app.pendingOpeningWild = false;
        dispatchPlayerAction('CHOOSE_OPENING_COLOR', { color });
      } else if (app.pendingWildCard) {
        const card = app.pendingWildCard;
        app.pendingWildCard = null;
        const me = app.viewState?.players.find((p) => p.id === app.myId);
        dispatchPlayerAction('PLAY_CARD', {
          cardId: card.id,
          chosenColor: color,
          preCalledUno: Boolean(me?.unoArmed),
        });
      }
    });
  });
  dom.cancelColorBtn.addEventListener('click', () => {
    app.pendingWildCard = null;
    dom.colorModal.classList.add('hidden');
  });

  // Wild +4 Challenge Modal
  dom.challengeWild4Btn.addEventListener('click', () => {
    dom.wild4Modal.classList.add('hidden');
    dispatchPlayerAction('WILD4_DECISION', { challenge: true });
  });
  dom.acceptWild4Btn.addEventListener('click', () => {
    dom.wild4Modal.classList.add('hidden');
    dispatchPlayerAction('WILD4_DECISION', { challenge: false });
  });
  dom.verdictSheet?.addEventListener('click', () => {
    hideVerdictModal();
  });

  // Result Modal
  dom.nextRoundBtn.addEventListener('click', () => {
    if (!app.isHost || !app.hostState) return;
    const isMatchOver = app.hostState.phase === 'MATCH_OVER';
    hostStartRound(isMatchOver);
  });
  dom.backLobbyResultBtn.addEventListener('click', hostReturnToLobby);

  // Rules & Sound & Network Modals
  const openRules = () => dom.rulesModal.classList.remove('hidden');
  const closeRules = () => dom.rulesModal.classList.add('hidden');
  dom.openRulesHomeBtn.addEventListener('click', openRules);
  dom.lobbyRulesBtn.addEventListener('click', openRules);
  dom.tableRulesBtn.addEventListener('click', openRules);
  dom.closeRulesBtn.addEventListener('click', closeRules);
  dom.rulesModal.addEventListener('click', (e) => {
    if (e.target === dom.rulesModal) closeRules();
  });

  const toggleMute = () => {
    sfx.toggleMute();
    syncSoundButtons();
  };
  dom.muteHomeBtn.addEventListener('click', toggleMute);
  dom.tableSoundBtn.addEventListener('click', toggleMute);

  dom.openNetHomeBtn.addEventListener('click', () => {
    dom.customBrokerInput.value = app.customBroker;
    dom.netModal.classList.remove('hidden');
  });
  dom.closeNetBtn.addEventListener('click', () => dom.netModal.classList.add('hidden'));
  dom.netModal.addEventListener('click', (e) => {
    if (e.target === dom.netModal) dom.netModal.classList.add('hidden');
  });
  dom.clearBrokerBtn.addEventListener('click', () => {
    app.customBroker = '';
    dom.customBrokerInput.value = '';
    saveValue(STORAGE_BROKER, '');
    showToast('已恢复默认云端通道');
  });
  dom.saveBrokerBtn.addEventListener('click', () => {
    const val = dom.customBrokerInput.value.trim();
    if (val && !/^wss?:\/\//i.test(val)) {
      showToast('请输入以 wss:// 开头的有效地址', 'error');
      return;
    }
    app.customBroker = val;
    saveValue(STORAGE_BROKER, val);
    dom.netModal.classList.add('hidden');
    showToast('联机通道设置已保存', 'success');
  });

  // Automatic wake-up & state resync when returning from background on mobile
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && app.channel && !app.isSolo) {
      app.channel.wakeUp();
    }
  });

  // Initialize persistent shared auth & instant 0ms cached profile hydration
  let urlRoomCode = '';
  let autoStartSolo = false;
  let hasUrlAuthCallback = false;
  try {
    const url = new URL(window.location.href);
    const paramCode =
      url.searchParams.get('room') ||
      (url.hash.startsWith('#room=') ? url.hash.slice(6) : '');
    urlRoomCode = normalizeRoomCode(paramCode);
    if (url.searchParams.get('mode') === 'solo') {
      autoStartSolo = true;
      url.searchParams.delete('mode');
      window.history.replaceState({}, '', url.toString());
    }
    hasUrlAuthCallback =
      url.searchParams.has('token_hash') ||
      url.searchParams.has('code') ||
      url.hash.includes('access_token=') ||
      url.hash.includes('refresh_token=');
  } catch {
    // ignore
  }

  authManager.subscribe(applyAuthState);
  applyAuthState(authManager.getSnapshot());
  const authReady = authManager.init({
    getLocalFallback: () => ({
      nickname: app.myName,
      avatar: app.myAvatar,
      botPace: app.botPace,
    }),
    onNotice: (text, variant) => showToast(text, variant),
  });

  // Deep-link auto-join via ?room=XXXX, #room=XXXX, ?mode=solo, or post-OAuth return target
  const tryAutoJoinRoom = (code) => {
    const normalized = normalizeRoomCode(code);
    if (normalized.length >= 4 && !app.channel && !app.viewState) {
      dom.roomCodeInput.value = normalized;
      joinOnlineRoom(normalized);
      return true;
    }
    return false;
  };

  const tryPendingReturn = () => {
    const target = authManager.consumePendingReturnTarget();
    if (target?.roomCode && (!target.gameId || target.gameId === 'uno')) {
      return tryAutoJoinRoom(target.roomCode);
    }
    return false;
  };

  if (hasUrlAuthCallback) {
    authReady.finally(() => {
      if (!tryAutoJoinRoom(urlRoomCode) && !tryPendingReturn() && autoStartSolo) {
        startSoloGame();
      }
    });
  } else if (tryAutoJoinRoom(urlRoomCode)) {
    // already joining room
  } else if (autoStartSolo) {
    startSoloGame();
  } else {
    authReady.finally(() => {
      tryPendingReturn();
    });
  }
}

init();
