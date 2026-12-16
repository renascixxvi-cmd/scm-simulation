/**
 * Application Bootstrapper — Unmanned Cafe 3-Store 3D Digital Twin & AI Autonomous Store OS
 */

import { StateStore, formatSimTime } from './core/stateStore.js?v=20261216-8';
import { MockLiveBroker } from './core/dataAdapter.js?v=20261216-8';
import { ViewportManager } from './scene3d/viewportManager.js?v=20261216-8';
import { TopBarUI } from './ui/topBar.js?v=20261216-8';
import { InspectorPanelUI } from './ui/inspectorPanel.js?v=20261216-8';
import { TimelineDvrUI } from './ui/timelineDvr.js?v=20261216-8';
import { DashboardViewUI } from './ui/dashboardView.js?v=20261216-8';
import { SimulationViewUI } from './ui/simulationView.js?v=20261216-8';
import { AlertCenterUI } from './ui/alertCenter.js?v=20261216-8';

function initApp() {
  const stateStore = new StateStore();
  const broker = new MockLiveBroker(stateStore);

  const viewportContainer = document.getElementById('viewport-canvas-wrap');
  const viewport = new ViewportManager(viewportContainer, stateStore, (clickedObj) => {
    stateStore.ui.selectedObject = clickedObj;
    // Automatically switch inspector to [재고·설비 제어] when clicking 3D equipment
    if (clickedObj.kind !== 'customer' && stateStore.ui.activeInspectorTab !== 'control') {
      stateStore.ui.activeInspectorTab = 'control';
      inspector.syncTabVisibility();
    }
    inspector.render(true);
  });

  const topBar = new TopBarUI(stateStore, broker, viewport);
  const inspector = new InspectorPanelUI(stateStore, broker, broker.financeEngine, broker.aiOpsEngine);
  const timelineDvr = new TimelineDvrUI(stateStore);
  const dashboardView = new DashboardViewUI(stateStore, broker.financeEngine, (targetViewId) => {
    topBar.switchView(targetViewId);
  });
  const simulationView = new SimulationViewUI(stateStore, broker, (targetViewId) => {
    topBar.switchView(targetViewId);
  });
  const alertCenter = new AlertCenterUI(stateStore, broker, broker.aiOpsEngine, (targetViewId) => {
    topBar.switchView(targetViewId);
  });

  const dashboardEl = document.getElementById('dashboard-view');
  const simulationEl = document.getElementById('simulation-view');
  const cctvOverlayEl = document.getElementById('cctv-hud-overlay');
  const cctvToggleBtn = document.getElementById('btn-cctv-toggle');
  const cctvCloseBtn = document.getElementById('btn-cctv-close');
  const cctvLabelEl = document.getElementById('cctv-cam-label');
  const cctvTsEl = document.getElementById('cctv-timestamp');
  const cctvFooterEl = document.getElementById('cctv-footer-info');

  const updateCctvHud = () => {
    const active = viewport.cctvMode && stateStore.ui.activeView !== 'dashboard' && stateStore.ui.activeView !== 'simulation';
    cctvOverlayEl.classList.toggle('is-hidden', !active);
    cctvToggleBtn.classList.toggle('is-active', active);
    if (!active) return;

    const st = stateStore.stores[viewport.cctvStoreId] || stateStore.stores['store-1'];
    const camNames = ['홀 전체', '카운터·자판기', '출입구·키오스크'];
    cctvLabelEl.textContent = `CAM-0${viewport.cctvCamIndex + 1} · ${st.code} ${st.name} (${camNames[viewport.cctvCamIndex]})`;
    cctvTsEl.textContent = `2026-12-16 ${formatSimTime(stateStore.simTimeSec)}`;
    cctvFooterEl.textContent = `VISION EDGE · 익명 객체 추적 가동 중 · 재실 ${st.customers.length}명 (미결제 ${st.spatial.unpaidLongStayCount}명) · 실내 ${st.env.tempC.toFixed(1)}°C`;

    document.querySelectorAll('[data-cctv-cam]').forEach((b) => {
      b.classList.toggle('is-active', Number(b.getAttribute('data-cctv-cam')) === viewport.cctvCamIndex);
    });
  };

  const syncCenterView = (forceSimRender = false) => {
    const view = stateStore.ui.activeView;
    const isDash = view === 'dashboard';
    const isSim = view === 'simulation';
    dashboardEl.classList.toggle('is-hidden', !isDash);
    simulationEl.classList.toggle('is-hidden', !isSim);
    if (isDash) dashboardView.render(true);
    if (isSim && forceSimRender) simulationView.render();
    updateCctvHud();
  };

  // Visualization layer toggles (top-left of 3D viewport)
  document.querySelectorAll('[data-layer]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const layer = btn.getAttribute('data-layer');
      stateStore.ui.activeLayer = layer;
      document.querySelectorAll('[data-layer]').forEach((b) =>
        b.classList.toggle('is-active', b.getAttribute('data-layer') === layer)
      );
      updateLayerHint(layer);
    });
  });

  // Camera preset buttons (Isometric / Top-Down)
  document.querySelectorAll('[data-cam-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = btn.getAttribute('data-cam-preset');
      viewport.setCameraPreset(preset);
      updateCctvHud();
    });
  });

  // Ceiling CCTV View toggle & camera switcher
  cctvToggleBtn.addEventListener('click', () => {
    if (viewport.cctvMode) {
      viewport.exitCctvMode();
    } else {
      const targetStoreId = stateStore.ui.activeView.startsWith('store-')
        ? stateStore.ui.activeView
        : 'store-1';
      if (stateStore.ui.activeView === 'overview') {
        stateStore.ui.activeView = targetStoreId;
        topBar.updateViewTabs();
      }
      viewport.enterCctvMode(targetStoreId, 0);
    }
    updateCctvHud();
    inspector.render(true);
  });

  cctvCloseBtn.addEventListener('click', () => {
    viewport.exitCctvMode();
    updateCctvHud();
  });

  document.querySelectorAll('[data-cctv-cam]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const camIdx = Number(btn.getAttribute('data-cctv-cam'));
      viewport.enterCctvMode(viewport.cctvStoreId, camIdx);
      updateCctvHud();
    });
  });

  // Subscribe UI panels to state updates
  stateStore.subscribe((channel) => {
    topBar.render();
    timelineDvr.render();
    inspector.render(channel !== 'tick');
    alertCenter.render(channel !== 'tick');
    syncCenterView(channel !== 'tick');
    if (stateStore.ui.activeView === 'dashboard') {
      dashboardView.render(channel !== 'tick');
    }
  });

  broker.connect();
  topBar.render();
  timelineDvr.render();
  inspector.render(true);
  alertCenter.render(true);
  syncCenterView(true);
}

function updateLayerHint(layer) {
  const el = document.getElementById('viewport-layer-hint');
  if (!el) return;
  const hints = {
    default: '기본 운영 뷰 · 설비 또는 고객 아바타를 클릭해 원격 제어',
    thermal: '온도·공기질 히트맵 · 바닥 색상(청/황/적) 및 에어컨 기류 표시',
    equipment: '설비·재고 상태 뷰 · 머신·제빙기·쓰레기통 3D 게이지 상시 표시',
    motion: '동선 밀도 뷰 · 누적 이동 궤적 히트맵으로 병목 구간 확인',
  };
  el.textContent = hints[layer] || hints.default;
}

window.addEventListener('DOMContentLoaded', initApp);
