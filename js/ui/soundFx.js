// 외부 음원 파일 없이 Web Audio API로 경량 시뮬레이션 효과음을 합성합니다.

let audioCtx = null;
let soundEnabled = false;

function ensureCtx() {
  if (!soundEnabled) return null;
  const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq, duration = 0.08, type = 'sine', gainPeak = 0.06, delay = 0) {
  const ctx = ensureCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function setSoundEnabled(enabled) {
  soundEnabled = Boolean(enabled);
  if (soundEnabled) playClick();
}

export function isSoundEnabled() {
  return soundEnabled;
}

export function playClick() {
  playTone(620, 0.045, 'triangle', 0.05);
}

export function playTurnTick() {
  playTone(340, 0.035, 'sine', 0.035);
}

export function playSuccess() {
  playTone(523, 0.07, 'sine', 0.05, 0);
  playTone(659, 0.09, 'sine', 0.05, 0.06);
}

export function playAlert() {
  playTone(440, 0.09, 'sawtooth', 0.035, 0);
  playTone(310, 0.14, 'sawtooth', 0.04, 0.09);
}
