// 컨트롤 타워 '🧪 스트레스 테스트' 탭 제어기 (Web Worker 실행 + 결과 렌더링 + 최강 방어 전략 적용)

import { NODE_IDS } from '../config.js';
import {
  simState,
  initSim,
  applySupplyChainModel,
  applyDcCenterType,
  setWholesalerBypass,
  updateFinanceConfig,
  syncFactoryDerived
} from '../engine/simulation.js';
import { runStressTestMatrix } from '../engine/stressTest.js';
import {
  COMPANY_BRIEF_EXAMPLES,
  testGeminiApiKey,
  requestGeminiDesign,
  parseCompanyBriefing,
  buildAiLoopReport
} from '../engine/aiAdvisor.js';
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

  // Phase 3: AI Briefing Examples & AI Architect Verification Loop
  const briefEl = getEl('txt-ai-brief');
  const keyEl = getEl('inp-gemini-key');
  const btnKeyTest = getEl('btn-gemini-test');
  const keyStatusEl = getEl('ct-gemini-status');
  const btnAiRun = getEl('btn-ai-loop-run');
  const reportEl = getEl('ct-ai-report');

  const setKeyStatus = (text, color = '') => {
    if (!keyStatusEl) return;
    keyStatusEl.textContent = text;
    keyStatusEl.style.color = color;
  };

  if (keyEl) {
    try {
      const savedKey = sessionStorage.getItem('scm_gemini_api_key');
      if (savedKey) {
        keyEl.value = savedKey;
        setKeyStatus('키 입력됨 (실행 시 Gemini 호출)', '#1d4ed8');
      }
    } catch {
      // Ignore storage errors
    }
    const persistKey = () => {
      const v = keyEl.value.trim();
      try {
        if (v) sessionStorage.setItem('scm_gemini_api_key', v);
        else sessionStorage.removeItem('scm_gemini_api_key');
      } catch {
        // Ignore
      }
      setKeyStatus(v ? '키 입력됨 (실행 시 Gemini 호출)' : '미입력 (로컬 설계자)', v ? '#1d4ed8' : '');
    };
    keyEl.addEventListener('input', persistKey);
    keyEl.addEventListener('change', persistKey);
  }

  if (btnKeyTest && keyEl) {
    btnKeyTest.addEventListener('click', async () => {
      const apiKey = keyEl.value.trim();
      if (!apiKey) {
        setKeyStatus('API 키를 먼저 입력하세요', '#d97706');
        showToast('Gemini API 키를 입력한 뒤 테스트해 주세요');
        return;
      }
      playClick();
      btnKeyTest.disabled = true;
      setKeyStatus('Gemini 연결 확인 중...', '#2563eb');
      try {
        const res = await testGeminiApiKey(apiKey);
        setKeyStatus(`✓ 연결 성공 (${res.model})`, '#059669');
        playSuccess();
        showToast(`Gemini API 연결 성공 (${res.model})`);
      } catch (err) {
        setKeyStatus(`✕ 실패: ${err.message}`, '#dc2626');
        showToast(`Gemini API 연결 실패: ${err.message}`);
      } finally {
        btnKeyTest.disabled = false;
      }
    });
  }

  document.querySelectorAll('.ai-ex-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ex = COMPANY_BRIEF_EXAMPLES[btn.dataset.aiEx];
      if (ex && briefEl) {
        playClick();
        briefEl.value = ex.text;
        showToast(`예시 불러옴: ${ex.label}`);
      }
    });
  });

  if (btnAiRun && briefEl) {
    btnAiRun.addEventListener('click', async () => {
      if (isRunning) return;
      const briefText = briefEl.value.trim() || COMPANY_BRIEF_EXAMPLES.cosmetics_d2c.text;
      if (!briefEl.value.trim()) briefEl.value = briefText;
      playClick();
      isRunning = true;
      btnAiRun.disabled = true;
      btnRun.disabled = true;

      if (reportEl) {
        reportEl.classList.remove('hidden');
        reportEl.innerHTML = '<div class="hint-note">🤖 파산 설계자 &amp; 공급망 설계자가 맞춤 위기·방어안을 구성하고 있습니다...</div>';
      }

      const apiKey = keyEl ? keyEl.value.trim() : '';
      let design;
      let geminiFallbackMsg = '';
      try {
        if (apiKey) setKeyStatus('Gemini API 호출 중...', '#2563eb');
        design = await requestGeminiDesign(apiKey, briefText, simState.finConfig);
        if (apiKey && design.source.startsWith('gemini-')) {
          setKeyStatus(`✓ ${design.source} 호출 성공`, '#059669');
        }
      } catch (err) {
        geminiFallbackMsg = err.message;
        setKeyStatus(`✕ 오류(${err.message}) → 로컬 전환`, '#dc2626');
        design = parseCompanyBriefing(briefText, simState.finConfig);
        showToast(`Gemini 호출 실패(${err.message}) — 내장 로컬 설계자로 자동 전환`);
      }

      const horizonDays = selHorizon ? Number(selHorizon.value) : 90;
      const payload = {
        modelId: design.modelId,
        finConfig: design.finConfig,
        baseDemandOverride: design.baseDemand,
        customCrises: design.customCrises,
        customStrategies: design.customStrategies,
        horizonDays,
        baseSeed: simState.seed || 20261216
      };

      const finishAi = (result) => {
        isRunning = false;
        btnAiRun.disabled = false;
        btnRun.disabled = false;
        if (statusEl) {
          statusEl.textContent = `AI 검증 완료: ${result.meta.strategyCount}개 맞춤 방어 × ${result.meta.crisisCount}개 맞춤 위기 = ${result.meta.totalRuns}개 공급망 (${result.meta.horizonDays}일)`;
        }
        playSuccess();
        renderStressResult(result, applyWinningStrategy);

        const report = buildAiLoopReport(design, result);
        if (reportEl) {
          const badgeCls = report.verdict.level === 'ok'
            ? 'badge-ok'
            : (report.verdict.level === 'warn' ? 'badge-warn' : 'badge-danger');
          const bestHtml = report.bestDefense
            ? `<div class="ai-report-best">
                 <span><strong>추천 최강 방어안:</strong> ${report.bestDefense.label} (생존율 ${report.bestDefense.survivalPct}% · P50 이익 ${fmtUsd(report.bestDefense.profitP50)})</span>
                 <button id="btn-ai-apply-all" type="button" class="btn btn-sm btn-primary">재무 조건 + 최강 방어안 즉시 적용</button>
               </div>`
            : '';
          const aiCrisesBit = report.aiCrisesNames && report.aiCrisesNames.length
            ? `<div class="hint-note" style="margin-bottom:8px; color:#1d4ed8;"><strong>Gemini 생성 맞춤 위기:</strong> ${report.aiCrisesNames.join(' · ')}</div>`
            : '';
          const fallbackBit = geminiFallbackMsg
            ? `<div class="hint-note" style="margin-bottom:8px; color:#b91c1c;">⚠ Gemini 호출 실패(${geminiFallbackMsg})로 내장 로컬 설계자가 대신 실행했습니다.</div>`
            : '';
          reportEl.classList.remove('hidden');
          reportEl.innerHTML = `
            <div class="ai-report-head">
              <div>
                <span class="badge ${badgeCls}">${report.verdict.title}</span>
                <strong style="margin-left:6px; font-size:13px;">${report.sourceLabel}</strong>
              </div>
              <span class="hint-note tabular">업종: ${design.modelId} · 판매가 $${design.finConfig.unitPrice} · 원가 $${design.finConfig.rawUnitCost} · 고정비 $${design.finConfig.dailyFixedOpex}/일 · 초기현금 $${design.finConfig.initialCash.toLocaleString()}</span>
            </div>
            ${fallbackBit}
            ${aiCrisesBit}
            <p class="ai-report-desc">${report.architectNote} ${report.verdict.desc}</p>
            ${bestHtml}
          `;
          const applyAllBtn = getEl('btn-ai-apply-all');
          if (applyAllBtn && report.bestDefense) {
            applyAllBtn.addEventListener('click', () => {
              applySupplyChainModel(design.modelId);
              simState.baseDemand = design.baseDemand;
              updateFinanceConfig(design.finConfig);
              applyWinningStrategy(report.bestDefense.strategy);
            });
          }
        }
      };

      const runFallback = () => {
        try {
          finishAi(runStressTestMatrix(payload));
        } catch (err) {
          isRunning = false;
          btnAiRun.disabled = false;
          btnRun.disabled = false;
          if (reportEl) reportEl.innerHTML = `<div class="hint-note" style="color:#dc2626;">검증 오류: ${err.message}</div>`;
        }
      };

      if (typeof Worker !== 'undefined') {
        try {
          if (activeWorker) activeWorker.terminate();
          activeWorker = new Worker(new URL('../engine/stressWorker.js', import.meta.url), { type: 'module' });
          activeWorker.onmessage = (ev) => {
            const msg = ev.data || {};
            if (msg.type === 'progress' && statusEl) {
              statusEl.textContent = `AI 맞춤 시나리오 코드 검증 중... ${msg.done} / ${msg.total}`;
            } else if (msg.type === 'done') {
              finishAi(msg.result);
            } else if (msg.type === 'error') {
              runFallback();
            }
          };
          activeWorker.onerror = () => runFallback();
          activeWorker.postMessage(payload);
          return;
        } catch {
          // Fall through
        }
      }
      runFallback();
    });
  }
}
