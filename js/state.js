export const STORAGE_KEY = 'e_agora_chefe_session_v5';
export const SESSION_TTL_MS = 2 * 60 * 60 * 1000; // Expira automaticamente após 2 horas sem atividade
export const READING_SECONDS = 6;
export const MAX_PLAYERS = 5;

export const state = {
  mode: 'solo',
  baseTime: 10,
  selectedCat: 'Todos',
  soundOn: true,
  timerInt: null,
  timeLeft: 0,
  maxTime: 10,
  currentCard: null,
  stage: 'idle',
  combo: 0,
  xp: 0,
  players: [
    { id: 'local_1', name: 'Jogador 1', score: 0 },
    { id: 'local_2', name: 'Jogador 2', score: 0 }
  ],
  chiefIdx: 0,
  challengerIdx: 1,
  twistTargetIdx: 1,
  myId: Math.random().toString(36).substring(2, 8),
  isHost: false,
  client: null,
  roomTopic: '',
  roomCode: ''
};

export function amIChief() {
  if (state.mode !== 'online') return true;
  const chief = state.players[state.chiefIdx];
  return chief && chief.id === state.myId;
}

export function pickRandomNonChief(preferDifferentFromIdx = -1) {
  const candidates = state.players
    .map((_, idx) => idx)
    .filter(idx => idx !== state.chiefIdx);

  if (candidates.length === 0) return 0;
  if (candidates.length > 1 && preferDifferentFromIdx !== -1) {
    const others = candidates.filter(idx => idx !== preferDifferentFromIdx);
    if (others.length > 0) {
      return others[Math.floor(Math.random() * others.length)];
    }
  }
  return candidates[Math.floor(Math.random() * candidates.length)];
}

export function saveSession() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({
    lastActivity: Date.now(),
    mode: state.mode,
    roomCode: state.roomCode,
    isHost: state.isHost,
    myId: state.myId,
    players: state.players,
    chiefIdx: state.chiefIdx,
    challengerIdx: state.challengerIdx,
    twistTargetIdx: state.twistTargetIdx,
    baseTime: state.baseTime,
    currentCard: state.currentCard,
    stage: state.stage
  }));
}

export function isSessionExpired(savedData) {
  if (!savedData || !savedData.lastActivity) return true;
  return (Date.now() - savedData.lastActivity) > SESSION_TTL_MS;
}

export function clearSession() {
  localStorage.removeItem(STORAGE_KEY);
}
