import { RECREATIVOS_CARDS } from '../data/cards-recreativos.js';
import { ALERTA_CARDS } from '../data/cards-alerta.js';
import {
  state, STORAGE_KEY, MAX_PLAYERS,
  amIChief, pickRandomNonChief, saveSession, clearSession, isSessionExpired
} from './state.js';
import { beep, trackVisit, trackGameStarted } from './utils.js';
import { updateEnergyBar, startAutoReadingCountdown, startResponseTimer } from './timer.js';
import { renderScoreboard, renderIdleAction, showSafetyTipIfAvailable, updateStats } from './ui.js';
import { sendSync, connectToBroker, disconnectBroker } from './network.js';

const ALL_CARDS = [...RECREATIVOS_CARDS, ...ALERTA_CARDS];

function syncNameCallback(playerId, name) {
  sendSync({ type: 'UPDATE_NAME', playerId, name });
}

function setMode(m) {
  state.mode = m;
  document.getElementById('modeSolo').classList.toggle('active', m === 'solo');
  document.getElementById('modeDuo').classList.toggle('active', m === 'duo');
  document.getElementById('modeOnline').classList.toggle('active', m === 'online');
  document.getElementById('scoreboardWrapper').style.display = m !== 'solo' ? 'flex' : 'none';
  document.getElementById('onlineBox').classList.toggle('visible', m === 'online');

  if (m === 'duo' && state.players.length < 2) {
    state.players = [
      { id: 'local_1', name: 'Jogador 1', score: 0 },
      { id: 'local_2', name: 'Jogador 2', score: 0 }
    ];
  }
  renderScoreboard(syncNameCallback);
  if (!state.currentCard) renderIdleAction(nextCard);
}

function nextCard() {
  if (!amIChief()) return;
  trackGameStarted(true);

  const pool = state.selectedCat === 'Todos'
    ? RECREATIVOS_CARDS
    : state.selectedCat === 'TodosComAlerta'
      ? ALL_CARDS
      : state.selectedCat === 'Alerta Real'
        ? ALERTA_CARDS
        : RECREATIVOS_CARDS.filter(c => c.cat === state.selectedCat);

  state.currentCard = pool[Math.floor(Math.random() * pool.length)];
  state.challengerIdx = (state.chiefIdx + 1) % state.players.length;
  renderCardStage1(true);
}

function renderCardStage1(broadcast) {
  state.stage = 'reading1';
  document.getElementById('howToPlay').removeAttribute('open');
  document.getElementById('cardCat').textContent = state.currentCard.cat;
  document.getElementById('stageTag').textContent = 'Etapa 1: Leitura Relâmpago';
  document.getElementById('scenarioText').innerHTML = `
    <div>${state.currentCard.q}</div>
    <div class="question-prompt">❓ ${state.currentCard.askQ}</div>
  `;
  document.getElementById('twistBox').classList.remove('visible');
  document.getElementById('tipBox').classList.remove('visible');
  document.getElementById('skipBtn').disabled = !amIChief();

  const banner = document.getElementById('targetBanner');
  if (state.mode !== 'solo') {
    const challenger = state.players[state.challengerIdx];
    banner.style.display = 'block';
    banner.className = 'target-banner';
    banner.innerHTML = `🔥 Vez de <strong>${challenger.name}</strong> responder!`;
  } else {
    banner.style.display = 'none';
  }

  renderScoreboard(syncNameCallback);

  if (broadcast) {
    beep(440, 0.12);
    sendSync({
      type: 'CARD',
      card: state.currentCard,
      baseTime: state.baseTime,
      challengerIdx: state.challengerIdx
    });
  }
  saveSession();

  startAutoReadingCountdown(state.baseTime, () => {
    if (amIChief()) runStage1Timer(true);
  });

  if (amIChief()) {
    document.getElementById('actionArea').innerHTML =
      `<button class="btn btn-go" id="goStage1Btn">⚡ Já Li! Começar Agora (${state.baseTime}s)</button>`;
    document.getElementById('goStage1Btn').onclick = () => runStage1Timer(true);
  } else {
    document.getElementById('actionArea').innerHTML =
      `<div class="room-status" style="padding:12px; background:#0f172a; border-radius:10px;">📖 Leia rápido! O tempo vai disparar sozinho...</div>`;
  }
}

