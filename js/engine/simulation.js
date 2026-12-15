// 한 턴의 순서: 입고 → 소매 수요 → 아래 단계부터 출고·발주 → 비용 → 이력.
// 이 파일은 DOM과 Three.js를 부르지 않습니다. 턴이 끝난 뒤 화면 갱신은 js/main.js가 합니다.

import {
  NODE_IDS,
  INBOUND_PIPE,
  PIPE_KEYS,
  DEFAULT_RUN,
  DEFAULT_NODE_CONFIG,
  WARMUP_FLOW_QTY,
  WARMUP_PACKETS,
  INITIAL_RAW_METRICS,
  INITIAL_SUP_METRICS,
  INITIAL_FAC_METRICS,
  INITIAL_DC_METRICS,
  INITIAL_WH_METRICS,
  INITIAL_RET_METRICS,
  RESET,
  POS_FORECAST,
  OEE,
  FACTORY,
  DC,
  WH_ACTIVITY,
  SUPPLIER,
  DISRUPTION,
  RAW,
  LEAD_TIME,
  HISTORY_LIMIT,
  DEFAULT_MODEL_ID,
  getSupplyChainModel,
  getIndustryFinancePreset,
  normalizeShiftHours
} from '../config.js';
import { getCustomerDemand, getScenarioMean, summarizeDemandStats, normalizeSeed, normalizeDemandCv } from './demand.js';
import { mulberry32, deriveProcessSeed } from './rng.js';
import { computeOrderUpTo, roundUpToMoq, splitRetailShortage } from './policies.js';
import { updateFactoryOee, lostSalesCost, addInventoryCosts, getNodeBullwhip } from './kpi.js';
import { refreshOpenProcessMetrics, resetProcessRuntime, runOpenFactoryLine, emergencyRepairStage } from './process.js';
import {
  refreshWarehouseMetrics,
  resetWarehouseRuntime,
  processInboundUnloading,
  evaluateStorageAndDockCosts,
  applyDcCenterTypePreset,
  applyColdchainSpoilage
} from './warehouse.js';
import {
  createFinanceState,
  stepFinanceTurn,
  computeBepDailyUnits
} from './finance.js';

function emptyNodeMap(makeValue) {
  const map = {};
  NODE_IDS.forEach((id) => {
    map[id] = makeValue();
  });
  return map;
}

function createHistory() {
  return {
    turns: [],
    demand: [],
    orders: emptyNodeMap(() => []),
    oh: emptyNodeMap(() => []),
    bo: emptyNodeMap(() => []),
    oo: emptyNodeMap(() => []),
    ship: emptyNodeMap(() => []),
    facProd: [], facCapa: [], facRm: [], facWip: [],
    dcCross: [], retLost: [],
    rawReq: [], rawShip: [], rawQueue: [], rawOO: [],
    finRev: [], finCost: [], finOpProfit: [], finCash: [], finInvVal: []
  };
}

function createEmptyPipelines() {
  const pipes = {};
  PIPE_KEYS.forEach((key) => {
    pipes[key] = [];
  });
  return pipes;
}

function createWarmupPipelines() {
  const pipes = {};
  PIPE_KEYS.forEach((key) => {
    pipes[key] = WARMUP_PACKETS.map((packet) => ({
      qty: WARMUP_FLOW_QTY,
      sentTurn: packet.sentTurn,
      arrivalTurn: packet.arrivalTurn
    }));
  });
  return pipes;
}

export const simState = {
  ...DEFAULT_RUN,
  nodes: {},
  pipelines: createEmptyPipelines(),
  rawMetrics: { ...INITIAL_RAW_METRICS },
  supMetrics: { ...INITIAL_SUP_METRICS },
  facMetrics: { ...INITIAL_FAC_METRICS, processOpen: false, processCostAcc: 0, lastDefects: 0, defectAcc: 0 },
  dcMetrics: { ...INITIAL_DC_METRICS },
  whMetrics: { ...INITIAL_WH_METRICS },
  retMetrics: { ...INITIAL_RET_METRICS },
  finConfig: getIndustryFinancePreset(DEFAULT_MODEL_ID),
  finance: createFinanceState(getIndustryFinancePreset(DEFAULT_MODEL_ID)),
  history: createHistory(),
  // history.demand(최근 40턴)와 별개로, 초기화 이후 전체 수요를 누적합니다.
  demandStats: { n: 0, sum: 0, sumSq: 0 },
  rng: null
};

export function recalcFactoryOEE() {
  updateFactoryOee(simState.facMetrics);
}

// 로트·특근·가동률 슬라이더. 오픈 모드면 공정 능력과 OEE를 바로 다시 계산합니다.
export function syncFactoryDerived() {
  if (simState.facMetrics.processOpen) refreshOpenProcessMetrics(simState.facMetrics);
  else updateFactoryOee(simState.facMetrics);
}

