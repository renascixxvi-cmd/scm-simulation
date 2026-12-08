// 공정 진단 엔진 (순수 계산 모듈 — DOM/Three.js 비의존)
// 1) Takt Time vs 공정별 CT 및 라인 밸런싱 손실 (Balance Loss)
// 2) 설비능력 활용률(Utilization) vs 운영 효율률(Efficiency)
// 3) OEE 6대 로스 파레토 분해 (고장 · 셋업/SMED · 속도/미세정지 · 불량)
// 4) Kingman 식 대기시간 분석기 & u/(1-u) 비선형 폭증 곡선

import { OEE, normalizeShiftHours, getFactoryTurnMinutes } from '../config.js';
import { ensureProcessStages, stageCapacity } from './process.js';

export function computeTaktAndBalance(state) {
  const fm = state.facMetrics;
  ensureProcessStages(fm);
  const demand = Math.max(1, Number(state.lastDemand) || Number(state.baseDemand) || 40);
  const shiftHours = normalizeShiftHours(fm.shiftHours);
  const turnMin = getFactoryTurnMinutes(fm);
  const taktMin = +(turnMin / demand).toFixed(2);
  const otMult = fm.overtime ? OEE.overtimeCapaMultiplier : 1;

  const stages = fm.stages.map((st) => {
    const effWorkersSpeed = Math.max(0.05, (st.workers || 0) * (st.speed || 0) * otMult);
    const effCtMin = +(st.processTime / effWorkersSpeed).toFixed(2);
    const capa = stageCapacity(st, fm.overtime, shiftHours);
    return {
      id: st.id,
      name: st.name,
      effCtMin,
      capa,
      overTakt: effCtMin > taktMin,
      isDown: Boolean(st.downThisTurn || st.downRemaining > 0),
      isBottleneck: Boolean(fm.openBottleneckId === st.id)
    };
  });

  const maxCt = stages.length ? Math.max(...stages.map((s) => s.effCtMin)) : 0;
  const sumCt = stages.reduce((acc, s) => acc + s.effCtMin, 0);
  const balanceLossPct = maxCt > 0
    ? +Math.max(0, (1 - sumCt / (stages.length * maxCt)) * 100).toFixed(1)
    : 0;

  return {
    demand,
    shiftHours,
    turnMin,
    taktMin,
    maxCt,
    balanceLossPct,
    stages
  };
}

export function computeUtilAndEfficiency(state) {
  const fm = state.facMetrics;
  const actual = Math.max(0, Number(fm.lastProd) || 0);
  const shiftMult = normalizeShiftHours(fm.shiftHours) / 8;
  const designCap = Math.max(1, (Number(fm.designCapa) || 110) * shiftMult);
  const effCap = Math.max(1, Number(fm.effCapa) || 1);
  const utilizationPct = Math.min(100, +((actual / designCap) * 100).toFixed(1));
  const efficiencyPct = Math.min(120, +((actual / effCap) * 100).toFixed(1));
  return {
    actual,
    designCap,
    effCap,
    utilizationPct,
    efficiencyPct
  };
}

export function computeSixBigLosses(state) {
  const fm = state.facMetrics;
  const shiftHours = normalizeShiftHours(fm.shiftHours);
  const plannedMin = getFactoryTurnMinutes(fm);

  let breakdownPct = Math.max(0, 100 - (fm.baseA || 90));
  if (fm.processOpen && Array.isArray(fm.stages) && fm.stages.length) {
    const avgAvail = fm.stages.reduce((sum, st) => {
      const p = Math.max(0, Math.min(1, st.failureProb || 0));
      const mttr = Math.max(1, Math.round(st.repairTime || 1));
      const up = 1 - p;
      return sum + (p <= 0 ? 1 : up / (up + p * mttr));
    }, 0) / fm.stages.length;
    breakdownPct = Math.max(0, (1 - avgAvail) * 100);
  }

  const breakdownMin = +(plannedMin * (breakdownPct / 100)).toFixed(2);
  const setupMin = +(plannedMin * ((fm.setupLossPct || 0) / 100)).toFixed(2);
  const operatingMin = Math.max(0, plannedMin - breakdownMin - setupMin);

  const perfFrac = fm.processOpen
    ? Math.max(0, Math.min(1, (fm.openPerformance || 100) / 100))
    : Math.max(0, Math.min(1, (fm.baseP || 90) / 100));
  const speedLossMin = +(operatingMin * (1 - perfFrac)).toFixed(2);
  const netOpMin = Math.max(0, operatingMin - speedLossMin);

  const qualFrac = fm.processOpen
    ? Math.max(0, Math.min(1, (fm.openQuality || 95) / 100))
    : Math.max(0, Math.min(1, (fm.baseQ || 95) / 100));
  const defectLossMin = +(netOpMin * (1 - qualFrac)).toFixed(2);
  const productiveMin = +Math.max(0, netOpMin - defectLossMin).toFixed(2);
  const totalLossMin = +Math.max(0, plannedMin - productiveMin).toFixed(2);

  const items = [
    { key: 'breakdown', label: '고장 정지 (A)', category: 'A', minutes: breakdownMin, color: '#ef4444' },
    { key: 'setup', label: fm.smedEnabled ? '셋업·교체 (SMED)' : '셋업·교체 (A)', category: 'A', minutes: setupMin, color: '#f97316' },
    { key: 'speed', label: '속도·미세정지 (P)', category: 'P', minutes: speedLossMin, color: '#f59e0b' },
    { key: 'defect', label: '불량·폐기 (Q)', category: 'Q', minutes: defectLossMin, color: '#8b5cf6' }
  ]
    .map((it) => ({
      ...it,
      pct: totalLossMin > 0 ? +((it.minutes / totalLossMin) * 100).toFixed(1) : 0
    }))
    .sort((a, b) => b.minutes - a.minutes);

  return {
    shiftHours,
    plannedMin,
    productiveMin,
    totalLossMin,
    topLoss: items[0] || null,
    items
  };
}

