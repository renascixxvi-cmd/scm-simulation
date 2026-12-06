// 비용, 충족률, 채찍효과(BWE), 공장 OEE.
// 턴 루프가 재고와 누적 수량을 갱신한 뒤 이 함수들로 지표를 만듭니다.

import {
  NODE_IDS,
  OEE,
  LOST_SALES_UNIT_COST,
  BULLWHIP
} from '../config.js';

// 로트가 작을수록 스테이션 B 셋업이 잦아지고 가용률(A)이 깎입니다.
// fm 객체를 직접 고칩니다 (setupLossPct, effA, oee, effCapa).
export function updateFactoryOee(fm) {
  const setupLoss = Math.max(0, Math.round((OEE.lotSizeRef - fm.lotSize) * OEE.setupLossFactor));
  fm.setupLossPct = setupLoss;
  fm.effA = Math.max(OEE.minAvailability, fm.baseA - setupLoss);
  const oeeFrac = (fm.effA / 100) * (fm.baseP / 100) * (fm.baseQ / 100);
  fm.oee = +(oeeFrac * 100).toFixed(1);
  const overtimeMultiplier = fm.overtime ? OEE.overtimeCapaMultiplier : 1.0;
  fm.effCapa = Math.max(OEE.minEffectiveCapa, Math.round(fm.designCapa * oeeFrac * overtimeMultiplier));
}

export function lostSalesCost(lostQty) {
  return lostQty * LOST_SALES_UNIT_COST;
}

// 보유 비용 + 미납 비용을 각 단계 costAcc에 더하고, 총비용에 특송비까지 포함합니다.
export function addInventoryCosts(state) {
  NODE_IDS.forEach((id) => {
    const node = state.nodes[id];
    const cost = node.oh * node.holdCost + node.backlog * node.boCost;
    node.costAcc += cost;
  });
  state.totalCost = NODE_IDS.reduce((acc, id) => acc + state.nodes[id].costAcc, 0)
    + state.rawMetrics.expediteCostAcc;
}

// 수요가 아직 없으면 100.0 문자열. 대시보드가 이 문자열을 그대로 표시합니다.
export function formatFillRate(retailer) {
  return retailer.demandAcc > 0
    ? ((retailer.fulfilledAcc / retailer.demandAcc) * 100).toFixed(1)
    : '100.0';
}

export function formatSupplierOtif(supMetrics) {
  return supMetrics.totalOrders > 0
    ? ((supMetrics.onTimeOrders / supMetrics.totalOrders) * 100).toFixed(1)
    : '100.0';
}

// capacityMax는 점유율 분모로만 쓰입니다.
export function formatDcOccupancy(onHand, capacityMax) {
  return `${Math.min(100, Math.round((onHand / capacityMax) * 100))}%`;
}

export function calcVariance(values) {
  if (values.length < BULLWHIP.minSamples) return 0;
  const slice = values.slice(-BULLWHIP.window);
  const mean = slice.reduce((sum, value) => sum + value, 0) / slice.length;
  return slice.reduce((sum, value) => sum + (value - mean) ** 2, 0) / slice.length;
}

// 발주 분산 / 소비자 수요 분산. 수요 분산이 아주 작으면 1.0.
export function getNodeBullwhip(history, nodeId) {
  const demandVariance = calcVariance(history.demand);
  const orderVariance = calcVariance(history.orders[nodeId]);
  if (demandVariance < BULLWHIP.minDemandVariance) return BULLWHIP.neutral;
  const ratio = +(orderVariance / demandVariance).toFixed(BULLWHIP.decimals);
  return Math.min(BULLWHIP.max, Math.max(BULLWHIP.min, ratio));
}
