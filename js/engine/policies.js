// 재고 정책. 현재는 전 단계가 같은 order-up-to (기준재고) 식입니다.
// 다른 발주 규칙을 시험할 때 이 파일을 바꿉니다. DOM과 Three.js는 쓰지 않습니다.

// 목표 재고위치 = 수요추정 × (계획 리드타임 + 추가 리드타임) + 안전재고 × 배수
// 발주량 = 목표 − (보유 + 운송중 − 미납). 0 미만은 0으로 두고, 배치 크기 배수로 올립니다.
// onHand·backlog를 넘기면 그 값으로 재고위치를 만듭니다. 생략하면 노드의 oh·미납입니다.
// POS 공유가 켜지면 수요추정은 관측 수요 대신 forecastDemand를 씁니다.
// PLAY 모드에서 선택한 단계의 수동 발주는 이 식을 한 턴만 대체하고 비웁니다.
export function computeOrderUpTo(node, observedDemand, {
  forecastDemand = null,
  extraLeadTime = 0,
  safetyMultiplier = 1.0,
  mode,
  selectedNodeId,
  onOrderQty,
  onHand = null,
  backlog = null
} = {}) {
  if (mode === 'PLAY' && selectedNodeId === node.id && node.manualOrder !== null) {
    const manual = Math.max(0, Math.round(node.manualOrder));
    node.manualOrder = null;
    return manual;
  }
  const demandEstimate = forecastDemand !== null ? forecastDemand : observedDemand;
  const effectiveSafety = Math.round(node.safetyStock * safetyMultiplier);
  const targetPosition = demandEstimate * (node.plannedLT + extraLeadTime) + effectiveSafety;
  const held = onHand == null ? node.oh : onHand;
  const owed = backlog == null ? node.backlog : backlog;
  const inventoryPosition = held + onOrderQty - owed;
  let raw = Math.max(0, Math.round(targetPosition - inventoryPosition));
  if (raw > 0 && node.batchSize > 1) {
    raw = Math.ceil(raw / node.batchSize) * node.batchSize;
  }
  return raw;
}

// 공장의 원자재 발주에 공급자 MOQ를 올립니다. 수량이 0이면 그대로 둡니다.
export function roundUpToMoq(qty, moq) {
  if (qty > 0 && moq > 0) {
    return Math.ceil(qty / moq) * moq;
  }
  return qty;
}

// 미충족 수요를 이탈(lost sales)과 이월(backorder)로 나눕니다.
export function splitRetailShortage(unmetQty, lostSalesRatePct) {
  const lost = Math.round(unmetQty * (lostSalesRatePct / 100));
  return { lost, backlog: unmetQty - lost };
}