export function repairFactoryStage(stageId) {
  const cost = emergencyRepairStage(simState.facMetrics, stageId);
  if (cost > 0) {
    simState.facMetrics.processCostAcc = (simState.facMetrics.processCostAcc || 0) + cost;
    simState.nodes.FACTORY.costAcc += cost;
    simState.totalCost += cost;
  }
  return cost;
}

export function syncWarehouseDerived() {
  return refreshWarehouseMetrics(simState.dcMetrics);
}

export function getPipeSum(pipeKey) {
  return (simState.pipelines[pipeKey] || []).reduce((acc, packet) => acc + packet.qty, 0);
}

export function getNodeOO(id) {
  return getPipeSum(INBOUND_PIPE[id]);
}

export function getNodeBWE(id) {
  return getNodeBullwhip(simState.history, id);
}

// 대시보드용. μ는 이번 턴의 시나리오 평균이고, 턴이 없으면 baseDemand입니다.
export function getDemandObservation() {
  const mu = simState.turn > 0
    ? getScenarioMean(simState.turn, simState.scenario, simState.baseDemand)
    : simState.baseDemand;
  return {
    seed: simState.seed,
    dist: simState.demandDist,
    cv: simState.demandCV,
    mu,
    theoreticalCv: mu > 0 ? 1 / Math.sqrt(mu) : null,
    realized: summarizeDemandStats(simState.demandStats)
  };
}

function receiveDuePackets(pipeKey, turn, nodeObj) {
  const pipe = simState.pipelines[pipeKey] || [];
  let arrivedQty = 0;
  let ltWeighted = 0;
  const remaining = [];
  for (const pkt of pipe) {
    if (pkt.arrivalTurn <= turn) {
      arrivedQty += pkt.qty;
      ltWeighted += pkt.qty * Math.max(1, turn - pkt.sentTurn);
    } else {
      remaining.push(pkt);
    }
  }
  simState.pipelines[pipeKey] = remaining;
  if (arrivedQty > 0 && nodeObj) {
    nodeObj.actualLT = +(nodeObj.actualLT * LEAD_TIME.emaPrevious + (ltWeighted / arrivedQty) * LEAD_TIME.emaObserved).toFixed(1);
  }
  return arrivedQty;
}

function dispatchPacket(pipeKey, qty, turn, ltTurns) {
  if (qty <= 0) return;
  const effLT = Math.max(LEAD_TIME.minTurns, Math.round(ltTurns));
  if (!simState.pipelines[pipeKey]) simState.pipelines[pipeKey] = [];
  simState.pipelines[pipeKey].push({
    qty,
    sentTurn: turn,
    arrivalTurn: turn + effLT
  });
}

export function isNodeBypassed(nodeId) {
  return Array.isArray(simState.bypassNodes) && simState.bypassNodes.includes(nodeId);
}

export function setWholesalerBypass(enabled) {
  const next = Boolean(enabled);
  const current = isNodeBypassed('WHOLESALER');
  if (next === current) return next;
  if (next) {
    simState.bypassNodes = [...new Set([...(simState.bypassNodes || []), 'WHOLESALER'])];
    if (simState.nodes.WHOLESALER) {
      simState.nodes.WHOLESALER.oh = 0;
      simState.nodes.WHOLESALER.backlog = 0;
      simState.nodes.WHOLESALER.plannedLT = 0;
      simState.nodes.WHOLESALER.holdCost = 0;
      simState.nodes.WHOLESALER.boCost = 0;
    }
    simState.pipelines.DC_TO_WH = [];
    if (simState.selectedNodeId === 'WHOLESALER') {
      simState.selectedNodeId = 'DISTRIBUTOR';
    }
  } else {
    simState.bypassNodes = (simState.bypassNodes || []).filter((id) => id !== 'WHOLESALER');
    const model = getSupplyChainModel(simState.modelId);
    const defaults = { ...DEFAULT_NODE_CONFIG.WHOLESALER, ...((model.nodes && model.nodes.WHOLESALER) || {}) };
    if (simState.nodes.WHOLESALER) {
      simState.nodes.WHOLESALER.oh = defaults.initOH;
      simState.nodes.WHOLESALER.plannedLT = defaults.plannedLT;
      simState.nodes.WHOLESALER.actualLT = defaults.plannedLT;
      simState.nodes.WHOLESALER.safetyStock = defaults.safetyStock;
      simState.nodes.WHOLESALER.holdCost = defaults.holdCost;
      simState.nodes.WHOLESALER.boCost = defaults.boCost;
    }
  }
  return next;
}