export function computeKingmanAnalysis({
  ca = 0.6,
  ce = 0.5,
  u = 0.85,
  te = 1.0,
  mtbfMin = 0,
  mttrMin = 0
} = {}) {
  const safeCa = Math.max(0, Number(ca) || 0);
  const safeCe = Math.max(0, Number(ce) || 0);
  const safeTe = Math.max(0.05, Number(te) || 1);
  const safeU = Math.max(0.05, Math.min(0.98, Number(u) || 0.5));

  let avail = 1;
  let effTe = safeTe;
  let ceSq = safeCe * safeCe;
  if (mtbfMin > 0 && mttrMin > 0) {
    avail = mtbfMin / (mtbfMin + mttrMin);
    effTe = safeTe / avail;
    ceSq = safeCe * safeCe + 2 * avail * (1 - avail) * (mttrMin / Math.max(0.05, effTe));
  }

  const vTerm = (safeCa * safeCa + ceSq) / 2;
  const uTerm = safeU / (1 - safeU);
  const wqMin = +(vTerm * uTerm * effTe).toFixed(1);

  const curveUs = [0.5, 0.6, 0.7, 0.8, 0.85, 0.9, 0.92, 0.95, 0.97];
  const curve = curveUs.map((cu) => ({
    u: cu,
    uPct: Math.round(cu * 100),
    wq: +(vTerm * (cu / (1 - cu)) * effTe).toFixed(1)
  }));

  return {
    ca: +safeCa.toFixed(2),
    ceEff: +Math.sqrt(ceSq).toFixed(2),
    u: +safeU.toFixed(3),
    uPct: +(safeU * 100).toFixed(1),
    te: +effTe.toFixed(2),
    vTerm: +vTerm.toFixed(2),
    uTerm: +uTerm.toFixed(2),
    wqMin,
    curve
  };
}

export function deriveFactoryKingman(state) {
  const fm = state.facMetrics;
  ensureProcessStages(fm);
  const taktInfo = computeTaktAndBalance(state);
  const bottleneck = fm.stages.find((s) => s.id === fm.openBottleneckId) || fm.stages[1] || fm.stages[0];

  const ca = Math.max(0.25, Number(state.demandCV) > 0 ? Number(state.demandCV) : 0.5);
  const ce = 0.5;
  const baseTe = bottleneck ? Math.max(0.2, bottleneck.processTime / Math.max(0.5, bottleneck.workers * bottleneck.speed)) : 0.8;

  const turnMin = getFactoryTurnMinutes(fm);
  const pFail = bottleneck ? Math.max(0.005, bottleneck.failureProb || 0.02) : 0.02;
  const mttrTurns = bottleneck ? Math.max(1, bottleneck.repairTime || 2) : 2;
  const mtbfMin = Math.round(((1 - pFail) / pFail) * turnMin);
  const mttrMin = mttrTurns * turnMin;

  const effCap = Math.max(1, fm.effCapa || 70);
  const demand = Math.max(1, state.lastDemand || state.baseDemand || 40);
  const rawU = fm.processOpen && bottleneck && bottleneck.lastUtil > 0
    ? bottleneck.lastUtil
    : (demand / effCap);
  const u = Math.max(0.35, Math.min(0.96, rawU));

  const current = computeKingmanAnalysis({ ca, ce, u, te: baseTe, mtbfMin, mttrMin });
  const rxMttr = computeKingmanAnalysis({ ca, ce, u: Math.max(0.3, u * 0.95), te: baseTe, mtbfMin, mttrMin: mttrMin * 0.5 });
  const rxLevel = computeKingmanAnalysis({ ca: ca * 0.7, ce, u, te: baseTe, mtbfMin, mttrMin });
  const rxMoreOrders = computeKingmanAnalysis({ ca, ce, u: Math.min(0.97, u + 0.06), te: baseTe, mtbfMin, mttrMin });

  return {
    current,
    prescriptions: {
      mttrHalf: rxMttr,
      leveled: rxLevel,
      moreOrders: rxMoreOrders
    },
    bottleneckName: bottleneck ? bottleneck.name : '공장',
    taktMin: taktInfo.taktMin
  };
}
