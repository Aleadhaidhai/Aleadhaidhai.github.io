import { CardRoom } from './room.js';
import { generateRoomCode, normalizeRoomCode } from '../../js/net.js';
import { authManager } from '../../js/auth.js';
import { sfx } from '../../js/sfx.js';

// A table supplies its own rules and rendering. Both games use the same
// seat lifecycle, so a heartbeat never touches the bot or animation timers.
export function enterRoom(rawCode, app, dom, game, ui) {
  const host = rawCode === null;
  const code = host ? generateRoomCode(4) : normalizeRoomCode(rawCode);
  if (code.length < 4) return ui.toast('请输入 4 位房间号', 'error');
  ui.exit(true);
  authManager.markGamePlayed(game.id);
  app.roomCode = code;
  app.isHost = host;
  const profile = { name: app.myName, avatar: app.myAvatar };
  const makeTable = player => game.createMatchState({
    roomCode: code, hostId: app.myId, mode: app.homeMode, players: [player],
  });
  if (host) app.hostState = makeTable({ id: app.myId, ...profile });
  const options = {
    gameId: game.id, roomCode: code, playerId: app.myId, customBrokerUrl: app.customBroker,
    isHost: host, profile,
  };
  const room = new CardRoom(options, {
    status: ui.status,
    bubble: ui.bubble,
    execute: ui.execute,
    changed: ui.publish,
    snapshot: id => game.sanitizeStateForBroadcast(app.hostState, id),
    version: () => app.hostState.seq,
    error: message => {
      ui.toast(message, 'error');
      if (app.optimisticTurnEndedSeq >= 0 && app.viewState) {
        app.optimisticTurnEndedSeq = -1;
        ui.update(app.viewState);
      }
    },
    reject: reason => {
      ui.exit(true);
      ui.toast(String(reason), 'error');
    },
    join: (id, guest) => {
      const st = app.hostState;
      if (st.phase !== 'LOBBY') return '对局已开始，请等待本局结束';
      if (st.players.length >= game.limit) return '房间已满';
      if (st.players.some(p => p.id === id)) return '座位已被占用';
      const name = String(guest.name || '新玩家').slice(0, 12);
      const avatar = String(guest.avatar || '🎴').slice(0, 16);
      st.players.push(makeTable({ id, name, avatar }).players[0]);
      st.seq++;
      sfx.play('tap');
      ui.toast(name + ' 加入了房间', 'success');
    },
    leave: id => {
      const st = app.hostState;
      const player = st.players.find(p => p.id === id);
      if (!player) return;
      if (st.phase === 'LOBBY') {
        st.players.splice(st.players.indexOf(player), 1);
        ui.toast(player.name + ' 离开了房间');
      } else {
        player.isBot = true;
        player.connected = false;
        ui.toast(player.name + ' 已转为电脑托管');
      }
      st.seq++;
      ui.publish();
    },
    update: state => {
      clearTimeout(app.joinTimeout);
      if (!app.viewState) {
        sfx.play('tap');
        ui.toast('已进入房间 ' + code, 'success');
      }
      ui.update(state);
    },
  });
  app.channel = room;
  ui.url(code);
  if (host) {
    ui.publish();
    sfx.play('tap');
  } else {
    dom.lobbyRoomCode.textContent = code;
    dom.seatGrid.replaceChildren();
    dom.hostLobbyControls.classList.add('hidden');
    dom.guestLobbyNotice.classList.remove('hidden');
    dom.guestLobbyNotice.textContent = '正在寻找房主…';
    ui.screen('lobby');
    app.joinTimeout = setTimeout(() => {
      if (app.channel !== room || app.viewState) return;
      dom.guestLobbyNotice.textContent = '等待房主回应，请核对房号并确认双方都已刷新到新版。';
      ui.toast('正在重试连接 ' + code);
    }, 6500);
  }
  room.open().catch(error => {
    if (app.channel !== room) return;
    ui.exit(true);
    ui.toast(error.message || '无法建立加密连接', 'error');
  });
}
