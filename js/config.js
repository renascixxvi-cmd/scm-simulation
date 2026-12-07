// 기본값과 상수. 숫자를 바꿀 때는 이 파일을 먼저 봅니다.
// 여기 값은 분리 전과 같습니다. 계산식은 js/engine, 화면은 js/ui, 건물은 js/scene3d.

export const NODE_IDS = ['SUPPLIER', 'FACTORY', 'DISTRIBUTOR', 'WHOLESALER', 'RETAILER'];

export const NODE_META = {
  SUPPLIER:    { idx: 0, code: '01', name: '01. 1차 공급자 (원자재)', short: '1차 공급자', color: '#475569', pos: { x: -24, z: -12 } },
  FACTORY:     { idx: 1, code: '02', name: '02. 공장 (제조 & 조립)',   short: '공장',       color: '#2563eb', pos: { x:   0, z: -12 } },
  DISTRIBUTOR: { idx: 2, code: '03', name: '03. 물류센터 DC (보관·분류)', short: '물류센터 DC', color: '#0ea5e9', pos: { x:  24, z: -12 } },
  WHOLESALER:  { idx: 3, code: '04', name: '04. 도매상 (소분·배송)',   short: '도매상',     color: '#f59e0b', pos: { x:  -8, z:  10 } },
  RETAILER:    { idx: 4, code: '05', name: '05. 소매상 (진열·POS)',   short: '소매상',     color: '#10b981', pos: { x:  22, z:  10 } }
};

// 각 단계로 들어오는 파이프라인. 공급자의 입고는 외부 원자재(RAW_IN)입니다.
export const INBOUND_PIPE = {
  SUPPLIER: 'RAW_IN',
  FACTORY: 'SUP_TO_FAC',
  DISTRIBUTOR: 'FAC_TO_DC',
  WHOLESALER: 'DC_TO_WH',
  RETAILER: 'WH_TO_RET'
};

export const PIPE_KEYS = ['RAW_IN', 'SUP_TO_FAC', 'FAC_TO_DC', 'DC_TO_WH', 'WH_TO_RET'];

// 수요 난수 기본값. initSim은 seed·demandCV·demandDist를 되돌리지 않습니다.
// demandCV 0 + 정규이면 기존 결정론 수요와 같습니다.
export const DEMAND_RANDOM = {
  seed: 20261206,
  cv: 0,
  dist: 'normal',
  cvMax: 0.5,
  cvStep: 0.05
};

export const DEFAULT_RUN = {
  turn: 0,
  running: false,
  speed: 1,
  mode: 'OBSERVE',
  scenario: 'stable',
  seed: DEMAND_RANDOM.seed,
  demandCV: DEMAND_RANDOM.cv,
  demandDist: DEMAND_RANDOM.dist,
  posSharing: false,
  disruption: false,
  nightMode: false,
  mainTab: '3D',
  ctSubTab: 'OVERVIEW',
  selectedNodeId: 'SUPPLIER',
  focusedInteriorId: null,
  baseDemand: 40,
  lastDemand: 40,
  totalCost: 0
};

export const DEFAULT_NODE_CONFIG = {
  SUPPLIER:    { plannedLT: 2, safetyStock: 60, batchSize: 40, trackOO: true, initOH: 140, holdCost: 0.4, boCost: 2.0 },
  FACTORY:     { plannedLT: 2, safetyStock: 60, batchSize: 40, trackOO: true, initOH: 110, holdCost: 0.6, boCost: 2.5 },
  DISTRIBUTOR: { plannedLT: 2, safetyStock: 50, batchSize: 20, trackOO: true, initOH: 100, holdCost: 0.5, boCost: 2.2 },
  WHOLESALER:  { plannedLT: 2, safetyStock: 40, batchSize: 20, trackOO: true, initOH:  90, holdCost: 0.5, boCost: 2.5 },
  RETAILER:    { plannedLT: 2, safetyStock: 40, batchSize: 10, trackOO: true, initOH:  80, holdCost: 0.7, boCost: 3.0 }
};

