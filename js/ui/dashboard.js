// 상단 바, 우측 인스펙터, 전체 요약(CT), 컷어웨이 카드.
// 지표 숫자의 계산식은 js/engine/kpi.js에 있습니다.

import { NODE_IDS, NODE_META, DC_CENTER_TYPES, FACTORY_SHIFTS, normalizeShiftHours, getNodeDisplayMeta, formatSimClock } from '../config.js';
import { simState, getPipeSum, getNodeOO, getNodeBWE, getDemandObservation, syncFactoryDerived, syncWarehouseDerived, applyDcCenterType, setFactoryShiftHours, isNodeBypassed } from '../engine/simulation.js';
import { formatFillRate, formatSupplierOtif, formatDcOccupancy, formatBullwhip } from '../engine/kpi.js';
import { setProcessOpen, refreshOpenProcessMetrics, bottleneckLabel } from '../engine/process.js';
import { computeTaktAndBalance, computeUtilAndEfficiency, computeSixBigLosses, deriveFactoryKingman } from '../engine/diagnostics.js';
import { sceneRef } from './sceneRef.js';
import { uiCache, getEl, setText, setChecked, showToast, syncSlider } from './dom.js';
import { redrawVisibleCharts } from './charts.js';
import { registerProcessHandlers, ensureProcessEditors } from './processPanel.js';
import { closeFactoryStagePopover, syncFactoryStagePopover } from './factoryStagePopover.js';
import { closeDcZonePopover, syncDcZonePopover } from './dcZonePopover.js';
import { syncInspectorRoleCard } from './modelGuide.js';
import { redrawStressCharts } from './stressPanel.js';

function formatPipelineSummary(pipeKey) {
  const arr = simState.pipelines[pipeKey];
  if (!arr || arr.length === 0) return '현재 운송 중인 물량이 없습니다.';
  return arr.map((p) => `[${p.qty} EA · T+${Math.max(0, p.arrivalTurn - simState.turn)} 도착 (Turn ${p.arrivalTurn})]`).join('  |  ');
}

function getNodeStatusBadge(n) {
  if (n.backlog > 0) return { cls: 'badge-danger', txt: '품절/위험' };
  if (n.oh < n.safetyStock * 0.6) return { cls: 'badge-warn', txt: '재고주의' };
  return { cls: 'badge-ok', txt: '정상' };
}

export function selectNode(id) {
  simState.selectedNodeId = id === 'RAW_TERMINAL' ? 'SUPPLIER' : id;
  syncAllUI();
}

export function focusInterior(id) {
  simState.selectedNodeId = id === 'RAW_TERMINAL' ? 'SUPPLIER' : id;
  simState.focusedInteriorId = id;
  setMainTab('3D');
  getEl('btn-exit-interior').classList.remove('hidden');
  getEl('interior-card').classList.remove('hidden');
  const camPresets = getEl('cam-presets');
  if (camPresets) {
    camPresets.classList.remove('hidden');
    camPresets.querySelectorAll('[data-cam-preset]').forEach((b) => {
      b.classList.toggle('active', b.dataset.camPreset === 'iso');
    });
  }
  closeFactoryStagePopover();
  closeDcZonePopover();
  if (sceneRef.current) {
    sceneRef.current.focusNode(id);
    sceneRef.current.applyCutawayVisibility();
  }
  syncAllUI();
}

export function exitInterior() {
  simState.focusedInteriorId = null;
  getEl('btn-exit-interior').classList.add('hidden');
  getEl('interior-card').classList.add('hidden');
  const camPresets = getEl('cam-presets');
  if (camPresets) camPresets.classList.add('hidden');
  closeFactoryStagePopover();
  closeDcZonePopover();
  if (sceneRef.current) {
    sceneRef.current.resetCamera();
    sceneRef.current.applyCutawayVisibility();
  }
  syncAllUI();
}

export function setMainTab(tab) {
  simState.mainTab = tab;
  getEl('tab-3d').classList.toggle('active', tab === '3D');
  getEl('tab-ct').classList.toggle('active', tab === 'CT');
  getEl('view-3d').classList.toggle('hidden', tab !== '3D');
  getEl('view-ct').classList.toggle('hidden', tab !== 'CT');
  syncAllUI();
  if (tab === '3D' && sceneRef.current) sceneRef.current.handleResize();
  if (tab === 'CT') requestAnimationFrame(redrawVisibleCharts);
}

export function setCtSubTab(sub) {
  simState.ctSubTab = sub;
  if (uiCache.ctTabEls) uiCache.ctTabEls.forEach((b) => b.classList.toggle('active', b.dataset.ct === sub));
  if (uiCache.ctPaneEls) uiCache.ctPaneEls.forEach((p) => p.classList.toggle('hidden', p.id !== `ct-pane-${sub}`));
  syncAllUI();
  requestAnimationFrame(redrawVisibleCharts);
}

