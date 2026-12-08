// 공정 오픈 모드 편집 패널. 공장 내부 카드와 전체 요약이 같은 렌더를 씁니다.
// 값은 facMetrics.stages에 바로 넣고, 이론 능력은 호출하는 쪽이 즉시 다시 계산합니다.

import { OEE, PROCESS_OPEN, getFactoryTurnMinutes, normalizeShiftHours } from '../config.js';
import { simState } from '../engine/simulation.js';
import {
  ensureProcessStages,
  normalizeStage,
  stageCapacity,
  processCostRates,
  bottleneckLabel
} from '../engine/process.js';
import { uiCache, getEl, setText, setChecked } from './dom.js';

let handlers = {
  onToggle() {},
  onEdit() {}
};

export function registerProcessHandlers(next) {
  handlers = { ...handlers, ...next };
}

function limits() {
  return PROCESS_OPEN.limits;
}

function sliderRow(prefix, stageId, field, label, min, max, step) {
  const id = `${prefix}-${stageId}-${field}`;
  return `
    <div class="slider-item">
      <div class="slider-head"><span>${label}</span><strong id="${id}-val" class="tabular"></strong></div>
      <input id="${id}" type="range" min="${min}" max="${max}" step="${step}" aria-label="${label}" />
    </div>`;
}

function stageCard(prefix, stage) {
  const L = limits();
  const defect = stage.hasDefect
    ? sliderRow(prefix, stage.id, 'defect', '불량률', Math.round(L.defectRate.min * 100), Math.round(L.defectRate.max * 100), 1)
    : '';
  return `
    <article class="process-stage" data-stage="${stage.id}">
      <header class="process-stage-head">
        <strong>${stage.name}</strong>
        <span id="${prefix}-${stage.id}-badge" class="process-badge">가동</span>
      </header>
      <div id="${prefix}-${stage.id}-metrics" class="process-metrics tabular"></div>
      ${sliderRow(prefix, stage.id, 'time', '가공시간 (분/EA)', L.processTime.min, L.processTime.max, 2)}
      ${sliderRow(prefix, stage.id, 'speed', '설비 속도', L.speed.min, L.speed.max, 0.1)}
      ${sliderRow(prefix, stage.id, 'workers', '작업자 수', L.workers.min, L.workers.max, 1)}
      ${sliderRow(prefix, stage.id, 'fail', '고장 확률', Math.round(L.failureProb.min * 100), Math.round(L.failureProb.max * 100), 1)}
      ${sliderRow(prefix, stage.id, 'repair', '수리 시간 (MTTR)', L.repairTime.min, L.repairTime.max, 1)}
      ${defect}
    </article>`;
}

function bindRange(id, read, write) {
  const el = getEl(id);
  if (!el || el.dataset.bound === '1') return;
  el.dataset.bound = '1';
  el.addEventListener('input', () => {
    write(read(el.value));
    handlers.onEdit();
  });
}