function runStage1Timer(broadcast) {
  state.stage = 'running1';
  if (broadcast) sendSync({ type: 'START_TIMER_1' });
  saveSession();
  document.getElementById('stageTag').textContent = 'Etapa 1: Responda!';
  startResponseTimer(state.baseTime, handleTimeout);

  if (amIChief()) {
    document.getElementById('actionArea').innerHTML =
      `<button class="btn btn-twist" id="twistBtn">⚡ Respondeu! Sortear Complicação</button>`;
    document.getElementById('twistBtn').onclick = () => {
      state.twistTargetIdx = pickRandomNonChief(state.challengerIdx);
      renderTwistReading(true);
    };
  } else {
    document.getElementById('actionArea').innerHTML =
      `<div class="room-status" style="padding:12px; background:#0f172a; border-radius:10px; color:#f59e0b;">🗣️ Fale sua resposta antes da barra zerar!</div>`;
  }
}

function renderTwistReading(broadcast) {
  state.stage = 'reading2';
  if (broadcast) {
    sendSync({ type: 'REVEAL_TWIST', twistTargetIdx: state.twistTargetIdx });
  }
  saveSession();
  clearInterval(state.timerInt);
  const twistTime = Math.max(4, state.baseTime - 2);

  const banner = document.getElementById('targetBanner');
  if (state.mode !== 'solo') {
    const twistPlayer = state.players[state.twistTargetIdx];
    banner.style.display = 'block';
    banner.className = 'target-banner twist-mode';
    banner.innerHTML = `🎲 Sorteado para a Complicação: <strong>${twistPlayer.name}</strong>!`;
    document.getElementById('twistTitle').textContent = `⚡ Complicação para ${twistPlayer.name}!`;
  } else {
    document.getElementById('twistTitle').textContent = '⚡ Complicação!';
  }

  document.getElementById('stageTag').textContent = 'Etapa 2: Leitura Relâmpago';
  document.getElementById('twistText').innerHTML = `
    <div>${state.currentCard.t}</div>
    <div class="twist-question">❓ ${state.currentCard.askT}</div>
  `;
  document.getElementById('twistBox').classList.add('visible');
  renderScoreboard(syncNameCallback);
  beep(750, 0.2, 'triangle');

  startAutoReadingCountdown(twistTime, () => {
    if (amIChief()) runStage2Timer(true);
  });

  if (amIChief()) {
    document.getElementById('actionArea').innerHTML =
      `<button class="btn btn-go" id="goStage2Btn">⚡ Já Li! Começar Agora (${twistTime}s)</button>`;
    document.getElementById('goStage2Btn').onclick = () => runStage2Timer(true);
  } else {
    document.getElementById('actionArea').innerHTML =
      `<div class="room-status" style="padding:12px; background:#0f172a; border-radius:10px;">⚡ Atenção! O tempo da complicação vai disparar...</div>`;
  }
}

function runStage2Timer(broadcast) {
  state.stage = 'running2';
  if (broadcast) sendSync({ type: 'START_TIMER_2' });
  saveSession();
  const twistTime = Math.max(4, state.baseTime - 2);
  document.getElementById('stageTag').textContent = 'Etapa 2: Sob Pressão!';
  startResponseTimer(twistTime, handleTimeout);

  if (state.mode === 'solo') {
    document.getElementById('actionArea').innerHTML =
      `<button class="btn btn-done" id="doneBtn">✅ Consegui Responder!</button>`;
    document.getElementById('doneBtn').onclick = () => completeSolo(true);
  } else if (amIChief()) {
    showChiefJudgment();
  } else {
    const twistPlayer = state.players[state.twistTargetIdx];
    document.getElementById('actionArea').innerHTML =
      `<div class="room-status" style="padding:12px; background:#0f172a; border-radius:10px; color:#ef4444;">🔥 ${twistPlayer.name}, resolva o imprevisto agora!</div>`;
  }
}

