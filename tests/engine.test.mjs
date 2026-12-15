import test from 'node:test';
import assert from 'node:assert/strict';

import { deriveProcessSeed, mulberry32, randn, poisson } from '../js/engine/rng.js';
import {
  normalizeSeed,
  normalizeDemandCv,
  getScenarioMean,
  getCustomerDemand,
  summarizeDemandStats
} from '../js/engine/demand.js';
import {
  computeOrderUpTo,
  roundUpToMoq,
  splitRetailShortage
} from '../js/engine/policies.js';
import {
  updateFactoryOee,
  lostSalesCost,
  formatFillRate,
  formatSupplierOtif,
  formatDcOccupancy,
  getNodeBullwhip,
  formatBullwhip
} from '../js/engine/kpi.js';
import {
  simState,
  initSim,
  advanceTurn,
  applySupplyChainModel,
  applyDcCenterType,
  setFactoryShiftHours,
  updateFinanceConfig,
  isNodeBypassed,
  setWholesalerBypass,
  repairFactoryStage
} from '../js/engine/simulation.js';
import {
  stageCapacity,
  processCostRates
} from '../js/engine/process.js';
import {
  NODE_IDS,
  DEMAND,
  LOST_SALES_UNIT_COST,
  OEE,
  PROCESS_OPEN,
  getNodeDisplayMeta,
  formatSimClock
} from '../js/config.js';
import {
  computeTaktAndBalance,
  computeUtilAndEfficiency,
  computeSixBigLosses,
  computeKingmanAnalysis,
  deriveFactoryKingman
} from '../js/engine/diagnostics.js';
import {
  processInboundUnloading,
  evaluateStorageAndDockCosts,
  refreshWarehouseMetrics
} from '../js/engine/warehouse.js';
import {
  buildDefenseStrategies,
  runStressTestMatrix
} from '../js/engine/stressTest.js';
import {
  COMPANY_BRIEF_EXAMPLES,
  parseCompanyBriefing,
  extractJsonFromGeminiResponse,
  requestGeminiDesign,
  testGeminiApiKey,
  buildAiLoopReport
} from '../js/engine/aiAdvisor.js';
import { captureSnapshot, buildHistoryCsv } from '../js/ui/snapshots.js';

test('rng: mulberry32 is deterministic for the same seed and deriveProcessSeed is non-zero', () => {
  const a = mulberry32(20261206);
  const b = mulberry32(20261206);
  for (let i = 0; i < 20; i += 1) {
    const va = a();
    const vb = b();
    assert.equal(va, vb);
    assert.ok(va >= 0 && va < 1);
  }
  assert.notEqual(deriveProcessSeed(0), 0);
  assert.notEqual(deriveProcessSeed(20261206), 20261206);
  assert.equal(poisson(mulberry32(1), 0), 0);
  assert.ok(Number.isFinite(randn(mulberry32(42))));
});

test('demand: normalization, scenario means, deterministic vs stochastic behavior', () => {
  assert.equal(normalizeSeed('not-a-number'), 20261206);
  assert.equal(normalizeSeed(123.9), 123);
  assert.equal(normalizeDemandCv(-1), 0);
  assert.equal(normalizeDemandCv(9), 0.5);
  assert.equal(normalizeDemandCv(0.16), 0.16);

  assert.equal(getScenarioMean(1, 'stable', 40), 40);
  assert.equal(getScenarioMean(5, 'step', 40), 40);
  assert.equal(getScenarioMean(6, 'step', 40), 40 + DEMAND.stepJump);

  // CV=0 + normal is deterministic without needing rng
  const d1 = getCustomerDemand(3, 'stable', 40, 0, 'normal', null);
  const d2 = getCustomerDemand(3, 'stable', 40, 0, 'normal', null);
  assert.equal(d1, d2);

  // Stochastic requires rng function
  assert.throws(() => getCustomerDemand(3, 'stable', 40, 0.2, 'normal', null));
  assert.throws(() => getCustomerDemand(3, 'stable', 40, 0, 'poisson', null));

  const s1 = getCustomerDemand(3, 'stable', 40, 0.2, 'normal', mulberry32(99));
  const s2 = getCustomerDemand(3, 'stable', 40, 0.2, 'normal', mulberry32(99));
  assert.equal(s1, s2);
  assert.ok(s1 >= 0);

  const stats = summarizeDemandStats({ n: 2, sum: 80, sumSq: 3250 });
  assert.equal(stats.n, 2);
  assert.equal(stats.mean, 40);
  assert.equal(stats.std, 5);
  assert.equal(stats.cv, 0.125);
});