// Build interior KPI card once per facility, then update only .mk-val text nodes
function renderFocusedInteriorCard() {
  const id = simState.focusedInteriorId;
  if (!id) return;
  const n = simState.nodes[id];
  const kpiEl = getEl('int-card-kpis');
  const ctrlEl = getEl('int-card-ctrls');
  const cardTitle = id === 'RAW_TERMINAL'
    ? '00. 원자재 조달 터미널 LIVE METRICS'
    : `${NODE_META[id].name} LIVE METRICS`;
  setText('int-card-title', cardTitle);
  const needRebuild = ctrlEl.dataset.builtFor !== id;

  const updateKpiSlots = (items) => {
    if (needRebuild || !uiCache.intKpiValEls || kpiEl.dataset.builtFor !== id) {
      kpiEl.dataset.builtFor = id;
      kpiEl.innerHTML = items.map((it) =>
        `<div class="mini-kpi"><div class="mk-lbl">${it.lbl}</div><div class="mk-val"${it.style ? ` style="${it.style}"` : ''}>${it.val}</div></div>`
      ).join('');
      uiCache.intKpiValEls = kpiEl.querySelectorAll('.mk-val');
    } else {
      for (let i = 0; i < items.length; i++) {
        const vStr = String(items[i].val);
        if (uiCache.intKpiValEls[i] && uiCache.intKpiValEls[i].textContent !== vStr) {
          uiCache.intKpiValEls[i].textContent = vStr;
        }
      }
    }
  };

  if (id === 'RAW_TERMINAL') {
    const sup = simState.nodes.SUPPLIER;
    const rtm = simState.rawMetrics;
    const rawPipeQty = getPipeSum('RAW_IN');
    const effLT = rtm.expedite ? 1 : (sup.plannedLT + rtm.customsLT + (simState.disruption ? 1 : 0));
    updateKpiSlots([
      { lbl: '운송중 조달 (RAW_IN)', val: `${rawPipeQty} EA` },
      { lbl: '대기 적체 (Queue)', val: `${rtm.pendingQueue} EA`, style: rtm.pendingQueue > 0 ? 'color:#ef4444;' : '' },
      { lbl: '터미널 가동률', val: `${rtm.utilPct}%` },
      { lbl: '조달 적용 LT', val: rtm.expedite ? '1 턴 (특송)' : `${effLT} 턴`, style: rtm.expedite ? 'color:#2563eb;' : '' }
    ]);
    if (needRebuild) {
      ctrlEl.dataset.builtFor = id;
      ctrlEl.innerHTML = `
              <div class="slider-item">
                <div class="slider-head"><span>통관 · 검수 리드타임</span><strong id="int-val-raw-clt">${rtm.customsLT} 턴</strong></div>
                <input id="int-sld-raw-clt" type="range" min="0" max="3" step="1" value="${rtm.customsLT}" />
              </div>
              <div class="slider-item">
                <div class="slider-head"><span>일일 처리 한도 (Capa)</span><strong id="int-val-raw-capa">${rtm.dailyCapa} EA</strong></div>
                <input id="int-sld-raw-capa" type="range" min="40" max="200" step="20" value="${rtm.dailyCapa}" />
              </div>
              <label class="toggle-wrap toggle-row">
                <span>긴급 특송 조달 (LT 1턴 단축)</span>
                <input id="int-chk-raw-exp" type="checkbox" ${rtm.expedite ? 'checked' : ''} />
                <span class="switch"></span>
              </label>
              <label class="toggle-wrap toggle-row danger">
                <span>원자재 공급 교란 (Capa 50% · LT 지연)</span>
                <input id="int-chk-raw-disrupt" type="checkbox" ${simState.disruption ? 'checked' : ''} />
                <span class="switch"></span>
              </label>
              <button id="int-btn-raw-ct" class="btn btn-sm" style="width:100%;">00. 조달 터미널 세부 대시보드 열기</button>
            `;
      ['int-sld-raw-clt', 'int-val-raw-clt', 'int-sld-raw-capa', 'int-val-raw-capa', 'int-chk-raw-exp', 'int-chk-raw-disrupt', 'int-btn-raw-ct'].forEach((k) => {
        delete uiCache.el[k]; delete uiCache.text[k];
      });
      getEl('int-sld-raw-clt').addEventListener('input', (e) => {
        simState.rawMetrics.customsLT = Number(e.target.value);
        syncAllUI();
      });
      getEl('int-sld-raw-capa').addEventListener('input', (e) => {
        simState.rawMetrics.dailyCapa = Number(e.target.value);
        syncAllUI();
      });
      getEl('int-chk-raw-exp').addEventListener('change', (e) => {
        simState.rawMetrics.expedite = e.target.checked;
        syncAllUI();
        showToast(e.target.checked ? '긴급 특송 조달 활성화 (RAW_IN 1턴 배송)' : '긴급 특송 조달 해제');
      });
      getEl('int-chk-raw-disrupt').addEventListener('change', (e) => {
        simState.disruption = e.target.checked;
        if (sceneRef.current) sceneRef.current.syncTurnState(simState);
        syncAllUI();
        showToast(e.target.checked ? '원자재 공급 교란 발생 (게이트 통제 · LT 지연)' : '원자재 공급 교란 해제');
      });
      getEl('int-btn-raw-ct').addEventListener('click', () => {
        window.__openCtDetail('RAW_TERMINAL');
      });
    } else {
      syncSlider('int-sld-raw-clt', 'int-val-raw-clt', `${rtm.customsLT} 턴`);
      syncSlider('int-sld-raw-capa', 'int-val-raw-capa', `${rtm.dailyCapa} EA`);
      setChecked('int-chk-raw-exp', rtm.expedite);
      setChecked('int-chk-raw-disrupt', simState.disruption);
    }
  } else if (id === 'SUPPLIER') {
    const sm = simState.supMetrics;
    updateKpiSlots([
      { lbl: '원자재 재고 (OH)', val: `${n.oh} EA` },
      { lbl: '미납 (BO)', val: `${n.backlog} EA` },
      { lbl: '직전 묶음 출고', val: `${n.lastShipped} EA` },
      { lbl: '공장 자재결품', val: `${simState.facMetrics.starvationLast} EA` }
    ]);
    if (needRebuild) {
      ctrlEl.dataset.builtFor = id;
      ctrlEl.innerHTML = `
              <div class="slider-item">
                <div class="slider-head"><span>최소주문수량 (MOQ)</span><strong id="int-val-moq">${sm.moq} EA</strong></div>
                <input id="int-sld-moq" type="range" min="0" max="100" step="10" value="${sm.moq}" />
              </div>
            `;
      delete uiCache.el['int-sld-moq']; delete uiCache.el['int-val-moq']; delete uiCache.text['int-val-moq'];
      getEl('int-sld-moq').addEventListener('input', (e) => {
        simState.supMetrics.moq = Number(e.target.value);
        if (sceneRef.current) sceneRef.current.syncDynamicInteriorStocks(simState);
        syncAllUI();
      });
    } else {
      syncSlider('int-sld-moq', 'int-val-moq', `${sm.moq} EA`);
    }
  } else if (id === 'FACTORY') {
    const fm = simState.facMetrics;
    updateKpiSlots([
      { lbl: '유효 OEE', val: `${fm.oee}%` },
      { lbl: '유효 Capa', val: `${fm.effCapa} EA` },
      { lbl: '셋업 손실 (B)', val: `-${fm.setupLossPct}%p` },
      { lbl: '공정 WIP', val: `${fm.wip} EA` }
    ]);
    const shiftHrs = normalizeShiftHours(fm.shiftHours);
    const shiftInfo = FACTORY_SHIFTS[shiftHrs];
    if (needRebuild) {
      ctrlEl.dataset.builtFor = id;
      ctrlEl.innerHTML = `
              <div class="slider-item">
                <div class="slider-head"><span>공장 교대제</span><strong id="int-fac-shift-lbl">${shiftInfo.label} · ${shiftInfo.minutes}분</strong></div>
                <div id="int-fac-shift-group" class="shift-grid">
                  <button type="button" class="dc-type-btn ${shiftHrs === 8 ? 'active' : ''}" data-shift="8">1교대 (8h)</button>
                  <button type="button" class="dc-type-btn ${shiftHrs === 16 ? 'active' : ''}" data-shift="16">2교대 (16h)</button>
                  <button type="button" class="dc-type-btn ${shiftHrs === 24 ? 'active' : ''}" data-shift="24">3교대 (24h)</button>
                </div>
              </div>
              <div class="slider-item">
                <div class="slider-head"><span>목표 생산 로트 크기</span><strong id="int-val-lot">${fm.lotSize} EA</strong></div>
                <input id="int-sld-lot" type="range" min="10" max="80" step="5" value="${fm.lotSize}" />
              </div>
              <label class="toggle-wrap toggle-row">
                <span>긴급 특근 (Flex Capa +20%)</span>
                <input id="int-chk-ot" type="checkbox" ${fm.overtime ? 'checked' : ''} />
                <span class="switch"></span>
              </label>
              <label class="toggle-wrap toggle-row">
                <span>SMED 셋업 외부화 (-55%, $10/턴)</span>
                <input id="int-chk-smed" type="checkbox" ${fm.smedEnabled ? 'checked' : ''} />
                <span class="switch"></span>
              </label>
              <div id="int-process-root"></div>
            `;
      delete uiCache.el['int-fac-shift-lbl']; delete uiCache.text['int-fac-shift-lbl']; delete uiCache.el['int-fac-shift-group'];
      delete uiCache.el['int-sld-lot']; delete uiCache.el['int-val-lot']; delete uiCache.text['int-val-lot'];
      delete uiCache.el['int-chk-ot']; delete uiCache.el['int-chk-smed'];
      const intShiftGrp = getEl('int-fac-shift-group');
      if (intShiftGrp) {
        intShiftGrp.querySelectorAll('[data-shift]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const h = setFactoryShiftHours(Number(btn.dataset.shift));
            const info = FACTORY_SHIFTS[h];
            if (sceneRef.current) sceneRef.current.syncDynamicInteriorStocks(simState);
            syncAllUI();
            showToast(`교대제 전환: ${info.label} (일일 ${info.minutes}분 · 유효 Capa ${simState.facMetrics.effCapa} EA)`);
          });
        });
      }
      getEl('int-sld-lot').addEventListener('input', (e) => {
        simState.facMetrics.lotSize = Number(e.target.value);
        syncFactoryDerived();
        syncAllUI();
      });
      getEl('int-chk-ot').addEventListener('change', (e) => {
        simState.facMetrics.overtime = e.target.checked;
        syncFactoryDerived();
        if (sceneRef.current) sceneRef.current.syncDynamicInteriorStocks(simState);
        syncAllUI();
      });
      getEl('int-chk-smed').addEventListener('change', (e) => {
        simState.facMetrics.smedEnabled = e.target.checked;
        syncFactoryDerived();
        syncAllUI();
        showToast(e.target.checked ? 'SMED 셋업 외부화 ON (셋업 손실 -55%, $10/턴)' : 'SMED 셋업 외부화 OFF');
      });
    } else {
      setText('int-fac-shift-lbl', `${shiftInfo.label} · ${shiftInfo.minutes}분`);
      const intShiftGrp = getEl('int-fac-shift-group');
      if (intShiftGrp) {
        intShiftGrp.querySelectorAll('[data-shift]').forEach((btn) => {
          btn.classList.toggle('active', Number(btn.dataset.shift) === shiftHrs);
        });
      }
      syncSlider('int-sld-lot', 'int-val-lot', `${fm.lotSize} EA`);
      setChecked('int-chk-ot', fm.overtime);
      setChecked('int-chk-smed', Boolean(fm.smedEnabled));
    }
  } else if (id === 'DISTRIBUTOR') {
    const dm = simState.dcMetrics;
    const whOps = Boolean(dm.warehouseOpsOpen);
    updateKpiSlots([
      { lbl: 'AS/RS 보관 OH', val: `${n.oh} / ${dm.capacityMax} EA` },
      { lbl: '직전 크로스도킹', val: `${dm.lastCrossDocked} EA` },
      { lbl: '하역 한도 · 대기', val: whOps ? `${dm.handlingCapa} EA · 대기 ${dm.inboundDockQueue}` : '무제한', style: whOps && dm.inboundDockQueue > 0 ? 'color:#ef4444;' : '' },
      { lbl: '보관 초과 · 가동', val: whOps ? `초과 ${dm.lastOverflow} · ${dm.dockUtilPct}%` : `${n.actualLT} 턴`, style: whOps && dm.lastOverflow > 0 ? 'color:#ef4444;' : '' }
    ]);
    if (needRebuild) {
      ctrlEl.dataset.builtFor = id;
      ctrlEl.innerHTML = `
              <div class="slider-item">
                <div class="slider-head"><span>센터 운영 형태</span><strong id="int-dc-type-lbl">${(DC_CENTER_TYPES[dm.centerType] || DC_CENTER_TYPES.STORAGE_HUB).label}</strong></div>
                <div id="int-dc-type-group" class="dc-type-grid">
                  <button type="button" class="dc-type-btn ${dm.centerType === 'STORAGE_HUB' ? 'active' : ''}" data-dc-type="STORAGE_HUB">물류(보관)</button>
                  <button type="button" class="dc-type-btn ${dm.centerType === 'DISTRIBUTION_DC' ? 'active' : ''}" data-dc-type="DISTRIBUTION_DC">유통(DC/TC)</button>
                  <button type="button" class="dc-type-btn ${dm.centerType === 'DELIVERY_CAMP' ? 'active' : ''}" data-dc-type="DELIVERY_CAMP">배송(캠프)</button>
                  <button type="button" class="dc-type-btn ${dm.centerType === 'INTEGRATED_FC' ? 'active' : ''}" data-dc-type="INTEGRATED_FC">통합(FC)</button>
                </div>
              </div>
              <div class="slider-item">
                <div class="slider-head"><span>크로스도킹 비율</span><strong id="int-val-cd">${dm.crossDockRate}%</strong></div>
                <input id="int-sld-cd" type="range" min="0" max="100" step="10" value="${dm.crossDockRate}" />
              </div>
              <label class="toggle-wrap toggle-row">
                <span>보관·하역 운영 제약 모드</span>
                <input id="int-chk-whops" type="checkbox" ${whOps ? 'checked' : ''} />
                <span class="switch"></span>
              </label>
              <div id="int-whops-wrap" class="slider-group ${whOps ? '' : 'hidden'}">
                <div class="slider-item">
                  <div class="slider-head"><span>랙 보관 용량 (Capacity)</span><strong id="int-val-cap">${dm.capacityMax} EA</strong></div>
                  <input id="int-sld-cap" type="range" min="120" max="600" step="20" value="${dm.capacityMax}" />
                </div>
                <div class="slider-item">
                  <div class="slider-head"><span>하역 도크 베이 수</span><strong id="int-val-bays">${dm.dockBays} 개</strong></div>
                  <input id="int-sld-bays" type="range" min="1" max="6" step="1" value="${dm.dockBays}" />
                </div>
                <div class="slider-item">
                  <div class="slider-head"><span>하역 작업반 (Crew)</span><strong id="int-val-crew">${dm.handlingCrew} 조</strong></div>
                  <input id="int-sld-crew" type="range" min="1" max="8" step="1" value="${dm.handlingCrew}" />
                </div>
              </div>
            `;
      ['int-dc-type-lbl', 'int-dc-type-group', 'int-sld-cd', 'int-val-cd', 'int-chk-whops', 'int-whops-wrap', 'int-sld-cap', 'int-val-cap', 'int-sld-bays', 'int-val-bays', 'int-sld-crew', 'int-val-crew'].forEach((k) => {
        delete uiCache.el[k]; delete uiCache.text[k];
      });
      const intTypeGrp = getEl('int-dc-type-group');
      if (intTypeGrp) {
        intTypeGrp.querySelectorAll('.dc-type-btn').forEach((btn) => {
          btn.addEventListener('click', () => {
            const preset = applyDcCenterType(btn.dataset.dcType);
            if (!preset) return;
            if (sceneRef.current) sceneRef.current.syncTurnState(simState);
            syncAllUI();
            showToast(`센터 운영 형태 전환: ${preset.label} (한도 ${simState.dcMetrics.handlingCapa} EA/턴)`);
          });
        });
      }
      getEl('int-sld-cd').addEventListener('input', (e) => {
        simState.dcMetrics.crossDockRate = Number(e.target.value);
        if (sceneRef.current) sceneRef.current.syncDynamicInteriorStocks(simState);
        syncAllUI();
      });
      getEl('int-chk-whops').addEventListener('change', (e) => {
        simState.dcMetrics.warehouseOpsOpen = e.target.checked;
        syncWarehouseDerived();
        if (sceneRef.current) sceneRef.current.syncTurnState(simState);
        syncAllUI();
        showToast(e.target.checked ? `보관·하역 제약 모드 ON (한도 ${simState.dcMetrics.handlingCapa} EA/턴)` : '보관·하역 제약 모드 OFF');
      });
      getEl('int-sld-cap').addEventListener('input', (e) => {
        simState.dcMetrics.capacityMax = Number(e.target.value);
        syncWarehouseDerived();
        if (sceneRef.current) sceneRef.current.syncTurnState(simState);
        syncAllUI();
      });
      getEl('int-sld-bays').addEventListener('input', (e) => {
        simState.dcMetrics.dockBays = Number(e.target.value);
        syncWarehouseDerived();
        if (sceneRef.current) sceneRef.current.syncTurnState(simState);
        syncAllUI();
      });
      getEl('int-sld-crew').addEventListener('input', (e) => {
        simState.dcMetrics.handlingCrew = Number(e.target.value);
        syncWarehouseDerived();
        if (sceneRef.current) sceneRef.current.syncTurnState(simState);
        syncAllUI();
      });
    } else {
      const cPreset = DC_CENTER_TYPES[dm.centerType] || DC_CENTER_TYPES.STORAGE_HUB;
      setText('int-dc-type-lbl', cPreset.label);
      const intTypeGrp = getEl('int-dc-type-group');
      if (intTypeGrp) {
        intTypeGrp.querySelectorAll('.dc-type-btn').forEach((btn) => {
          btn.classList.toggle('active', btn.dataset.dcType === dm.centerType);
        });
      }
      syncSlider('int-sld-cd', 'int-val-cd', `${dm.crossDockRate}%`);
      setChecked('int-chk-whops', whOps);
      const wrap = getEl('int-whops-wrap');
      if (wrap) wrap.classList.toggle('hidden', !whOps);
      syncSlider('int-sld-cap', 'int-val-cap', `${dm.capacityMax} EA`);
      syncSlider('int-sld-bays', 'int-val-bays', `${dm.dockBays} 개`);
      syncSlider('int-sld-crew', 'int-val-crew', `${dm.handlingCrew} 조`);
    }
  } else if (id === 'WHOLESALER') {
    const wm = simState.whMetrics;
    updateKpiSlots([
      { lbl: '팔레트 재고 OH', val: `${n.oh} EA` },
      { lbl: '발주 주기 (R)', val: `${wm.reviewPeriod} 턴` },
      { lbl: '직전 입고량', val: `${wm.lastArrivalQty} EA` },
      { lbl: '지게차 가동배율', val: `${wm.activityMult.toFixed(1)}x` }
    ]);
    if (needRebuild) {
      ctrlEl.dataset.builtFor = id;
      ctrlEl.innerHTML = `
              <div class="slider-item">
                <div class="slider-head"><span>발주 주기 (Review Period R)</span><strong id="int-val-r">${wm.reviewPeriod} 턴</strong></div>
                <input id="int-sld-r" type="range" min="1" max="4" step="1" value="${wm.reviewPeriod}" />
              </div>
            `;
      delete uiCache.el['int-sld-r']; delete uiCache.el['int-val-r']; delete uiCache.text['int-val-r'];
      getEl('int-sld-r').addEventListener('input', (e) => {
        simState.whMetrics.reviewPeriod = Number(e.target.value);
        if (sceneRef.current) sceneRef.current.syncDynamicInteriorStocks(simState);
        syncAllUI();
      });
    } else {
      syncSlider('int-sld-r', 'int-val-r', `${wm.reviewPeriod} 턴`);
    }
  } else if (id === 'RETAILER') {
    const rm = simState.retMetrics;
    updateKpiSlots([
      { lbl: '매장 재고 (OH)', val: `${n.oh} EA` },
      { lbl: '이월주문 (BO)', val: `${n.backlog} EA` },
      { lbl: '이탈손실 (Lost)', val: `${rm.lastLostSales} EA`, style: 'color:#ef4444;' },
      { lbl: '누적 기회손실', val: `$${Math.round(rm.lostSalesCostAcc)}` }
    ]);
    if (needRebuild) {
      ctrlEl.dataset.builtFor = id;
      ctrlEl.innerHTML = `
              <div class="slider-item">
                <div class="slider-head"><span>품절 고객 이탈률 (Lost Sales)</span><strong id="int-val-ls">${rm.lostSalesRate}%</strong></div>
                <input id="int-sld-ls" type="range" min="0" max="100" step="10" value="${rm.lostSalesRate}" />
              </div>
              <div class="slider-item">
                <div class="slider-head"><span>온라인 주문 비중 (Online)</span><strong id="int-val-online">${rm.onlineShare}%</strong></div>
                <input id="int-sld-online" type="range" min="0" max="80" step="10" value="${rm.onlineShare}" />
              </div>
            `;
      delete uiCache.el['int-sld-ls']; delete uiCache.el['int-val-ls']; delete uiCache.text['int-val-ls'];
      delete uiCache.el['int-sld-online']; delete uiCache.el['int-val-online']; delete uiCache.text['int-val-online'];
      getEl('int-sld-ls').addEventListener('input', (e) => {
        simState.retMetrics.lostSalesRate = Number(e.target.value);
        syncAllUI();
      });
      getEl('int-sld-online').addEventListener('input', (e) => {
        simState.retMetrics.onlineShare = Number(e.target.value);
        if (sceneRef.current) {
          sceneRef.current.applyCutawayVisibility();
          sceneRef.current.syncDynamicInteriorStocks(simState);
        }
        syncAllUI();
      });
    } else {
      syncSlider('int-sld-ls', 'int-val-ls', `${rm.lostSalesRate}%`);
      syncSlider('int-sld-online', 'int-val-online', `${rm.onlineShare}%`);
    }
  }
}