function showChiefJudgment() {
  if (!amIChief()) return;
  const twistPlayer = state.players[state.twistTargetIdx];
  document.getElementById('actionArea').innerHTML = `
    <div class="judge-label">👑 Nota do Chefe para <strong>${twistPlayer.name}</strong> (+1 pt para ${state.players[state.challengerIdx].name} na etapa 1):</div>
    <div class="btn-row">
      <button class="btn-judge judge-great" data-pts="2">🔥 +2 Mandou Bem</button>
      <button class="btn-judge judge-good" data-pts="1">😄 +1 Criativo</button>
      <button class="btn-judge judge-fail" data-pts="0">🥶 0 Travou</button>
    </div>`;
  document.querySelectorAll('.btn-judge').forEach(btn => {
    btn.onclick = () => applyJudgeScore(Number(btn.dataset.pts), true);
  });
}

function handleTimeout() {
  document.getElementById('plusTimeBtn').disabled = true;
  if (state.mode === 'solo') {
    state.combo = 0;
    showSafetyTipIfAvailable();
    updateStats();
    document.getElementById('actionArea').innerHTML =
      `<button class="btn btn-start" id="retryBtn">⏱️ Tempo Esgotado! Tentar Outro</button>`;
    document.getElementById('retryBtn').onclick = nextCard;
  } else if (amIChief()) {
    showChiefJudgment();
  } else {
    document.getElementById('actionArea').innerHTML =
      `<div class="room-status" style="padding:12px; background:#0f172a; border-radius:10px;">⏱️ Tempo esgotado! Aguardando nota do Chefe...</div>`;
  }
}

function completeSolo(success) {
  clearInterval(state.timerInt);
  document.getElementById('plusTimeBtn').disabled = true;
  if (success) {
    state.combo++;
    state.xp += 10 * state.combo;
    beep(880, 0.25);
  }
  showSafetyTipIfAvailable();
  updateStats();
  document.getElementById('actionArea').innerHTML =
    `<button class="btn btn-start" id="nextSoloBtn">🎲 Próximo Desafio</button>`;
  document.getElementById('nextSoloBtn').onclick = nextCard;
}

function applyJudgeScore(pts, broadcast) {
  if (broadcast) sendSync({ type: 'JUDGE', pts });
  clearInterval(state.timerInt);
  document.getElementById('plusTimeBtn').disabled = true;
  document.getElementById('skipBtn').disabled = true;

  if (state.players[state.challengerIdx]) state.players[state.challengerIdx].score += 1;
  if (state.players[state.twistTargetIdx]) state.players[state.twistTargetIdx].score += pts;

  if (pts > 0) beep(880, 0.25);
  showSafetyTipIfAvailable();

  state.chiefIdx = (state.chiefIdx + 1) % state.players.length;
  state.challengerIdx = (state.chiefIdx + 1) % state.players.length;
  state.stage = 'idle';
  state.currentCard = null;
  document.getElementById('targetBanner').style.display = 'none';

  renderScoreboard(syncNameCallback);
  saveSession();

  const nextChief = state.players[state.chiefIdx];
  if (amIChief()) {
    document.getElementById('actionArea').innerHTML =
      `<button class="btn btn-start" id="nextDuoBtn">👑 ${nextChief.name}, agora você é o Chefe! Sortear</button>`;
    document.getElementById('nextDuoBtn').onclick = nextCard;
  } else {
    document.getElementById('actionArea').innerHTML =
      `<div class="room-status" style="padding:12px; background:#0f172a; border-radius:10px;">🔄 Rodada encerrada! Agora <strong>${nextChief.name}</strong> é o 👑 Chefe!</div>`;
  }
}

function restoreCardFromState() {
  if (!state.currentCard) return;
  if (state.stage === 'reading1' || state.stage === 'running1') {
    renderCardStage1(false);
  } else if (state.stage === 'reading2' || state.stage === 'running2') {
    renderCardStage1(false);
    renderTwistReading(false);
  }
}