test('policies: order-up-to, manual override in PLAY mode, MOQ, and retail shortage split', () => {
  const node = {
    id: 'RETAILER',
    plannedLT: 2,
    safetyStock: 40,
    batchSize: 10,
    oh: 50,
    backlog: 10,
    manualOrder: null
  };
  // target = 40*2 + 40 = 120; invPos = 50 + 20 - 10 = 60; raw = 60
  const qty = computeOrderUpTo(node, 40, {
    mode: 'OBSERVE',
    selectedNodeId: 'RETAILER',
    onOrderQty: 20
  });
  assert.equal(qty, 60);

  // PLAY manual override consumes manualOrder once
  node.manualOrder = 77;
  const manual = computeOrderUpTo(node, 40, {
    mode: 'PLAY',
    selectedNodeId: 'RETAILER',
    onOrderQty: 20
  });
  assert.equal(manual, 77);
  assert.equal(node.manualOrder, null);

  assert.equal(roundUpToMoq(0, 20), 0);
  assert.equal(roundUpToMoq(21, 20), 40);
  assert.deepEqual(splitRetailShortage(10, 30), { lost: 3, backlog: 7 });
});

test('kpi: factory OEE, fill rate, OTIF, occupancy, and bullwhip formatting', () => {
  const fm = {
    designCapa: 110,
    baseA: 90,
    baseP: 90,
    baseQ: 95,
    lotSize: 30,
    overtime: false
  };
  updateFactoryOee(fm);
  assert.ok(fm.oee > 0 && fm.oee <= 100);
  assert.ok(fm.effCapa > 0);
  const baseCapa = fm.effCapa;
  fm.overtime = true;
  updateFactoryOee(fm);
  assert.ok(fm.effCapa > baseCapa);

  assert.equal(lostSalesCost(5), 5 * LOST_SALES_UNIT_COST);
  assert.equal(formatFillRate({ demandAcc: 0, fulfilledAcc: 0 }), '100.0');
  assert.equal(formatFillRate({ demandAcc: 100, fulfilledAcc: 87 }), '87.0');
  assert.equal(formatSupplierOtif({ totalOrders: 10, onTimeOrders: 9 }), '90.0');
  assert.equal(formatDcOccupancy(160, 320), '50%');
  assert.equal(formatBullwhip(null), '—');
  assert.equal(formatBullwhip(1.5), '1.5x');
  assert.equal(getNodeBullwhip({ demand: [40, 40], orders: { RETAILER: [40, 40] } }, 'RETAILER'), null);
});

test('simulation: processOpen ON does not alter consumer demand sequence for same seed', () => {
  const runDemandSeq = (processOpen) => {
    simState.scenario = 'seasonal';
    simState.seed = 20261206;
    simState.demandCV = 0.2;
    simState.demandDist = 'normal';
    simState.posSharing = false;
    simState.disruption = false;
    simState.baseDemand = 40;
    simState.mode = 'OBSERVE';
    simState.facMetrics.processOpen = processOpen;
    initSim(false);
    simState.facMetrics.processOpen = processOpen;

    const seq = [];
    for (let i = 0; i < 30; i += 1) {
      advanceTurn();
      seq.push(simState.lastDemand);
    }
    return {
      seq,
      totalCost: simState.totalCost,
      turn: simState.turn,
      nodeCount: NODE_IDS.length
    };
  };

  const offRun = runDemandSeq(false);
  const onRun = runDemandSeq(true);

  assert.equal(offRun.turn, 30);
  assert.equal(onRun.turn, 30);
  assert.deepEqual(offRun.seq, onRun.seq);
  assert.ok(offRun.totalCost > 0);
  assert.ok(onRun.totalCost > 0);
});