function mountProcessEditor(container, prefix) {
  const fm = simState.facMetrics;
  ensureProcessStages(fm);
  container.dataset.processEditor = prefix;
  container.innerHTML = `
    <div class="process-head">
      <div>
        <div class="ct-card-title">공정 오픈 모드</div>
        <div id="${prefix}-process-sub" class="ct-card-sub"></div>
      </div>
      <label class="toggle-wrap">
        <span>공정 오픈</span>
        <input id="${prefix}-proc-open" type="checkbox" />
        <span class="switch"></span>
      </label>
    </div>
    <div id="${prefix}-process-flow" class="process-flow tabular"></div>
    <div id="${prefix}-process-board" class="process-board">
      ${fm.stages.map((stage) => stageCard(prefix, stage)).join('')}
    </div>
    <p id="${prefix}-process-formula" class="hint-note">능력(EA/턴) = floor(작업자 × 속도 × ${PROCESS_OPEN.turnMinutes}분 / 가공시간). 특근이면 ×${OEE.overtimeCapaMultiplier}. 고장이 나면 그 공정은 수리 시간만큼 멈추고 앞 재공이 쌓입니다. 검사 불량은 폐기되고, 포장 양품만 완제품이 됩니다. 인건비 $${PROCESS_OPEN.workerCostPerTurn}/인·턴 (교대배율 연동), 수리비 $${PROCESS_OPEN.repairCostPerTurn}/공정·턴. 바꾸면 이론 소요·능력은 바로, 재고와 산출은 다음 턴부터 반영됩니다.</p>
  `;
  const forget = (id) => {
    delete uiCache.el[id];
    delete uiCache.text[id];
  };
  ['proc-open', 'process-sub', 'process-flow', 'process-formula'].forEach((suffix) => forget(`${prefix}-${suffix}`));
  fm.stages.forEach((stage) => {
    ['time', 'speed', 'workers', 'fail', 'repair', 'defect'].forEach((field) => {
      forget(`${prefix}-${stage.id}-${field}`);
      forget(`${prefix}-${stage.id}-${field}-val`);
    });
    forget(`${prefix}-${stage.id}-badge`);
    forget(`${prefix}-${stage.id}-metrics`);
  });

  const openEl = getEl(`${prefix}-proc-open`);
  if (openEl) {
    openEl.addEventListener('change', (e) => handlers.onToggle(e.target.checked));
  }
  fm.stages.forEach((stage) => {
    bindRange(`${prefix}-${stage.id}-time`, Number, (value) => { stage.processTime = value; normalizeStage(stage); });
    bindRange(`${prefix}-${stage.id}-speed`, Number, (value) => { stage.speed = value; normalizeStage(stage); });
    bindRange(`${prefix}-${stage.id}-workers`, Number, (value) => { stage.workers = value; normalizeStage(stage); });
    bindRange(`${prefix}-${stage.id}-fail`, Number, (value) => { stage.failureProb = value / 100; normalizeStage(stage); });
    bindRange(`${prefix}-${stage.id}-repair`, Number, (value) => { stage.repairTime = value; normalizeStage(stage); });
    if (stage.hasDefect) {
      bindRange(`${prefix}-${stage.id}-defect`, Number, (value) => { stage.defectRate = value / 100; normalizeStage(stage); });
    }
  });
}

export function ensureProcessEditors() {
  const ct = document.getElementById('ct-fac-process');
  if (ct && ct.dataset.processEditor !== 'ct') mountProcessEditor(ct, 'ct');
  const interior = document.getElementById('int-process-root');
  if (interior && interior.dataset.processEditor !== 'int') mountProcessEditor(interior, 'int');
  syncProcessEditors();
}

function setRange(id, numeric) {
  const el = getEl(id);
  if (!el || document.activeElement === el) return;
  if (Number(el.value) !== Number(numeric)) el.value = String(numeric);
}