// Build overview matrix table rows once, then update only cells in-place
export function initOverviewMatrixRows() {
  const tbody = getEl('ct-ov-matrix');
  if (!tbody) return;
  tbody.innerHTML = NODE_IDS.map((id) => `
          <tr data-row-node="${id}">
            <td><strong>${NODE_META[id].name}</strong></td>
            <td><span class="badge badge-ok m-badge">정상</span></td>
            <td class="num m-oh">0 EA</td>
            <td class="num m-bo">0 EA</td>
            <td class="num m-oo">0 EA</td>
            <td class="num m-ip">0 EA</td>
            <td class="num m-alt">2턴</td>
            <td class="num m-bwe">—</td>
            <td class="num m-cost">$0</td>
            <td class="num">
              <div class="action-cell">
                <button class="btn btn-sm" onclick="window.__openCtDetail('${id}')">세부</button>
                <button class="btn btn-sm btn-primary" onclick="window.__focus3D('${id}')">3D 내부</button>
              </div>
            </td>
          </tr>
        `).join('');

  uiCache.matrixRows = {};
  NODE_IDS.forEach((id) => {
    const tr = tbody.querySelector(`tr[data-row-node="${id}"]`);
    if (!tr) return;
    uiCache.matrixRows[id] = {
      badge: tr.querySelector('.m-badge'),
      oh: tr.querySelector('.m-oh'),
      bo: tr.querySelector('.m-bo'),
      oo: tr.querySelector('.m-oo'),
      ip: tr.querySelector('.m-ip'),
      alt: tr.querySelector('.m-alt'),
      bwe: tr.querySelector('.m-bwe'),
      cost: tr.querySelector('.m-cost')
    };
  });
}

