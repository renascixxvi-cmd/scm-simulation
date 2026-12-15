// ‘만 개의 공급망’ 공격(파산 설계자) × 방어(공급망 설계자) 대량 배치 검증 엔진
// 순수 JavaScript 계산 모듈 (DOM/Three.js 비의존) — Web Worker와 Node 테스트 모두에서 실행됩니다.

import { NODE_IDS, DC_CENTER_TYPES } from '../config.js';
import {
  simState,
  initSim,
  advanceTurn,
  applySupplyChainModel,
  applyDcCenterType,
  setWholesalerBypass,
  updateFinanceConfig,
  syncFactoryDerived
} from './simulation.js';
import { computeBepDailyUnits } from './finance.js';

export const CRISIS_SCENARIOS = [
  { id: 'base',        name: '기준 정상',          scenario: 'stable',   cv: 0.10, rawMult: 1.00, transMult: 1.0, tariffAdd: 0,  arAdd: 0, disrupt: false, ltAdd: 0, demandMult: 1.00 },
  { id: 'step',        name: '수요 계단 급증',      scenario: 'step',     cv: 0.15, rawMult: 1.00, transMult: 1.0, tariffAdd: 0,  arAdd: 0, disrupt: false, ltAdd: 0, demandMult: 1.00 },
  { id: 'seasonal',    name: '계절 파동 (CV 0.2)',  scenario: 'seasonal', cv: 0.20, rawMult: 1.00, transMult: 1.0, tariffAdd: 0,  arAdd: 0, disrupt: false, ltAdd: 0, demandMult: 1.00 },
  { id: 'spike',       name: '돌발 피크 (CV 0.25)', scenario: 'spike',    cv: 0.25, rawMult: 1.00, transMult: 1.0, tariffAdd: 0,  arAdd: 0, disrupt: false, ltAdd: 0, demandMult: 1.00 },
  { id: 'raw25',       name: '원자재 단가 +25%',    scenario: 'stable',   cv: 0.15, rawMult: 1.25, transMult: 1.0, tariffAdd: 0,  arAdd: 0, disrupt: false, ltAdd: 0, demandMult: 1.00 },
  { id: 'raw40_seas',  name: '원자재 +40%·계절',    scenario: 'seasonal', cv: 0.22, rawMult: 1.40, transMult: 1.0, tariffAdd: 0,  arAdd: 0, disrupt: false, ltAdd: 0, demandMult: 1.00 },
  { id: 'disrupt',     name: '원자재 공급 교란',    scenario: 'stable',   cv: 0.15, rawMult: 1.05, transMult: 1.0, tariffAdd: 0,  arAdd: 0, disrupt: true,  ltAdd: 0, demandMult: 1.00 },
  { id: 'lt_delay',    name: '리드타임 지연 (+2일)', scenario: 'step',     cv: 0.15, rawMult: 1.00, transMult: 1.1, tariffAdd: 0,  arAdd: 0, disrupt: false, ltAdd: 2, demandMult: 1.00 },
  { id: 'dso_shock',   name: '채권 회수 지연(+6일)', scenario: 'step',     cv: 0.15, rawMult: 1.00, transMult: 1.0, tariffAdd: 0,  arAdd: 6, disrupt: false, ltAdd: 0, demandMult: 1.00 },
  { id: 'tariff_fuel', name: '관세+15%·운임+30%',   scenario: 'seasonal', cv: 0.18, rawMult: 1.00, transMult: 1.3, tariffAdd: 15, arAdd: 0, disrupt: false, ltAdd: 1, demandMult: 1.00 },
  { id: 'recession',   name: '수요 위축 (-25%)',    scenario: 'stable',   cv: 0.20, rawMult: 1.00, transMult: 1.0, tariffAdd: 0,  arAdd: 2, disrupt: false, ltAdd: 0, demandMult: 0.75 },
  { id: 'storm',       name: '복합 퍼펙트 스톰',    scenario: 'spike',    cv: 0.30, rawMult: 1.30, transMult: 1.25, tariffAdd: 10, arAdd: 4, disrupt: true,  ltAdd: 1, demandMult: 0.90 }
];

