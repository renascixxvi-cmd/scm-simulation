// 화면, 3D, 엔진을 연결합니다. 계산 순서는 engine, 턴이 끝난 뒤 장면과 대시보드를 갱신합니다.

import { UI } from './config.js';
import { simState, initSim, advanceTurn } from './engine/simulation.js';
import { SupplyChain3D } from './scene3d/scene.js';
import { sceneRef } from './ui/sceneRef.js';
import { getEl, showToast } from './ui/dom.js';
import {
  initOverviewMatrixRows,
  syncAllUI,
  syncLiveTurnProgress,
  selectNode,
  focusInterior
} from './ui/dashboard.js';
import { openFactoryStagePopover } from './ui/factoryStagePopover.js';
import { openDcZonePopover } from './ui/dcZonePopover.js';
import { playTurnTick } from './ui/soundFx.js';
import { bindEvents } from './ui/controls.js';

function commitTurn() {
  advanceTurn();
  simState.turnProgress = 0;
  syncAllUI();
  const hdrTurn = getEl('hdr-turn');
  if (hdrTurn) {
    hdrTurn.classList.remove('is-bump');
    void hdrTurn.offsetWidth;
    hdrTurn.classList.add('is-bump');
  }
  try {
    playTurnTick(simState.turn);
  } catch (err) {
    console.error('Turn Audio Error:', err);
  }
  if (sceneRef.current) {
    try {
      sceneRef.current.syncTurnState(simState);
    } catch (err) {
      console.error('3D Turn Sync Error:', err);
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  initSim(false);
  initOverviewMatrixRows();
  bindEvents(commitTurn);
  try {
    sceneRef.current = new SupplyChain3D(getEl('canvas-3d'), {
      selectNode,
      focusInterior,
      selectFactoryStage: openFactoryStagePopover,
      selectDcZone: openDcZonePopover
    });
    sceneRef.current.syncTurnState(simState);
  } catch (err) {
    console.error('3D Init Error:', err);
    showToast('3D 초기화 중 오류가 발생했습니다.');
  }
  syncAllUI();

  let lastTime = performance.now();
  let turnAcc = 0;
  let wasRunning = false;
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(UI.maxFrameDt, (now - lastTime) / 1000);
    lastTime = now;

    if (simState.running) {
      const turnInterval = UI.turnIntervalSec / Math.max(1, simState.speed);
      if (!wasRunning) {
        turnAcc = 0;
        wasRunning = true;
      } else {
        turnAcc += dt;
      }
      if (turnAcc >= turnInterval) {
        turnAcc -= turnInterval;
        if (turnAcc > turnInterval) turnAcc = 0;
        commitTurn();
      }
      simState.turnProgress = Math.min(1, turnAcc / turnInterval);
    } else {
      wasRunning = false;
      turnAcc = 0;
      simState.turnProgress = 0;
    }
    syncLiveTurnProgress(simState.turnProgress);
    if (sceneRef.current && simState.mainTab === '3D') {
      sceneRef.current.render(now / 1000, dt, simState.turnProgress);
    }
  }
  requestAnimationFrame(animate);
});