function syncDemandHeaderChrome() {
  const distEl = getEl('sel-demand-dist');
  const slider = getEl('sld-demand-cv');
  const wrap = getEl('cv-demand-wrap');
  if (!distEl || !slider) return;
  const poisson = distEl.value === 'poisson';
  if (slider.disabled !== poisson) slider.disabled = poisson;
  if (wrap) wrap.classList.toggle('is-disabled', poisson);
  if (poisson) {
    const obs = getDemandObservation();
    const cvTxt = obs.theoreticalCv == null ? '—' : obs.theoreticalCv.toFixed(2);
    setText('val-demand-cv', `1/√μ ${cvTxt}`);
    const hint = `포아송은 변동계수를 쓰지 않습니다. 이론 CV = 1/√평균 = ${cvTxt} (μ ${obs.mu})`;
    slider.title = hint;
    if (wrap) wrap.title = hint;
  } else {
    setText('val-demand-cv', Number(slider.value).toFixed(2));
    const hint = '정규분포 변동계수. 0이면 기존 수요와 같습니다.';
    slider.title = hint;
    if (wrap) wrap.title = hint;
  }
}

function formatDemandCard() {
  const obs = getDemandObservation();
  const realized = obs.realized;
  const setting = obs.dist === 'poisson'
    ? `포아송 · 이론 CV ${obs.theoreticalCv == null ? '—' : obs.theoreticalCv.toFixed(3)} (μ ${obs.mu})`
    : `정규 · CV ${Number(obs.cv).toFixed(2)}`;
  const real = realized.n >= 2 && realized.cv != null
    ? `실측 평균 ${realized.mean.toFixed(1)} · σ ${realized.std.toFixed(1)} · CV ${realized.cv.toFixed(3)} · n=${realized.n}`
    : `실측 대기 · n=${realized.n}`;
  return { setting, real };
}

export function applyProcessOpen(open) {
  setProcessOpen(simState.facMetrics, open);
  if (sceneRef.current) sceneRef.current.syncDynamicInteriorStocks(simState);
  syncAllUI();
}

function syncModelChrome() {
  const selModel = getEl('sel-model');
  if (selModel && selModel.value !== simState.modelId) {
    selModel.value = simState.modelId;
  }
  (uiCache.inspTabEls || []).forEach((btn) => {
    const id = btn.dataset.node;
    const meta = getNodeDisplayMeta(id, simState.modelId);
    if (!meta) return;
    const bypassed = isNodeBypassed(id);
    const shortLabel = meta.short.split(' ')[0];
    const nextHtml = `<span class="insp-tab-code">${meta.code}</span><span class="insp-tab-name">${shortLabel}</span>`;
    if (btn.innerHTML !== nextHtml) btn.innerHTML = nextHtml;
    btn.classList.toggle('is-bypassed', bypassed);
    btn.title = bypassed ? `${meta.name} (현재 모델에서 직배송 생략됨)` : meta.name;
  });
  (uiCache.ctTabEls || []).forEach((btn) => {
    const id = btn.dataset.ct;
    if (!NODE_META[id]) return;
    const meta = getNodeDisplayMeta(id, simState.modelId);
    const bypassed = isNodeBypassed(id);
    btn.textContent = `${meta.code}. ${meta.short}`;
    btn.classList.toggle('is-bypassed', bypassed);
  });
  // Update inspector selected node title & overview matrix node names
  const activeMeta = getNodeDisplayMeta(simState.selectedNodeId, simState.modelId);
  if (activeMeta) {
    setText('insp-title', activeMeta.name);
  }
  syncInspectorRoleCard();
  NODE_IDS.forEach((id) => {
    const row = uiCache.overviewRows && uiCache.overviewRows[id];
    if (!row) return;
    const meta = getNodeDisplayMeta(id, simState.modelId);
    const bypassed = isNodeBypassed(id);
    const nameCell = row.tr.querySelector('td:first-child');
    if (nameCell) nameCell.innerHTML = `<strong>${meta.name}</strong>`;
    row.tr.classList.toggle('is-bypassed', bypassed);
    if (bypassed && row.badge) {
      row.badge.className = 'badge badge-muted';
      row.badge.textContent = '직배송 생략';
    }
  });
}

