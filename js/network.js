import { state, MAX_PLAYERS, saveSession, clearSession } from './state.js';
import { beep } from './utils.js';
import { renderScoreboard, renderIdleAction } from './ui.js';

export function sendSync(payload) {
  if (state.mode === 'online' && state.client && state.client.connected) {
    state.client.publish(state.roomTopic, JSON.stringify({ ...payload, sender: state.myId }));
  }
}

export function connectToBroker(code, isHost, isReconnect = false, handlers = {}) {
  state.roomCode = code;
  state.roomTopic = `e-agora-chefe-app/sala/${code}`;
  state.isHost = isHost;

  const typedName = document.getElementById('myOnlineNameInput').value.trim();
  const myName = typedName || (isHost ? 'Criador (Chefe)' : `Jogador ${state.players.length + 1}`);

  if (isHost && !isReconnect) {
    state.players = [{ id: state.myId, name: myName, score: 0 }];
    state.chiefIdx = 0;
    state.challengerIdx = 0;
  }

  document.getElementById('onlineSetup').style.display = 'none';
  document.getElementById('onlineConnected').style.display = 'block';
  document.getElementById('shareWhatsBtn').style.display = isHost ? 'inline-block' : 'none';
  document.getElementById('roomStatusText').textContent = `⏳ Conectando à sala ${code}...`;

  saveSession();
  renderScoreboard((playerId, name) => sendSync({ type: 'UPDATE_NAME', playerId, name }));
  if (!state.currentCard && handlers.onNextCard) renderIdleAction(handlers.onNextCard);

  if (state.client) {
    try { state.client.end(true); } catch (e) {}
  }

  state.client = mqtt.connect('wss://broker.emqx.io:8084/mqtt', {
    clientId: 'chefe_' + state.myId,
    clean: true,
    reconnectPeriod: 2000
  });

  state.client.on('connect', () => {
    state.client.subscribe(state.roomTopic, () => {
      if (isHost) {
        document.getElementById('roomStatusText').textContent = `📡 Sala ${code} (${state.players.length}/${MAX_PLAYERS} jogadores)`;
        if (isReconnect) sendSync({ type: 'REQUEST_STATE' });
      } else {
        document.getElementById('roomStatusText').textContent = `✅ Conectado na Sala ${code}!`;
        sendSync({ type: 'JOIN_REQUEST', player: { id: state.myId, name: myName, score: 0 } });
        if (!isReconnect) beep(880, 0.25);
      }
    });
  });

  state.client.on('message', (topic, message) => {
    const data = JSON.parse(message.toString());
    if (data.sender === state.myId) return;

    if (data.type === 'JOIN_REQUEST' && state.isHost) {
      const exists = state.players.find(p => p.id === data.player.id);
      if (!exists && state.players.length < MAX_PLAYERS) {
        state.players.push(data.player);
        if (state.players.length === 2) state.challengerIdx = 1;
        beep(880, 0.25);
      }
      document.getElementById('roomStatusText').textContent = `✅ Sala ${code} (${state.players.length}/${MAX_PLAYERS} jogadores)`;
      renderScoreboard((playerId, name) => sendSync({ type: 'UPDATE_NAME', playerId, name }));
      if (handlers.onNextCard) renderIdleAction(handlers.onNextCard);
      saveSession();
      sendSync({
        type: 'FULL_STATE',
        players: state.players,
        chiefIdx: state.chiefIdx,
        challengerIdx: state.challengerIdx,
        twistTargetIdx: state.twistTargetIdx,
        baseTime: state.baseTime,
        currentCard: state.currentCard,
        stage: state.stage
      });
    } else if (data.type === 'REQUEST_STATE' && state.isHost) {
      sendSync({
        type: 'FULL_STATE',
        players: state.players,
        chiefIdx: state.chiefIdx,
        challengerIdx: state.challengerIdx,
        twistTargetIdx: state.twistTargetIdx,
        baseTime: state.baseTime,
        currentCard: state.currentCard,
        stage: state.stage
      });
    } else if (data.type === 'FULL_STATE') {
      state.players = data.players;
      state.chiefIdx = data.chiefIdx;
      state.challengerIdx = data.challengerIdx;
      state.twistTargetIdx = data.twistTargetIdx;
      state.baseTime = data.baseTime;
      document.getElementById('roomStatusText').textContent = `✅ Sala ${code} (${state.players.length}/${MAX_PLAYERS} jogadores)`;
      renderScoreboard((playerId, name) => sendSync({ type: 'UPDATE_NAME', playerId, name }));
      if (data.currentCard) {
        state.currentCard = data.currentCard;
        state.stage = data.stage;
        if (handlers.onRestoreCard) handlers.onRestoreCard();
      } else if (handlers.onNextCard) {
        renderIdleAction(handlers.onNextCard);
      }
      saveSession();
    } else if (data.type === 'UPDATE_NAME') {
      const p = state.players.find(pl => pl.id === data.playerId);
      if (p) {
        p.name = data.name;
        renderScoreboard((playerId, name) => sendSync({ type: 'UPDATE_NAME', playerId, name }));
        saveSession();
      }
    } else if (data.type === 'CARD' && handlers.onRemoteCard) {
      handlers.onRemoteCard(data);
    } else if (data.type === 'START_TIMER_1' && handlers.onRemoteTimer1) {
      handlers.onRemoteTimer1();
    } else if (data.type === 'REVEAL_TWIST' && handlers.onRemoteTwist) {
      handlers.onRemoteTwist(data);
    } else if (data.type === 'START_TIMER_2' && handlers.onRemoteTimer2) {
      handlers.onRemoteTimer2();
    } else if (data.type === 'JUDGE' && handlers.onRemoteJudge) {
      handlers.onRemoteJudge(data.pts);
    } else if (data.type === 'PLUS_TIME' && handlers.onRemotePlusTime) {
      handlers.onRemotePlusTime();
    } else if (data.type === 'ROOM_CLOSED' && handlers.onRemoteRoomClosed) {
      handlers.onRemoteRoomClosed();
    } else if (data.type === 'RESET_GAME' && handlers.onRemoteResetGame) {
      handlers.onRemoteResetGame();
    }
  });
}

export function disconnectBroker() {
  if (state.client) {
    try { state.client.end(true); } catch (e) {}
    state.client = null;
  }
  clearSession();
}
