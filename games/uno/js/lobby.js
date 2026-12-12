import { MAX_PLAYERS, MIN_PLAYERS } from './engine.js';
import { escapeHtml } from '../../shared/feedback.js';
import { app, dom } from './state.js';
import { renderEmojiBubblesOnly } from './ui.js';

export function stepAngleDirectional(prevDeg, targetNormDeg, preferredDir = 1) {
  const prevNorm = ((prevDeg % 360) + 360) % 360;
  const target = ((targetNormDeg % 360) + 360) % 360;
  let delta = target - prevNorm;
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;
  if (Math.abs(Math.abs(delta) - 180) < 2) {
    delta = preferredDir >= 0 ? 180 : -180;
  }
  return prevDeg + delta;
}

export function stopLobbyPointerLoop() {
  if (app.lobbyPointerTimer) {
    clearInterval(app.lobbyPointerTimer);
    app.lobbyPointerTimer = null;
  }
}

function updateLobbyPointerVisual() {
  if (!dom.lobbyPointerGroup) return;
  const slotCount = Math.max(3, app.lobbySlotCount || 3);
  const idx = app.lobbyPointerStep % slotCount;
  const screenDeg = (90 + idx * (360 / slotCount)) % 360;
  const svgDeg = (screenDeg + 90) % 360;
  app.lobbyPointerDeg = stepAngleDirectional(app.lobbyPointerDeg, svgDeg, 1);
  dom.lobbyPointerGroup.style.transform = `rotate(${app.lobbyPointerDeg}deg)`;

  dom.seatGrid.querySelectorAll('.seat-tile[data-slot-idx]').forEach((el) => {
    el.classList.toggle('pointer-focus', Number(el.dataset.slotIdx) === idx);
  });
}

function ensureLobbyPointerLoop(slotCount, activeSeatCount) {
  app.lobbySlotCount = slotCount;
  const cycleCount = activeSeatCount >= 2 ? activeSeatCount : slotCount;
  if (app.lobbyPointerStep >= cycleCount) {
    app.lobbyPointerStep = 0;
  }
  updateLobbyPointerVisual();
  if (app.lobbyPointerTimer) return;
  app.lobbyPointerTimer = setInterval(() => {
    if (!app.viewState || app.viewState.phase !== 'LOBBY') {
      stopLobbyPointerLoop();
      return;
    }
    const sc = Math.max(3, app.viewState.players.length);
    const cc = app.viewState.players.length >= 2 ? app.viewState.players.length : sc;
    app.lobbySlotCount = sc;
    app.lobbyPointerStep = (app.lobbyPointerStep + 1) % cc;
    updateLobbyPointerVisual();
  }, 1350);
}

export function renderLobby(state) {
  dom.lobbyRoomCode.textContent = state.roomCode;
  dom.seatCountText.textContent = `${state.players.length} / ${MAX_PLAYERS}`;

  dom.lobbyModeSwitch.querySelectorAll('.mini-mode-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === state.mode);
    btn.disabled = !app.isHost;
  });

  const slotCount = Math.max(3, Math.min(MAX_PLAYERS, state.players.length));
  const rx = slotCount >= 5 ? 34 : 32;
  const ry = slotCount >= 5 ? 37 : 36;

  dom.seatGrid.innerHTML = '';
  for (let i = 0; i < slotCount; i++) {
    const p = state.players[i];
    const screenDeg = 90 + i * (360 / slotCount); // 90deg = bottom (6 o'clock), increasing clockwise
    const rad = (screenDeg * Math.PI) / 180;
    const xPct = (50 + rx * Math.cos(rad)).toFixed(2);
    const yPct = (50 + ry * Math.sin(rad)).toFixed(2);

    const tile = document.createElement('div');
    tile.dataset.slotIdx = String(i);
    tile.style.setProperty('--seat-x', `${xPct}%`);
    tile.style.setProperty('--seat-y', `${yPct}%`);

    if (!p) {
      tile.className = 'seat-tile empty';
      tile.innerHTML = `<span class="seat-order-badge">${i + 1}号</span><span>空座位</span>`;
      dom.seatGrid.appendChild(tile);
      continue;
    }
    tile.className = 'seat-tile';
    const roleLabel = p.isHost ? '房主' : p.isBot ? '电脑 AI' : p.id === app.myId ? '我自己' : '好友';
    tile.innerHTML = `
      <span class="seat-order-badge">${i + 1}号</span>
      <span class="emoji-bubble hidden" data-bubble-for="${escapeHtml(p.id)}"></span>
      <div class="seat-avatar">${escapeHtml(p.avatar)}</div>
      <div class="seat-info">
        <div class="seat-name"></div>
        <div class="seat-role">${roleLabel}</div>
      </div>
    `;
    tile.querySelector('.seat-name').textContent = p.name;
    if (app.isHost && p.id !== app.myId) {
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'seat-remove';
      rm.setAttribute('aria-label', `移除 ${p.name}`);
      rm.textContent = '✕';
      rm.dataset.removePlayer = p.id;
      tile.appendChild(rm);
    }
    dom.seatGrid.appendChild(tile);
  }

  ensureLobbyPointerLoop(slotCount, state.players.length);

  if (app.isHost) {
    dom.hostLobbyControls.classList.remove('hidden');
    dom.guestLobbyNotice.classList.add('hidden');
    dom.addBotBtn.disabled = state.players.length >= MAX_PLAYERS;
    dom.startMatchBtn.disabled = state.players.length < MIN_PLAYERS;
    dom.startMatchBtn.textContent =
      state.players.length < MIN_PLAYERS ? '至少需 2 人开局' : '开始发牌';
  } else {
    dom.hostLobbyControls.classList.add('hidden');
    dom.guestLobbyNotice.classList.remove('hidden');
    dom.guestLobbyNotice.textContent = '已入座，等待房主开始发牌';
  }

  renderEmojiBubblesOnly();
}