test('snapshots: captureSnapshot and buildHistoryCsv produce valid outputs', () => {
  simState.scenario = 'stable';
  simState.seed = 20261206;
  simState.demandCV = 0;
  simState.demandDist = 'normal';
  initSim(false);
  advanceTurn();
  advanceTurn();

  const snap = captureSnapshot(simState);
  assert.equal(snap.turn, 2);
  assert.equal(snap.scenario, '안정');
  assert.ok(snap.fillRate.endsWith('%'));

  const csv = buildHistoryCsv(simState);
  assert.ok(csv.startsWith('\uFEFFTurn,Demand,'));
  const lines = csv.split('\r\n');
  assert.equal(lines.length, 3); // header + 2 turns
});

test('models: D2C model bypasses WHOLESALER with zero cost/OH and B2B enables processOpen', () => {
  applySupplyChainModel('d2c');
  assert.equal(simState.modelId, 'd2c');
  assert.equal(isNodeBypassed('WHOLESALER'), true);
  assert.equal(simState.posSharing, true);
  assert.equal(getNodeDisplayMeta('DISTRIBUTOR', 'd2c').short, '풀필먼트 FC');

  for (let i = 0; i < 15; i += 1) {
    advanceTurn();
  }
  assert.equal(simState.nodes.WHOLESALER.oh, 0);
  assert.equal(simState.nodes.WHOLESALER.backlog, 0);
  assert.equal(simState.nodes.WHOLESALER.costAcc, 0);
  assert.equal(simState.pipelines.DC_TO_WH.length, 0);
  assert.ok(simState.nodes.RETAILER.fulfilledAcc > 0);
  // D2C Fulfillment Center AGV automation & Same-Day SLA metrics
  assert.equal(simState.dcMetrics.agvAutomation, true);
  assert.equal(simState.dcMetrics.fcPickCapa, 110);
  assert.ok(simState.dcMetrics.sameDayOrders > 0);
  assert.ok(simState.dcMetrics.fcAutoCostAcc > 0);
  simState.dcMetrics.agvAutomation = false;
  advanceTurn();
  assert.equal(simState.dcMetrics.fcPickCapa, 65);

  applySupplyChainModel('b2b_mto');
  assert.equal(simState.facMetrics.processOpen, true);
  assert.equal(isNodeBypassed('WHOLESALER'), false);

  // Restore default traditional model
  applySupplyChainModel('traditional');
  assert.equal(simState.modelId, 'traditional');
  assert.equal(simState.facMetrics.processOpen, false);

  // Dynamic mid-stage bypass toggle in any model
  setWholesalerBypass(true);
  assert.equal(isNodeBypassed('WHOLESALER'), true);
  assert.equal(simState.nodes.WHOLESALER.oh, 0);
  setWholesalerBypass(false);
  assert.equal(isNodeBypassed('WHOLESALER'), false);
  assert.ok(simState.nodes.WHOLESALER.oh > 0);
});

test('clock: formatSimClock maps 1 Turn = 1 Day across intraday timelapse phases', () => {
  const c0 = formatSimClock(0, 0);
  assert.equal(c0.day, 1);
  assert.equal(c0.hhmm, '06:00');
  assert.equal(c0.phaseKey, 'dawn');

  const cNoon = formatSimClock(0, 0.25);
  assert.equal(cNoon.day, 1);
  assert.equal(cNoon.hhmm, '12:00');
  assert.equal(cNoon.phaseKey, 'day');

  const cSunset = formatSimClock(0, 0.5);
  assert.equal(cSunset.day, 1);
  assert.equal(cSunset.hhmm, '18:00');
  assert.equal(cSunset.phaseKey, 'sunset');

  const cMidnight = formatSimClock(0, 0.75);
  assert.equal(cMidnight.day, 1);
  assert.equal(cMidnight.hhmm, '00:00');
  assert.equal(cMidnight.phaseKey, 'night');

  const cNextDay = formatSimClock(1, 0);
  assert.equal(cNextDay.day, 2);
  assert.equal(cNextDay.hhmm, '06:00');
  assert.equal(cNextDay.phaseKey, 'dawn');
});