// 시작 직전 파이프에 넣어 두는 흐름. 첫 턴부터 입고가 있게 합니다.
export const WARMUP_FLOW_QTY = 40;
export const WARMUP_PACKETS = [
  { sentTurn: -1, arrivalTurn: 1 },
  { sentTurn: 0, arrivalTurn: 2 }
];

export const INITIAL_RAW_METRICS = {
  customsLT: 0,
  dailyCapa: 120,
  expedite: false,
  pendingQueue: 0,
  lastRequested: 40,
  lastDispatched: 40,
  expediteCostAcc: 0,
  utilPct: 33
};

export const INITIAL_SUP_METRICS = {
  moq: 20,
  qtyDiscountThreshold: 120,
  discountSavedAcc: 0,
  onTimeOrders: 0,
  totalOrders: 0,
  lastBatchSurge: 0
};

// rmStock·wip의 시작값은 이 객체뿐입니다. initSim 리셋도 이 값을 다시 넣습니다.
// OEE와 유효 능력은 여기서 고르지 않고, 로트 크기로 다시 계산합니다.
// 아래 oee 76.95는 셋업 손실을 빼기 전의 참고값입니다.
export const INITIAL_FAC_METRICS = {
  designCapa: 110,
  baseA: 90,
  baseP: 90,
  baseQ: 95,
  effA: 90,
  oee: 76.95,
  effCapa: 85,
  lotSize: 30,
  overtime: false,
  overtimeCostAcc: 0,
  rmStock: 90,
  wip: 24,
  lastProd: 40,
  starvationLast: 0,
  starvationAcc: 0,
  setupLossPct: 6
};

export const INITIAL_DC_METRICS = {
  crossDockRate: 20,
  lastCrossDocked: 0,
  effectiveBuffer: 40,
  // 점유율(%) 표시의 분모입니다. 보관 수량 상한으로는 쓰이지 않습니다.
  capacityMax: 320
};

export const INITIAL_WH_METRICS = {
  reviewPeriod: 1,
  accumDemand: 0,
  lastOrderBatch: 0,
  lastArrivalQty: 40,
  // 화면과 지게차 애니메이션에만 반영됩니다. 발주량 계산에는 들어가지 않습니다.
  activityMult: 1.0
};

export const INITIAL_RET_METRICS = {
  lostSalesRate: 30,
  // 문구와 3D 온라인 허브 표시에만 쓰입니다. 수요를 온라인/매장으로 나누지 않습니다.
  onlineShare: 30,
  lastLostSales: 0,
  lostSalesAcc: 0,
  lostSalesCostAcc: 0
};

// initSim()이 누적값을 되돌릴 때 쓰는 숫자. 사용자가 건드린 레버(MOQ, LT 등)는 유지합니다.
export const RESET = {
  flowQty: 40,
  factoryLastProd: 40,
  dcLastCrossDocked: 8,
  wholesalerActivity: 1.0
};

export const DEMAND = {
  noiseAmp: 3,
  noiseFreq: 1.7,
  stepStartTurn: 6,
  stepJump: 35,
  seasonalAmp: 26,
  seasonalFreq: 0.55,
  seasonalFloor: 15,
  spikeJump: 65,
  spikePeriod: 10,
  spikePeakModA: 5,
  spikePeakModB: 6,
  stableFloor: 20
};

export const POS_FORECAST = {
  demandWeight: 0.7,
  baseWeight: 0.3
};

export const LOST_SALES_UNIT_COST = 4.5;

export const OEE = {
  lotSizeRef: 80,
  setupLossFactor: 0.28,
  minAvailability: 40,
  overtimeCapaMultiplier: 1.2,
  minEffectiveCapa: 10
};

