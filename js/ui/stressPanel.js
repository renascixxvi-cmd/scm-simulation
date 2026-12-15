// 컨트롤 타워 '🧪 스트레스 테스트' 탭 제어기 (Web Worker 실행 + 결과 렌더링 + 최강 방어 전략 적용)

import { NODE_IDS } from '../config.js';
import {
  simState,
  initSim,
  applyDcCenterType,
  setWholesalerBypass,
  syncFactoryDerived
} from '../engine/simulation.js';
import { runStressTestMatrix } from '../engine/stressTest.js';
import { sceneRef } from './sceneRef.js';
import { getEl, setText, showToast } from './dom.js';
import { drawStressHistChart, drawStressCrisisChart } from './charts.js';
import { playClick, playSuccess } from './soundFx.js';

let lastStressResult = null;
let activeWorker = null;
let isRunning = false;

function fmtUsd(v) {
  const n = Math.round(Number(v) || 0);
  return n < 0 ? `-$${Math.abs(n).toLocaleString()}` : `$${n.toLocaleString()}`;
}

export function getLastStressResult() {
  return lastStressResult;
}

export function redrawStressCharts() {
  if (!lastStressResult) return;
  drawStressHistChart('chart-stress-hist', lastStressResult.histogram, lastStressResult.summary);
  drawStressCrisisChart('chart-stress-crisis', lastStressResult.crisisSummary);
}

function renderStressResult(res, onApplyStrategy) {
  lastStressResult = res;
  const s = res.summary;
  const th = res.decisionThresholds;

  setText('ct-stress-surv', `${s.survivalRatePct}% (${s.survivedCount}/${res.meta.totalRuns})`);
  const survEl = getEl('ct-stress-surv');
  if (survEl) survEl.style.color = s.survivalRatePct >= 85 ? '#059669' : (s.survivalRatePct >= 60 ? '#d97706' : '#dc2626');

  setText('ct-stress-p50', fmtUsd(s.profitP50));
  const p50El = getEl('ct-stress-p50');
  if (p50El) p50El.style.color = s.profitP50 < 0 ? '#dc2626' : '#059669';

  setText('ct-stress-p10', fmtUsd(s.profitP10));
  const p10El = getEl('ct-stress-p10');
  if (p10El) p10El.style.color = s.profitP10 < 0 ? '#dc2626' : '#059669';

  setText('ct-stress-mincash', fmtUsd(th.recommendedMinCash));
  setText('ct-stress-best', `${th.bestStrategySurvivalPct}%`);

  const thBox = getEl('ct-stress-thresholds');
  if (thBox) {
    const causesHtml = res.failureCauses
      .map((fc) => `<span class="stress-cause-chip">${fc.label}: <strong>${fc.pct}%</strong> (${fc.count}건)</span>`)
      .join('');
    const listHtml = th.checklist.map((line) => `<li>${line}</li>`).join('');
    thBox.innerHTML = `
      <div class="stress-causes-row">${causesHtml}</div>
      <ul class="stress-checklist">${listHtml}</ul>
    `;
  }

  const tbody = getEl('ct-stress-top');
  if (tbody) {
    tbody.innerHTML = res.topDefenses.map((item, idx) => `
      <tr>
        <td><strong>#${idx + 1}</strong> ${item.strategy.label}</td>
        <td class="num"><strong style="color:${item.survivalPct >= 90 ? '#059669' : '#d97706'};">${item.survivalPct}%</strong></td>
        <td class="num">${fmtUsd(item.profitP10)}</td>
        <td class="num">${fmtUsd(item.profitP50)}</td>
        <td class="num">${fmtUsd(item.minCashP10)}</td>
        <td class="num">${item.avgFillPct}%</td>
        <td class="num"><button type="button" class="btn btn-sm btn-primary stress-apply-btn" data-strat-idx="${idx}">현재 적용</button></td>
      </tr>
    `).join('');

    tbody.querySelectorAll('.stress-apply-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const picked = res.topDefenses[Number(btn.dataset.stratIdx)];
        if (picked && typeof onApplyStrategy === 'function') {
          onApplyStrategy(picked.strategy);
        }
      });
    });
  }

  redrawStressCharts();
}

export function initStressPanel(syncAllUI) {
  const btnRun = getEl('btn-stress-run');
  const selScale = getEl('sel-stress-scale');
  const selHorizon = getEl('sel-stress-horizon');
  const statusEl = getEl('ct-stress-status');
  if (!btnRun) return;

  const applyWinningStrategy = (strat) => {
    playClick();
    simState.posSharing = Boolean(strat.posSharing);
    simState.facMetrics.smedEnabled = Boolean(strat.smedEnabled);
    setWholesalerBypass(Boolean(strat.bypassWh));
    applyDcCenterType(strat.centerType);
    NODE_IDS.forEach((nid) => {
      const node = simState.nodes[nid];
      if (node) {
        node.safetyStock = Math.max(0, Math.round(node.safetyStock * strat.ssMult));
      }
    });
    syncFactoryDerived();
    initSim(true);
    simState.turnProgress = 0;
    if (sceneRef.current) sceneRef.current.syncTurnState(simState);
    syncAllUI();
    showToast(`최강 방어 전략 적용 완료: ${strat.label}`);
  };

  btnRun.addEventListener('click', () => {
    if (isRunning) return;
    playClick();
    isRunning = true;
    btnRun.disabled = true;
    const scale = selScale ? selScale.value : 'fast';
    const horizonDays = selHorizon ? Number(selHorizon.value) : 90;
    const payload = {
      modelId: simState.modelId,
      finConfig: { ...simState.finConfig },
      scale,
      horizonDays,
      baseSeed: simState.seed || 20261216
    };

    if (statusEl) statusEl.textContent = '공격(파산 설계자) × 방어(공급망 설계자) 조합 계산 중...';

    const finish = (result) => {
      isRunning = false;
      btnRun.disabled = false;
      if (statusEl) {
        statusEl.textContent = `완료: ${result.meta.strategyCount}개 방어 전략 × ${result.meta.crisisCount}개 위기 = 총 ${result.meta.totalRuns}개 공급망 (${result.meta.horizonDays}일) 검증`;
      }
      playSuccess();
      renderStressResult(result, applyWinningStrategy);
      showToast(`총 ${result.meta.totalRuns}개 공급망 스트레스 테스트 완료 (생존율 ${result.summary.survivalRatePct}%)`);
    };

    const failAndFallback = () => {
      try {
        const res = runStressTestMatrix(payload);
        finish(res);
      } catch (err) {
        isRunning = false;
        btnRun.disabled = false;
        if (statusEl) statusEl.textContent = `실행 오류: ${err.message}`;
      }
    };

    if (typeof Worker !== 'undefined') {
      try {
        if (activeWorker) activeWorker.terminate();
        activeWorker = new Worker(new URL('../engine/stressWorker.js', import.meta.url), { type: 'module' });
        activeWorker.onmessage = (ev) => {
          const msg = ev.data || {};
          if (msg.type === 'progress' && statusEl) {
            const pct = Math.round((msg.done / Math.max(1, msg.total)) * 100);
            statusEl.textContent = `검증 진행 중... ${msg.done} / ${msg.total}개 공급망 (${pct}%)`;
          } else if (msg.type === 'done') {
            finish(msg.result);
          } else if (msg.type === 'error') {
            failAndFallback();
          }
        };
        activeWorker.onerror = () => failAndFallback();
        activeWorker.postMessage(payload);
        return;
      } catch {
        // Fall through to synchronous fallback
      }
    }
    failAndFallback();
  });
}