test('process: repairFactoryStage clears breakdown and charges emergency repair cost', () => {
  applySupplyChainModel('traditional');
  simState.facMetrics.processOpen = true;
  initSim(false);
  const stage = simState.facMetrics.stages.find((s) => s.id === 'ASSEMBLY');
  stage.downThisTurn = true;
  stage.downRemaining = 2;

  const prevCost = simState.totalCost;
  const cost = repairFactoryStage('ASSEMBLY');
  assert.equal(cost, PROCESS_OPEN.emergencyRepairCost);
  assert.equal(stage.downThisTurn, false);
  assert.equal(stage.downRemaining, 0);
  assert.equal(simState.totalCost, prevCost + PROCESS_OPEN.emergencyRepairCost);
});

test('warehouse: storage & dock handling ops enforce capacity, queue demurrage, and scaling', () => {
  applySupplyChainModel('traditional');
  const dm = simState.dcMetrics;
  assert.equal(dm.warehouseOpsOpen, false);

  // OFF mode is a complete no-op
  const offUnload = processInboundUnloading(dm, 150);
  assert.equal(offUnload.unloaded, 150);
  assert.equal(offUnload.queue, 0);
  assert.equal(evaluateStorageAndDockCosts(dm, 500, 150, 40), 0);

  // ON mode enforces dock bays, crew, mechanization, and slotting
  dm.warehouseOpsOpen = true;
  dm.dockBays = 2;
  dm.handlingCrew = 2;
  dm.mechanizedDock = false;
  dm.storagePolicy = 'fifo';
  assert.equal(refreshWarehouseMetrics(dm), 50);

  dm.mechanizedDock = true;
  dm.storagePolicy = 'slotting';
  assert.equal(refreshWarehouseMetrics(dm), 81);

  dm.mechanizedDock = false;
  dm.storagePolicy = 'fifo';
  dm.capacityMax = 120;
  refreshWarehouseMetrics(dm);

  const onUnload = processInboundUnloading(dm, 80);
  assert.equal(onUnload.unloaded, 50);
  assert.equal(onUnload.queue, 30);
  assert.ok(onUnload.demurrageCost > 0);

  const extraCost = evaluateStorageAndDockCosts(dm, 150, 50, 40);
  assert.equal(dm.lastOverflow, 30);
  assert.ok(dm.overflowCostAcc > 0);
  assert.ok(dm.handlingCostAcc > 0);
  assert.ok(extraCost > 0);

  // Simulation advanceTurn integrates warehouseOpsOpen cleanly
  initSim(false);
  simState.dcMetrics.warehouseOpsOpen = true;
  simState.dcMetrics.dockBays = 1;
  simState.dcMetrics.handlingCrew = 1;
  refreshWarehouseMetrics(simState.dcMetrics);
  for (let i = 0; i < 4; i += 1) {
    advanceTurn();
  }
  assert.ok(simState.dcMetrics.handlingCostAcc > 0);
});

test('smed: enabling SMED cuts setupLossPct by 55% and charges smedCostPerTurn', () => {
  applySupplyChainModel('traditional');
  initSim(false);
  const fm = simState.facMetrics;
  fm.lotSize = 20;
  fm.smedEnabled = false;
  updateFactoryOee(fm);
  const baselineSetup = fm.setupLossPct;
  assert.ok(baselineSetup > 0);

  fm.smedEnabled = true;
  updateFactoryOee(fm);
  assert.equal(fm.setupLossPct, Math.round(baselineSetup * OEE.smedSetupRetention));
  assert.ok(fm.setupLossPct < baselineSetup);

  const prevSmedAcc = fm.smedCostAcc;
  advanceTurn();
  assert.equal(fm.smedCostAcc, prevSmedAcc + OEE.smedCostPerTurn);

  fm.smedEnabled = false;
  updateFactoryOee(fm);
  assert.equal(fm.setupLossPct, baselineSetup);
});