export const FACTORY = {
  // lotSize가 이 값보다 클 때만 생산량을 로트 배수로 올립니다.
  lotRoundAbove: 10,
  wipDrainOvertime: 0.65,
  wipDrainNormal: 0.45,
  minWip: 4,
  wipFromProd: 0.42,
  wipFromSetup: 1.1,
  overtimeFixedCost: 140,
  overtimeUnitCost: 1.2
};

// 공정 오픈 모드가 꺼져 있으면 아래 값은 생산과 비용에 들어가지 않습니다.
// 한 턴의 작업시간은 60분입니다.
// 공정 능력(EA/턴) = floor(작업자 × 속도배율 × 60 / 단위가공시간(분)).
// 특근이면 그 능력에 OEE.overtimeCapaMultiplier(1.2)를 곱합니다.
// 인건비는 모드가 켜진 턴에만, 그 턴의 작업자 수 × workerCostPerTurn.
// 수리비는 그 턴에 고장 중인 공정 하나당 repairCostPerTurn.
// 고장·불량 난수는 수요 시드와 다른 스트림입니다.
export const PROCESS_OPEN = {
  turnMinutes: 60,
  workerCostPerTurn: 4,
  repairCostPerTurn: 25,
  limits: {
    processTime: { min: 1, max: 20 },
    speed: { min: 0.5, max: 2 },
    workers: { min: 0, max: 12 },
    failureProb: { min: 0, max: 0.3 },
    repairTime: { min: 1, max: 8 },
    defectRate: { min: 0, max: 0.3 }
  },
  stages: [
    { id: 'INPUT', name: '투입', processTime: 4, speed: 1, workers: 5, failureProb: 0.02, repairTime: 2 },
    { id: 'MACHINE', name: '가공', processTime: 4, speed: 1, workers: 5, failureProb: 0.02, repairTime: 2 },
    { id: 'ASSEMBLY', name: '조립', processTime: 4, speed: 1, workers: 5, failureProb: 0.02, repairTime: 2 },
    { id: 'INSPECT', name: '검사', processTime: 4, speed: 1, workers: 5, failureProb: 0.02, repairTime: 2, hasDefect: true, defectRate: 0.05 },
    { id: 'PACK', name: '포장', processTime: 4, speed: 1, workers: 5, failureProb: 0.02, repairTime: 2 }
  ]
};

export const DC = {
  bufferFloor: 0.25,
  bufferCrossDockWeight: 0.7,
  crossDockLtSaved: 1,
  // 리셋 직후 버퍼식에만 씁니다. 턴 중 버퍼는 bufferFloor / bufferCrossDockWeight 식입니다.
  initBufferDivisor: 160
};

export const WH_ACTIVITY = {
  busyArrivalQty: 55,
  busy: 1.75,
  ordering: 1.25,
  idle: 0.55
};

export const SUPPLIER = {
  discountRate: 0.6,
  surgeFloorQty: 40
};

export const DISRUPTION = {
  supplierShipFraction: 0.55,
  supplierExtraLt: 2,
  rawCapaFraction: 0.5,
  rawCapaMin: 20,
  rawExtraLt: 1
};

export const RAW = {
  expediteLt: 1,
  expediteFixedCost: 90,
  expediteUnitCost: 2.2
};

export const LEAD_TIME = {
  minTurns: 1,
  emaPrevious: 0.55,
  emaObserved: 0.45
};

export const HISTORY_LIMIT = 40;

export const BULLWHIP = {
  minSamples: 3,
  window: 24,
  // 이 값 미만이면 수요 분산을 0으로 보고 비율을 만들지 않습니다.
  // 1처럼 큰 기준은 조금만 흔들려도 비율을 숨기므로, 부동소수 잡음만 거릅니다.
  minDemandVariance: 1e-9,
  decimals: 1
};

export const UI = {
  // 재생 중 한 턴까지 걸리는 초. 배속(speed)으로 나눕니다.
  turnIntervalSec: 1.4,
  maxFrameDt: 0.1,
  toastMs: 2200
};