export function applyDcCenterType(centerTypeId) {
  const preset = applyDcCenterTypePreset(simState.dcMetrics, centerTypeId, { enableOps: true });
  if (!preset) return null;
  if (simState.nodes && simState.nodes.DISTRIBUTOR) {
    const cdPct = simState.dcMetrics.crossDockRate / 100;
    const dcBufMult = Math.max(DC.bufferFloor, 1 - cdPct * DC.bufferCrossDockWeight);
    simState.dcMetrics.effectiveBuffer = Math.round(simState.nodes.DISTRIBUTOR.safetyStock * dcBufMult);
  }
  simState.dcMetrics.fcPickCapa = simState.dcMetrics.agvAutomation ? 110 : 65;
  return preset;
}

export function setFactoryShiftHours(hours) {
  simState.facMetrics.shiftHours = normalizeShiftHours(hours);
  syncFactoryDerived();
  return simState.facMetrics.shiftHours;
}

export function updateFinanceConfig(patch = {}) {
  const cfg = simState.finConfig;
  const clampNum = (val, min, max, fallback) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  };
  if (patch.unitPrice !== undefined) cfg.unitPrice = clampNum(patch.unitPrice, 1, 10000, cfg.unitPrice);
  if (patch.rawUnitCost !== undefined) cfg.rawUnitCost = clampNum(patch.rawUnitCost, 0, 5000, cfg.rawUnitCost);
  if (patch.transportUnitCost !== undefined) cfg.transportUnitCost = clampNum(patch.transportUnitCost, 0, 500, cfg.transportUnitCost);
  if (patch.transportFixedCost !== undefined) cfg.transportFixedCost = clampNum(patch.transportFixedCost, 0, 5000, cfg.transportFixedCost);
  if (patch.dailyFixedOpex !== undefined) cfg.dailyFixedOpex = clampNum(patch.dailyFixedOpex, 0, 100000, cfg.dailyFixedOpex);
  if (patch.initialCash !== undefined) cfg.initialCash = clampNum(patch.initialCash, 0, 10000000, cfg.initialCash);
  if (patch.arDays !== undefined) cfg.arDays = Math.round(clampNum(patch.arDays, 0, 60, cfg.arDays));
  if (patch.apDays !== undefined) cfg.apDays = Math.round(clampNum(patch.apDays, 0, 60, cfg.apDays));
  if (patch.tariffRate !== undefined) cfg.tariffRate = clampNum(patch.tariffRate, 0, 100, cfg.tariffRate);

  if (simState.finance) {
    simState.finance.bepDailyUnits = computeBepDailyUnits(cfg);
    if (simState.turn === 0) {
      simState.finance.cashBalance = cfg.initialCash;
      simState.finance.minCashBalance = cfg.initialCash;
    }
  }
  return cfg;
}

export function applySupplyChainModel(modelId) {
  const model = getSupplyChainModel(modelId);
  simState.modelId = model.id;
  simState.bypassNodes = [...(model.bypassNodes || [])];

  // Reset metrics to base defaults, then apply model-specific overrides
  Object.assign(simState.rawMetrics, INITIAL_RAW_METRICS, (model.metrics && model.metrics.raw) || {});
  Object.assign(simState.supMetrics, INITIAL_SUP_METRICS, (model.metrics && model.metrics.sup) || {});
  Object.assign(simState.dcMetrics, INITIAL_DC_METRICS, (model.metrics && model.metrics.dc) || {});
  Object.assign(simState.whMetrics, INITIAL_WH_METRICS, (model.metrics && model.metrics.wh) || {});
  Object.assign(simState.retMetrics, INITIAL_RET_METRICS, (model.metrics && model.metrics.ret) || {});
  simState.facMetrics.shiftHours = normalizeShiftHours(
    (model.metrics && model.metrics.fac && model.metrics.fac.shiftHours) || INITIAL_FAC_METRICS.shiftHours
  );
  simState.finConfig = getIndustryFinancePreset(model.id);

  simState.posSharing = Boolean(model.run && model.run.posSharing);
  simState.facMetrics.processOpen = Boolean(model.run && model.run.processOpen);

  initSim(false);
  if (isNodeBypassed(simState.selectedNodeId)) {
    simState.selectedNodeId = 'DISTRIBUTOR';
  }
  return model;
}