export function buildDefenseStrategies(scale = 'standard') {
  const strategies = [];
  const centerTypes = scale === 'fast'
    ? ['STORAGE_HUB', 'DISTRIBUTION_DC', 'INTEGRATED_FC']
    : ['STORAGE_HUB', 'DISTRIBUTION_DC', 'DELIVERY_CAMP', 'INTEGRATED_FC'];
  const ssMults = scale === 'fast'
    ? [0.8, 1.2]
    : scale === 'large'
      ? [0.65, 0.9, 1.15, 1.45]
      : [0.75, 1.0, 1.35];
  const smedOpts = scale === 'large' ? [false, true] : [false, true];
  const posOpts = [false, true];
  const bypassOpts = scale === 'fast' ? [false] : [false, true];

  let idx = 0;
  for (const posSharing of posOpts) {
    for (const bypassWh of bypassOpts) {
      for (const centerType of centerTypes) {
        for (const ssMult of ssMults) {
          for (const smedEnabled of smedOpts) {
            if (scale === 'fast' && smedEnabled && !posSharing) continue;
            idx += 1;
            const cShort = (DC_CENTER_TYPES[centerType] && DC_CENTER_TYPES[centerType].short) || centerType;
            const ssLbl = ssMult < 0.9 ? '슬림SS' : (ssMult > 1.15 ? '보수SS' : '표준SS');
            strategies.push({
              id: `D${idx}`,
              label: `${posSharing ? 'POS' : '독립'} · ${bypassWh ? '직배송' : '5단계'} · ${cShort} · ${ssLbl}${smedEnabled ? ' · SMED' : ''}`,
              posSharing,
              bypassWh,
              centerType,
              ssMult,
              smedEnabled
            });
          }
        }
      }
    }
  }
  return strategies;
}

function percentile(sortedArr, p) {
  if (!sortedArr.length) return 0;
  const idx = Math.min(sortedArr.length - 1, Math.max(0, Math.floor((sortedArr.length - 1) * p)));
  return sortedArr[idx];
}

function buildHistogram(values, binCount = 10) {
  if (!values.length) return [];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(100, max - min);
  const step = span / binCount;
  const bins = Array.from({ length: binCount }, (_, i) => ({
    from: Math.round(min + i * step),
    to: Math.round(min + (i + 1) * step),
    mid: Math.round(min + (i + 0.5) * step),
    count: 0
  }));
  for (let i = 0; i < values.length; i += 1) {
    const bIdx = Math.min(binCount - 1, Math.max(0, Math.floor((values[i] - min) / step)));
    bins[bIdx].count += 1;
  }
  return bins;
}

function captureMutableSnapshot() {
  return JSON.parse(JSON.stringify({
    modelId: simState.modelId,
    scenario: simState.scenario,
    seed: simState.seed,
    demandCV: simState.demandCV,
    demandDist: simState.demandDist,
    baseDemand: simState.baseDemand,
    posSharing: simState.posSharing,
    disruption: simState.disruption,
    bypassNodes: simState.bypassNodes,
    nodes: simState.nodes,
    pipelines: simState.pipelines,
    rawMetrics: simState.rawMetrics,
    supMetrics: simState.supMetrics,
    facMetrics: simState.facMetrics,
    dcMetrics: simState.dcMetrics,
    whMetrics: simState.whMetrics,
    retMetrics: simState.retMetrics,
    finConfig: simState.finConfig,
    finance: simState.finance,
    history: simState.history,
    demandStats: simState.demandStats,
    turn: simState.turn,
    totalCost: simState.totalCost,
    lastDemand: simState.lastDemand
  }));
}

function restoreMutableSnapshot(snap) {
  Object.assign(simState, {
    modelId: snap.modelId,
    scenario: snap.scenario,
    seed: snap.seed,
    demandCV: snap.demandCV,
    demandDist: snap.demandDist,
    baseDemand: snap.baseDemand,
    posSharing: snap.posSharing,
    disruption: snap.disruption,
    bypassNodes: snap.bypassNodes,
    nodes: snap.nodes,
    pipelines: snap.pipelines,
    rawMetrics: snap.rawMetrics,
    supMetrics: snap.supMetrics,
    facMetrics: snap.facMetrics,
    dcMetrics: snap.dcMetrics,
    whMetrics: snap.whMetrics,
    retMetrics: snap.retMetrics,
    finConfig: snap.finConfig,
    finance: snap.finance,
    history: snap.history,
    demandStats: snap.demandStats,
    turn: snap.turn,
    totalCost: snap.totalCost,
    lastDemand: snap.lastDemand
  });
}