test('diagnostics: Takt/Balance, Util vs Efficiency, 6 Big Losses Pareto, and Kingman formula', () => {
  applySupplyChainModel('traditional');
  initSim(false);
  advanceTurn();

  const takt = computeTaktAndBalance(simState);
  assert.equal(takt.stages.length, 5);
  assert.equal(takt.taktMin, +(PROCESS_OPEN.turnMinutes / takt.demand).toFixed(2));
  assert.ok(takt.balanceLossPct >= 0 && takt.balanceLossPct < 100);

  const ue = computeUtilAndEfficiency(simState);
  assert.ok(ue.utilizationPct >= 0 && ue.utilizationPct <= 100);
  assert.ok(ue.efficiencyPct >= ue.utilizationPct);

  const pareto = computeSixBigLosses(simState);
  assert.equal(pareto.items.length, 4);
  assert.ok(pareto.items[0].minutes >= pareto.items[1].minutes);
  assert.ok(Math.abs((pareto.productiveMin + pareto.totalLossMin) - pareto.plannedMin) < 0.05);

  // Week 12 lecture benchmark: ca=1, ce=1, u=10/11.76 (~0.8503), te=10, no breakdown -> Wq ≈ 56.8 min
  const bench = computeKingmanAnalysis({ ca: 1, ce: 1, u: 10 / 11.76, te: 10, mtbfMin: 0, mttrMin: 0 });
  assert.ok(bench.wqMin >= 55 && bench.wqMin <= 58, `expected ~56.8, got ${bench.wqMin}`);
  assert.equal(bench.curve.length, 9);

  const facK = deriveFactoryKingman(simState);
  assert.ok(facK.prescriptions.mttrHalf.wqMin < facK.current.wqMin);
  assert.ok(facK.prescriptions.leveled.wqMin < facK.current.wqMin);
  assert.ok(facK.prescriptions.moreOrders.wqMin > facK.current.wqMin);
});

test('dc center types & coldchain spoilage: archetypes switch cleanly and coldchain incurs spoilage', () => {
  applySupplyChainModel('traditional');
  initSim(false);
  assert.equal(simState.dcMetrics.warehouseOpsOpen, false);
  assert.equal(simState.dcMetrics.spoilageRate, 0);

  const dcPreset = applyDcCenterType('DISTRIBUTION_DC');
  assert.equal(dcPreset.id, 'DISTRIBUTION_DC');
  assert.equal(simState.dcMetrics.warehouseOpsOpen, true);
  assert.equal(simState.dcMetrics.crossDockRate, 65);
  assert.equal(simState.dcMetrics.capacityMax, 240);
  assert.equal(simState.dcMetrics.storagePolicy, 'slotting');

  const campPreset = applyDcCenterType('DELIVERY_CAMP');
  assert.equal(campPreset.id, 'DELIVERY_CAMP');
  assert.equal(simState.dcMetrics.crossDockRate, 85);
  assert.equal(simState.dcMetrics.capacityMax, 140);
  assert.equal(simState.dcMetrics.mechanizedDock, true);

  const fcPreset = applyDcCenterType('INTEGRATED_FC');
  assert.equal(fcPreset.id, 'INTEGRATED_FC');
  assert.equal(simState.dcMetrics.agvAutomation, true);

  // Coldchain model enables freshness spoilage on held DC OH
  applySupplyChainModel('coldchain');
  assert.equal(simState.dcMetrics.centerType, 'DISTRIBUTION_DC');
  assert.ok(simState.dcMetrics.spoilageRate > 0);
  for (let i = 0; i < 4; i += 1) {
    advanceTurn();
  }
  assert.ok(simState.dcMetrics.spoiledAcc > 0);
  assert.ok(simState.dcMetrics.spoilageCostAcc > 0);

  // Restore traditional default
  applySupplyChainModel('traditional');
  assert.equal(simState.dcMetrics.spoilageRate, 0);
});

