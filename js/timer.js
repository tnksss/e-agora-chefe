import { state, READING_SECONDS, amIChief } from './state.js';
import { beep, vibrateDevice } from './utils.js';

export function updateEnergyBar(current, total, isReading = false) {
  const fill = document.getElementById('energyFill');
  const pct = Math.max(0, Math.min(100, (current / total) * 100));
  fill.style.width = `${pct}%`;

  if (isReading) {
    fill.style.backgroundColor = '#38bdf8';
  } else if (pct > 50) {
    fill.style.backgroundColor = '#10b981';
  } else if (pct > 25) {
    fill.style.backgroundColor = '#f59e0b';
  } else {
    fill.style.backgroundColor = '#ef4444';
  }
}

export function startAutoReadingCountdown(targetResponseSec, onAutoStartCallback) {
  clearInterval(state.timerInt);
  state.timeLeft = READING_SECONDS;
  state.maxTime = READING_SECONDS;
  document.getElementById('plusTimeBtn').disabled = true;

  const container = document.getElementById('timerContainer');
  const textEl = document.getElementById('timerDisplay');
  container.className = 'timer-container reading';
  textEl.textContent = `📖 Leia rápido: ${state.timeLeft}s (valendo ${targetResponseSec}s)`;
  updateEnergyBar(state.timeLeft, READING_SECONDS, true);

  state.timerInt = setInterval(() => {
    state.timeLeft--;
    if (state.timeLeft > 0) {
      textEl.textContent = `📖 Leia rápido: ${state.timeLeft}s (valendo ${targetResponseSec}s)`;
      updateEnergyBar(state.timeLeft, READING_SECONDS, true);
      if (state.timeLeft <= 2) beep(480, 0.08, 'sine');
    } else {
      clearInterval(state.timerInt);
      onAutoStartCallback();
    }
  }, 1000);
}

export function startResponseTimer(sec, onTimeoutCallback) {
  clearInterval(state.timerInt);
  state.timeLeft = sec;
  state.maxTime = sec;
  document.getElementById('plusTimeBtn').disabled = !amIChief();

  const container = document.getElementById('timerContainer');
  const textEl = document.getElementById('timerDisplay');

  const refreshUI = () => {
    container.className = state.timeLeft <= 3 && state.timeLeft > 0
      ? 'timer-container urgent'
      : 'timer-container';
    textEl.textContent = `${state.timeLeft}s`;
    updateEnergyBar(state.timeLeft, state.maxTime, false);
  };

  refreshUI();
  beep(620, 0.16, 'triangle');
  vibrateDevice(80);

  state.timerInt = setInterval(() => {
    state.timeLeft--;
    refreshUI();
    if (state.timeLeft <= 3 && state.timeLeft > 0) {
      beep(780, 0.12, 'square');
      vibrateDevice([140, 60, 140]);
    }
    if (state.timeLeft <= 0) {
      clearInterval(state.timerInt);
      beep(160, 0.55, 'sawtooth');
      vibrateDevice(450);
      onTimeoutCallback();
    }
  }, 1000);
}
