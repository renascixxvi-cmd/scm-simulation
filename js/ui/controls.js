// 헤더, 인스펙터, 세부 탭의 입력. 발주·리셋은 commitTurn / initSim으로 엔진에 넘깁니다.

import { getSupplyChainModel, FACTORY_SHIFTS } from '../config.js';
import { simState, initSim, syncFactoryDerived, syncWarehouseDerived, applyDcCenterType, setFactoryShiftHours, updateFinanceConfig, applySupplyChainModel, isNodeBypassed, setWholesalerBypass } from '../engine/simulation.js';
import { normalizeSeed, normalizeDemandCv } from '../engine/demand.js';
import { sceneRef } from './sceneRef.js';
import { uiCache, getEl, setText, showToast } from './dom.js';
import {
  syncAllUI,
  selectNode,
  focusInterior,
  exitInterior,
  setMainTab,
  setCtSubTab,
  applyProcessOpen
} from './dashboard.js';
import { redrawVisibleCharts } from './charts.js';
import { initSnapshotControls, saveCurrentSnapshot } from './snapshots.js';
import { initStressPanel } from './stressPanel.js';
import { bindFactoryStagePopover } from './factoryStagePopover.js';
import { bindDcZonePopover } from './dcZonePopover.js';
import { initModelGuideModal } from './modelGuide.js';
import { setSoundEnabled, setStormAmbience, playClick, playToggle } from './soundFx.js';

const DEMAND_DEFER_TOAST = '초기화를 누르면 이 시드/CV로 다시 시작합니다';

function applyDemandDraft(seedOverride) {
  const seedRaw = seedOverride !== undefined ? seedOverride : getEl('inp-seed').value.trim();
  if (seedRaw !== '' && Number.isFinite(Number(seedRaw))) {
    simState.seed = normalizeSeed(seedRaw);
  }
  simState.demandCV = normalizeDemandCv(getEl('sld-demand-cv').value);
  simState.demandDist = getEl('sel-demand-dist').value === 'poisson' ? 'poisson' : 'normal';
}

function syncDemandInputsFromState() {
  const seedEl = getEl('inp-seed');
  const cvEl = getEl('sld-demand-cv');
  const distEl = getEl('sel-demand-dist');
  if (seedEl) seedEl.value = String(simState.seed);
  if (cvEl) cvEl.value = String(simState.demandCV);
  if (distEl) distEl.value = simState.demandDist === 'poisson' ? 'poisson' : 'normal';
}

