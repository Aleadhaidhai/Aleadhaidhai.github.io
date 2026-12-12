import { normalizeRoomCode } from '../../../js/net.js';
import { sfx } from '../../../js/sfx.js';
import { authManager } from '../../../js/auth.js';
import { showToast, getInviteUrl, copyText } from '../../shared/feedback.js';
import { dom, saveBroker, app } from './state.js';
import {
  syncBotSpeedButton, cycleBotPace, syncSoundButtons, updatePassActionHref,
  applyAuthState, sendEmoji,
} from './ui.js';
import {
  bindRoomView, scheduleBotAutomation, hostRemoveSeat,
  leaveCurrentRoom, createOnlineRoom, joinOnlineRoom, dispatchPlayerAction,
  startSoloGame, hostAddBot, hostSetMode, hostStartRound, hostReturnToLobby,
} from './room.js';
import { applyViewState } from './events.js';
import { renderHand, handleHintClick, handlePlaySelectedClick, bindHandPointerEvents } from './hand.js';

function init() {
  bindRoomView(applyViewState);
  dom.seatGrid.addEventListener('click', event => {
    const button = event.target.closest('[data-remove-player]');
    if (button) hostRemoveSeat(button.dataset.removePlayer);
  });
  dom.customBrokerInput.value = app.customBroker;
  syncSoundButtons();
  syncBotSpeedButton();
  bindHandPointerEvents();

  // Recompute hand row split immediately on viewport or container resize
  let lastNarrowMode = window.innerHeight > 500 && window.innerWidth < 640;
  const refreshHandLayout = () => {
    const cw = dom.handContainer.clientWidth || window.innerWidth;
    const nowNarrow = window.innerHeight > 500 && (window.innerWidth < 640 || cw < 600);
    if (nowNarrow !== lastNarrowMode && app.viewState && app.viewState.phase !== 'LOBBY') {
      lastNarrowMode = nowNarrow;
      const me = app.viewState.players.find((p) => p.id === app.myId);
      if (me) renderHand(app.viewState, me);
    } else {
      lastNarrowMode = nowNarrow;
    }
  };
  window.addEventListener('resize', () => requestAnimationFrame(refreshHandLayout));
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(() => requestAnimationFrame(refreshHandLayout));
    ro.observe(dom.handContainer);
  }

  // Home controls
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
    updatePassActionHref();
  });
  dom.roomCodeInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') joinOnlineRoom(dom.roomCodeInput.value);
  });
  dom.ddzPassActionLink.addEventListener('click', () => updatePassActionHref());
  dom.soloPlayBtn.addEventListener('click', startSoloGame);

  // Lobby controls
  dom.leaveLobbyBtn.addEventListener('click', () => leaveCurrentRoom());
  dom.copyInviteBtn.addEventListener('click', () =>
    copyText(getInviteUrl(app.roomCode), '斗地主邀请链接已复制')
  );
  dom.copyCodeBtn.addEventListener('click', () =>
    copyText(app.roomCode, `房号 ${app.roomCode} 已复制`)
  );
  dom.addBotBtn.addEventListener('click', hostAddBot);
  dom.startMatchBtn.addEventListener('click', () => hostStartRound(true));
  dom.lobbyModeSwitch.querySelectorAll('.mini-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => hostSetMode(btn.dataset.mode));
  });

  // Table controls
  dom.exitTableBtn.addEventListener('click', () => leaveCurrentRoom());
  dom.tableRoomBtn.addEventListener('click', () => {
    if (!app.isSolo && app.roomCode) {
      copyText(getInviteUrl(app.roomCode), `邀请链接已复制，房号 ${app.roomCode}`);
    }
  });
  dom.botSpeedBtn.addEventListener('click', () => {
    cycleBotPace();
    if (app.isHost) scheduleBotAutomation();
  });

  dom.biddingControls.querySelectorAll('.bid-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const score = Number(btn.dataset.bid);
      dispatchPlayerAction('BID', { score });
    });
  });

  dom.passBtn.addEventListener('click', () => {
    app.selectedCardIds.clear();
    dispatchPlayerAction('PASS');
  });
  dom.clearSelectBtn.addEventListener('click', () => {
    app.selectedCardIds.clear();
    sfx.play('tap');
    if (app.viewState) {
      const me = app.viewState.players.find((p) => p.id === app.myId);
      if (me) renderHand(app.viewState, me);
    }
  });
  dom.hintBtn.addEventListener('click', handleHintClick);
  dom.playSelectedBtn.addEventListener('click', handlePlaySelectedClick);

  dom.tableEmojiToggleBtn.addEventListener('click', () => {
    dom.tableEmojiBar.classList.toggle('hidden');
  });
  document.querySelectorAll('.emoji-btn').forEach((btn) => {
    btn.addEventListener('click', () => sendEmoji(btn.dataset.emoji));
  });
  document.addEventListener('click', (e) => {
    if (
      !dom.tableEmojiBar.classList.contains('hidden') &&
      !dom.tableEmojiBar.contains(e.target) &&
      e.target !== dom.tableEmojiToggleBtn
    ) {
      dom.tableEmojiBar.classList.add('hidden');
    }
  });

  // Settlement modal controls
  dom.nextRoundBtn.addEventListener('click', () => {
    if (!app.isHost || !app.hostState) return;
    dom.resultModal.classList.add('hidden');
    hostStartRound(app.hostState.mode === 'single');
  });
  dom.backLobbyResultBtn.addEventListener('click', hostReturnToLobby);

  // Rules, Sound, Network modals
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
    saveBroker('');
    showToast('已恢复默认云端通道');
  });
  dom.saveBrokerBtn.addEventListener('click', () => {
    const val = dom.customBrokerInput.value.trim();
    if (val && !/^wss?:\/\//i.test(val)) {
      showToast('请输入以 wss:// 开头的有效地址', 'error');
      return;
    }
    app.customBroker = val;
    saveBroker(val);
    dom.netModal.classList.add('hidden');
    showToast('联机通道设置已保存', 'success');
  });

  // Mobile background wake-up & state resync
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && app.channel && !app.isSolo) {
      app.channel.wakeUp();
    }
  });

  // Shared Game Center auth hydration + deep-link launch
  let urlRoomCode = '';
  let autoStartSolo = false;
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

  const tryAutoJoin = (code) => {
    const normalized = normalizeRoomCode(code);
    if (normalized.length >= 4 && !app.channel && !app.viewState) {
      dom.roomCodeInput.value = normalized;
      joinOnlineRoom(normalized);
      return true;
    }
    return false;
  };

  if (tryAutoJoin(urlRoomCode)) {
    // joining directly
  } else if (autoStartSolo) {
    startSoloGame();
  } else {
    authReady.finally(() => {
      const target = authManager.consumePendingReturnTarget();
      if (target?.roomCode && target.gameId === 'doudizhu') {
        tryAutoJoin(target.roomCode);
      }
    });
  }
}

init();
