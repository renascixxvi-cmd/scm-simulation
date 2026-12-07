// 3D 공장 내부 설비 클릭 시 열리는 공정별 퀵 제어 팝오버

import { PROCESS_OPEN, getIndustryFactoryTheme } from '../config.js';
import { simState, syncFactoryDerived } from '../engine/simulation.js';
import { ensureProcessStages, normalizeStage, stageCapacity } from '../engine/process.js';
import { sceneRef } from './sceneRef.js';
import { getEl, showToast } from './dom.js';

let activeStageId = null;
let onMutateHook = null;

export function bindFactoryStagePopover(onMutate) {
  onMutateHook = onMutate;
  const closeBtn = getEl('fac-pop-close');
  if (closeBtn) {
    closeBtn.addEventListener('click', () => closeFactoryStagePopover());
  }
}

export function openFactoryStagePopover(stageId) {
  ensureProcessStages(simState.facMetrics);
  activeStageId = stageId;
  const pop = getEl('fac-stage-pop');
  if (pop) pop.classList.remove('hidden');
  renderFactoryStagePopover();
}

export function closeFactoryStagePopover() {
  activeStageId = null;
  const pop = getEl('fac-stage-pop');
  if (pop) pop.classList.add('hidden');
}

export function syncFactoryStagePopover() {
  if (!activeStageId || simState.focusedInteriorId !== 'FACTORY') {
    if (activeStageId) closeFactoryStagePopover();
    return;
  }
  renderFactoryStagePopover();
}

function renderFactoryStagePopover() {
  const pop = getEl('fac-stage-pop');
  const titleEl = getEl('fac-pop-title');
  const badgeEl = getEl('fac-pop-badge');
  const kpiEl = getEl('fac-pop-kpis');
  const ctrlEl = getEl('fac-pop-ctrls');
  if (!pop || !titleEl || !kpiEl || !ctrlEl) return;

  const fm = simState.facMetrics;
  ensureProcessStages(fm);
  const stage = fm.stages.find((s) => s.id === activeStageId);
  if (!stage) return;

  const limits = PROCESS_OPEN.limits;
  const capa = stageCapacity(stage, fm.overtime);
  const utilPct = Math.round((stage.lastUtil || 0) * 100);

  const indStage = getIndustryFactoryTheme(simState.modelId).stages.find((s) => s.id === stage.id);
  titleEl.textContent = `${indStage ? indStage.label : stage.name} 공정 제어`;
  if (badgeEl) {
    if (!fm.processOpen) {
      badgeEl.textContent = '블랙박스 모드';
      badgeEl.className = 'fac-pop-badge';
    } else if (stage.downThisTurn) {
      badgeEl.textContent = `고장 · 수리 ${stage.downRemaining}T`;
      badgeEl.className = 'fac-pop-badge is-down';
    } else if (fm.openBottleneckId === stage.id) {
      badgeEl.textContent = '병목 공정';
      badgeEl.className = 'fac-pop-badge is-warn';
    } else {
      badgeEl.textContent = '정상 가동';
      badgeEl.className = 'fac-pop-badge is-ok';
    }
  }

  kpiEl.innerHTML = `
    <div class="int-kpi"><span>이론 능력</span><strong>${capa} EA</strong></div>
    <div class="int-kpi"><span>직전 처리</span><strong>${stage.lastProcessed || 0} EA</strong></div>
    <div class="int-kpi"><span>대기 WIP</span><strong>${stage.id === 'INPUT' ? fm.rmStock : (stage.wip || 0)} EA</strong></div>
    <div class="int-kpi"><span>가동률</span><strong>${fm.processOpen ? `${utilPct}%` : '—'}</strong></div>
  `;

  const openNotice = fm.processOpen
    ? ''
    : `<div class="fac-pop-notice">
         <span>현재 공정 오픈 모드가 꺼져 있습니다.</span>
         <button id="fac-pop-enable" class="btn btn-sm btn-primary" type="button">오픈 모드 켜기</button>
       </div>`;

  ctrlEl.innerHTML = `
    ${openNotice}
    <div class="slider-item">
      <div class="slider-head"><span>작업자 수</span><strong class="tabular">${stage.workers} 명</strong></div>
      <input id="fac-pop-workers" type="range" min="${limits.workers.min}" max="${limits.workers.max}" step="1" value="${stage.workers}" />
    </div>
    <div class="slider-item">
      <div class="slider-head"><span>설비 속도</span><strong class="tabular">${Number(stage.speed).toFixed(2)}x</strong></div>
      <input id="fac-pop-speed" type="range" min="${limits.speed.min}" max="${limits.speed.max}" step="0.1" value="${stage.speed}" />
    </div>
    <div class="slider-item">
      <div class="slider-head"><span>단위 가공시간</span><strong class="tabular">${stage.processTime} 분</strong></div>
      <input id="fac-pop-time" type="range" min="${limits.processTime.min}" max="${limits.processTime.max}" step="0.5" value="${stage.processTime}" />
    </div>
  `;

  const enableBtn = getEl('fac-pop-enable');
  if (enableBtn) {
    enableBtn.addEventListener('click', () => {
      fm.processOpen = true;
      syncFactoryDerived();
      if (sceneRef.current) sceneRef.current.syncTurnState(simState);
      if (typeof onMutateHook === 'function') onMutateHook();
      showToast('공정 오픈 모드를 켰습니다 (5공정 개별 제어 활성)');
      renderFactoryStagePopover();
    });
  }

  const bindSlider = (elId, field) => {
    const inp = getEl(elId);
    if (!inp) return;
    inp.addEventListener('input', () => {
      if (!fm.processOpen) {
        fm.processOpen = true;
      }
      stage[field] = Number(inp.value);
      normalizeStage(stage);
      syncFactoryDerived();
      if (sceneRef.current) sceneRef.current.syncTurnState(simState);
      if (typeof onMutateHook === 'function') onMutateHook();
      renderFactoryStagePopover();
    });
  };

  bindSlider('fac-pop-workers', 'workers');
  bindSlider('fac-pop-speed', 'speed');
  bindSlider('fac-pop-time', 'processTime');
}