test('shifts: 8h/16h/24h shift system scales capacity, labor cost, Takt, 6 Big Losses, and industry presets', () => {
  applySupplyChainModel('traditional');
  initSim(false);
  assert.equal(simState.facMetrics.shiftHours, 8);
  const stage = simState.facMetrics.stages[0];

  const cap8 = stageCapacity(stage, false, 8);
  const cap16 = stageCapacity(stage, false, 16);
  const cap24 = stageCapacity(stage, false, 24);
  assert.equal(cap8, 75);
  assert.equal(cap16, 150);
  assert.equal(cap24, 225);

  setFactoryShiftHours(8);
  const cost8 = processCostRates(simState.facMetrics).workerCost;
  const eff8 = simState.facMetrics.effCapa;
  const takt8 = computeTaktAndBalance(simState);
  const loss8 = computeSixBigLosses(simState);
  assert.equal(takt8.turnMin, 480);
  assert.equal(loss8.plannedMin, 480);

  setFactoryShiftHours(16);
  const cost16 = processCostRates(simState.facMetrics).workerCost;
  const eff16 = simState.facMetrics.effCapa;
  const takt16 = computeTaktAndBalance(simState);
  const loss16 = computeSixBigLosses(simState);
  assert.equal(cost16, cost8 * 2);
  assert.ok(eff16 >= eff8 * 2 - 1 && eff16 <= eff8 * 2 + 1);
  assert.equal(takt16.turnMin, 960);
  assert.equal(takt16.taktMin, +(960 / takt16.demand).toFixed(2));
  assert.equal(loss16.plannedMin, 960);

  setFactoryShiftHours(24);
  const cost24 = processCostRates(simState.facMetrics).workerCost;
  const takt24 = computeTaktAndBalance(simState);
  const loss24 = computeSixBigLosses(simState);
  assert.equal(cost24, cost8 * 3);
  assert.equal(takt24.turnMin, 1440);
  assert.equal(loss24.plannedMin, 1440);

  // Industry shift defaults
  applySupplyChainModel('d2c');
  assert.equal(simState.facMetrics.shiftHours, 16);
  applySupplyChainModel('coldchain');
  assert.equal(simState.facMetrics.shiftHours, 16);
  applySupplyChainModel('b2b_mto');
  assert.equal(simState.facMetrics.shiftHours, 24);
  applySupplyChainModel('global_import');
  assert.equal(simState.facMetrics.shiftHours, 8);
  applySupplyChainModel('traditional');
  assert.equal(simState.facMetrics.shiftHours, 8);
});

test('finance: P&L identities, DSO/DPO cash flow, tariff, BEP, and cash-out detection', () => {
  applySupplyChainModel('traditional');
  initSim(false);
  assert.equal(simState.finConfig.unitPrice, 48);
  assert.ok(simState.finance.bepDailyUnits > 0);

  for (let i = 0; i < 6; i += 1) {
    advanceTurn();
  }
  const fin = simState.finance;
  assert.ok(fin.revenueAcc > 0);
  assert.ok(Math.abs((fin.revenueAcc - fin.cogsAcc) - fin.grossProfitAcc) < 0.05);
  assert.ok(Math.abs((fin.grossProfitAcc - fin.opexAcc) - fin.operatingProfitAcc) < 0.05);
  assert.ok(fin.inventoryValue > 0);
  assert.equal(simState.history.finCash.length, 6);

  // Low initial cash + long AR triggers cash-out (bankruptcy) even with positive sales
  updateFinanceConfig({ initialCash: 500, arDays: 10, apDays: 0, dailyFixedOpex: 600 });
  initSim(true);
  for (let i = 0; i < 5; i += 1) {
    advanceTurn();
  }
  assert.ok(simState.finance.cashBalance < 0);
  assert.ok(simState.finance.cashOutTurn !== null && simState.finance.cashOutTurn >= 1);
  assert.equal(simState.finance.isBankrupt, true);

  // Industry finance presets
  applySupplyChainModel('global_import');
  assert.equal(simState.finConfig.tariffRate, 12);
  applySupplyChainModel('b2b_mto');
  assert.equal(simState.finConfig.unitPrice, 145);
  applySupplyChainModel('traditional');
  assert.equal(simState.finConfig.tariffRate, 0);
});

test('stressTest: batch matrix runs isolated without mutating live simState and computes thresholds', () => {
  applySupplyChainModel('traditional');
  initSim(false);
  advanceTurn();
  const liveTurnBefore = simState.turn;
  const liveOhBefore = simState.nodes.RETAILER.oh;

  const strats = buildDefenseStrategies('fast');
  assert.ok(strats.length >= 6);

  const res = runStressTestMatrix({
    modelId: 'traditional',
    scale: 'fast',
    horizonDays: 20,
    baseSeed: 20261216
  });

  // Live simState must be completely restored
  assert.equal(simState.turn, liveTurnBefore);
  assert.equal(simState.nodes.RETAILER.oh, liveOhBefore);

  // Statistical outputs & decision thresholds must be populated
  assert.equal(res.meta.totalRuns, res.meta.strategyCount * res.meta.crisisCount);
  assert.ok(res.summary.survivalRatePct >= 0 && res.summary.survivalRatePct <= 100);
  assert.ok(res.summary.profitP10 <= res.summary.profitP50 && res.summary.profitP50 <= res.summary.profitP90);
  assert.equal(res.histogram.length, 10);
  assert.equal(res.topDefenses.length, 5);
  assert.ok(res.decisionThresholds.bepDailyUnits > 0);
  assert.equal(res.decisionThresholds.checklist.length, 3);
});

