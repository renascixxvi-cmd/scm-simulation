/**
 * Application Bootstrapper — Unmanned Cafe 3-Store 3D Digital Twin & AI Autonomous Store OS
 */

import { StateStore } from './core/stateStore.js?v=20261216-4';
import { MockLiveBroker } from './core/dataAdapter.js?v=20261216-4';
import { ViewportManager } from './scene3d/viewportManager.js?v=20261216-4';
import { TopBarUI } from './ui/topBar.js?v=20261216-4';
import { InspectorPanelUI } from './ui/inspectorPanel.js?v=20261216-4';
import { TimelineDvrUI } from './ui/timelineDvr.js?v=20261216-4';
import { DashboardViewUI } from './ui/dashboardView.js?v=20261216-4';
import { SimulationViewUI } from './ui/simulationView.js?v=20261216-4';

function initApp() {
  const stateStore = new StateStore();
  const broker = new MockLiveBroker(stateStore);

  const viewportContainer = document.getElementById('viewport-canvas-wrap');
  const viewport = new ViewportManager(viewportContainer, stateStore, (clickedObj) => {
    stateStore.ui.selectedObject = clickedObj;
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

  const dashboardEl = document.getElementById('dashboard-view');
  const simulationEl = document.getElementById('simulation-view');

  const syncCenterView = (forceSimRender = false) => {
    const view = stateStore.ui.activeView;
    const isDash = view === 'dashboard';
    const isSim = view === 'simulation';
    dashboardEl.classList.toggle('is-hidden', !isDash);
    simulationEl.classList.toggle('is-hidden', !isSim);
    if (isDash) dashboardView.render(true);
    if (isSim && forceSimRender) simulationView.render();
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
    });
  });

  // Subscribe UI panels to state updates
  stateStore.subscribe((channel) => {
    topBar.render();
    timelineDvr.render();
    inspector.render(channel !== 'tick');
    syncCenterView(channel !== 'tick');
    if (stateStore.ui.activeView === 'dashboard') {
      dashboardView.render(channel !== 'tick');
    }
  });

  broker.connect();
  topBar.render();
  timelineDvr.render();
  inspector.render(true);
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
