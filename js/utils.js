import { state } from './state.js';

const COUNTER_NS = 'e-agora-chefe-tnks-app';
const globalStats = { visits: '--', games: '--' };
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

export function beep(freq, dur, type = 'sine') {
  if (!state.soundOn) return;
  if (audioCtx.state === 'suspended') audioCtx.resume();
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.12, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + dur);
}

export function vibrateDevice(pattern) {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try { navigator.vibrate(pattern); } catch (e) {}
  }
}

function renderGlobalCounter() {
  const el = document.getElementById('globalCounter');
  if (el) {
    el.textContent = `👀 Acessos: ${globalStats.visits} | 🎮 Partidas: ${globalStats.games}`;
  }
}

export async function trackVisit() {
  const alreadyCounted = sessionStorage.getItem('eac_visit_counted');
  const endpoint = alreadyCounted
    ? `https://api.counterapi.dev/v1/${COUNTER_NS}/visitas`
    : `https://api.counterapi.dev/v1/${COUNTER_NS}/visitas/up`;

  try {
    const res = await fetch(endpoint);
    const data = await res.json();
    if (data && typeof data.count === 'number') {
      globalStats.visits = data.count;
      sessionStorage.setItem('eac_visit_counted', '1');
      renderGlobalCounter();
    }
  } catch (e) {}
}

export async function trackGameStarted(increment = true) {
  const endpoint = increment
    ? `https://api.counterapi.dev/v1/${COUNTER_NS}/partidas/up`
    : `https://api.counterapi.dev/v1/${COUNTER_NS}/partidas`;

  try {
    const res = await fetch(endpoint);
    const data = await res.json();
    if (data && typeof data.count === 'number') {
      globalStats.games = data.count;
      renderGlobalCounter();
    }
  } catch (e) {}
}
