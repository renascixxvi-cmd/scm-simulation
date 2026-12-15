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
  turnProgress: 0,
  running: false,
  speed: 1,
  mode: 'OBSERVE',
  modelId: 'traditional',
  bypassNodes: [],
  scenario: 'stable',
  seed: DEMAND_RANDOM.seed,
  demandCV: DEMAND_RANDOM.cv,
  demandDist: DEMAND_RANDOM.dist,
  posSharing: false,
  disruption: false,
  autoTimeCycle: false,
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
  setupLossPct: 6,
  smedEnabled: false,
  smedCostAcc: 0,
  shiftHours: 8
};

export const FACTORY_SHIFTS = {
  8:  { hours: 8,  label: '1교대 (8h)',  short: '1교대 8h',  minutes: 480,  mult: 1 },
  16: { hours: 16, label: '2교대 (16h)', short: '2교대 16h', minutes: 960,  mult: 2 },
  24: { hours: 24, label: '3교대 (24h)', short: '3교대 24h', minutes: 1440, mult: 3 }
};

export function normalizeShiftHours(hours) {
  const h = Number(hours);
  if (h === 16 || h === 24) return h;
  return 8;
}

export function getFactoryTurnMinutes(fm) {
  return normalizeShiftHours(fm && fm.shiftHours) * 60;
}

