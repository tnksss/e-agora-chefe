import { state, MAX_PLAYERS, amIChief, saveSession } from './state.js';

export function renderScoreboard(onNameSync) {
  const grid = document.getElementById('playersGrid');
  grid.innerHTML = '';

  state.players.forEach((p, idx) => {
    const isChief = idx === state.chiefIdx;
    const isTwistTarget = (state.stage === 'reading2' || state.stage === 'running2') && idx === state.twistTargetIdx;
    const isChallenger = (state.stage === 'reading1' || state.stage === 'running1' || state.stage === 'idle') && idx === state.challengerIdx;

    let boxClass = 'player-box';
    let badge = `Jogador ${idx + 1}`;
    if (isChief) { boxClass += ' chief'; badge = '👑 Chefe'; }
    else if (isTwistTarget) { boxClass += ' twist-target'; badge = '⚡ Complicação!'; }
    else if (isChallenger) { boxClass += ' challenger'; badge = '🔥 Desafiado'; }

    const div = document.createElement('div');
    div.className = boxClass;
    const canEditName = state.mode === 'duo' || p.id === state.myId;

    div.innerHTML = `
      <span class="role-badge">${badge}</span>
      <input class="player-name" value="${p.name}" ${canEditName ? '' : 'readonly'} data-idx="${idx}" />
      <span class="player-score">${p.score}</span>
    `;

    const input = div.querySelector('input');
    input.oninput = (e) => {
      state.players[idx].name = e.target.value || `Jogador ${idx + 1}`;
      saveSession();
      if (state.mode === 'online' && onNameSync) {
        onNameSync(p.id, state.players[idx].name);
      }
    };

    grid.appendChild(div);
  });

  document.getElementById('localPlayerControls').style.display = state.mode === 'duo' ? 'flex' : 'none';
  document.getElementById('addPlayerBtn').disabled = state.players.length >= MAX_PLAYERS;
  document.getElementById('removePlayerBtn').disabled = state.players.length <= 2;
}

export function renderIdleAction(onStartCard) {
  document.getElementById('targetBanner').style.display = 'none';

  if (state.mode === 'online' && state.players.length < 2) {
    document.getElementById('actionArea').innerHTML =
      `<div class="room-status" style="padding:12px; background:#0f172a; border-radius:10px;">⏳ Convide pelo menos mais 1 jogador para começar!</div>`;
    return;
  }

  const chiefName = state.players[state.chiefIdx]?.name || 'Chefe';
  if (amIChief()) {
    document.getElementById('actionArea').innerHTML =
      `<button class="btn btn-start" id="startBtn">🎲 Sortear Desafio (${chiefName} é Chefe)</button>`;
    document.getElementById('startBtn').onclick = onStartCard;
  } else {
    document.getElementById('actionArea').innerHTML =
      `<div class="room-status" style="padding:12px; background:#0f172a; border-radius:10px;">👑 Aguardando <strong>${chiefName}</strong> sortear o card...</div>`;
  }
}

export function showSafetyTipIfAvailable() {
  if (state.currentCard && state.currentCard.tip) {
    document.getElementById('tipText').textContent = state.currentCard.tip;
    document.getElementById('tipBox').classList.add('visible');
  }
}

export function updateStats() {
  const { combo, xp } = state;
  const rank = xp >= 300 ? 'Chefe Supremo' : xp >= 150 ? 'Diretor' : xp >= 50 ? 'Gerente' : 'Estagiário';
  document.getElementById('statsBar').textContent = `Combo: ${combo} 🔥 | XP: ${xp} (${rank})`;
}