export function syncLiveTurnProgress(progress = 0) {
  const p = simState.running ? Math.max(0, Math.min(1, Number(progress) || 0)) : 0;
  setText('hdr-turn-text', `TURN ${simState.turn}`);
  setText('hud-turn', `TURN ${simState.turn}`);
  const hdrBar = getEl('hdr-turn-bar');
  if (hdrBar) hdrBar.style.transform = `scaleX(${p.toFixed(3)})`;
  const hudBar = getEl('hud-turn-bar');
  if (hudBar) hudBar.style.transform = `scaleX(${p.toFixed(3)})`;

  const showClock = Boolean(simState.autoTimeCycle) && !simState.nightMode;
  const hdrClock = getEl('hdr-clock');
  const hudClock = getEl('hud-clock');
  if (hdrClock) hdrClock.classList.toggle('hidden', !showClock);
  if (hudClock) hudClock.classList.toggle('hidden', !showClock);
  if (showClock) {
    const clock = formatSimClock(simState.turn, p);
    setText('hdr-clock', clock.text);
    setText('hud-clock-text', clock.text);
  }
}

export function syncAllUI() {
  // 1. Always sync Top Header (always visible)
  setText('hdr-turn-text', `TURN ${simState.turn}`);
  const hdrTurn = getEl('hdr-turn');
  if (hdrTurn) hdrTurn.classList.toggle('is-running', Boolean(simState.running));
  setText('hud-turn', `TURN ${simState.turn}`);
  const hudDot = getEl('hud-live-dot');
  if (hudDot) hudDot.classList.toggle('is-running', Boolean(simState.running));
  const isPlay = simState.mode === 'PLAY';
  setText('hud-mode-badge', isPlay ? '플레이' : '관측');
  const modeBadge = getEl('hud-mode-badge');
  if (modeBadge) modeBadge.classList.toggle('is-play', isPlay);

  syncModelChrome();
  syncDemandHeaderChrome();
  setText('btn-play', simState.running ? '일시정지' : '재생');
  setChecked('chk-bypass-wh', isNodeBypassed('WHOLESALER'));
  setChecked('chk-pos', simState.posSharing);
  setChecked('chk-disrupt', simState.disruption);
  setChecked('chk-auto-cycle', Boolean(simState.autoTimeCycle));
  setChecked('chk-night', simState.nightMode);
  syncLiveTurnProgress(simState.turnProgress || 0);

  const ret = simState.nodes.RETAILER;
  const fillRate = formatFillRate(ret);
  const supBwe = getNodeBWE('SUPPLIER');

  // 2. Sync ONLY the currently active main view ('3D' or 'CT')
  if (simState.mainTab === '3D') {
    sync3DInspectorUI(fillRate, supBwe);
  } else {
    syncControlTowerUI(fillRate, supBwe);
  }
  ensureProcessEditors();
  syncFactoryStagePopover();
  syncDcZonePopover();
}

function sync3DInspectorUI(fillRate, supBwe) {
  const card = getEl('interior-card');
  if (card) {
    card.classList.toggle(
      'is-process',
      simState.focusedInteriorId === 'FACTORY' && Boolean(simState.facMetrics.processOpen)
    );
  }
  setText('hud-cost', `$${Math.round(simState.totalCost).toLocaleString()}`);
  setText('hud-fill', `${fillRate}%`);
  setText('hud-bwe', formatBullwhip(supBwe));

  const sel = simState.nodes[simState.selectedNodeId];
  if (uiCache.inspTabEls) uiCache.inspTabEls.forEach((b) => b.classList.toggle('active', b.dataset.node === sel.id));
  setText('insp-title', NODE_META[sel.id].name);
  const st = getNodeStatusBadge(sel);
  const stEl = getEl('insp-status');
  const nextCls = `badge ${st.cls}`;
  if (stEl.className !== nextCls) stEl.className = nextCls;
  setText('insp-status', st.txt);

  const ooQty = getNodeOO(sel.id);
  setText('insp-oh', `${sel.oh} EA`);
  setText('insp-bo', `${sel.backlog} EA`);
  setText('insp-oo', `${ooQty} EA`);
  setText('insp-alt', `${sel.actualLT} 턴`);
  setText('insp-last-order', sel.lastOrder);

  getEl('order-obs-hint').classList.toggle('hidden', simState.mode === 'PLAY');
  getEl('order-play-wrap').classList.toggle('hidden', simState.mode !== 'PLAY');

  syncSlider('insp-sld-lt', 'insp-val-lt', sel.plannedLT);
  syncSlider('insp-sld-ss', 'insp-val-ss', sel.safetyStock);
  syncSlider('insp-sld-batch', 'insp-val-batch', sel.batchSize);
  setChecked('insp-chk-oo', sel.trackOO);
  setText('insp-lt-note',
    `차기 출고 T+${sel.plannedLT} (Turn ${simState.turn + sel.plannedLT}) 도착 예정 · 기존 운송중 ${ooQty} EA 일정 유지`);

  getEl('insp-sup-levers').classList.toggle('hidden', sel.id !== 'SUPPLIER');
  getEl('insp-fac-levers').classList.toggle('hidden', sel.id !== 'FACTORY');
  getEl('insp-dc-levers').classList.toggle('hidden', sel.id !== 'DISTRIBUTOR');
  getEl('insp-wh-levers').classList.toggle('hidden', sel.id !== 'WHOLESALER');
  getEl('insp-ret-levers').classList.toggle('hidden', sel.id !== 'RETAILER');

  // Sync only the active node's dedicated levers
  if (sel.id === 'SUPPLIER') {
    syncSlider('insp-sld-moq', 'insp-val-moq', simState.supMetrics.moq);
  } else if (sel.id === 'FACTORY') {
    const fm = simState.facMetrics;
    const shiftHrs = normalizeShiftHours(fm.shiftHours);
    const shiftInfo = FACTORY_SHIFTS[shiftHrs];
    setText('insp-fac-shift-lbl', `${shiftInfo.label} · ${shiftInfo.minutes}분`);
    const inspShiftGrp = getEl('insp-fac-shift-group');
    if (inspShiftGrp) {
      inspShiftGrp.querySelectorAll('[data-shift]').forEach((btn) => {
        btn.classList.toggle('active', Number(btn.dataset.shift) === shiftHrs);
      });
    }
    syncSlider('insp-sld-lot', 'insp-val-lot', fm.lotSize);
    setChecked('insp-chk-overtime', fm.overtime);
    setChecked('insp-chk-smed', Boolean(fm.smedEnabled));
    setChecked('insp-chk-process', Boolean(fm.processOpen));
    setText('insp-process-note', fm.processOpen
      ? `병목 ${bottleneckLabel(fm)} · 터치 ${fm.throughputTurns}턴 · 이론 양품 ${fm.effCapa} EA/턴 · 재공 ${fm.wip} EA`
      : '끄면 기존 단일 공정과 같습니다. 켜면 투입→가공→조립→검사→포장 라인이 생산을 가릅니다.');
  } else if (sel.id === 'DISTRIBUTOR') {
    const dm = simState.dcMetrics;
    const whOps = Boolean(dm.warehouseOpsOpen);
    const cPreset = DC_CENTER_TYPES[dm.centerType] || DC_CENTER_TYPES.STORAGE_HUB;
    setText('insp-dc-type-lbl', cPreset.label);
    setText('insp-dc-type-note', cPreset.desc);
    const inspTypeGrp = getEl('insp-dc-type-group');
    if (inspTypeGrp) {
      inspTypeGrp.querySelectorAll('.dc-type-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.dcType === dm.centerType);
      });
    }
    syncSlider('insp-sld-cd', 'insp-val-cd', dm.crossDockRate);
    setChecked('insp-chk-whops', whOps);
    const wrap = getEl('insp-whops-wrap');
    if (wrap) wrap.classList.toggle('hidden', !whOps);
    syncSlider('insp-sld-cap', 'insp-val-cap', dm.capacityMax);
    syncSlider('insp-sld-bays', 'insp-val-bays', dm.dockBays);
    syncSlider('insp-sld-crew', 'insp-val-crew', dm.handlingCrew);
    setChecked('insp-chk-mech', Boolean(dm.mechanizedDock));
    setChecked('insp-chk-slot', dm.storagePolicy === 'slotting');
    setText('insp-whops-note', whOps
      ? `하역 한도 ${dm.handlingCapa} EA/턴 · 입고 대기 ${dm.inboundDockQueue} EA · 보관 초과 ${dm.lastOverflow} EA`
      : '끄면 도크 하역·보관 용량이 무제한입니다. 켜면 도크 한도 초과 시 체선료·초과보관비가 발생합니다.');
  } else if (sel.id === 'WHOLESALER') {
    syncSlider('insp-sld-r', 'insp-val-r', simState.whMetrics.reviewPeriod);
  } else if (sel.id === 'RETAILER') {
    syncSlider('insp-sld-ls', 'insp-val-ls', simState.retMetrics.lostSalesRate);
    syncSlider('insp-sld-online', 'insp-val-online', simState.retMetrics.onlineShare);
  }

  if (simState.focusedInteriorId) {
    renderFocusedInteriorCard();
  }
}