export function initSim(preserveSettings = true) {
  const model = getSupplyChainModel(simState.modelId);
  simState.bypassNodes = [...(model.bypassNodes || [])];
  const prevCfg = {};
  if (preserveSettings && Object.keys(simState.nodes).length > 0) {
    NODE_IDS.forEach((id) => {
      const node = simState.nodes[id];
      prevCfg[id] = {
        plannedLT: node.plannedLT,
        safetyStock: node.safetyStock,
        batchSize: node.batchSize,
        trackOO: node.trackOO
      };
    });
  }

  simState.turn = 0;
  simState.running = false;
  simState.lastDemand = simState.baseDemand;
  simState.totalCost = 0;

  NODE_IDS.forEach((id) => {
    const modelNode = (model.nodes && model.nodes[id]) || {};
    const defaults = { ...DEFAULT_NODE_CONFIG[id], ...modelNode };
    const kept = prevCfg[id] || defaults;
    const bypassed = isNodeBypassed(id);
    simState.nodes[id] = {
      id,
      oh: bypassed ? 0 : defaults.initOH,
      backlog: 0,
      plannedLT: bypassed ? 0 : kept.plannedLT,
      actualLT: bypassed ? 0 : kept.plannedLT,
      safetyStock: bypassed ? 0 : kept.safetyStock,
      batchSize: kept.batchSize,
      trackOO: kept.trackOO,
      holdCost: bypassed ? 0 : defaults.holdCost,
      boCost: bypassed ? 0 : defaults.boCost,
      lastOrder: bypassed ? 0 : RESET.flowQty,
      lastIncomingOrder: bypassed ? 0 : RESET.flowQty,
      lastShipped: bypassed ? 0 : RESET.flowQty,
      lastArrived: bypassed ? 0 : RESET.flowQty,
      manualOrder: null,
      costAcc: 0,
      demandAcc: 0,
      fulfilledAcc: 0
    };
  });

  simState.pipelines = createWarmupPipelines();
  if (isNodeBypassed('WHOLESALER')) {
    simState.pipelines.DC_TO_WH = [];
  }

  simState.rawMetrics.pendingQueue = 0;
  simState.rawMetrics.lastRequested = RESET.flowQty;
  simState.rawMetrics.lastDispatched = RESET.flowQty;
  simState.rawMetrics.expediteCostAcc = 0;
  simState.rawMetrics.utilPct = Math.min(100, Math.round((RESET.flowQty / Math.max(1, simState.rawMetrics.dailyCapa)) * 100));

  simState.supMetrics.discountSavedAcc = 0;
  simState.supMetrics.onTimeOrders = 0;
  simState.supMetrics.totalOrders = 0;
  simState.supMetrics.lastBatchSurge = 0;

  simState.facMetrics.overtimeCostAcc = 0;
  simState.facMetrics.smedCostAcc = 0;
  simState.facMetrics.rmStock = INITIAL_FAC_METRICS.rmStock;
  simState.facMetrics.wip = INITIAL_FAC_METRICS.wip;
  simState.facMetrics.lastProd = RESET.factoryLastProd;
  simState.facMetrics.starvationLast = 0;
  simState.facMetrics.starvationAcc = 0;
  recalcFactoryOEE();
  // 공정 파라미터(시간·속도·인원·고장·불량)와 오픈 여부는 레버처럼 유지합니다.
  // 런타임(재공 버퍼, 고장 카운터, 공정 비용)만 되돌립니다. 꺼져 있으면 생산식은 그대로입니다.
  resetProcessRuntime(simState.facMetrics);

  simState.dcMetrics.lastCrossDocked = RESET.dcLastCrossDocked;
  simState.dcMetrics.effectiveBuffer = Math.round(
    simState.nodes.DISTRIBUTOR.safetyStock * (1 - simState.dcMetrics.crossDockRate / DC.initBufferDivisor)
  );
  simState.dcMetrics.sameDayOrders = 0;
  simState.dcMetrics.sameDayFulfilled = 0;
  simState.dcMetrics.fcAutoCostAcc = 0;
  simState.dcMetrics.fcPickCapa = simState.dcMetrics.agvAutomation ? 110 : 65;
  resetWarehouseRuntime(simState.dcMetrics);

  simState.whMetrics.accumDemand = 0;
  simState.whMetrics.lastOrderBatch = RESET.flowQty;
  simState.whMetrics.lastArrivalQty = RESET.flowQty;
  simState.whMetrics.activityMult = RESET.wholesalerActivity;

  simState.retMetrics.lastLostSales = 0;
  simState.retMetrics.lostSalesAcc = 0;
  simState.retMetrics.lostSalesCostAcc = 0;

  simState.finance = createFinanceState(simState.finConfig);

  simState.history = createHistory();

  // 시드·CV·분포는 시나리오처럼 유지합니다. 난수 수열과 실측 통계만 다시 시작합니다.
  simState.seed = normalizeSeed(simState.seed);
  simState.demandCV = normalizeDemandCv(simState.demandCV);
  if (simState.demandDist !== 'poisson') simState.demandDist = 'normal';
  simState.rng = mulberry32(simState.seed);
  // 수요 수열과 분리된 공정 난수. 모드가 꺼져 있으면 이 스트림은 소비하지 않습니다.
  simState.processRng = mulberry32(deriveProcessSeed(simState.seed));
  simState.demandStats = { n: 0, sum: 0, sumSq: 0 };
}