export const INITIAL_DC_METRICS = {
  crossDockRate: 20,
  lastCrossDocked: 0,
  effectiveBuffer: 40,
  // 점유율(%) 표시의 분모입니다. 보관 수량 상한으로는 쓰이지 않습니다.
  capacityMax: 320,
  // D2C 풀필먼트 전용 (traditional 모델에서는 계산에 개입하지 않음)
  agvAutomation: false,
  fcPickCapa: 110,
  sameDayOrders: 0,
  sameDayFulfilled: 0,
  fcAutoCostAcc: 0,
  // 보관·하역 운영 제약 모드 (기본 OFF -> 기존 회귀 결과 100% 동일)
  warehouseOpsOpen: false,
  storagePolicy: 'fifo',
  dockBays: 3,
  handlingCrew: 3,
  mechanizedDock: false,
  handlingCapa: 75,
  inboundDockQueue: 0,
  lastUnloaded: 40,
  lastOverflow: 0,
  outboundDockBlocked: 0,
  dockUtilPct: 53,
  handlingCostAcc: 0,
  overflowCostAcc: 0,
  demurrageCostAcc: 0,
  // 센터 운영 형태(보관형 물류센터 / 분류형 유통센터 / 라스트마일 배송센터 / 통합 풀필먼트 FC)
  centerType: 'STORAGE_HUB',
  // 콜드체인 신선 폐기율 (0이면 폐기 미발생 -> 기존 모델 무회귀)
  spoilageRate: 0,
  lastSpoiled: 0,
  spoiledAcc: 0,
  spoilageCostAcc: 0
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
  smedSetupRetention: 0.45,
  smedCostPerTurn: 10,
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
// 기본 1교대(8시간) 작업시간은 480분, 2교대 960분, 3교대 1,440분입니다.
// 공정 능력(EA/턴) = floor(작업자 × 속도배율 × 일일가동시간(분) / 단위가공시간(분)).
// 특근이면 그 능력에 OEE.overtimeCapaMultiplier(1.2)를 곱합니다.
// 인건비는 모드가 켜진 턴에만, 작업자 수 × workerCostPerTurn × (shiftHours / 8).
// 수리비는 그 턴에 고장 중인 공정 하나당 repairCostPerTurn.
// 고장·불량 난수는 수요 시드와 다른 스트림입니다.
export const PROCESS_OPEN = {
  turnMinutes: 480,
  workerCostPerTurn: 4,
  repairCostPerTurn: 25,
  emergencyRepairCost: 40,
  limits: {
    processTime: { min: 8, max: 160 },
    speed: { min: 0.5, max: 2 },
    workers: { min: 0, max: 12 },
    failureProb: { min: 0, max: 0.3 },
    repairTime: { min: 1, max: 8 },
    defectRate: { min: 0, max: 0.3 }
  },
  stages: [
    { id: 'INPUT', name: '투입', processTime: 32, speed: 1, workers: 5, failureProb: 0.02, repairTime: 2 },
    { id: 'MACHINE', name: '가공', processTime: 32, speed: 1, workers: 5, failureProb: 0.02, repairTime: 2 },
    { id: 'ASSEMBLY', name: '조립', processTime: 32, speed: 1, workers: 5, failureProb: 0.02, repairTime: 2 },
    { id: 'INSPECT', name: '검사', processTime: 32, speed: 1, workers: 5, failureProb: 0.02, repairTime: 2, hasDefect: true, defectRate: 0.05 },
    { id: 'PACK', name: '포장', processTime: 32, speed: 1, workers: 5, failureProb: 0.02, repairTime: 2 }
  ]
};

export const DC = {
  bufferFloor: 0.25,
  bufferCrossDockWeight: 0.7,
  crossDockLtSaved: 1,
  // 리셋 직후 버퍼식에만 씁니다. 턴 중 버퍼는 bufferFloor / bufferCrossDockWeight 식입니다.
  initBufferDivisor: 160
};

export const WAREHOUSE_OPS = {
  capaPerDockBay: 30,
  capaPerCrew: 25,
  mechanizedMult: 1.35,
  slottingMult: 1.2,
  crewCostPerTurn: 5,
  mechanizedCostPerTurn: 14,
  slottingCostPerTurn: 8,
  demurrageUnitCost: 0.8,
  overflowUnitCost: 1.4,
  spoilageUnitCost: 3.5,
  limits: {
    capacityMax: { min: 120, max: 600 },
    dockBays: { min: 1, max: 6 },
    handlingCrew: { min: 1, max: 8 }
  }
};

// 물류센터(보관) · 유통센터(분류/DC·TC) · 배송센터(라스트마일 캠프) · 통합 풀필먼트(FC) 역할 프리셋
export const DC_CENTER_TYPES = {
  STORAGE_HUB: {
    id: 'STORAGE_HUB',
    label: '보관형 물류센터',
    short: '물류(보관)',
    desc: '대량 팔레트 보관·버퍼링 중심 (높은 랙 용량 420 EA, 낮은 크로스도킹 15%, FIFO 보관)',
    crossDockRate: 15,
    capacityMax: 420,
    dockBays: 3,
    handlingCrew: 3,
    mechanizedDock: false,
    storagePolicy: 'fifo',
    agvAutomation: false
  },
  DISTRIBUTION_DC: {
    id: 'DISTRIBUTION_DC',
    label: '분류형 유통센터',
    short: '유통(DC/TC)',
    desc: '다품종 집하·크로스도킹·신속 분류 중심 (크로스도킹 65%, 도크 5개·작업반 5조, ABC 슬로팅)',
    crossDockRate: 65,
    capacityMax: 240,
    dockBays: 5,
    handlingCrew: 5,
    mechanizedDock: false,
    storagePolicy: 'slotting',
    agvAutomation: false
  },
  DELIVERY_CAMP: {
    id: 'DELIVERY_CAMP',
    label: '라스트마일 배송센터',
    short: '배송(캠프)',
    desc: '무보관 통과·권역 소분·당일/새벽 출고 특화 (크로스도킹 85%, 소형 랙 140 EA, 자동 하역)',
    crossDockRate: 85,
    capacityMax: 140,
    dockBays: 4,
    handlingCrew: 6,
    mechanizedDock: true,
    storagePolicy: 'slotting',
    agvAutomation: false
  },
  INTEGRATED_FC: {
    id: 'INTEGRATED_FC',
    label: '통합 풀필먼트 (FC)',
    short: '통합(FC)',
    desc: '보관·피킹·소팅·직배송 통합 자동화 거점 (랙 360 EA, 크로스도킹 45%, 자동하역·슬로팅·AGV)',
    crossDockRate: 45,
    capacityMax: 360,
    dockBays: 5,
    handlingCrew: 5,
    mechanizedDock: true,
    storagePolicy: 'slotting',
    agvAutomation: true
  }
};

export const DC_CENTER_TYPE_IDS = ['STORAGE_HUB', 'DISTRIBUTION_DC', 'DELIVERY_CAMP', 'INTEGRATED_FC'];

export const SIM_CLOCK = {
  turnsPerDay: 1,
  startHour: 6
};

export function formatSimClock(turn, turnProgress = 0) {
  const safeTurn = Math.max(0, Number(turn) || 0);
  const safeProg = Math.max(0, Math.min(1, Number(turnProgress) || 0));
  const clockTurn = safeTurn + safeProg;
  const day = Math.floor(clockTurn) + 1;
  const frac = clockTurn - Math.floor(clockTurn);
  const hourFloat = (SIM_CLOCK.startHour + frac * 24) % 24;
  const hour = Math.floor(hourFloat);
  const minute = Math.floor((hourFloat - hour) * 60);

  let phaseKey = 'night';
  let phaseIcon = '🌙';
  let phaseLabel = '밤';
  if (hourFloat >= 5 && hourFloat < 7) {
    phaseKey = 'dawn';
    phaseIcon = '🌅';
    phaseLabel = '아침';
  } else if (hourFloat >= 7 && hourFloat < 16) {
    phaseKey = 'day';
    phaseIcon = '☀️';
    phaseLabel = '낮';
  } else if (hourFloat >= 16 && hourFloat < 19) {
    phaseKey = 'sunset';
    phaseIcon = '🌇';
    phaseLabel = '노을';
  }

  const hhmm = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  return {
    day,
    hour,
    minute,
    hourFloat,
    phaseKey,
    phaseIcon,
    phaseLabel,
    hhmm,
    text: `Day ${day} · ${phaseIcon} ${hhmm} ${phaseLabel}`
  };
}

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

// 업종별 공급망 모델 프리셋. traditional은 기존 5단계 기본값과 완전히 동일합니다.
export const DEFAULT_MODEL_ID = 'traditional';

export const SUPPLY_CHAIN_MODELS = {
  traditional: {
    id: 'traditional',
    name: '전통 제조·유통 (5단계)',
    shortName: '전통 5단계',
    description: '1차 공급자 → 공장 → 중앙 물류센터(보관형 Hub) → 지역 유통·도매센터 → 소매상 기본 5단계 구조',
    bypassNodes: [],
    labels: {
      DISTRIBUTOR: { short: '중앙 물류센터', name: '03. 중앙 물류센터 (보관형 Hub)' },
      WHOLESALER:  { short: '지역 유통·도매', name: '04. 지역 유통·도매센터' }
    },
    run: { posSharing: false, processOpen: false },
    metrics: {},
    nodes: {}
  },
  d2c: {
    id: 'd2c',
    name: 'D2C 이커머스 (통합 FC 직배송)',
    shortName: 'D2C 통합FC',
    description: '보관·피킹·소팅을 메가 풀필먼트(FC)에 통합하고 도매를 생략해 배송 캠프로 직배송',
    bypassNodes: ['WHOLESALER'],
    labels: {
      SUPPLIER:    { short: '원부자재 공급', name: '01. 원부자재 공급사' },
      FACTORY:     { short: '제조 공장',     name: '02. 제조 공장 (OEM)' },
      DISTRIBUTOR: { short: '풀필먼트 FC',   name: '03. 메가 풀필먼트 센터 (통합 FC)' },
      WHOLESALER:  { short: '도매 (통합생략)', name: '04. 중간 거점 (FC 통합 생략)' },
      RETAILER:    { short: '배송 캠프·온라인', name: '05. 라스트마일 배송 캠프 (직배송)' }
    },
    run: { posSharing: true, processOpen: false },
    metrics: {
      fac: { shiftHours: 16 },
      dc: {
        centerType: 'INTEGRATED_FC',
        crossDockRate: 55,
        capacityMax: 360,
        dockBays: 5,
        handlingCrew: 5,
        warehouseOpsOpen: true,
        mechanizedDock: true,
        storagePolicy: 'slotting',
        agvAutomation: true,
        fcPickCapa: 110
      },
      ret: { onlineShare: 90, lostSalesRate: 60 }
    },
    nodes: {
      DISTRIBUTOR: { plannedLT: 1, safetyStock: 45, batchSize: 15 },
      RETAILER:    { plannedLT: 1, safetyStock: 30, batchSize: 10, holdCost: 0.5 }
    }
  },
  coldchain: {
    id: 'coldchain',
    name: '신선·콜드체인 (유통TC + 새벽캠프)',
    shortName: '콜드체인',
    description: '중앙 신선 유통센터(TC·고크로스도킹)와 권역 새벽배송 캠프 분리형 · 장기 체류 시 신선 폐기 발생',
    bypassNodes: [],
    labels: {
      SUPPLIER:    { short: '산지·원물',     name: '01. 산지·원물 농가' },
      FACTORY:     { short: '전처리·가공',   name: '02. 신선 전처리·가공센터' },
      DISTRIBUTOR: { short: '신선 유통 TC',  name: '03. 중앙 신선 유통센터 (TC)' },
      WHOLESALER:  { short: '새벽배송 캠프', name: '04. 권역 새벽배송 센터 (캠프)' },
      RETAILER:    { short: '마트·새벽배송', name: '05. 마트·새벽배송 스토어' }
    },
    run: { posSharing: true, processOpen: false },
    metrics: {
      fac: { shiftHours: 16 },
      dc: {
        centerType: 'DISTRIBUTION_DC',
        crossDockRate: 70,
        capacityMax: 200,
        dockBays: 5,
        handlingCrew: 5,
        warehouseOpsOpen: true,
        storagePolicy: 'slotting',
        spoilageRate: 0.06
      },
      ret: { onlineShare: 55, lostSalesRate: 80 }
    },
    nodes: {
      SUPPLIER:    { plannedLT: 1, safetyStock: 35, batchSize: 20, holdCost: 1.0, boCost: 3.0 },
      FACTORY:     { plannedLT: 1, safetyStock: 30, batchSize: 20, holdCost: 1.2, boCost: 3.5 },
      DISTRIBUTOR: { plannedLT: 1, safetyStock: 25, batchSize: 10, holdCost: 1.4, boCost: 3.5 },
      WHOLESALER:  { plannedLT: 1, safetyStock: 20, batchSize: 10, holdCost: 1.4, boCost: 4.0 },
      RETAILER:    { plannedLT: 1, safetyStock: 20, batchSize: 10, holdCost: 1.6, boCost: 4.5 }
    }
  },
  b2b_mto: {
    id: 'b2b_mto',
    name: 'B2B 정밀제조·MTO (보관형 버퍼)',
    shortName: 'B2B 제조',
    description: '긴 리드타임·5공정 오픈 기본 활성 · 클린룸 보관 물류센터(Buffer) + B2B 키팅 거점 (직납 비교 가능)',
    bypassNodes: [],
    labels: {
      SUPPLIER:    { short: '소재 공급사',   name: '01. 핵심 소재 공급사' },
      FACTORY:     { short: '정밀 공장',     name: '02. 정밀 제조·조립 공장' },
      DISTRIBUTOR: { short: '클린룸 물류센터', name: '03. 클린룸 보관 물류센터 (Buffer)' },
      WHOLESALER:  { short: 'B2B 키팅·총판', name: '04. B2B 키팅·총판 거점' },
      RETAILER:    { short: 'B2B 고객사',    name: '05. 최종 B2B 고객사' }
    },
    run: { posSharing: false, processOpen: true },
    metrics: {
      sup: { moq: 60 },
      fac: { shiftHours: 24 },
      dc: {
        centerType: 'STORAGE_HUB',
        crossDockRate: 10,
        capacityMax: 420,
        dockBays: 3,
        handlingCrew: 3,
        warehouseOpsOpen: true
      },
      ret: { onlineShare: 10, lostSalesRate: 5 }
    },
    nodes: {
      SUPPLIER:    { plannedLT: 3, safetyStock: 90, batchSize: 60, holdCost: 0.5, boCost: 4.0 },
      FACTORY:     { plannedLT: 3, safetyStock: 80, batchSize: 50, holdCost: 0.8, boCost: 5.0 },
      DISTRIBUTOR: { plannedLT: 2, safetyStock: 65, batchSize: 30, holdCost: 0.6, boCost: 4.5 },
      WHOLESALER:  { plannedLT: 2, safetyStock: 50, batchSize: 25, holdCost: 0.6, boCost: 5.0 },
      RETAILER:    { plannedLT: 2, safetyStock: 45, batchSize: 20, holdCost: 0.8, boCost: 6.5 }
    }
  },
  global_import: {
    id: 'global_import',
    name: '글로벌 수입·리테일 (보세→유통→배송)',
    shortName: '글로벌 수입',
    description: '해외 조달·보세 검수 후 국내 보세 물류센터(보관) → 권역 유통·배송센터(분배) 3단계 분리 구조',
    bypassNodes: [],
    labels: {
      SUPPLIER:    { short: '해외 벤더',     name: '01. 해외 제조 벤더' },
      FACTORY:     { short: '보세·검수',     name: '02. 보세·통관 검수센터' },
      DISTRIBUTOR: { short: '보세 물류센터', name: '03. 국내 보세·중앙 물류센터' },
      WHOLESALER:  { short: '권역 유통·배송', name: '04. 권역 유통·배송센터' },
      RETAILER:    { short: '리테일 매장',   name: '05. 국내 리테일 매장' }
    },
    run: { posSharing: false, processOpen: false },
    metrics: {
      raw: { customsLT: 2, dailyCapa: 100 },
      sup: { moq: 50 },
      fac: { shiftHours: 8 },
      dc: {
        centerType: 'STORAGE_HUB',
        crossDockRate: 15,
        capacityMax: 460,
        dockBays: 3,
        handlingCrew: 3,
        warehouseOpsOpen: true
      },
      ret: { onlineShare: 35, lostSalesRate: 40 }
    },
    nodes: {
      SUPPLIER:    { plannedLT: 4, safetyStock: 100, batchSize: 60 },
      FACTORY:     { plannedLT: 2, safetyStock: 75,  batchSize: 40 },
      DISTRIBUTOR: { plannedLT: 2, safetyStock: 70,  batchSize: 30 },
      WHOLESALER:  { plannedLT: 2, safetyStock: 50,  batchSize: 20 },
      RETAILER:    { plannedLT: 2, safetyStock: 45,  batchSize: 15 }
    }
  }
};

export function getSupplyChainModel(modelId) {
  return SUPPLY_CHAIN_MODELS[modelId] || SUPPLY_CHAIN_MODELS[DEFAULT_MODEL_ID];
}

export function getNodeDisplayMeta(nodeId, modelId = DEFAULT_MODEL_ID) {
  const base = NODE_META[nodeId];
  if (!base) return null;
  const model = getSupplyChainModel(modelId);
  const override = (model.labels && model.labels[nodeId]) || {};
  return {
    ...base,
    short: override.short || base.short,
    name: override.name || base.name
  };
}

// 업종별 공장 내부(5공정) 명칭·바닥 팔레트·제품 변형 색상·작업자 복장
export const INDUSTRY_FACTORY_THEME = {
  traditional: {
    floorBg: '#f8fafc',
    banner: 'STANDARD MANUFACTURING LINE · 5-STAGE',
    workerCoat: null, // keep per-stage accent
    itemColors: { raw: 0x94a3b8, machined: 0xf59e0b, assembled: 0x2563eb, packed: 0xd6b07c },
    stages: [
      { id: 'INPUT',    label: '01 투입',   code: '01 INPUT',  sub: '투입 · 피더' },
      { id: 'MACHINE',  label: '02 가공',   code: '02 CNC',    sub: '가공 · 프레스' },
      { id: 'ASSEMBLY', label: '03 조립',   code: '03 ASSY',   sub: '조립 · 로봇암' },
      { id: 'INSPECT',  label: '04 검사',   code: '04 QA',     sub: '비전 검사' },
      { id: 'PACK',     label: '05 포장',   code: '05 PACK',   sub: '포장 · 출하' }
    ]
  },
  d2c: {
    floorBg: '#eef2ff',
    banner: 'D2C AUTOMATED FULFILLMENT PRODUCTION · EXPRESS',
    workerCoat: 0x4f46e5,
    itemColors: { raw: 0x94a3b8, machined: 0x6366f1, assembled: 0x0ea5e9, packed: 0x4f46e5 },
    stages: [
      { id: 'INPUT',    label: '01 원부자재', code: '01 FEED',   sub: '자동 피딩' },
      { id: 'MACHINE',  label: '02 고속성형', code: '02 MOLD',   sub: '고속 성형' },
      { id: 'ASSEMBLY', label: '03 모듈조립', code: '03 MOD',    sub: '모듈 조립' },
      { id: 'INSPECT',  label: '04 자동검수', code: '04 AUTO-QA', sub: '자동 비전검수' },
      { id: 'PACK',     label: '05 택배포장', code: '05 PARCEL', sub: 'D2C 택배실링' }
    ]
  },
  coldchain: {
    floorBg: '#ecfeff',
    banner: 'COLD-CHAIN PROCESSING ROOM · +2°C CHILLED',
    workerCoat: 0x06b6d4,
    itemColors: { raw: 0x22c55e, machined: 0x84cc16, assembled: 0x38bdf8, packed: 0xe0f2fe },
    stages: [
      { id: 'INPUT',    label: '01 원물세척', code: '01 WASH',   sub: '세척 · 예냉' },
      { id: 'MACHINE',  label: '02 신선선별', code: '02 SORT',   sub: '광학 선별' },
      { id: 'ASSEMBLY', label: '03 소분가공', code: '03 CUT',    sub: '신선 소분' },
      { id: 'INSPECT',  label: '04 콜드체크', code: '04 TEMP-QA', sub: '온도·신선 검사' },
      { id: 'PACK',     label: '05 보냉포장', code: '05 ICE-PK', sub: '아이스팩 포장' }
    ]
  },
  b2b_mto: {
    floorBg: '#f1f5f9',
    banner: 'CLASS-100 CLEANROOM FAB · PRECISION MTO',
    workerCoat: 0xf8fafc,
    itemColors: { raw: 0xcbd5e1, machined: 0x6366f1, assembled: 0x1e293b, packed: 0x94a3b8 },
    stages: [
      { id: 'INPUT',    label: '01 웨이퍼',   code: '01 WAFER',  sub: '웨이퍼 투입' },
      { id: 'MACHINE',  label: '02 노광·식각', code: '02 LITHO',  sub: '정밀 노광' },
      { id: 'ASSEMBLY', label: '03 패키징',   code: '03 PKG',    sub: '칩 패키징' },
      { id: 'INSPECT',  label: '04 프로브',   code: '04 PROBE',  sub: '전기 프로브' },
      { id: 'PACK',     label: '05 진공실링', code: '05 SEAL',   sub: '방진 트레이' }
    ]
  },
  global_import: {
    floorBg: '#f8fafc',
    banner: 'BONDED CUSTOMS & INSPECTION HUB · IMPORT',
    workerCoat: 0xf97316,
    itemColors: { raw: 0xdc2626, machined: 0x0284c7, assembled: 0xf59e0b, packed: 0xd6b07c },
    stages: [
      { id: 'INPUT',    label: '01 하역입고', code: '01 UNLOAD', sub: '컨테이너 하역' },
      { id: 'MACHINE',  label: '02 X-Ray통관', code: '02 X-RAY',  sub: '세관 X-Ray' },
      { id: 'ASSEMBLY', label: '03 라벨·분류', code: '03 LABEL',  sub: '국문 라벨링' },
      { id: 'INSPECT',  label: '04 세관검수', code: '04 CUSTOMS', sub: '통관 적합검수' },
      { id: 'PACK',     label: '05 국내출고', code: '05 RELEASE', sub: '국내 출고적재' }
    ]
  }
};

export function getIndustryFactoryTheme(modelId = DEFAULT_MODEL_ID) {
  return INDUSTRY_FACTORY_THEME[modelId] || INDUSTRY_FACTORY_THEME[DEFAULT_MODEL_ID];
}

// 업종별 기타 노드(00 터미널, 01 공급, 03 물류, 04 도매, 05 소매) 내부 바닥 배너 및 스테이션 명칭
export const INDUSTRY_NODE_INTERIOR_META = {
  traditional: {
    RAW_TERMINAL: { bg: '#f8fafc', banner: 'RAW MATERIAL INTAKE TERMINAL', labels: {} },
    SUPPLIER:     { bg: '#f8fafc', banner: 'TIER-1 SUPPLIER YARD & CRANE', labels: {} },
    DISTRIBUTOR:  { bg: '#f8fafc', banner: 'DISTRIBUTION CENTER · AS/RS & CROSS-DOCK', labels: {} },
    WHOLESALER:   { bg: '#f8fafc', banner: 'WHOLESALER BREAK-BULK & DISPATCH', labels: {} },
    RETAILER:     { bg: '#f8fafc', banner: 'RETAIL STOREFRONT · SHELF & POS', labels: {} }
  },
  d2c: {
    RAW_TERMINAL: {
      bg: '#eef2ff', banner: 'D2C EXPRESS MATERIAL GATE',
      labels: { WEIGH: '고속 계근대', GATE: '자동 반입 게이트', BELT: '직납 컨베이어' }
    },
    SUPPLIER: {
      bg: '#eef2ff', banner: 'D2C COMPONENT SUPPLY HUB',
      labels: { YARD: '원부자재 랙', CRANE: '고속 피킹 크레인', DOCK: '직납 상차 도크' }
    },
    DISTRIBUTOR: {
      bg: '#eef2ff', banner: 'D2C AUTOMATED FULFILLMENT CENTER (FC)',
      labels: { RACK: '고밀도 자동화 랙', SORTER: '고속 크로스벨트 소터', DOCK: '드론·직배송 출하' }
    },
    WHOLESALER: {
      bg: '#eef2ff', banner: 'WHOLESALER (BYPASSED IN D2C)',
      labels: {}
    },
    RETAILER: {
      bg: '#eef2ff', banner: 'D2C DARK STORE · ONLINE PACKING HUB',
      labels: { SHELF: '다크스토어 토트랙', ONLINE: '온라인 패킹 데스크', POS: '택배 자동 출고', DOOR: '라이더 픽업 게이트' }
    }
  },
  coldchain: {
    RAW_TERMINAL: {
      bg: '#ecfeff', banner: 'COLD-CHAIN INTAKE · +2°C TEMP CHECK',
      labels: { WEIGH: '산지 저온 검수대', GATE: '신선도 검사 게이트', BELT: '냉장 반입 벨트' }
    },
    SUPPLIER: {
      bg: '#ecfeff', banner: 'FRESH FARM PRE-COOLING YARD · +2°C',
      labels: { YARD: '산지 원물 집하', CRANE: '저온 예냉 크레인', DOCK: '냉동 출하 도크' }
    },
    DISTRIBUTOR: {
      bg: '#ecfeff', banner: 'COLD-CHAIN FREEZER HUB · -18°C / +2°C',
      labels: { RACK: '초저온 냉동 랙', SORTER: '에어커튼 분류존', DOCK: '냉장 출하 도크' }
    },
    WHOLESALER: {
      bg: '#ecfeff', banner: 'REGIONAL CHILLED DEPOT · DAWN DELIVERY',
      labels: { PALLET: '지역 냉장 보관', ACCUM: '신선 소분 테이블', DOCK: '새벽배송 적재' }
    },
    RETAILER: {
      bg: '#ecfeff', banner: 'FRESH MART · CHILLED SHOWCASE & DAWN PICK',
      labels: { SHELF: '유리 냉장 쇼케이스', ONLINE: '새벽배송 피킹존', POS: '신선 POS 체크아웃', DOOR: '고객 출입구' }
    }
  },
  b2b_mto: {
    RAW_TERMINAL: {
      bg: '#f1f5f9', banner: 'CLEANROOM MATERIAL AIRLOCK · PURITY CHECK',
      labels: { WEIGH: '소재 순도 검수대', GATE: '클린 에어락 게이트', BELT: '무진 반입 컨베이어' }
    },
    SUPPLIER: {
      bg: '#f1f5f9', banner: 'HIGH-PURITY WAFER & MATERIAL DEPOT',
      labels: { YARD: '고순도 소재 캐니스터', CRANE: '정밀 이송 크레인', DOCK: '클린 출하 도크' }
    },
    DISTRIBUTOR: {
      bg: '#f1f5f9', banner: 'GLOBAL B2B PRECISION SHIPPING HUB',
      labels: { RACK: '클린룸 버퍼 랙', SORTER: '정밀 로트 분류기', DOCK: '글로벌 출하 베이' }
    },
    WHOLESALER: {
      bg: '#f1f5f9', banner: 'B2B PARTNER KITTING & LOT DISTRIBUTION',
      labels: { PALLET: 'B2B 총판 버퍼', ACCUM: '계약 로트 피킹', DOCK: '파트너 출하장' }
    },
    RETAILER: {
      bg: '#f1f5f9', banner: 'B2B CUSTOMER RECEIVING & QC BAY',
      labels: { SHELF: 'B2B 팔레트 입고존', ONLINE: '품질 서류 데스크', POS: 'ERP 입고 스캔', DOOR: '화물 반입 게이트' }
    }
  },
  global_import: {
    RAW_TERMINAL: {
      bg: '#f8fafc', banner: 'MARITIME PORT CUSTOMS GATE · BONDED',
      labels: { WEIGH: '항만 세관 계근대', GATE: '보세 통관 차단기', BELT: '컨테이너 반입 벨트' }
    },
    SUPPLIER: {
      bg: '#f8fafc', banner: 'OVERSEAS VENDOR CONTAINER YARD',
      labels: { YARD: '수입 컨테이너 야드', CRANE: '하역 갠트리 크레인', DOCK: '보세 반출 게이트' }
    },
    DISTRIBUTOR: {
      bg: '#f8fafc', banner: 'NATIONAL BONDED CENTRAL DC',
      labels: { RACK: '중앙 보세 랙', SORTER: '권역별 분류 소터', DOCK: '내륙 운송 도크' }
    },
    WHOLESALER: {
      bg: '#f8fafc', banner: 'REGIONAL IMPORT AGENCY DEPOT',
      labels: { PALLET: '대리점 보관존', ACCUM: '매장별 소분존', DOCK: '지역 배송 도크' }
    },
    RETAILER: {
      bg: '#f8fafc', banner: 'IMPORT RETAIL FLAGSHIP STORE',
      labels: { SHELF: '수입 리테일 매대', ONLINE: '온라인 픽업존', POS: 'POS 결제 카운터', DOOR: '고객 출입구' }
    }
  }
};

export function getIndustryNodeInteriorMeta(nodeId, modelId = DEFAULT_MODEL_ID) {
  const byModel = INDUSTRY_NODE_INTERIOR_META[modelId] || INDUSTRY_NODE_INTERIOR_META[DEFAULT_MODEL_ID];
  return (byModel && byModel[nodeId]) || { bg: '#f8fafc', banner: nodeId, labels: {} };
}

// 업종별 상세 가이드 및 각 공급망 구성요소(01~05)의 역할 설명
export const INDUSTRY_GUIDE_DATA = {
  traditional: {
    examples: '소비재(FMCG) · 식음료 · 가전 오프라인 유통 (Beer Game 표준)',
    summary: '제조사에서 도매·소매를 거쳐 소비자에게 전달되는 전형적인 5단계 직렬 공급망입니다. 각 단계가 독립 발주할 때 상류로 갈수록 주문 변동이 커지는 채찍효과(BWE)를 관찰하기 가장 좋습니다.',
    focusKpi: '상류 채찍효과(BWE) · 총 SCM 비용 · 소매 충족률',
    nodeRoles: {
      SUPPLIER:    { role: '외부 원자재를 조달해 공장에 공급합니다. 최소주문수량(MOQ)과 대량 할인 조건에 따라 발주 배치가 결정됩니다.', levers: 'MOQ · 계획 LT · 원자재 교란' },
      FACTORY:     { role: '원자재를 완제품으로 제조·조립합니다. 로트 크기(셋업 손실), 설비 OEE, 5공정 오픈 모드 병목이 생산량을 좌우합니다.', levers: '로트 크기 · 특근 · 5공정 오픈 모드' },
      DISTRIBUTOR: { role: '중앙 물류센터(보관형 Hub). 공장 완제품을 AS/RS 랙에 대량 보관·버퍼링하거나 크로스도킹으로 출고합니다. 센터 운영 형태를 유통·배송·통합 FC로 바꿔 비교할 수 있습니다.', levers: '센터 운영 형태 · 크로스도킹 · 보관·하역 제약' },
      WHOLESALER:  { role: '지역 유통·도매센터. 대량 입고된 상품을 주기적 검토(Review Period)로 모아 소매상 단위로 소분·배송합니다.', levers: '발주 주기(R) · 안전재고 · 배치 크기' },
      RETAILER:    { role: '최종 소비자 수요를 직접 응대합니다. 품절 시 고객 이탈(Lost Sales)과 이월 주문(Backorder)이 발생합니다.', levers: 'POS 공유 · 결품 이탈률 · 온라인 비중' }
    }
  },
  d2c: {
    examples: '쿠팡(로켓배송) · 아마존(Prime) · 무신사 직매입 풀필먼트',
    summary: '중간 도매상을 생략하고 자동화 풀필먼트 센터(FC)에서 소비자로 직배송하는 4단계 고속 구조입니다. POS 실시간 공유와 AGV·소팅봇 자동화로 당일 출고율(Same-Day SLA)을 극대화합니다.',
    focusKpi: '당일 출고율(Same-Day SLA) · FC 처리 한도 · 총비용',
    nodeRoles: {
      SUPPLIER:    { role: 'D2C 브랜드 전용 원부자재를 빠르게 납품해 제조 리드타임을 최소화합니다.', levers: 'MOQ · 계획 LT · 안전재고' },
      FACTORY:     { role: '온라인 수요 변동에 맞춰 고속 성형·모듈 조립 후 택배 단위 완제품을 풀필먼트 센터로 직납합니다.', levers: '로트 크기 · 특근 · 5공정 제어' },
      DISTRIBUTOR: { role: '쿠팡/아마존형 메가 풀필먼트 센터(통합 FC). 보관·피킹·소팅·직배송을 통합하며 도크·보관 제약과 AGV·소팅봇 자동화로 당일 출고율을 높입니다.', levers: '센터 운영 형태 · AGV 자동화 · 도크/보관 제약' },
      WHOLESALER:  { role: 'D2C 통합 FC 직배송 구조에서는 중간 도매 단계가 생략(바이패스)되어 재고·비용·리드타임이 0으로 처리됩니다.', levers: '상단 [도매 생략] 토글로 복원 가능' },
      RETAILER:    { role: '라스트마일 배송 캠프 · 온라인 직배송 거점. 온라인 비중(90%)이 매우 높고 결품 시 즉시 타사로 이탈할 위험이 큽니다.', levers: 'POS 공유 · 결품 이탈률 · 안전재고' }
    }
  },
  coldchain: {
    examples: '마켓컬리(샛별배송) · 오아시스 · 신선 식자재 콜드체인',
    summary: '유통기한이 짧고 온도 유지가 필수인 신선식품 공급망입니다. 리드타임은 1턴으로 매우 짧지만, 냉장 보관비와 품절 시 고객 이탈률(80%)이 높아 정교한 재고 회전이 핵심입니다.',
    focusKpi: '소매 충족률 · 이탈 기회손실 · 냉장 보관비용',
    nodeRoles: {
      SUPPLIER:    { role: '산지·농가에서 수확한 원물을 저온 예냉해 신선 전처리 센터로 신속히 공급합니다.', levers: '계획 LT · 안전재고 · 원자재 교란' },
      FACTORY:     { role: '원물 세척·광학 선별·소분 가공·온도 검사 후 아이스팩 보냉 포장을 완료합니다.', levers: '5공정 오픈 모드 · 불량률 · 특근' },
      DISTRIBUTOR: { role: '중앙 신선 유통센터(TC). 높은 크로스도킹(70%)으로 통과를 극대화하며, 저온 보관 재고가 오래 쌓이면 턴당 신선 폐기 로스(6%)가 발생합니다.', levers: '센터 운영 형태 · 크로스도킹 · 신선 폐기 관리' },
      WHOLESALER:  { role: '권역 새벽배송 센터(Delivery Camp). 재고 체류를 최소화하며 권역별 새벽배송 물량을 빠르게 소분·적재합니다.', levers: '발주 주기(R) · 안전재고' },
      RETAILER:    { role: '마트 냉장 쇼케이스 및 새벽배송 출고점. 품절 시 소비자가 즉시 이탈(80%)하므로 결품 방지가 최우선입니다.', levers: 'POS 공유 · 결품 이탈률 · 안전재고' }
    }
  },
  b2b_mto: {
    examples: 'TSMC · 삼성 파운드리 · 자동차 Tier-1 정밀부품 제조',
    summary: '긴 리드타임과 큰 MOQ, 고가의 설비 공정이 특징인 B2B 정밀제조(MTO) 공급망입니다. 5공정 오픈 모드가 기본 활성화되어 있으며, 납기 지연(Backorder) 페널티가 매우 큽니다.',
    focusKpi: '공장 유효 OEE · 5공정 병목 · 납기 지연(BO) 비용',
    nodeRoles: {
      SUPPLIER:    { role: '고순도 실리콘 웨이퍼 및 핵심 소재를 공급합니다. 리드타임(3턴)이 길고 MOQ(60)가 커 선제 발주가 필수입니다.', levers: 'MOQ · 계획 LT · 안전재고' },
      FACTORY:     { role: '클린룸 팹(웨이퍼→노광→패키징→프로브→진공실링). 각 공정의 작업자·속도·고장/수리(MTTR)가 전체 출하량을 결정합니다.', levers: '5공정 개별 제어 · 로트 · 특근' },
      DISTRIBUTOR: { role: '클린룸 보관 물류센터(Buffer Warehouse). 정밀 칩·부품을 로트 단위 안전재고로 보관·품질 홀드한 뒤 출하합니다.', levers: '센터 운영 형태 · 안전재고 · 보관·하역 제약' },
      WHOLESALER:  { role: 'B2B 키팅·총판 거점. 고객사 계약 일정에 맞춰 키팅(Kitting) 납품하며, 상단 [도매 생략]으로 OEM 직납 구조와 비교할 수 있습니다.', levers: '발주 주기(R) · 도매 생략(OEM 직납 비교)' },
      RETAILER:    { role: '최종 B2B 고객사(완성차·세트사). 주문 취소(5%)보다 납기 지연 페널티가 훨씬 크게 작용합니다.', levers: '안전재고 · POS 공유(수요 예측 공유)' }
    }
  },
  global_import: {
    examples: '글로벌 패션·가구 리테일 · 해외 직수입 무역 유통',
    summary: '해외 벤더에서 해상 운송·항만 통관을 거쳐 국내 리테일 매장까지 이어지는 장거리 수입 공급망입니다. 긴 해외·통관 리드타임(4+2턴)과 항만 교란 리스크에 대한 안전재고 전략이 핵심입니다.',
    focusKpi: '실측 리드타임 · 통관 대기 적체 · 총 SCM 비용',
    nodeRoles: {
      SUPPLIER:    { role: '해외 제조 벤더. 해상 운송 리드타임(4턴)이 길고 대량 컨테이너 단위(MOQ 50)로 선적합니다.', levers: '통관 LT · 긴급 특송 · MOQ' },
      FACTORY:     { role: '국내 보세·통관 검수센터. 컨테이너 하역 → X-Ray 통관 → 국문 라벨링 → 세관 검수 후 국내 반출합니다.', levers: '5공정 오픈 모드 · 로트 크기' },
      DISTRIBUTOR: { role: '국내 보세·중앙 물류센터(보관형). 대량 수입 물량을 460 EA 랙에 보관한 뒤 전국 권역 유통센터로 분배합니다.', levers: '센터 운영 형태 · 보관·하역 제약 · 안전재고' },
      WHOLESALER:  { role: '권역 유통·배송센터. 지역별 매장 수요를 취합해 소분·라스트마일 배송합니다.', levers: '발주 주기(R) · 안전재고' },
      RETAILER:    { role: '국내 리테일 플래그십 매장 및 온라인 스토어. 긴 조달 리드타임 때문에 수요 급증 시 빠른 대응이 어렵습니다.', levers: '안전재고 · POS 공유 · 결품 이탈률' }
    }
  }
};

export function getIndustryGuideData(modelId = DEFAULT_MODEL_ID) {
  return INDUSTRY_GUIDE_DATA[modelId] || INDUSTRY_GUIDE_DATA[DEFAULT_MODEL_ID];
}

// 기업 실무 재무·손익(P&L)·현금흐름(Cash Flow) 업종별 기본 파라미터
export const DEFAULT_FINANCE_CONFIG = {
  unitPrice: 48,          // 소비자 판매단가 ($/EA)
  rawUnitCost: 14,        // 원자재 매입단가 ($/EA)
  transportUnitCost: 1.2, // 구간별 변동 운송비 ($/EA)
  transportFixedCost: 18, // 구간별 배차 고정비 ($/회)
  dailyFixedOpex: 420,    // 전사 일일 고정비 (임대·설비감가·인프라, $/일)
  initialCash: 25000,     // 초기 가용 현금 / 운전자본 ($)
  arDays: 3,              // 매출채권 회수일 (DSO, 일)
  apDays: 2,              // 매입채무 지급일 (DPO, 일)
  tariffRate: 0           // 수입 관세율 (%)
};

export const INDUSTRY_FINANCE_PRESETS = {
  traditional: { ...DEFAULT_FINANCE_CONFIG },
  d2c: {
    unitPrice: 54,
    rawUnitCost: 15,
    transportUnitCost: 1.4,
    transportFixedCost: 22,
    dailyFixedOpex: 540,
    initialCash: 30000,
    arDays: 1,
    apDays: 3,
    tariffRate: 0
  },
  coldchain: {
    unitPrice: 36,
    rawUnitCost: 12,
    transportUnitCost: 1.5,
    transportFixedCost: 24,
    dailyFixedOpex: 480,
    initialCash: 22000,
    arDays: 1,
    apDays: 2,
    tariffRate: 0
  },
  b2b_mto: {
    unitPrice: 145,
    rawUnitCost: 48,
    transportUnitCost: 2.2,
    transportFixedCost: 35,
    dailyFixedOpex: 1150,
    initialCash: 65000,
    arDays: 6,
    apDays: 3,
    tariffRate: 0
  },
  global_import: {
    unitPrice: 62,
    rawUnitCost: 16,
    transportUnitCost: 1.6,
    transportFixedCost: 28,
    dailyFixedOpex: 500,
    initialCash: 35000,
    arDays: 3,
    apDays: 1,
    tariffRate: 12
  }
};

export function getIndustryFinancePreset(modelId = DEFAULT_MODEL_ID) {
  return { ...DEFAULT_FINANCE_CONFIG, ...(INDUSTRY_FINANCE_PRESETS[modelId] || {}) };
}