const networkHandlers = {
  onNextCard: nextCard,
  onRestoreCard: restoreCardFromState,
  onRemoteCard: (data) => {
    state.currentCard = data.card;
    state.baseTime = data.baseTime;
    state.challengerIdx = data.challengerIdx;
    renderCardStage1(false);
  },
  onRemoteTimer1: () => runStage1Timer(false),
  onRemoteTwist: (data) => {
    state.twistTargetIdx = data.twistTargetIdx;
    renderTwistReading(false);
  },
  onRemoteTimer2: () => runStage2Timer(false),
  onRemoteJudge: (pts) => applyJudgeScore(pts, false),
  onRemotePlusTime: () => {
    state.timeLeft += 3;
    state.maxTime = Math.max(state.maxTime, state.timeLeft);
    updateEnergyBar(state.timeLeft, state.maxTime, false);
    document.getElementById('timerDisplay').textContent = `${state.timeLeft}s`;
    document.getElementById('plusTimeBtn').disabled = true;
  },
  onRemoteRoomClosed: () => {
    alert('👑 O anfitrião encerrou a sala.');
    leaveRoom(false);
  },
  onRemoteResetGame: () => {
    resetScoresOnly(false);
  }
};

function resetScoresOnly(broadcast = true) {
  clearInterval(state.timerInt);
  state.players.forEach(p => { p.score = 0; });
  state.chiefIdx = 0;
  state.challengerIdx = state.players.length > 1 ? 1 : 0;
  state.stage = 'idle';
  state.currentCard = null;
  document.getElementById('twistBox').classList.remove('visible');
  document.getElementById('tipBox').classList.remove('visible');
  document.getElementById('targetBanner').style.display = 'none';
  document.getElementById('cardCat').textContent = 'Pronto?';
  document.getElementById('stageTag').textContent = 'Nova Partida';
  document.getElementById('timerContainer').className = 'timer-container';
  document.getElementById('timerDisplay').textContent = '--';
  updateEnergyBar(100, 100, false);
  document.getElementById('scenarioText').textContent = 'Placar zerado! Pronto para uma nova rodada.';
  renderScoreboard(syncNameCallback);
  renderIdleAction(nextCard);
  saveSession();
  if (broadcast) sendSync({ type: 'RESET_GAME' });
}

function leaveRoom(broadcastHostClose = true) {
  if (broadcastHostClose && state.isHost) sendSync({ type: 'ROOM_CLOSED' });
  clearInterval(state.timerInt);
  disconnectBroker();
  window.history.replaceState({}, document.title, window.location.pathname);

  state.roomCode = '';
  state.currentCard = null;
  state.stage = 'idle';
  state.players = [
    { id: 'local_1', name: 'Jogador 1', score: 0 },
    { id: 'local_2', name: 'Jogador 2', score: 0 }
  ];
  state.chiefIdx = 0;
  state.challengerIdx = 1;

  document.getElementById('onlineConnected').style.display = 'none';
  document.getElementById('onlineSetup').style.display = 'block';
  document.getElementById('joinCodeInput').value = '';
  document.getElementById('twistBox').classList.remove('visible');
  document.getElementById('tipBox').classList.remove('visible');
  document.getElementById('targetBanner').style.display = 'none';
  document.getElementById('cardCat').textContent = 'Pronto?';
  document.getElementById('stageTag').textContent = 'Aguardando';
  document.getElementById('timerContainer').className = 'timer-container';
  document.getElementById('timerDisplay').textContent = '--';
  updateEnergyBar(100, 100, false);
  document.getElementById('scenarioText').textContent = 'Escolha o modo acima e toque em "Sortear Desafio" para começar!';

  setMode('solo');
}

// Eventos de Interface
document.getElementById('soundBtn').onclick = () => {
  state.soundOn = !state.soundOn;
  document.getElementById('soundBtn').textContent = state.soundOn ? '🔊 Som' : '🔇 Mudo';
};

