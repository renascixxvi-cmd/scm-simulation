// 외부 음원 파일 없이 Web Audio API로 부드럽고 구분감 있는 타이쿤 효과음을 합성합니다.

let audioCtx = null;
let masterBus = null;
let soundEnabled = false;
let stormNodes = null;
let stormActive = false;

function ensureBus() {
  if (!soundEnabled) return null;
  const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctx();
      const comp = audioCtx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-16, audioCtx.currentTime);
      comp.knee.setValueAtTime(18, audioCtx.currentTime);
      comp.ratio.setValueAtTime(6, audioCtx.currentTime);
      comp.attack.setValueAtTime(0.004, audioCtx.currentTime);
      comp.release.setValueAtTime(0.15, audioCtx.currentTime);

      const gain = audioCtx.createGain();
      gain.gain.setValueAtTime(0.7, audioCtx.currentTime);

      comp.connect(gain);
      gain.connect(audioCtx.destination);
      masterBus = comp;
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return masterBus ? { ctx: audioCtx, out: masterBus } : null;
}

function playFilteredTone({
  freq,
  endFreq = null,
  duration = 0.08,
  type = 'sine',
  gainPeak = 0.06,
  delay = 0,
  cutoff = 2400
}) {
  const bus = ensureBus();
  if (!bus) return;
  const { ctx, out } = bus;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== null && endFreq > 0) {
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
  }

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(cutoff, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainPeak), now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(out);
  osc.start(now);
  osc.stop(now + duration + 0.025);
}

function stopStormNodesImmediate() {
  if (!stormNodes || !audioCtx) return;
  const { src, gain } = stormNodes;
  try {
    const now = audioCtx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
    src.stop(now + 0.1);
  } catch {
    // Ignore stop errors if already stopped
  }
  stormNodes = null;
}

export function setStormAmbience(active) {
  stormActive = Boolean(active);
  if (!soundEnabled || !stormActive) {
    if (stormNodes && audioCtx) {
      const { src, gain } = stormNodes;
      const now = audioCtx.currentTime;
      try {
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);
        src.stop(now + 0.65);
      } catch {
        // Ignore
      }
      stormNodes = null;
    }
    return;
  }

  const bus = ensureBus();
  if (!bus || stormNodes) return;
  const { ctx, out } = bus;
  const bufferSize = Math.floor(ctx.sampleRate * 2);
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < bufferSize; i += 1) {
    const white = Math.random() * 2 - 1;
    // Soft pink/brownish rain texture
    last = (last + 0.04 * white) / 1.04;
    data[i] = last * 2.8;
  }

  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(920, ctx.currentTime);

  const gain = ctx.createGain();
  const now = ctx.currentTime;
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.035, now + 0.6);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(out);
  src.start(now);
  stormNodes = { src, gain };
}

export function setSoundEnabled(enabled) {
  soundEnabled = Boolean(enabled);
  if (soundEnabled) {
    playClick();
    if (stormActive) setStormAmbience(true);
  } else {
    stopStormNodesImmediate();
  }
}

export function isSoundEnabled() {
  return soundEnabled;
}

// 부드러운 우드블록/팝 클릭
export function playClick() {
  playFilteredTone({
    freq: 760,
    endFreq: 420,
    duration: 0.045,
    type: 'triangle',
    gainPeak: 0.045,
    cutoff: 1600
  });
}

// 마림바 스위치 ON/OFF
export function playToggle(on) {
  if (on) {
    playFilteredTone({ freq: 480, endFreq: 680, duration: 0.075, type: 'sine', gainPeak: 0.05, cutoff: 2000 });
  } else {
    playFilteredTone({ freq: 540, endFreq: 360, duration: 0.075, type: 'sine', gainPeak: 0.045, cutoff: 1800 });
  }
}