export function bindEvents(commitTurn) {
  uiCache.inspTabEls = Array.from(document.querySelectorAll('.insp-tab'));
  uiCache.ctTabEls = Array.from(document.querySelectorAll('.ct-tab'));
  uiCache.ctPaneEls = Array.from(document.querySelectorAll('.ct-subpane'));

  getEl('tab-3d').addEventListener('click', () => setMainTab('3D'));
  getEl('tab-ct').addEventListener('click', () => setMainTab('CT'));
  uiCache.ctTabEls.forEach((b) => b.addEventListener('click', () => setCtSubTab(b.dataset.ct)));
  initSnapshotControls();
  initStressPanel(syncAllUI);
  bindFactoryStagePopover(syncAllUI);
  bindDcZonePopover(syncAllUI);
  const camPresetBtns = Array.from(document.querySelectorAll('[data-cam-preset]'));
  camPresetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      camPresetBtns.forEach((b) => b.classList.toggle('active', b === btn));
      if (sceneRef.current && typeof sceneRef.current.setInteriorCameraPreset === 'function') {
        sceneRef.current.setInteriorCameraPreset(btn.dataset.camPreset);
      }
    });
  });

  getEl('mode-obs').addEventListener('click', () => {
    playClick();
    simState.mode = 'OBSERVE';
    getEl('mode-obs').classList.add('active');
    getEl('mode-play').classList.remove('active');
    syncAllUI();
  });
  getEl('mode-play').addEventListener('click', () => {
    playClick();
    simState.mode = 'PLAY';
    getEl('mode-play').classList.add('active');
    getEl('mode-obs').classList.remove('active');
    syncAllUI();
  });

  getEl('btn-play').addEventListener('click', () => {
    playClick();
    simState.running = !simState.running;
    syncAllUI();
  });
  getEl('btn-step').addEventListener('click', () => {
    playClick();
    commitTurn();
  });
  getEl('btn-reset').addEventListener('click', () => {
    playClick();
    applyDemandDraft();
    initSim(true);
    simState.turnProgress = 0;
    setStormAmbience(simState.disruption);
    syncDemandInputsFromState();
    if (sceneRef.current) sceneRef.current.syncTurnState(simState);
    syncAllUI();
    showToast('시뮬레이션을 초기화했습니다 (사용자 변수 설정 유지)');
  });
  getEl('sel-speed').addEventListener('change', (e) => {
    simState.speed = Number(e.target.value);
  });
  const selModel = getEl('sel-model');
  const modal = getEl('model-switch-modal');
  let pendingModelId = null;

  const commitModelSwitch = (modelId, saveSnapFirst) => {
    if (saveSnapFirst) {
      saveCurrentSnapshot();
    }
    const model = applySupplyChainModel(modelId);
    if (simState.focusedInteriorId) {
      exitInterior();
    }
    if (sceneRef.current) {
      sceneRef.current.syncTurnState(simState);
      sceneRef.current.applyCutawayVisibility();
    }
    syncAllUI();
    showToast(
      saveSnapFirst
        ? `이전 KPI 스냅샷 저장 후 [${model.name}] 모델로 전환했습니다`
        : `시뮬레이션 종료 후 [${model.name}] 모델로 전환했습니다`
    );
  };

  if (modal) {
    const closeModal = () => {
      modal.classList.add('hidden');
      pendingModelId = null;
    };
    getEl('msm-save-switch').addEventListener('click', () => {
      const nextId = pendingModelId;
      closeModal();
      if (nextId) commitModelSwitch(nextId, true);
    });
    getEl('msm-just-switch').addEventListener('click', () => {
      const nextId = pendingModelId;
      closeModal();
      if (nextId) commitModelSwitch(nextId, false);
    });
    getEl('msm-cancel').addEventListener('click', () => {
      if (selModel) selModel.value = simState.modelId;
      closeModal();
    });
  }

  const requestModelSwitch = (nextId) => {
    if (!nextId || nextId === simState.modelId) return;
    simState.running = false;
    if (simState.turn > 0 && modal) {
      pendingModelId = nextId;
      if (selModel) selModel.value = nextId;
      const targetModel = getSupplyChainModel(nextId);
      const desc = getEl('msm-desc');
      if (desc) {
        desc.textContent = `현재 TURN ${simState.turn} 시뮬레이션이 종료되고 [${targetModel.name}] 업종의 3D 공급망·내부 설비·파라미터로 초기화됩니다.`;
      }
      modal.classList.remove('hidden');
      syncAllUI();
      return;
    }
    commitModelSwitch(nextId, false);
  };

  initModelGuideModal(requestModelSwitch, focusInterior);

  if (selModel) {
    selModel.addEventListener('change', (e) => {
      requestModelSwitch(e.target.value);
    });
  }
  getEl('sel-scenario').addEventListener('change', (e) => {
    simState.scenario = e.target.value;
    showToast(`수요 시나리오 변경: ${e.target.options[e.target.selectedIndex].text}`);
  });
  getEl('inp-seed').addEventListener('change', () => {
    showToast(DEMAND_DEFER_TOAST);
  });
  getEl('btn-new-seed').addEventListener('click', () => {
    applyDemandDraft(Date.now() >>> 0);
    initSim(true);
    syncDemandInputsFromState();
    if (sceneRef.current) sceneRef.current.syncTurnState(simState);
    syncAllUI();
    showToast(`새 시드 ${simState.seed}로 초기화했습니다`);
  });
  getEl('sel-demand-dist').addEventListener('change', () => {
    syncAllUI();
    showToast(DEMAND_DEFER_TOAST);
  });
  getEl('sld-demand-cv').addEventListener('input', () => {
    if (getEl('sel-demand-dist').value === 'poisson') return;
    setText('val-demand-cv', Number(getEl('sld-demand-cv').value).toFixed(2));
  });
  getEl('sld-demand-cv').addEventListener('change', () => {
    showToast(DEMAND_DEFER_TOAST);
  });

  const chkBypassWh = getEl('chk-bypass-wh');
  if (chkBypassWh) {
    chkBypassWh.addEventListener('change', (e) => {
      const on = setWholesalerBypass(e.target.checked);
      if (on && simState.focusedInteriorId === 'WHOLESALER') {
        exitInterior();
      }
      if (sceneRef.current) {
        sceneRef.current.syncTurnState(simState);
      }
      syncAllUI();
      showToast(on ? '도매상 생략(직배송 고속도로 활성화)' : '도매상 단계 복원(5단계 경로)');
    });
  }
  getEl('chk-pos').addEventListener('change', (e) => {
    simState.posSharing = e.target.checked;
    if (sceneRef.current) sceneRef.current.applyCutawayVisibility();
    syncAllUI();
  });
  getEl('chk-disrupt').addEventListener('change', (e) => {
    simState.disruption = e.target.checked;
    playToggle(e.target.checked);
    setStormAmbience(simState.disruption);
    if (sceneRef.current) sceneRef.current.syncTurnState(simState);
    syncAllUI();
    showToast(e.target.checked ? '원자재 공급 교란 발생 (LT+2 · 출고제한)' : '원자재 공급 교란 해제');
  });
  const chkAutoCycle = getEl('chk-auto-cycle');
  if (chkAutoCycle) {
    chkAutoCycle.addEventListener('change', (e) => {
      simState.autoTimeCycle = e.target.checked;
      playToggle(e.target.checked);
      if (sceneRef.current && typeof sceneRef.current.setAutoTimeCycle === 'function') {
        sceneRef.current.setAutoTimeCycle(e.target.checked, simState);
      }
      syncAllUI();
      showToast(e.target.checked ? '턴 연동 주야간(아침·낮·노을·밤) 사이클 ON' : '자동 주야간 사이클 OFF');
    });
  }
  const chkSound = getEl('chk-sound');
  if (chkSound) {
    chkSound.addEventListener('change', (e) => {
      setSoundEnabled(e.target.checked);
      setStormAmbience(simState.disruption);
      showToast(e.target.checked ? '시뮬레이션 효과음 ON' : '시뮬레이션 효과음 OFF');
    });
  }
  const btnStopFollow = getEl('btn-stop-follow');
  if (btnStopFollow) {
    btnStopFollow.addEventListener('click', () => {
      if (sceneRef.current && typeof sceneRef.current.stopFollowCam === 'function') {
        sceneRef.current.stopFollowCam();
      }
    });
  }
  getEl('chk-night').addEventListener('change', (e) => {
    simState.nightMode = e.target.checked;
    if (sceneRef.current) sceneRef.current.setNightMode(simState.nightMode);
  });

  getEl('btn-cam-reset').addEventListener('click', () => exitInterior());
  getEl('btn-exit-interior').addEventListener('click', () => exitInterior());
  getEl('int-card-close').addEventListener('click', () => exitInterior());

  // Inspector controls
  uiCache.inspTabEls.forEach((b) => b.addEventListener('click', () => selectNode(b.dataset.node)));
  getEl('btn-focus-interior').addEventListener('click', () => focusInterior(simState.selectedNodeId));
  getEl('btn-open-detail').addEventListener('click', () => {
    window.__openCtDetail(simState.selectedNodeId);
  });
  getEl('btn-apply-order').addEventListener('click', () => {
    playClick();
    const val = Number(getEl('insp-manual-order').value || 0);
    simState.nodes[simState.selectedNodeId].manualOrder = val;
    commitTurn();
  });

  getEl('insp-sld-lt').addEventListener('input', (e) => {
    simState.nodes[simState.selectedNodeId].plannedLT = Number(e.target.value);
    syncAllUI();
  });
  getEl('insp-sld-ss').addEventListener('input', (e) => {
    simState.nodes[simState.selectedNodeId].safetyStock = Number(e.target.value);
    syncAllUI();
  });
  getEl('insp-sld-batch').addEventListener('input', (e) => {
    simState.nodes[simState.selectedNodeId].batchSize = Number(e.target.value);
    syncAllUI();
  });
  getEl('insp-chk-oo').addEventListener('change', (e) => {
    simState.nodes[simState.selectedNodeId].trackOO = e.target.checked;
    syncAllUI();
  });

  getEl('insp-sld-moq').addEventListener('input', (e) => {
    simState.supMetrics.moq = Number(e.target.value);
    if (sceneRef.current) sceneRef.current.syncDynamicInteriorStocks(simState);
    syncAllUI();
  });
  getEl('insp-sld-lot').addEventListener('input', (e) => {
    simState.facMetrics.lotSize = Number(e.target.value);
    syncFactoryDerived(); syncAllUI();
  });
  getEl('insp-chk-process').addEventListener('change', (e) => {
    applyProcessOpen(e.target.checked);
    showToast(e.target.checked
      ? '공정 오픈 모드: 투입 → 가공 → 조립 → 검사 → 포장'
      : '공정 오픈 모드를 껐습니다. 다음 턴부터 기존 생산식입니다.');
  });
  getEl('insp-chk-overtime').addEventListener('change', (e) => {
    simState.facMetrics.overtime = e.target.checked;
    syncFactoryDerived();
    if (sceneRef.current) sceneRef.current.syncDynamicInteriorStocks(simState);
    syncAllUI();
    showToast(e.target.checked ? '긴급 특근 가동 (유효 Capa +20%)' : '긴급 특근 해제');
  });
  getEl('insp-chk-smed').addEventListener('change', (e) => {
    simState.facMetrics.smedEnabled = e.target.checked;
    playToggle(e.target.checked);
    syncFactoryDerived();
    syncAllUI();
    showToast(e.target.checked ? 'SMED 셋업 외부화 ON (셋업 손실 -55%, $10/턴)' : 'SMED 셋업 외부화 OFF');
  });
  getEl('insp-sld-cd').addEventListener('input', (e) => {
    simState.dcMetrics.crossDockRate = Number(e.target.value);
    if (sceneRef.current) sceneRef.current.syncDynamicInteriorStocks(simState);
    syncAllUI();
  });
  const onWarehouseEdit = () => {
    syncWarehouseDerived();
    if (sceneRef.current) sceneRef.current.syncTurnState(simState);
    syncAllUI();
  };
  const bindDcTypeGroup = (groupId) => {
    const grp = getEl(groupId);
    if (!grp) return;
    grp.querySelectorAll('.dc-type-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = applyDcCenterType(btn.dataset.dcType);
        if (!preset) return;
        playToggle(true);
        if (sceneRef.current) sceneRef.current.syncTurnState(simState);
        syncAllUI();
        showToast(`센터 운영 형태 전환: ${preset.label} (랙 ${simState.dcMetrics.capacityMax} EA · 한도 ${simState.dcMetrics.handlingCapa} EA/턴)`);
      });
    });
  };
  bindDcTypeGroup('insp-dc-type-group');
  bindDcTypeGroup('ct-dc-type-group');
  const bindShiftGroup = (groupId) => {
    const grp = getEl(groupId);
    if (!grp) return;
    grp.querySelectorAll('[data-shift]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const h = setFactoryShiftHours(Number(btn.dataset.shift));
        const info = FACTORY_SHIFTS[h];
        playToggle(true);
        if (sceneRef.current) sceneRef.current.syncDynamicInteriorStocks(simState);
        syncAllUI();
        showToast(`교대제 전환: ${info.label} (일일 ${info.minutes}분 · 유효 Capa ${simState.facMetrics.effCapa} EA)`);
      });
    });
  };
  bindShiftGroup('insp-fac-shift-group');
  bindShiftGroup('ct-fac-shift-group');
  getEl('insp-chk-whops').addEventListener('change', (e) => {
    simState.dcMetrics.warehouseOpsOpen = e.target.checked;
    playToggle(e.target.checked);
    onWarehouseEdit();
    showToast(e.target.checked ? `보관·하역 제약 모드 ON (한도 ${simState.dcMetrics.handlingCapa} EA/턴)` : '보관·하역 제약 모드 OFF');
  });
  getEl('insp-sld-cap').addEventListener('input', (e) => { simState.dcMetrics.capacityMax = Number(e.target.value); onWarehouseEdit(); });
  getEl('insp-sld-bays').addEventListener('input', (e) => { simState.dcMetrics.dockBays = Number(e.target.value); onWarehouseEdit(); });
  getEl('insp-sld-crew').addEventListener('input', (e) => { simState.dcMetrics.handlingCrew = Number(e.target.value); onWarehouseEdit(); });
  getEl('insp-chk-mech').addEventListener('change', (e) => { simState.dcMetrics.mechanizedDock = e.target.checked; playToggle(e.target.checked); onWarehouseEdit(); });
  getEl('insp-chk-slot').addEventListener('change', (e) => { simState.dcMetrics.storagePolicy = e.target.checked ? 'slotting' : 'fifo'; playToggle(e.target.checked); onWarehouseEdit(); });
  getEl('insp-sld-r').addEventListener('input', (e) => {
    simState.whMetrics.reviewPeriod = Number(e.target.value);
    if (sceneRef.current) sceneRef.current.syncDynamicInteriorStocks(simState);
    syncAllUI();
  });
  getEl('insp-sld-ls').addEventListener('input', (e) => {
    simState.retMetrics.lostSalesRate = Number(e.target.value);
    syncAllUI();
  });
  getEl('insp-sld-online').addEventListener('input', (e) => {
    simState.retMetrics.onlineShare = Number(e.target.value);
    if (sceneRef.current) {
      sceneRef.current.applyCutawayVisibility();
      sceneRef.current.syncDynamicInteriorStocks(simState);
    }
    syncAllUI();
  });

  // Detail controls — 00. Raw Material Terminal
  getEl('btn-ct-raw-3d').addEventListener('click', () => focusInterior('RAW_TERMINAL'));
  getEl('ct-raw-sld-clt').addEventListener('input', (e) => { simState.rawMetrics.customsLT = Number(e.target.value); syncAllUI(); });
  getEl('ct-raw-sld-capa').addEventListener('input', (e) => { simState.rawMetrics.dailyCapa = Number(e.target.value); syncAllUI(); });
  getEl('ct-raw-chk-exp').addEventListener('change', (e) => {
    simState.rawMetrics.expedite = e.target.checked;
    syncAllUI();
    showToast(e.target.checked ? '긴급 특송 조달 활성화 (RAW_IN 1턴 배송)' : '긴급 특송 조달 해제');
  });
  getEl('ct-raw-chk-disrupt').addEventListener('change', (e) => {
    simState.disruption = e.target.checked;
    if (sceneRef.current) sceneRef.current.syncTurnState(simState);
    syncAllUI();
  });

  // Detail controls — 01~05
  getEl('ct-sup-sld-moq').addEventListener('input', (e) => { simState.supMetrics.moq = Number(e.target.value); if (sceneRef.current) sceneRef.current.syncDynamicInteriorStocks(simState); syncAllUI(); });
  getEl('ct-sup-sld-lt').addEventListener('input', (e) => { simState.nodes.SUPPLIER.plannedLT = Number(e.target.value); syncAllUI(); });
  getEl('ct-sup-sld-ss').addEventListener('input', (e) => { simState.nodes.SUPPLIER.safetyStock = Number(e.target.value); syncAllUI(); });
  getEl('ct-sup-sld-batch').addEventListener('input', (e) => { simState.nodes.SUPPLIER.batchSize = Number(e.target.value); syncAllUI(); });
  getEl('ct-sup-sld-qd').addEventListener('input', (e) => { simState.supMetrics.qtyDiscountThreshold = Number(e.target.value); syncAllUI(); });
  getEl('ct-sup-chk-oo').addEventListener('change', (e) => { simState.nodes.SUPPLIER.trackOO = e.target.checked; syncAllUI(); });
  getEl('ct-sup-chk-disrupt').addEventListener('change', (e) => { simState.disruption = e.target.checked; if (sceneRef.current) sceneRef.current.syncTurnState(simState); syncAllUI(); });

  getEl('ct-fac-sld-lot').addEventListener('input', (e) => { simState.facMetrics.lotSize = Number(e.target.value); syncFactoryDerived(); syncAllUI(); });
  getEl('ct-fac-chk-ot').addEventListener('change', (e) => { simState.facMetrics.overtime = e.target.checked; syncFactoryDerived(); if (sceneRef.current) sceneRef.current.syncDynamicInteriorStocks(simState); syncAllUI(); });
  getEl('ct-fac-chk-smed').addEventListener('change', (e) => {
    simState.facMetrics.smedEnabled = e.target.checked;
    playToggle(e.target.checked);
    syncFactoryDerived();
    syncAllUI();
    showToast(e.target.checked ? 'SMED 셋업 외부화 ON (셋업 손실 -55%, $10/턴)' : 'SMED 셋업 외부화 OFF');
  });
  getEl('ct-fac-sld-a').addEventListener('input', (e) => { simState.facMetrics.baseA = Number(e.target.value); syncFactoryDerived(); syncAllUI(); });
  getEl('ct-fac-sld-p').addEventListener('input', (e) => { simState.facMetrics.baseP = Number(e.target.value); syncFactoryDerived(); syncAllUI(); });
  getEl('ct-fac-sld-q').addEventListener('input', (e) => { simState.facMetrics.baseQ = Number(e.target.value); syncFactoryDerived(); if (sceneRef.current) sceneRef.current.syncDynamicInteriorStocks(simState); syncAllUI(); });
  getEl('ct-fac-sld-lt').addEventListener('input', (e) => { simState.nodes.FACTORY.plannedLT = Number(e.target.value); syncAllUI(); });
  getEl('ct-fac-sld-ss').addEventListener('input', (e) => { simState.nodes.FACTORY.safetyStock = Number(e.target.value); syncAllUI(); });
  getEl('ct-fac-sld-batch').addEventListener('input', (e) => { simState.nodes.FACTORY.batchSize = Number(e.target.value); syncAllUI(); });
  getEl('ct-fac-chk-oo').addEventListener('change', (e) => { simState.nodes.FACTORY.trackOO = e.target.checked; syncAllUI(); });

  getEl('ct-dc-sld-cd').addEventListener('input', (e) => { simState.dcMetrics.crossDockRate = Number(e.target.value); if (sceneRef.current) sceneRef.current.syncDynamicInteriorStocks(simState); syncAllUI(); });
  getEl('ct-dc-chk-whops').addEventListener('change', (e) => { simState.dcMetrics.warehouseOpsOpen = e.target.checked; playToggle(e.target.checked); onWarehouseEdit(); });
  getEl('ct-dc-sld-cap').addEventListener('input', (e) => { simState.dcMetrics.capacityMax = Number(e.target.value); onWarehouseEdit(); });
  getEl('ct-dc-sld-bays').addEventListener('input', (e) => { simState.dcMetrics.dockBays = Number(e.target.value); onWarehouseEdit(); });
  getEl('ct-dc-sld-crew').addEventListener('input', (e) => { simState.dcMetrics.handlingCrew = Number(e.target.value); onWarehouseEdit(); });
  getEl('ct-dc-chk-mech').addEventListener('change', (e) => { simState.dcMetrics.mechanizedDock = e.target.checked; playToggle(e.target.checked); onWarehouseEdit(); });
  getEl('ct-dc-chk-slot').addEventListener('change', (e) => { simState.dcMetrics.storagePolicy = e.target.checked ? 'slotting' : 'fifo'; playToggle(e.target.checked); onWarehouseEdit(); });
  getEl('ct-dc-sld-lt').addEventListener('input', (e) => { simState.nodes.DISTRIBUTOR.plannedLT = Number(e.target.value); syncAllUI(); });
  getEl('ct-dc-sld-ss').addEventListener('input', (e) => { simState.nodes.DISTRIBUTOR.safetyStock = Number(e.target.value); syncAllUI(); });
  getEl('ct-dc-sld-batch').addEventListener('input', (e) => { simState.nodes.DISTRIBUTOR.batchSize = Number(e.target.value); syncAllUI(); });
  getEl('ct-dc-chk-oo').addEventListener('change', (e) => { simState.nodes.DISTRIBUTOR.trackOO = e.target.checked; syncAllUI(); });

  getEl('ct-wh-sld-r').addEventListener('input', (e) => { simState.whMetrics.reviewPeriod = Number(e.target.value); if (sceneRef.current) sceneRef.current.syncDynamicInteriorStocks(simState); syncAllUI(); });
  getEl('ct-wh-sld-lt').addEventListener('input', (e) => { simState.nodes.WHOLESALER.plannedLT = Number(e.target.value); syncAllUI(); });
  getEl('ct-wh-sld-ss').addEventListener('input', (e) => { simState.nodes.WHOLESALER.safetyStock = Number(e.target.value); syncAllUI(); });
  getEl('ct-wh-sld-batch').addEventListener('input', (e) => { simState.nodes.WHOLESALER.batchSize = Number(e.target.value); syncAllUI(); });
  getEl('ct-wh-chk-oo').addEventListener('change', (e) => { simState.nodes.WHOLESALER.trackOO = e.target.checked; syncAllUI(); });

  getEl('ct-ret-sld-ls').addEventListener('input', (e) => { simState.retMetrics.lostSalesRate = Number(e.target.value); syncAllUI(); });
  getEl('ct-ret-sld-online').addEventListener('input', (e) => { simState.retMetrics.onlineShare = Number(e.target.value); if (sceneRef.current) { sceneRef.current.applyCutawayVisibility(); sceneRef.current.syncDynamicInteriorStocks(simState); } syncAllUI(); });
  getEl('ct-ret-chk-pos').addEventListener('change', (e) => { simState.posSharing = e.target.checked; if (sceneRef.current) sceneRef.current.applyCutawayVisibility(); syncAllUI(); });
  getEl('ct-ret-sld-ss').addEventListener('input', (e) => { simState.nodes.RETAILER.safetyStock = Number(e.target.value); syncAllUI(); });
  getEl('ct-ret-sld-batch').addEventListener('input', (e) => { simState.nodes.RETAILER.batchSize = Number(e.target.value); syncAllUI(); });
  getEl('ct-ret-chk-oo').addEventListener('change', (e) => { simState.nodes.RETAILER.trackOO = e.target.checked; syncAllUI(); });

  // Finance (P&L & Cash Flow) company parameter inputs
  const finBindings = [
    ['ct-fin-price', 'unitPrice'],
    ['ct-fin-raw', 'rawUnitCost'],
    ['ct-fin-fixed', 'dailyFixedOpex'],
    ['ct-fin-initcash', 'initialCash'],
    ['ct-fin-trans', 'transportUnitCost'],
    ['ct-fin-tariff', 'tariffRate'],
    ['ct-fin-ar', 'arDays'],
    ['ct-fin-ap', 'apDays']
  ];
  finBindings.forEach(([id, key]) => {
    const el = getEl(id);
    if (!el) return;
    el.addEventListener('change', (e) => {
      updateFinanceConfig({ [key]: Number(e.target.value) });
      syncAllUI();
    });
  });
  const btnFinReset = getEl('btn-fin-apply-reset');
  if (btnFinReset) {
    btnFinReset.addEventListener('click', () => {
      playClick();
      finBindings.forEach(([id, key]) => {
        const el = getEl(id);
        if (el) updateFinanceConfig({ [key]: Number(el.value) });
      });
      initSim(true);
      simState.turnProgress = 0;
      if (sceneRef.current) sceneRef.current.syncTurnState(simState);
      syncAllUI();
      showToast(`기업 재무 조건 적용 후 초기화 (손익분기 일 ${simState.finance.bepDailyUnits} EA)`);
    });
  }

  window.addEventListener('resize', () => {
    if (sceneRef.current) sceneRef.current.handleResize();
    requestAnimationFrame(redrawVisibleCharts);
  });
}