document.getElementById('shareAppBtn').onclick = async () => {
  const cleanUrl = `${window.location.origin}${window.location.pathname}`;
  const shareText = '⚡ Vem testar seu raciocínio rápido no jogo "E Agora, Chefe?"! Funciona direto no navegador (Solo ou até 5 jogadores):';
  if (navigator.share) {
    try {
      await navigator.share({ title: '⚡ E Agora, Chefe?', text: shareText, url: cleanUrl });
      return;
    } catch (e) {}
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(`${shareText} ${cleanUrl}`)}`, '_blank');
};

document.getElementById('modeSolo').onclick = () => setMode('solo');
document.getElementById('modeDuo').onclick = () => setMode('duo');
document.getElementById('modeOnline').onclick = () => setMode('online');

document.getElementById('addPlayerBtn').onclick = () => {
  if (state.players.length < MAX_PLAYERS) {
    const num = state.players.length + 1;
    state.players.push({ id: `local_${num}`, name: `Jogador ${num}`, score: 0 });
    renderScoreboard(syncNameCallback);
  }
};

document.getElementById('removePlayerBtn').onclick = () => {
  if (state.players.length > 2) {
    state.players.pop();
    if (state.chiefIdx >= state.players.length) state.chiefIdx = 0;
    renderScoreboard(syncNameCallback);
  }
};

document.getElementById('createRoomBtn').onclick = () => {
  const code = Math.random().toString(36).substring(2, 6).toUpperCase();
  connectToBroker(code, true, false, networkHandlers);
};

document.getElementById('joinRoomBtn').onclick = () => {
  const code = document.getElementById('joinCodeInput').value.trim().toUpperCase();
  if (code) connectToBroker(code, false, false, networkHandlers);
};

document.getElementById('leaveRoomBtn').onclick = () => leaveRoom(true);
document.getElementById('resetGameBtn').onclick = () => resetScoresOnly(true);

document.getElementById('shareWhatsBtn').onclick = () => {
  const url = `${window.location.origin}${window.location.pathname}?sala=${state.roomCode}`;
  const msg = encodeURIComponent(`Vem jogar "E Agora, Chefe?" (até 5 jogadores)! Clique para entrar na sala ${state.roomCode}: ${url}`);
  window.open(`https://wa.me/?text=${msg}`, '_blank');
};

document.getElementById('startBtn').onclick = nextCard;
document.getElementById('skipBtn').onclick = nextCard;
document.getElementById('plusTimeBtn').onclick = () => {
  if (!amIChief()) return;
  state.timeLeft += 3;
  state.maxTime = Math.max(state.maxTime, state.timeLeft);
  updateEnergyBar(state.timeLeft, state.maxTime, false);
  document.getElementById('timerDisplay').textContent = `${state.timeLeft}s`;
  document.getElementById('plusTimeBtn').disabled = true;
  beep(520, 0.15);
  sendSync({ type: 'PLUS_TIME' });
};

document.querySelectorAll('#timeControls .pill').forEach(btn => {
  btn.onclick = () => {
    state.baseTime = Number(btn.dataset.time);
    document.querySelectorAll('#timeControls .pill').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    saveSession();
  };
});

document.querySelectorAll('#catControls .pill').forEach(btn => {
  btn.onclick = () => {
    state.selectedCat = btn.dataset.cat;
    document.querySelectorAll('#catControls .pill').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
  };
});

function initSession() {
  trackVisit();
  trackGameStarted(false);

  const urlSala = new URLSearchParams(window.location.search).get('sala');
  const savedRaw = localStorage.getItem(STORAGE_KEY);

  if (savedRaw) {
    try {
      const saved = JSON.parse(savedRaw);
      if (isSessionExpired(saved)) {
        clearSession();
        if (urlSala) {
          setMode('online');
          document.getElementById('joinCodeInput').value = urlSala.toUpperCase();
        }
        return;
      }
      if (urlSala && urlSala.toUpperCase() !== saved.roomCode) {
        setMode('online');
        document.getElementById('joinCodeInput').value = urlSala.toUpperCase();
        return;
      }

      if (saved.mode === 'online' && saved.roomCode) {
        state.myId = saved.myId || state.myId;
        state.players = saved.players || state.players;
        state.chiefIdx = saved.chiefIdx || 0;
        state.challengerIdx = saved.challengerIdx || 0;
        state.twistTargetIdx = saved.twistTargetIdx || 0;
        state.baseTime = saved.baseTime || 10;
        state.currentCard = saved.currentCard || null;
        state.stage = saved.stage || 'idle';

        setMode('online');
        connectToBroker(saved.roomCode, saved.isHost, true, networkHandlers);
        if (state.currentCard) restoreCardFromState();
        return;
      }
    } catch (e) {
      clearSession();
    }
  }

  if (urlSala) {
    setMode('online');
    document.getElementById('joinCodeInput').value = urlSala.toUpperCase();
  }
}

initSession();