// Sync ONLY the active Control Tower sub-tab (skips 5 hidden tabs every turn)
function syncControlTowerUI(fillRate, supBwe) {
  const sub = simState.ctSubTab;

  if (sub === 'OVERVIEW') {
    setText('ct-ov-cost', `$${Math.round(simState.totalCost).toLocaleString()}`);
    setText('ct-ov-fill', `${fillRate}%`);
    setText('ct-ov-bwe', formatBullwhip(supBwe));
    setText('ct-ov-oee', `${simState.facMetrics.oee}%`);
    setText('ct-ov-lost', `$${Math.round(simState.retMetrics.lostSalesCostAcc).toLocaleString()}`);
    const demandCard = formatDemandCard();
    setText('ct-ov-demand-set', demandCard.setting);
    setText('ct-ov-demand-real', demandCard.real);

    if (!uiCache.matrixRows) initOverviewMatrixRows();
    NODE_IDS.forEach((id) => {
      const row = uiCache.matrixRows && uiCache.matrixRows[id];
      if (!row) return;
      const n = simState.nodes[id];
      const oo = getNodeOO(id);
      const ip = n.oh + oo - n.backlog;
      const b = getNodeStatusBadge(n);

      const bCls = `badge ${b.cls} m-badge`;
      if (row.badge.className !== bCls) row.badge.className = bCls;
      if (row.badge.textContent !== b.txt) row.badge.textContent = b.txt;

      const ohTxt = `${n.oh.toLocaleString()} EA`;
      if (row.oh.textContent !== ohTxt) row.oh.textContent = ohTxt;

      const boTxt = `${n.backlog.toLocaleString()} EA`;
      if (row.bo.textContent !== boTxt) row.bo.textContent = boTxt;
      row.bo.style.color = n.backlog > 0 ? '#ef4444' : '';

      const ooTxt = `${oo.toLocaleString()} EA`;
      if (row.oo.textContent !== ooTxt) row.oo.textContent = ooTxt;

      const ipTxt = `${ip.toLocaleString()} EA`;
      if (row.ip.textContent !== ipTxt) row.ip.textContent = ipTxt;
      row.ip.style.color = ip < 0 ? '#ef4444' : '#2563eb';

      const altTxt = `${n.actualLT}턴`;
      if (row.alt.textContent !== altTxt) row.alt.textContent = altTxt;

      const bweTxt = formatBullwhip(getNodeBWE(id));
      if (row.bwe.textContent !== bweTxt) row.bwe.textContent = bweTxt;

      const costTxt = `$${Math.round(n.costAcc).toLocaleString()}`;
      if (row.cost.textContent !== costTxt) row.cost.textContent = costTxt;
    });

  } else if (sub === 'RAW_TERMINAL') {
    const sup = simState.nodes.SUPPLIER;
    const rtm = simState.rawMetrics;
    const effLT = rtm.expedite ? 1 : (sup.plannedLT + rtm.customsLT + (simState.disruption ? 1 : 0));
    setText('ct-raw-ship', `${rtm.lastDispatched} EA`);
    setText('ct-raw-queue', `${rtm.pendingQueue} EA`);
    setText('ct-raw-util', `${rtm.utilPct}%`);
    setText('ct-raw-efflt', rtm.expedite ? '1 턴 (특송)' : `${effLT} 턴`);
    setText('ct-raw-expcost', `$${Math.round(rtm.expediteCostAcc).toLocaleString()}`);
    syncSlider('ct-raw-sld-clt', 'ct-raw-val-clt', rtm.customsLT);
    syncSlider('ct-raw-sld-capa', 'ct-raw-val-capa', rtm.dailyCapa);
    setChecked('ct-raw-chk-exp', rtm.expedite);
    setChecked('ct-raw-chk-disrupt', simState.disruption);
    setText('ct-raw-pipe', formatPipelineSummary('RAW_IN'));

  } else if (sub === 'SUPPLIER') {
    const sup = simState.nodes.SUPPLIER;
    const sm = simState.supMetrics;
    const otif = formatSupplierOtif(sm);
    setText('ct-sup-oh', `${sup.oh} EA`);
    setText('ct-sup-bo', `${sup.backlog} EA`);
    setText('ct-sup-otif', `${otif}%`);
    setText('ct-sup-disc', `$${sm.discountSavedAcc.toLocaleString()}`);
    setText('ct-sup-starve', `${simState.facMetrics.starvationAcc} EA`);
    syncSlider('ct-sup-sld-moq', 'ct-sup-val-moq', sm.moq);
    syncSlider('ct-sup-sld-lt', 'ct-sup-val-lt', sup.plannedLT);
    syncSlider('ct-sup-sld-ss', 'ct-sup-val-ss', sup.safetyStock);
    syncSlider('ct-sup-sld-batch', 'ct-sup-val-batch', sup.batchSize);
    syncSlider('ct-sup-sld-qd', 'ct-sup-val-qd', sm.qtyDiscountThreshold);
    setChecked('ct-sup-chk-oo', sup.trackOO);
    setChecked('ct-sup-chk-disrupt', simState.disruption);
    setText('ct-sup-pipe', formatPipelineSummary('SUP_TO_FAC'));

  } else if (sub === 'FACTORY') {
    const fac = simState.nodes.FACTORY;
    const fm = simState.facMetrics;
    const shiftHrs = normalizeShiftHours(fm.shiftHours);
    const shiftInfo = FACTORY_SHIFTS[shiftHrs];
    setText('ct-fac-shift-lbl', `${shiftInfo.label} · ${shiftInfo.minutes}분`);
    const ctShiftGrp = getEl('ct-fac-shift-group');
    if (ctShiftGrp) {
      ctShiftGrp.querySelectorAll('[data-shift]').forEach((btn) => {
        btn.classList.toggle('active', Number(btn.dataset.shift) === shiftHrs);
      });
    }
    setText('ct-fac-oee', `${fm.oee}%`);
    setText('ct-fac-capa', `${fm.effCapa} EA`);
    setText('ct-fac-rmfg', `${fm.rmStock} / ${fac.oh} EA`);
    setText('ct-fac-wip', `${fm.wip} EA`);
    setText('ct-fac-otcost', `$${Math.round(fm.overtimeCostAcc).toLocaleString()}`);
    setText('ct-fac-bottleneck', fm.processOpen
      ? `${bottleneckLabel(fm)} · $${Math.round(fm.processCostAcc || 0).toLocaleString()}`
      : '닫힘');
    syncSlider('ct-fac-sld-lot', 'ct-fac-val-lot', fm.lotSize);
    setChecked('ct-fac-chk-ot', fm.overtime);
    setChecked('ct-fac-chk-smed', Boolean(fm.smedEnabled));
    syncSlider('ct-fac-sld-a', 'ct-fac-val-a', fm.baseA);
    syncSlider('ct-fac-sld-p', 'ct-fac-val-p', fm.baseP);
    syncSlider('ct-fac-sld-q', 'ct-fac-val-q', fm.baseQ);
    ['ct-fac-sld-a', 'ct-fac-sld-p', 'ct-fac-sld-q'].forEach((id) => {
      const el = getEl(id);
      if (el) el.disabled = Boolean(fm.processOpen);
    });
    syncSlider('ct-fac-sld-lt', 'ct-fac-val-lt', fac.plannedLT);
    syncSlider('ct-fac-sld-ss', 'ct-fac-val-ss', fac.safetyStock);
    syncSlider('ct-fac-sld-batch', 'ct-fac-val-batch', fac.batchSize);
    setChecked('ct-fac-chk-oo', fac.trackOO);
    setText('ct-fac-pipe', fm.processOpen
      ? `병목 ${bottleneckLabel(fm)} · 터치 ${fm.throughputTurns}턴 · 재공체류 ${fm.wipTurns}턴 · 이론 양품 ${fm.effCapa} EA/턴 · OEE ${fm.oee}% (A ${fm.effA} / P ${fm.openPerformance} / Q ${fm.openQuality}) · 직전 불량 ${fm.lastDefects || 0} EA · 셋업 -${fm.setupLossPct}%p${fm.smedEnabled ? ' (SMED)' : ''}  |  출고: ${formatPipelineSummary('FAC_TO_DC')}`
      : `Station B 셋업 손실: -${fm.setupLossPct}%p${fm.smedEnabled ? ' (SMED 적용)' : ''} (유효 A: ${fm.effA}%)  |  출고 파이프라인: ${formatPipelineSummary('FAC_TO_DC')}`);

    // 공정 진단 KPI 및 Kingman 3대 처방 비교 갱신
    const taktInfo = computeTaktAndBalance(simState);
    const ueInfo = computeUtilAndEfficiency(simState);
    const lossInfo = computeSixBigLosses(simState);
    const kingmanInfo = deriveFactoryKingman(simState);
    setText('ct-fac-util', `${ueInfo.utilizationPct}%`);
    setText('ct-fac-eff', `${ueInfo.efficiencyPct}%`);
    setText('ct-fac-takt', `${taktInfo.taktMin}분 / ${taktInfo.maxCt}분`);
    setText('ct-fac-balloss', `${taktInfo.balanceLossPct}%`);
    setText('ct-fac-toploss', lossInfo.topLoss
      ? `${lossInfo.topLoss.label} · ${lossInfo.topLoss.minutes.toFixed(1)}분`
      : '-');
    setText('ct-fac-wq', `${kingmanInfo.current.wqMin}분`);

    const rxEl = getEl('ct-fac-kingman-rx');
    if (rxEl) {
      const cur = kingmanInfo.current;
      const rx = kingmanInfo.prescriptions;
      const deltaFmt = (val) => {
        const d = +(val - cur.wqMin).toFixed(1);
        return d <= 0 ? `${d}분 개선` : `+${d}분 악화`;
      };
      rxEl.innerHTML = `
        <div class="diag-rx-card">
          <div class="diag-rx-tag">현재 기준 (${kingmanInfo.bottleneckName})</div>
          <div class="diag-rx-val">Wq ≈ ${cur.wqMin}분</div>
          <div class="diag-rx-sub">가동률 u=${cur.uPct}% · Ca=${cur.ca} · 유효 Ce=${cur.ceEff}</div>
        </div>
        <div class="diag-rx-card is-good">
          <div class="diag-rx-tag">처방 ① 보전팀 (MTTR -50%)</div>
          <div class="diag-rx-val">Wq ≈ ${rx.mttrHalf.wqMin}분</div>
          <div class="diag-rx-sub">${deltaFmt(rx.mttrHalf.wqMin)} · 고장 변동성(Ce) &amp; u 동시 절감</div>
        </div>
        <div class="diag-rx-card is-good">
          <div class="diag-rx-tag">처방 ② 계획팀 (투입 평준화 Ca -30%)</div>
          <div class="diag-rx-val">Wq ≈ ${rx.leveled.wqMin}분</div>
          <div class="diag-rx-sub">${deltaFmt(rx.leveled.wqMin)} · 헤이준카 평준화 투입</div>
        </div>
        <div class="diag-rx-card is-warn">
          <div class="diag-rx-tag">반례 ③ 영업팀 (수주 +6%p 확대)</div>
          <div class="diag-rx-val">Wq ≈ ${rx.moreOrders.wqMin}분</div>
          <div class="diag-rx-sub">${deltaFmt(rx.moreOrders.wqMin)} · u=${rx.moreOrders.uPct}% 비선형 폭증</div>
        </div>
      `;
    }

  } else if (sub === 'DISTRIBUTOR') {
    const dc = simState.nodes.DISTRIBUTOR;
    const dm = simState.dcMetrics;
    const whOps = Boolean(dm.warehouseOpsOpen);
    const cPreset = DC_CENTER_TYPES[dm.centerType] || DC_CENTER_TYPES.STORAGE_HUB;
    setText('ct-dc-type-lbl', cPreset.label);
    setText('ct-dc-type-note', cPreset.desc);
    const ctTypeGrp = getEl('ct-dc-type-group');
    if (ctTypeGrp) {
      ctTypeGrp.querySelectorAll('.dc-type-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.dcType === dm.centerType);
      });
    }
    setText('ct-dc-oh', `${dc.oh} EA`);
    setText('ct-dc-cdqty', `${dm.lastCrossDocked} EA`);
    setText('ct-dc-buf', `${dm.effectiveBuffer} EA`);
    setText('ct-dc-occ', formatDcOccupancy(dc.oh, dm.capacityMax));
    setText('ct-dc-dock', whOps ? `${dm.handlingCapa} EA · 대기 ${dm.inboundDockQueue}` : '무제한');
    setText('ct-dc-cost', `$${Math.round(dc.costAcc).toLocaleString()}`);
    syncSlider('ct-dc-sld-cd', 'ct-dc-val-cd', dm.crossDockRate);
    setChecked('ct-dc-chk-whops', whOps);
    const wrap = getEl('ct-dc-whops-wrap');
    if (wrap) wrap.classList.toggle('hidden', !whOps);
    syncSlider('ct-dc-sld-cap', 'ct-dc-val-cap', dm.capacityMax);
    syncSlider('ct-dc-sld-bays', 'ct-dc-val-bays', dm.dockBays);
    syncSlider('ct-dc-sld-crew', 'ct-dc-val-crew', dm.handlingCrew);
    setChecked('ct-dc-chk-mech', Boolean(dm.mechanizedDock));
    setChecked('ct-dc-chk-slot', dm.storagePolicy === 'slotting');
    syncSlider('ct-dc-sld-lt', 'ct-dc-val-lt', dc.plannedLT);
    syncSlider('ct-dc-sld-ss', 'ct-dc-val-ss', dc.safetyStock);
    syncSlider('ct-dc-sld-batch', 'ct-dc-val-batch', dc.batchSize);
    setChecked('ct-dc-chk-oo', dc.trackOO);
    const spoilBit = dm.spoilageRate > 0
      ? ` · 신선폐기 ${dm.lastSpoiled || 0} EA (누적 ${dm.spoiledAcc || 0} EA, $${Math.round(dm.spoilageCostAcc || 0)})`
      : '';
    setText('ct-dc-pipe', whOps
      ? `[${cPreset.label}] 하역 한도 ${dm.handlingCapa} EA (가동률 ${dm.dockUtilPct}%) · 체선료 $${Math.round(dm.demurrageCostAcc || 0)} · 초과보관비 $${Math.round(dm.overflowCostAcc || 0)} · 하역비 $${Math.round(dm.handlingCostAcc || 0)}${spoilBit}  |  출고: ${formatPipelineSummary('DC_TO_WH')}`
      : `[${cPreset.label}]${spoilBit ? spoilBit + '  |  ' : ' '}출고: ${formatPipelineSummary('DC_TO_WH')}`);

  } else if (sub === 'WHOLESALER') {
    const wh = simState.nodes.WHOLESALER;
    const wm = simState.whMetrics;
    const remR = wm.reviewPeriod === 1 ? 0 : (wm.reviewPeriod - (simState.turn % wm.reviewPeriod)) % wm.reviewPeriod;
    setText('ct-wh-oh', `${wh.oh} EA`);
    setText('ct-wh-r', `${wm.reviewPeriod} 턴`);
    setText('ct-wh-next', remR === 0 ? '이번 턴 발주' : `${remR} 턴 후`);
    setText('ct-wh-act', `${wm.activityMult.toFixed(1)}x`);
    setText('ct-wh-cost', `$${Math.round(wh.costAcc).toLocaleString()}`);
    syncSlider('ct-wh-sld-r', 'ct-wh-val-r', wm.reviewPeriod);
    syncSlider('ct-wh-sld-lt', 'ct-wh-val-lt', wh.plannedLT);
    syncSlider('ct-wh-sld-ss', 'ct-wh-val-ss', wh.safetyStock);
    syncSlider('ct-wh-sld-batch', 'ct-wh-val-batch', wh.batchSize);
    setChecked('ct-wh-chk-oo', wh.trackOO);
    setText('ct-wh-pipe', formatPipelineSummary('WH_TO_RET'));

  } else if (sub === 'RETAILER') {
    const ret = simState.nodes.RETAILER;
    const rm = simState.retMetrics;
    setText('ct-ret-oh', `${ret.oh} EA`);
    setText('ct-ret-fill', `${fillRate}%`);
    setText('ct-ret-bo', `${ret.backlog} EA`);
    setText('ct-ret-ls', `${rm.lostSalesAcc} EA`);
    setText('ct-ret-lscost', `$${Math.round(rm.lostSalesCostAcc).toLocaleString()}`);
    syncSlider('ct-ret-sld-ls', 'ct-ret-val-ls', rm.lostSalesRate);
    syncSlider('ct-ret-sld-online', 'ct-ret-val-online', rm.onlineShare);
    setChecked('ct-ret-chk-pos', simState.posSharing);
    syncSlider('ct-ret-sld-ss', 'ct-ret-val-ss', ret.safetyStock);
    syncSlider('ct-ret-sld-batch', 'ct-ret-val-batch', ret.batchSize);
    setChecked('ct-ret-chk-oo', ret.trackOO);
    setText('ct-ret-pipe',
      `오프라인 매장 비중 ${100 - rm.onlineShare}% / 온라인 드론·직배송 ${rm.onlineShare}%  |  입고 파이프라인: ${formatPipelineSummary('WH_TO_RET')}`);

  } else if (sub === 'FINANCE') {
    const fin = simState.finance;
    const cfg = simState.finConfig;
    const fmtUsd = (v) => {
      const n = Math.round(Number(v) || 0);
      return n < 0 ? `-$${Math.abs(n).toLocaleString()}` : `$${n.toLocaleString()}`;
    };
    const marginPct = fin.revenueAcc > 0
      ? ((fin.operatingProfitAcc / fin.revenueAcc) * 100).toFixed(1)
      : '0.0';
    setText('ct-fin-rev', fmtUsd(fin.revenueAcc));
    setText('ct-fin-op', `${fmtUsd(fin.operatingProfitAcc)} (${marginPct}%)`);
    const opEl = getEl('ct-fin-op');
    if (opEl) opEl.style.color = fin.operatingProfitAcc < 0 ? '#dc2626' : '#059669';

    setText('ct-fin-cash', fmtUsd(fin.cashBalance));
    const cashEl = getEl('ct-fin-cash');
    if (cashEl) cashEl.style.color = fin.cashBalance < 0 ? '#dc2626' : (fin.cashBalance < cfg.initialCash * 0.25 ? '#d97706' : '#0f172a');

    const liqBadge = getEl('ct-fin-liq-badge');
    if (liqBadge) {
      if (fin.isBankrupt || fin.cashOutTurn !== null) {
        liqBadge.className = 'badge badge-danger';
        liqBadge.textContent = fin.cashOutTurn ? `현금 고갈 (Day ${fin.cashOutTurn})` : '현금 고갈';
      } else if (fin.cashBalance < cfg.initialCash * 0.25) {
        liqBadge.className = 'badge badge-warn';
        liqBadge.textContent = '유동성 주의';
      } else {
        liqBadge.className = 'badge badge-ok';
        liqBadge.textContent = '안전';
      }
    }
    setText('ct-fin-wc', `${fmtUsd(fin.inventoryValue)} · ${fin.cccDays}일`);
    setText('ct-fin-bep', `일 ${fin.bepDailyUnits} EA 이상`);
    setText('ct-fin-opp', fmtUsd(fin.lostSalesOppAcc));

    const syncFinInput = (id, val) => {
      const el = getEl(id);
      if (el && document.activeElement !== el && String(el.value) !== String(val)) {
        el.value = String(val);
      }
    };
    syncFinInput('ct-fin-price', cfg.unitPrice);
    syncFinInput('ct-fin-raw', cfg.rawUnitCost);
    syncFinInput('ct-fin-fixed', cfg.dailyFixedOpex);
    syncFinInput('ct-fin-initcash', cfg.initialCash);
    syncFinInput('ct-fin-trans', cfg.transportUnitCost);
    syncFinInput('ct-fin-tariff', cfg.tariffRate);
    syncFinInput('ct-fin-ar', cfg.arDays);
    syncFinInput('ct-fin-ap', cfg.apDays);

    setText(
      'ct-fin-threshold-note',
      `최저 보유 현금: ${fmtUsd(fin.minCashBalance)} · 미회수 매출채권(AR): ${fmtUsd(fin.arOutstanding)} · 미지급 매입채무(AP): ${fmtUsd(fin.apOutstanding)}`
    );

    const tbl = getEl('ct-fin-table');
    if (tbl) {
      const L = fin.last;
      const rows = [
        ['매출액 (Revenue)', fmtUsd(L.revenue), fmtUsd(fin.revenueAcc), `소매 판매 × $${cfg.unitPrice}/EA`],
        ['(-) 원재료 매출원가', fmtUsd(-L.rawCogs), fmtUsd(-fin.rawMatCostAcc), `매입단가 $${cfg.rawUnitCost} (관세 ${cfg.tariffRate}%)`],
        ['(-) 제조·공정 변동비', fmtUsd(-L.mfgCost), fmtUsd(-fin.mfgCostAcc), '공정 인건비 · 수리비 · 특근 · SMED'],
        ['(-) 물류 구간 운송비', fmtUsd(-L.transportCost), fmtUsd(-fin.transportCostAcc), `배차 $${cfg.transportFixedCost}/회 + $${cfg.transportUnitCost}/EA`],
        ['(-) 신선 폐기 손실', fmtUsd(-L.spoilageCost), fmtUsd(-fin.spoilageCostAcc), '콜드체인 체류 폐기'],
        ['= 매출총이익 (Gross Profit)', fmtUsd(L.grossProfit), fmtUsd(fin.grossProfitAcc), '매출 − 매출원가(COGS)', true],
        ['(-) 일일 전사 고정비', fmtUsd(-L.fixedOpex), fmtUsd(-fin.fixedOpexAcc), `임대·감가·인프라 $${cfg.dailyFixedOpex}/일`],
        ['(-) 재고 보유 · 미납 · 하역 · 특송비', fmtUsd(-(L.holdCost + L.boPenalty + L.whOpsCost + L.expediteCost)), fmtUsd(-(fin.holdCostAcc + fin.boPenaltyAcc + fin.whOpsCostAcc + fin.expediteCostAcc)), '보관비 + 미납페널티 + 하역/체선 + 특송'],
        ['= 영업이익 (Operating Profit)', fmtUsd(L.operatingProfit), fmtUsd(fin.operatingProfitAcc), `영업이익률 ${marginPct}%`, true],
        ['(현금흐름) 순현금 유입/유출', fmtUsd(L.netCashFlow), fmtUsd(fin.cashBalance - cfg.initialCash), `유입 ${fmtUsd(L.cashInflow)} / 유출 ${fmtUsd(L.cashOutflow)} (DSO ${cfg.arDays}일 · DPO ${cfg.apDays}일)`]
      ];
      tbl.innerHTML = rows.map(([name, dayVal, accVal, note, bold]) => `
        <tr${bold ? ' style="background:#f8fafc; font-weight:700;"' : ''}>
          <td>${name}</td>
          <td class="num">${dayVal}</td>
          <td class="num">${accVal}</td>
          <td class="hint-note">${note}</td>
        </tr>
      `).join('');
    }
  } else if (sub === 'STRESS') {
    redrawStressCharts();
  }

  redrawVisibleCharts();
}

window.__openCtDetail = (id) => {
  simState.ctSubTab = id;
  if (uiCache.ctTabEls) uiCache.ctTabEls.forEach((b) => b.classList.toggle('active', b.dataset.ct === id));
  if (uiCache.ctPaneEls) uiCache.ctPaneEls.forEach((p) => p.classList.toggle('hidden', p.id !== `ct-pane-${id}`));
  setMainTab('CT');
};
window.__focus3D = (id) => focusInterior(id);

registerProcessHandlers({
  onToggle(open) {
    applyProcessOpen(open);
    showToast(open
      ? '공정 오픈 모드: 투입 → 가공 → 조립 → 검사 → 포장'
      : '공정 오픈 모드를 껐습니다. 다음 턴부터 기존 생산식입니다.');
  },
  onEdit() {
    if (simState.facMetrics.processOpen) refreshOpenProcessMetrics(simState.facMetrics);
    if (sceneRef.current) sceneRef.current.syncDynamicInteriorStocks(simState);
    syncAllUI();
  }
});