test('aiAdvisor: parses natural-language company briefing and executes verified stress-test report', () => {
  const design = parseCompanyBriefing(COMPANY_BRIEF_EXAMPLES.cosmetics_d2c.text);
  assert.equal(design.modelId, 'd2c');
  assert.equal(design.finConfig.unitPrice, 52);
  assert.equal(design.finConfig.rawUnitCost, 15);
  assert.equal(design.finConfig.dailyFixedOpex, 580);
  assert.equal(design.finConfig.initialCash, 24000);
  assert.equal(design.finConfig.arDays, 2);
  assert.equal(design.finConfig.tariffRate, 10);
  assert.equal(design.baseDemand, 45);
  assert.equal(design.customCrises.length, 8);
  assert.equal(design.customStrategies.length, 12);

  const stress = runStressTestMatrix({
    modelId: design.modelId,
    finConfig: design.finConfig,
    baseDemandOverride: design.baseDemand,
    customCrises: design.customCrises,
    customStrategies: design.customStrategies,
    horizonDays: 20,
    baseSeed: 20261216
  });
  assert.equal(stress.meta.totalRuns, 96);

  const report = buildAiLoopReport(design, stress);
  assert.ok(['ok', 'warn', 'danger'].includes(report.verdict.level));
  assert.ok(report.bestDefense && report.bestDefense.label.length > 0);
  assert.ok(report.thresholds.bepDailyUnits > 0);
});

test('gemini client: strips thought parts & code fences, preserves null fields, and falls back across models', async () => {
  // 1. Thought part + markdown code fence JSON extraction
  const extracted = extractJsonFromGeminiResponse({
    candidates: [{
      content: {
        parts: [
          { thought: true, text: 'Let me think about the crises...' },
          { text: '```json\n{"modelId":"d2c","baseDemand":50}\n```' }
        ]
      }
    }]
  });
  assert.equal(extracted.modelId, 'd2c');
  assert.equal(extracted.baseDemand, 50);

  // 2. Model fallback (429 on 1st model -> 200 on 2nd model) + null field preservation
  let calls = 0;
  const mockFetch = async (url) => {
    calls += 1;
    if (calls === 1) {
      return { ok: false, status: 429, json: async () => ({ error: { message: 'Quota exceeded' } }) };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{
          content: {
            parts: [
              { thought: true, text: 'reasoning...' },
              {
                text: JSON.stringify({
                  modelId: 'd2c',
                  baseDemand: 55,
                  finConfig: { unitPrice: 60, rawUnitCost: null, dailyFixedOpex: '' },
                  architectNote: 'Gemini 맞춤 설계 완료',
                  extraCrises: [{ id: 'c1', name: '해상 운임 폭등', scenario: 'spike', cv: 0.3, rawMult: 1.3, transMult: 1.4, tariffAdd: 10, arAdd: 3, disrupt: true, ltAdd: 2, demandMult: 0.9 }]
                })
              }
            ]
          }
        }]
      })
    };
  };

  const gemDesign = await requestGeminiDesign('AIzaFakeTestKey', COMPANY_BRIEF_EXAMPLES.cosmetics_d2c.text, null, mockFetch);
  assert.equal(calls, 2);
  assert.equal(gemDesign.source, 'gemini-2.0-flash');
  assert.equal(gemDesign.finConfig.unitPrice, 60);
  assert.equal(gemDesign.finConfig.rawUnitCost, 15); // preserved from local parser instead of null
  assert.equal(gemDesign.aiCrisesNames[0], '해상 운임 폭등');

  const keyRes = await testGeminiApiKey('AIzaFakeTestKey', async () => ({
    ok: true,
    status: 200,
    json: async () => ({ candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] })
  }));
  assert.equal(keyRes.ok, true);
  assert.equal(keyRes.model, 'gemini-2.5-flash');
});