export function advanceTurn() {
  simState.turn += 1;
  const t = simState.turn;
  const sup = simState.nodes.SUPPLIER;
  const fac = simState.nodes.FACTORY;
  const dc = simState.nodes.DISTRIBUTOR;
  const wh = simState.nodes.WHOLESALER;
  const ret = simState.nodes.RETAILER;

  if (simState.facMetrics.processOpen) refreshOpenProcessMetrics(simState.facMetrics);
  else recalcFactoryOEE();

  // 1. 도착 예정 턴이 된 화물 입고
  const supArr = receiveDuePackets('RAW_IN', t, sup);
  sup.oh += supArr;
  sup.lastArrived = supArr;

  const facRmArr = receiveDuePackets('SUP_TO_FAC', t, fac);
  simState.facMetrics.rmStock += facRmArr;
  fac.lastArrived = facRmArr;

  const dcArr = receiveDuePackets('FAC_TO_DC', t, dc);
  dc.lastArrived = dcArr;
  const unload = processInboundUnloading(simState.dcMetrics, dcArr);
  const effectiveDcArr = simState.dcMetrics.warehouseOpsOpen ? unload.unloaded : dcArr;
  if (!simState.dcMetrics.warehouseOpsOpen) {
    simState.dcMetrics.lastUnloaded = dcArr;
    simState.dcMetrics.inboundDockQueue = 0;
  }
  const cdPct = simState.dcMetrics.crossDockRate / 100;
  const dcCrossQty = Math.round(effectiveDcArr * cdPct);
  const dcPutawayQty = effectiveDcArr - dcCrossQty;
  dc.oh += dcPutawayQty;
  simState.dcMetrics.lastCrossDocked = dcCrossQty;

  const whArr = receiveDuePackets('DC_TO_WH', t, wh);
  wh.oh += whArr;
  wh.lastArrived = whArr;
  simState.whMetrics.lastArrivalQty = whArr;

  const retArr = receiveDuePackets('WH_TO_RET', t, ret);
  ret.oh += retArr;
  ret.lastArrived = retArr;

  // 2. 소매 수요. 못 채운 수량은 이탈과 이월로 나뉩니다.
  // 난수는 getCustomerDemand 안에서만 소비합니다.
  const demand = getCustomerDemand(
    t,
    simState.scenario,
    simState.baseDemand,
    simState.demandCV,
    simState.demandDist,
    simState.rng
  );
  simState.lastDemand = demand;
  const demandStats = simState.demandStats;
  demandStats.n += 1;
  demandStats.sum += demand;
  demandStats.sumSq += demand * demand;
  ret.lastIncomingOrder = demand;
  ret.demandAcc += demand;

  const retAvail = ret.oh;
  const retNeed = demand + ret.backlog;
  const retSold = Math.min(retAvail, retNeed);
  ret.oh -= retSold;
  ret.lastShipped = retSold;
  ret.fulfilledAcc += Math.min(demand, retSold);

  const retUnmet = Math.max(0, retNeed - retSold);
  const shortage = splitRetailShortage(retUnmet, simState.retMetrics.lostSalesRate);
  const lostNow = shortage.lost;
  ret.backlog = shortage.backlog;
  simState.retMetrics.lastLostSales = lostNow;
  simState.retMetrics.lostSalesAcc += lostNow;
  const lsCost = lostSalesCost(lostNow);
  simState.retMetrics.lostSalesCostAcc += lsCost;
  ret.costAcc += lsCost;

  // 3. 아래 단계에서 위 단계로 발주
  const forecastD = simState.posSharing
    ? (demand * POS_FORECAST.demandWeight + simState.baseDemand * POS_FORECAST.baseWeight)
    : null;

  function computeOrder(node, observedD, extraLT = 0, ssMult = 1.0, stock = null) {
    return computeOrderUpTo(node, observedD, {
      forecastDemand: forecastD,
      extraLeadTime: extraLT,
      safetyMultiplier: ssMult,
      mode: simState.mode,
      selectedNodeId: simState.selectedNodeId,
      onOrderQty: node.trackOO ? getNodeOO(node.id) : 0,
      onHand: stock ? stock.onHand : null,
      backlog: stock ? stock.backlog : null
    });
  }

  const whBypassed = isNodeBypassed('WHOLESALER');
  const retOrder = computeOrder(ret, demand);
  ret.lastOrder = retOrder;

  let whOrder = 0;
  const wm = simState.whMetrics;
  if (whBypassed) {
    // D2C 직배송 모드: 도매상 생략(Pass-through) — 소매 발주가 풀필먼트(DC)로 직접 전달
    wh.oh = 0;
    wh.backlog = 0;
    wh.lastIncomingOrder = retOrder;
    wh.lastOrder = retOrder;
    whOrder = retOrder;
    wm.accumDemand = 0;
    wm.lastOrderBatch = retOrder;
    wm.activityMult = WH_ACTIVITY.idle;
  } else {
    wh.lastIncomingOrder = retOrder;
    wh.demandAcc += retOrder;
    const whNeed = retOrder + wh.backlog;
    const whShip = Math.min(wh.oh, whNeed);
    wh.oh -= whShip;
    wh.backlog = whNeed - whShip;
    wh.lastShipped = whShip;
    wh.fulfilledAcc += Math.min(retOrder, whShip);
    dispatchPacket('WH_TO_RET', whShip, t, wh.plannedLT);

    wm.accumDemand += retOrder;
    if (t % wm.reviewPeriod === 0) {
      const avgD = wm.accumDemand / wm.reviewPeriod;
      whOrder = computeOrder(wh, avgD, wm.reviewPeriod - 1);
      wm.accumDemand = 0;
      wm.lastOrderBatch = whOrder;
    }
    wh.lastOrder = whOrder;
    wm.activityMult = whArr > WH_ACTIVITY.busyArrivalQty
      ? WH_ACTIVITY.busy
      : (whOrder > 0 ? WH_ACTIVITY.ordering : WH_ACTIVITY.idle);
  }

  dc.lastIncomingOrder = whOrder;
  dc.demandAcc += whOrder;
  const dcNeed = whOrder + dc.backlog;
  const isD2cFc = simState.modelId === 'd2c';
  const fcCapa = isD2cFc
    ? (simState.dcMetrics.agvAutomation ? 110 : 65)
    : Number.POSITIVE_INFINITY;
  simState.dcMetrics.fcPickCapa = isD2cFc ? fcCapa : 110;
  const dockCap = simState.dcMetrics.warehouseOpsOpen
    ? simState.dcMetrics.handlingCapa
    : Number.POSITIVE_INFINITY;
  const rawCapNeed = Math.min(dcNeed, fcCapa);
  const dcEffectiveNeed = Math.min(rawCapNeed, dockCap);
  simState.dcMetrics.outboundDockBlocked = simState.dcMetrics.warehouseOpsOpen
    ? Math.max(0, rawCapNeed - dcEffectiveNeed)
    : 0;

  const dcCrossShip = Math.min(dcCrossQty, dcEffectiveNeed);
  const dcRemCross = dcCrossQty - dcCrossShip;
  dc.oh += dcRemCross;
  const dcStorageShip = Math.min(dc.oh, dcEffectiveNeed - dcCrossShip);
  dc.oh -= dcStorageShip;
  const dcTotalShip = dcCrossShip + dcStorageShip;
  dc.backlog = dcNeed - dcTotalShip;
  dc.lastShipped = dcTotalShip;
  dc.fulfilledAcc += Math.min(whOrder, dcTotalShip);
  let turnWhOpsCost = 0;
  let turnSpoilageCost = 0;
  if (simState.dcMetrics.warehouseOpsOpen) {
    const extraWhCost = evaluateStorageAndDockCosts(
      simState.dcMetrics,
      dc.oh,
      effectiveDcArr,
      dcTotalShip
    );
    turnWhOpsCost += unload.demurrageCost + extraWhCost;
    dc.costAcc += unload.demurrageCost + extraWhCost;
  } else {
    simState.dcMetrics.lastOverflow = 0;
  }
  if (simState.dcMetrics.spoilageRate > 0) {
    const spoil = applyColdchainSpoilage(simState.dcMetrics, dc.oh);
    if (spoil.spoiled > 0) {
      dc.oh = Math.max(0, dc.oh - spoil.spoiled);
      dc.costAcc += spoil.cost;
      turnSpoilageCost += spoil.cost;
    }
  } else {
    simState.dcMetrics.lastSpoiled = 0;
  }
  if (isD2cFc) {
    simState.dcMetrics.sameDayOrders += whOrder;
    simState.dcMetrics.sameDayFulfilled += Math.min(whOrder, dcTotalShip);
    if (simState.dcMetrics.agvAutomation) {
      const autoCost = 18;
      simState.dcMetrics.fcAutoCostAcc += autoCost;
      dc.costAcc += autoCost;
      turnWhOpsCost += autoCost;
    }
  }
  const dcOutPipe = whBypassed ? 'WH_TO_RET' : 'DC_TO_WH';
  if (dcCrossShip > 0) {
    dispatchPacket(dcOutPipe, dcCrossShip, t, Math.max(LEAD_TIME.minTurns, dc.plannedLT - DC.crossDockLtSaved));
  }
  if (dcStorageShip > 0) {
    dispatchPacket(dcOutPipe, dcStorageShip, t, dc.plannedLT);
  }
  if (whBypassed) {
    wh.lastShipped = dcTotalShip;
    wh.lastArrived = dcTotalShip;
  }
  const dcBufMult = Math.max(DC.bufferFloor, 1 - cdPct * DC.bufferCrossDockWeight);
  simState.dcMetrics.effectiveBuffer = Math.round(dc.safetyStock * dcBufMult);
  const dcOrder = computeOrder(dc, whOrder || simState.baseDemand, 0, dcBufMult);
  dc.lastOrder = dcOrder;

  // 공장: 완제품 생산 후 물류센터로 출고
  fac.lastIncomingOrder = dcOrder;
  fac.demandAcc += dcOrder;
  const fm = simState.facMetrics;
  const fgTarget = dcOrder + fac.backlog + fac.safetyStock;
  let prodReq = Math.max(0, fgTarget - fac.oh);
  if (prodReq > 0 && fm.lotSize > FACTORY.lotRoundAbove) {
    prodReq = Math.ceil(prodReq / fm.lotSize) * fm.lotSize;
  }
  // 공정 오픈 모드가 꺼져 있으면 아래 블랙박스 식을 그대로 씁니다.
  // 켜져 있으면 포장 양품만 완제품이 되고, 수요 난수는 소비하지 않습니다.
  let actualProd;
  let turnMfgCost = 0;
  if (fm.processOpen) {
    if (typeof simState.processRng !== 'function') {
      simState.processRng = mulberry32(deriveProcessSeed(simState.seed));
    }
    const lineCost = runOpenFactoryLine(fm, prodReq, simState.processRng);
    actualProd = fm.lastProd;
    fac.oh += actualProd;
    if (lineCost > 0) {
      fm.processCostAcc += lineCost;
      fac.costAcc += lineCost;
      turnMfgCost += lineCost;
    }
  } else {
    const capaBound = Math.min(prodReq, fm.effCapa);
    actualProd = Math.min(capaBound, fm.rmStock);
    const starvation = Math.max(0, capaBound - fm.rmStock);
    fm.rmStock -= actualProd;
    fm.lastProd = actualProd;
    fm.starvationLast = starvation;
    fm.starvationAcc += starvation;
    fac.oh += actualProd;

    const wipDrain = fm.overtime ? FACTORY.wipDrainOvertime : FACTORY.wipDrainNormal;
    fm.wip = Math.max(
      FACTORY.minWip,
      Math.round(fm.wip * (1 - wipDrain) + actualProd * FACTORY.wipFromProd + fm.setupLossPct * FACTORY.wipFromSetup)
    );
  }

  const facNeed = dcOrder + fac.backlog;
  const facShip = Math.min(fac.oh, facNeed);
  fac.oh -= facShip;
  fac.backlog = facNeed - facShip;
  fac.lastShipped = facShip;
  fac.fulfilledAcc += Math.min(dcOrder, facShip);
  dispatchPacket('FAC_TO_DC', facShip, t, fac.plannedLT);

  if (fm.overtime) {
    const otCost = FACTORY.overtimeFixedCost + actualProd * FACTORY.overtimeUnitCost;
    fm.overtimeCostAcc += otCost;
    fac.costAcc += otCost;
    turnMfgCost += otCost;
  }
  if (fm.smedEnabled) {
    fm.smedCostAcc = (fm.smedCostAcc || 0) + OEE.smedCostPerTurn;
    fac.costAcc += OEE.smedCostPerTurn;
    turnMfgCost += OEE.smedCostPerTurn;
  }

  // 원자재 발주. 보유는 완제품 oh가 아니라 원자재 rmStock입니다.
  // 재고위치 = rmStock + 운송 중 원자재(SUP_TO_FAC). trackOO가 꺼지면 운송 중은 포함하지 않습니다.
  // 완제품 미납은 여기서 빼지 않습니다. 그 수량은 생산 목표에만 있고, 원자재 부족이 아닙니다.
  // 목표 재고, 배치, MOQ, 수동 발주는 다른 단계의 order-up-to와 같습니다.
  let facRmOrder = computeOrder(fac, dcOrder || simState.baseDemand, 0, 1, {
    onHand: fm.rmStock,
    backlog: 0
  });
  facRmOrder = roundUpToMoq(facRmOrder, simState.supMetrics.moq);
  fac.lastOrder = facRmOrder;

  sup.lastIncomingOrder = facRmOrder;
  sup.demandAcc += facRmOrder;
  simState.supMetrics.totalOrders += 1;
  const supNeed = facRmOrder + sup.backlog;
  const disruptCap = simState.disruption ? Math.round(supNeed * DISRUPTION.supplierShipFraction) : supNeed;
  const supShip = Math.min(sup.oh, disruptCap);
  sup.oh -= supShip;
  sup.backlog = supNeed - supShip;
  sup.lastShipped = supShip;
  sup.fulfilledAcc += Math.min(facRmOrder, supShip);
  if (supShip >= facRmOrder) simState.supMetrics.onTimeOrders += 1;

  if (facRmOrder >= simState.supMetrics.qtyDiscountThreshold) {
    simState.supMetrics.discountSavedAcc += Math.round(facRmOrder * SUPPLIER.discountRate);
  }
  simState.supMetrics.lastBatchSurge = supShip >= Math.max(SUPPLIER.surgeFloorQty, simState.supMetrics.moq) ? supShip : 0;

  const supShipLT = sup.plannedLT + (simState.disruption ? DISRUPTION.supplierExtraLt : 0);
  dispatchPacket('SUP_TO_FAC', supShip, t, supShipLT);

  const supReplenish = computeOrder(sup, facRmOrder || simState.baseDemand);
  sup.lastOrder = supReplenish;

  // 외부 원자재 터미널: 통관 리드타임, 일일 처리량, 특송
  const rtm = simState.rawMetrics;
  rtm.lastRequested = supReplenish;
  const rawNeed = supReplenish + rtm.pendingQueue;
  const effRawCapa = simState.disruption
    ? Math.max(DISRUPTION.rawCapaMin, Math.round(rtm.dailyCapa * DISRUPTION.rawCapaFraction))
    : rtm.dailyCapa;
  const rawDispatched = Math.min(rawNeed, effRawCapa);
  rtm.pendingQueue = rawNeed - rawDispatched;
  rtm.lastDispatched = rawDispatched;
  rtm.utilPct = effRawCapa > 0 ? Math.min(100, Math.round((rawDispatched / effRawCapa) * 100)) : 0;

  let rawShipLT = sup.plannedLT + rtm.customsLT + (simState.disruption ? DISRUPTION.rawExtraLt : 0);
  let turnExpediteCost = 0;
  if (rtm.expedite) {
    rawShipLT = RAW.expediteLt;
    if (rawDispatched > 0) {
      turnExpediteCost = RAW.expediteFixedCost + rawDispatched * RAW.expediteUnitCost;
      rtm.expediteCostAcc += turnExpediteCost;
    }
  }
  dispatchPacket('RAW_IN', rawDispatched, t, rawShipLT);

  addInventoryCosts(simState);

  let turnHoldCost = 0;
  let turnBoPenalty = 0;
  NODE_IDS.forEach((id) => {
    const node = simState.nodes[id];
    turnHoldCost += node.oh * node.holdCost;
    turnBoPenalty += node.backlog * node.boCost;
  });
  stepFinanceTurn(simState, {
    unitsSold: ret.lastShipped,
    rawPurchased: rawDispatched,
    mfgCost: turnMfgCost,
    spoilageCost: turnSpoilageCost,
    holdCost: turnHoldCost,
    boPenalty: turnBoPenalty,
    whOpsCost: turnWhOpsCost,
    expediteCost: turnExpediteCost,
    lostSalesOpp: lostSalesCost(lostNow),
    legShipments: [rawDispatched, supShip, facShip, dcTotalShip, whBypassed ? 0 : wh.lastShipped]
  });

  const history = simState.history;
  history.turns.push(t);
  history.demand.push(demand);
  NODE_IDS.forEach((id) => {
    const node = simState.nodes[id];
    history.orders[id].push(node.lastOrder);
    history.oh[id].push(node.oh);
    history.bo[id].push(node.backlog);
    history.oo[id].push(getNodeOO(id));
    history.ship[id].push(node.lastShipped);
  });
  history.facProd.push(fm.lastProd);
  history.facCapa.push(fm.effCapa);
  history.facRm.push(fm.rmStock);
  history.facWip.push(fm.wip);
  history.dcCross.push(dcCrossShip);
  history.retLost.push(lostNow);
  history.rawReq.push(rtm.lastRequested);
  history.rawShip.push(rtm.lastDispatched);
  history.rawQueue.push(rtm.pendingQueue);
  history.rawOO.push(getPipeSum('RAW_IN'));
  history.finRev.push(Math.round(simState.finance.revenueAcc));
  history.finCost.push(Math.round(simState.finance.cogsAcc + simState.finance.opexAcc));
  history.finOpProfit.push(Math.round(simState.finance.operatingProfitAcc));
  history.finCash.push(Math.round(simState.finance.cashBalance));
  history.finInvVal.push(Math.round(simState.finance.inventoryValue));

  if (history.turns.length > HISTORY_LIMIT) {
    history.turns.shift();
    history.demand.shift();
    NODE_IDS.forEach((id) => {
      history.orders[id].shift();
      history.oh[id].shift();
      history.bo[id].shift();
      history.oo[id].shift();
      history.ship[id].shift();
    });
    history.facProd.shift();
    history.facCapa.shift();
    history.facRm.shift();
    history.facWip.shift();
    history.dcCross.shift();
    history.retLost.shift();
    history.rawReq.shift();
    history.rawShip.shift();
    history.rawQueue.shift();
    history.rawOO.shift();
    history.finRev.shift();
    history.finCost.shift();
    history.finOpProfit.shift();
    history.finCash.shift();
    history.finInvVal.shift();
  }
}