// 절제된 시계/메트로놈 틱 (짝/홀수 턴 미세 강약 교대)
export function playTurnTick(turn = 0) {
  const accent = (Number(turn) || 0) % 2 === 0;
  playFilteredTone({
    freq: accent ? 520 : 420,
    endFreq: accent ? 390 : 320,
    duration: 0.04,
    type: 'triangle',
    gainPeak: accent ? 0.032 : 0.024,
    cutoff: 1200
  });
}

// 새 하루 아침(Day 전환) 부드러운 2화음 차임
export function playDawnChime() {
  playFilteredTone({ freq: 659.25, duration: 0.14, type: 'sine', gainPeak: 0.032, delay: 0, cutoff: 2200 });
  playFilteredTone({ freq: 987.77, duration: 0.22, type: 'sine', gainPeak: 0.035, delay: 0.09, cutoff: 2400 });
}

// 물류 출고/로켓배송 전용 5도 차임
export function playShipDispatch() {
  playFilteredTone({ freq: 523.25, duration: 0.09, type: 'triangle', gainPeak: 0.036, delay: 0, cutoff: 1900 });
  playFilteredTone({ freq: 523.25, duration: 0.1, type: 'sine', gainPeak: 0.028, delay: 0, cutoff: 2200 });
  playFilteredTone({ freq: 783.99, duration: 0.14, type: 'triangle', gainPeak: 0.04, delay: 0.065, cutoff: 2100 });
  playFilteredTone({ freq: 783.99, duration: 0.15, type: 'sine', gainPeak: 0.03, delay: 0.065, cutoff: 2400 });
}

// 생산/판매 호조 심즈풍 3화음 아르페지오
export function playSuccess() {
  playFilteredTone({ freq: 523.25, duration: 0.08, type: 'sine', gainPeak: 0.04, delay: 0, cutoff: 2400 });
  playFilteredTone({ freq: 659.25, duration: 0.09, type: 'sine', gainPeak: 0.042, delay: 0.055, cutoff: 2400 });
  playFilteredTone({ freq: 783.99, duration: 0.14, type: 'sine', gainPeak: 0.045, delay: 0.11, cutoff: 2600 });
}

// 설비 고장/원자재 부족 경고 (950Hz 로우패스 필터)
export function playBreakdownAlert() {
  playFilteredTone({ freq: 320, duration: 0.09, type: 'sawtooth', gainPeak: 0.034, delay: 0, cutoff: 950 });
  playFilteredTone({ freq: 240, duration: 0.15, type: 'sawtooth', gainPeak: 0.038, delay: 0.095, cutoff: 950 });
}

// 소매 품절/이탈 알림 (하강 단3도, 고장음과 구분)
export function playStockoutAlert() {
  playFilteredTone({ freq: 440, duration: 0.085, type: 'triangle', gainPeak: 0.04, delay: 0, cutoff: 1500 });
  playFilteredTone({ freq: 349.23, duration: 0.14, type: 'triangle', gainPeak: 0.042, delay: 0.08, cutoff: 1300 });
}

// DC 보관 초과 / 하역 정체 경고용 저음 펄스
export function playStorageOverflowAlert() {
  playFilteredTone({ freq: 260, endFreq: 210, duration: 0.11, type: 'triangle', gainPeak: 0.044, delay: 0, cutoff: 850 });
  playFilteredTone({ freq: 210, endFreq: 185, duration: 0.13, type: 'triangle', gainPeak: 0.04, delay: 0.11, cutoff: 780 });
}

// 긴급 수리 완료 복구음
export function playRepairSuccess() {
  playFilteredTone({ freq: 440, duration: 0.075, type: 'triangle', gainPeak: 0.04, delay: 0, cutoff: 2200 });
  playFilteredTone({ freq: 554.37, duration: 0.08, type: 'triangle', gainPeak: 0.042, delay: 0.06, cutoff: 2400 });
  playFilteredTone({ freq: 659.25, duration: 0.13, type: 'sine', gainPeak: 0.045, delay: 0.12, cutoff: 2600 });
}

// 기존 호환용
export function playAlert() {
  playBreakdownAlert();
}