export function runStressTestMatrix({
  modelId = simState.modelId || 'traditional',
  finConfig = null,
  scale = 'fast',
  horizonDays = 90,
  baseSeed = 20261216,
  baseDemandOverride = null,
  customCrises = null,
  customStrategies = null,
  onProgress = null
} = {}) {
  const saved = captureMutableSnapshot();
  const safeHorizon = Math.max(15, Math.min(365, Math.round(Number(horizonDays) || 90)));
  const baseFin = { ...(finConfig || simState.finConfig) };
  const baseDemandOrig = Math.max(10, Number(baseDemandOverride) || Number(saved.baseDemand) || 40);

  const strategies = Array.isArray(customStrategies) && customStrategies.length
    ? customStrategies
    : buildDefenseStrategies(scale);
  const crises = Array.isArray(customCrises) && customCrises.length
    ? customCrises
    : CRISIS_SCENARIOS;
  const totalRuns = strategies.length * crises.length;

  const allProfits = [];
  const allMinCash = [];
  let survivedCount = 0;
  let cashOutFails = 0;
  let opLossFails = 0;
  let fillRateFails = 0;

  const crisisStats = crises.map((c) => ({
    id: c.id,
    name: c.name,
    runs: 0,
    survived: 0,
    profitSum: 0,
    minCashSum: 0
  }));
  const strategyStats = [];

  let completed = 0;
  try {
    for (let sIdx = 0; sIdx < strategies.length; sIdx += 1) {
      const strat = strategies[sIdx];
      const sProfits = [];
      const sMinCashes = [];
      let sSurvived = 0;
      let sFillSum = 0;

      for (let cIdx = 0; cIdx < crises.length; cIdx += 1) {
        const crisis = crises[cIdx];
        applySupplyChainModel(modelId);
        simState.seed = (baseSeed + sIdx * 97 + cIdx * 13) >>> 0;
        simState.scenario = crisis.scenario;
        simState.demandDist = 'normal';
        simState.demandCV = crisis.cv;
        simState.baseDemand = Math.max(10, Math.round(baseDemandOrig * crisis.demandMult));
        simState.posSharing = strat.posSharing;
        simState.disruption = crisis.disrupt;
        simState.facMetrics.smedEnabled = strat.smedEnabled;

        setWholesalerBypass(strat.bypassWh);
        applyDcCenterType(strat.centerType);

        NODE_IDS.forEach((nid) => {
          const node = simState.nodes[nid];
          if (!node) return;
          node.safetyStock = Math.max(0, Math.round(node.safetyStock * strat.ssMult));
          if (crisis.ltAdd > 0 && nid === 'SUPPLIER') {
            node.plannedLT = Math.min(6, node.plannedLT + crisis.ltAdd);
          }
        });
        if (crisis.ltAdd > 0) {
          simState.rawMetrics.customsLT = Math.min(4, simState.rawMetrics.customsLT + Math.floor(crisis.ltAdd / 2));
        }

        updateFinanceConfig({
          ...baseFin,
          rawUnitCost: +(baseFin.rawUnitCost * crisis.rawMult).toFixed(2),
          transportUnitCost: +(baseFin.transportUnitCost * crisis.transMult).toFixed(2),
          tariffRate: Math.min(80, (baseFin.tariffRate || 0) + crisis.tariffAdd),
          arDays: Math.min(45, (baseFin.arDays || 0) + crisis.arAdd)
        });
        syncFactoryDerived();
        initSim(true);

        for (let day = 0; day < safeHorizon; day += 1) {
          advanceTurn();
        }

        const fin = simState.finance;
        const ret = simState.nodes.RETAILER;
        const fillPct = ret.demandAcc > 0 ? (ret.fulfilledAcc / ret.demandAcc) * 100 : 100;
        const survived = fin.cashOutTurn === null && fin.cashBalance >= 0;

        if (survived) {
          survivedCount += 1;
          sSurvived += 1;
          crisisStats[cIdx].survived += 1;
        } else {
          cashOutFails += 1;
        }
        if (fin.operatingProfitAcc < 0) opLossFails += 1;
        if (fillPct < 80) fillRateFails += 1;

        allProfits.push(fin.operatingProfitAcc);
        allMinCash.push(fin.minCashBalance);
        sProfits.push(fin.operatingProfitAcc);
        sMinCashes.push(fin.minCashBalance);
        sFillSum += fillPct;

        crisisStats[cIdx].runs += 1;
        crisisStats[cIdx].profitSum += fin.operatingProfitAcc;
        crisisStats[cIdx].minCashSum += fin.minCashBalance;

        completed += 1;
      }

      sProfits.sort((a, b) => a - b);
      sMinCashes.sort((a, b) => a - b);
      strategyStats.push({
        strategy: strat,
        survivalPct: +((sSurvived / crises.length) * 100).toFixed(1),
        profitP10: Math.round(percentile(sProfits, 0.1)),
        profitP50: Math.round(percentile(sProfits, 0.5)),
        minCashP10: Math.round(percentile(sMinCashes, 0.1)),
        avgFillPct: +(sFillSum / crises.length).toFixed(1)
      });

      if (typeof onProgress === 'function') {
        onProgress(completed, totalRuns);
      }
    }
  } finally {
    restoreMutableSnapshot(saved);
  }

  allProfits.sort((a, b) => a - b);
  allMinCash.sort((a, b) => a - b);

  strategyStats.sort((a, b) => (b.survivalPct - a.survivalPct) || (b.profitP10 - a.profitP10) || (b.profitP50 - a.profitP50));
  const topDefenses = strategyStats.slice(0, 5);

  const crisisSummary = crisisStats
    .map((cs) => ({
      id: cs.id,
      name: cs.name,
      survivalPct: cs.runs > 0 ? +((cs.survived / cs.runs) * 100).toFixed(1) : 0,
      avgProfit: cs.runs > 0 ? Math.round(cs.profitSum / cs.runs) : 0,
      avgMinCash: cs.runs > 0 ? Math.round(cs.minCashSum / cs.runs) : 0
    }))
    .sort((a, b) => a.survivalPct - b.survivalPct);

  const p10MinCash = percentile(allMinCash, 0.1);
  const cashShortfallP90 = Math.max(0, Math.round(baseFin.initialCash - p10MinCash));
  const recommendedMinCash = Math.ceil((cashShortfallP90 * 1.15) / 1000) * 1000;
  const bepDailyUnits = computeBepDailyUnits(baseFin);
  const worstCrisis = crisisSummary[0] || { name: '-', survivalPct: 100 };
  const bestStrat = topDefenses[0] || null;

  return {
    meta: {
      modelId,
      scale,
      horizonDays: safeHorizon,
      strategyCount: strategies.length,
      crisisCount: crises.length,
      totalRuns
    },
    summary: {
      survivalRatePct: totalRuns > 0 ? +((survivedCount / totalRuns) * 100).toFixed(1) : 0,
      survivedCount,
      failedCount: totalRuns - survivedCount,
      profitP10: Math.round(percentile(allProfits, 0.1)),
      profitP50: Math.round(percentile(allProfits, 0.5)),
      profitP90: Math.round(percentile(allProfits, 0.9)),
      minCashP10: Math.round(p10MinCash),
      minCashP50: Math.round(percentile(allMinCash, 0.5))
    },
    failureCauses: [
      { key: 'cashout', label: '현금 고갈 (유동성 파산)', count: cashOutFails, pct: +((cashOutFails / Math.max(1, totalRuns)) * 100).toFixed(1) },
      { key: 'oploss', label: '누적 영업 적자', count: opLossFails, pct: +((opLossFails / Math.max(1, totalRuns)) * 100).toFixed(1) },
      { key: 'fillrate', label: '충족률 80% 미만 붕괴', count: fillRateFails, pct: +((fillRateFails / Math.max(1, totalRuns)) * 100).toFixed(1) }
    ],
    histogram: buildHistogram(allProfits, 10),
    crisisSummary,
    topDefenses,
    decisionThresholds: {
      bepDailyUnits,
      recommendedMinCash,
      worstCrisisName: worstCrisis.name,
      worstCrisisSurvivalPct: worstCrisis.survivalPct,
      bestStrategyLabel: bestStrat ? bestStrat.strategy.label : '-',
      bestStrategySurvivalPct: bestStrat ? bestStrat.survivalPct : 0,
      checklist: [
        `손익분기 임계점: 일 최소 ${bepDailyUnits} EA 이상 판매가 유지되어야 고정비($${baseFin.dailyFixedOpex}/일)를 버팁니다.`,
        `운전자본 임계점: 상위 90% 위기를 현금 고갈 없이 버티려면 최소 $${recommendedMinCash.toLocaleString()}의 초기 현금 여력이 필요합니다.`,
        `최대 취약점(${worstCrisis.name}, 생존율 ${worstCrisis.survivalPct}%): 계약 전 실제 1차 공급자 납기 편차와 매출채권 회수일(DSO ${baseFin.arDays}일)을 현장에서 검증하세요.`
      ]
    }
  };
}