function syncOne(container) {
  const prefix = container.dataset.processEditor;
  const fm = simState.facMetrics;
  if (!prefix || !fm.stages) return;
  setChecked(`${prefix}-proc-open`, Boolean(fm.processOpen));
  const board = document.getElementById(`${prefix}-process-board`);
  if (board) board.classList.toggle('hidden', !fm.processOpen);
  const flow = document.getElementById(`${prefix}-process-flow`);
  if (flow) flow.classList.toggle('hidden', !fm.processOpen);

  const rates = processCostRates(fm);
  const bottleneck = bottleneckLabel(fm);
  const turnMin = getFactoryTurnMinutes(fm);
  const shiftHours = normalizeShiftHours(fm.shiftHours);
  const sub = fm.processOpen
    ? `교대 ${shiftHours}h(${turnMin}분) · 병목 ${bottleneck} · 터치 ${fm.throughputTurns ?? '—'}턴 · 재공체류 ${fm.wipTurns ?? '—'}턴 · 이론 양품 ${fm.effCapa} EA/턴 · OEE ${fm.oee}% (A ${fm.effA} / P ${fm.openPerformance} / Q ${fm.openQuality}) · 인건비 $${rates.workerCost}/턴`
    : `끄면 기존 단일 공정과 같습니다. 켜면 다섯 공정의 능력(${shiftHours}h · ${turnMin}분)·고장·불량이 생산을 가릅니다.`;
  setText(`${prefix}-process-sub`, sub);
  setText(
    `${prefix}-process-formula`,
    `능력(EA/턴) = floor(작업자 × 속도 × ${turnMin}분(${shiftHours}h) / 가공시간). 특근이면 ×${OEE.overtimeCapaMultiplier}. 고장이 나면 그 공정은 수리 시간만큼 멈추고 앞 재공이 쌓입니다. 검사 불량은 폐기되고, 포장 양품만 완제품이 됩니다. 인건비 $${PROCESS_OPEN.workerCostPerTurn}×${shiftHours / 8}/인·턴, 수리비 $${PROCESS_OPEN.repairCostPerTurn}/공정·턴. 바꾸면 이론 소요·능력은 바로, 재고와 산출은 다음 턴부터 반영됩니다.`
  );

  if (flow && fm.processOpen) {
    const bits = [`원자재 ${fm.rmStock}`];
    fm.stages.forEach((stage, index) => {
      if (index > 0) bits.push(`재공 ${stage.wip}`);
      bits.push(stage.downThisTurn ? `${stage.name} 고장` : `${stage.name} ${stage.lastProcessed}`);
    });
    bits.push(simState.turn > 0 ? `양품 ${fm.lastProd}` : '양품 —');
    const text = bits.join(' → ');
    if (flow.textContent !== text) flow.textContent = text;
  }

  fm.stages.forEach((stage) => {
    const card = container.querySelector(`[data-stage="${stage.id}"]`);
    const liveCapa = stageCapacity(stage, fm.overtime, shiftHours);
    const badge = document.getElementById(`${prefix}-${stage.id}-badge`);
    const down = Boolean(stage.downThisTurn);
    const isBottleneck = fm.processOpen && fm.openBottleneckId === stage.id;
    if (card) {
      card.classList.toggle('is-down', down);
      card.classList.toggle('is-bottleneck', isBottleneck && !down);
    }
    if (badge) {
      const label = down ? '고장' : (isBottleneck ? '병목' : '가동');
      if (badge.textContent !== label) badge.textContent = label;
      badge.className = `process-badge${down ? ' is-down' : ''}${isBottleneck && !down ? ' is-bottleneck' : ''}`;
    }
    const metrics = document.getElementById(`${prefix}-${stage.id}-metrics`);
    if (metrics) {
      const seen = stage.downTurns + stage.upTurns;
      const util = seen === 0 || down || liveCapa <= 0 ? '—' : `${Math.round(stage.lastUtil * 100)}%`;
      const waiting = stage.id === 'INPUT' ? `원자재 ${fm.rmStock}` : `대기 ${stage.wip}`;
      const defectBit = stage.hasDefect ? ` · 직전 불량 ${stage.lastDefects}` : '';
      const text = `${waiting} · 능력 ${liveCapa} EA/턴 · 직전 ${stage.lastProcessed}${defectBit}\n가동률 ${util} · 비가동 ${stage.downTurns}/${seen || 0}턴`;
      if (metrics.textContent !== text) metrics.textContent = text;
    }
    setRange(`${prefix}-${stage.id}-time`, stage.processTime);
    setText(`${prefix}-${stage.id}-time-val`, `${stage.processTime} 분`);
    setRange(`${prefix}-${stage.id}-speed`, stage.speed);
    setText(`${prefix}-${stage.id}-speed-val`, `${Number(stage.speed).toFixed(1)}x`);
    setRange(`${prefix}-${stage.id}-workers`, stage.workers);
    setText(`${prefix}-${stage.id}-workers-val`, `${stage.workers} 명`);
    setRange(`${prefix}-${stage.id}-fail`, Math.round(stage.failureProb * 100));
    setText(`${prefix}-${stage.id}-fail-val`, `${Math.round(stage.failureProb * 100)}%`);
    setRange(`${prefix}-${stage.id}-repair`, stage.repairTime);
    setText(`${prefix}-${stage.id}-repair-val`, `${stage.repairTime} 턴`);
    if (stage.hasDefect) {
      setRange(`${prefix}-${stage.id}-defect`, Math.round(stage.defectRate * 100));
      setText(`${prefix}-${stage.id}-defect-val`, `${Math.round(stage.defectRate * 100)}%`);
    }
  });
}

export function syncProcessEditors() {
  document.querySelectorAll('[data-process-editor]').forEach(syncOne);
}
