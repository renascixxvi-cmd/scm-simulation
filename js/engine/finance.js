// 전 과정 기업 재무·손익(P&L)·현금흐름(Cash Flow) 순수 계산 엔진 (DOM/Three.js 비의존)
// 기존 SCM 운영 비용(node.costAcc, simState.totalCost)을 건드리지 않고 독립적으로 회계 지표를 누적합니다.

export function computeBepDailyUnits(cfg) {
  const unitPrice = Math.max(0.01, Number(cfg.unitPrice) || 48);
  const rawCost = Math.max(0, Number(cfg.rawUnitCost) || 14);
  const tariff = Math.max(0, Number(cfg.tariffRate) || 0) / 100;
  const landedRaw = rawCost * (1 + tariff);
  const transUnit = Math.max(0, Number(cfg.transportUnitCost) || 1.2);
  const fixedOpex = Math.max(0, Number(cfg.dailyFixedOpex) || 0);
  // 4개 주요 이동 구간 변동 운임 + 관세 포함 원재료 단가 기준 공헌이익
  const unitVarCost = landedRaw + transUnit * 4;
  const unitMargin = Math.max(0.5, unitPrice - unitVarCost);
  return Math.ceil(fixedOpex / unitMargin);
}

export function createFinanceState(finConfig) {
  const initialCash = Number(finConfig && finConfig.initialCash) || 25000;
  return {
    revenueAcc: 0,
    cogsAcc: 0,
    rawMatCostAcc: 0,
    mfgCostAcc: 0,
    transportCostAcc: 0,
    spoilageCostAcc: 0,
    grossProfitAcc: 0,
    fixedOpexAcc: 0,
    holdCostAcc: 0,
    boPenaltyAcc: 0,
    whOpsCostAcc: 0,
    expediteCostAcc: 0,
    opexAcc: 0,
    operatingProfitAcc: 0,
    lostSalesOppAcc: 0,

    cashBalance: initialCash,
    minCashBalance: initialCash,
    cashOutTurn: null,
    isBankrupt: false,
    arQueue: [],
    apQueue: [],
    arOutstanding: 0,
    apOutstanding: 0,
    inventoryValue: 0,
    cccDays: 0,
    bepDailyUnits: computeBepDailyUnits(finConfig || {}),

    last: {
      revenue: 0,
      rawCogs: 0,
      mfgCost: 0,
      transportCost: 0,
      spoilageCost: 0,
      cogs: 0,
      grossProfit: 0,
      fixedOpex: 0,
      holdCost: 0,
      boPenalty: 0,
      whOpsCost: 0,
      expediteCost: 0,
      opex: 0,
      operatingProfit: 0,
      lostSalesOpp: 0,
      cashInflow: 0,
      cashOutflow: 0,
      netCashFlow: 0
    }
  };
}

export function stepFinanceTurn(state, flows) {
  const cfg = state.finConfig;
  const fin = state.finance;
  if (!cfg || !fin) return;

  const t = state.turn;
  const unitsSold = Math.max(0, Number(flows.unitsSold) || 0);
  const rawPurchased = Math.max(0, Number(flows.rawPurchased) || 0);
  const landedRawUnit = Math.max(0, Number(cfg.rawUnitCost) || 0) * (1 + Math.max(0, Number(cfg.tariffRate) || 0) / 100);

  // 1. P&L (손익계산서)
  const revenue = +(unitsSold * Math.max(0, Number(cfg.unitPrice) || 0)).toFixed(2);
  const rawCogs = +(unitsSold * landedRawUnit).toFixed(2);
  const mfgCost = +(Math.max(0, Number(flows.mfgCost) || 0)).toFixed(2);
  const spoilageCost = +(Math.max(0, Number(flows.spoilageCost) || 0)).toFixed(2);

  const legShipments = Array.isArray(flows.legShipments) ? flows.legShipments : [];
  const transFixed = Math.max(0, Number(cfg.transportFixedCost) || 0);
  const transUnit = Math.max(0, Number(cfg.transportUnitCost) || 0);
  let transportCost = 0;
  for (let i = 0; i < legShipments.length; i += 1) {
    const qty = Math.max(0, Number(legShipments[i]) || 0);
    if (qty > 0) {
      transportCost += transFixed + qty * transUnit;
    }
  }
  transportCost = +transportCost.toFixed(2);

  const cogs = +(rawCogs + mfgCost + transportCost + spoilageCost).toFixed(2);
  const grossProfit = +(revenue - cogs).toFixed(2);

  const fixedOpex = +(Math.max(0, Number(cfg.dailyFixedOpex) || 0)).toFixed(2);
  const holdCost = +(Math.max(0, Number(flows.holdCost) || 0)).toFixed(2);
  const boPenalty = +(Math.max(0, Number(flows.boPenalty) || 0)).toFixed(2);
  const whOpsCost = +(Math.max(0, Number(flows.whOpsCost) || 0)).toFixed(2);
  const expediteCost = +(Math.max(0, Number(flows.expediteCost) || 0)).toFixed(2);
  const opex = +(fixedOpex + holdCost + boPenalty + whOpsCost + expediteCost).toFixed(2);

  const operatingProfit = +(grossProfit - opex).toFixed(2);
  const lostSalesOpp = +(Math.max(0, Number(flows.lostSalesOpp) || 0)).toFixed(2);

  // Cumulative P&L
  fin.revenueAcc = +(fin.revenueAcc + revenue).toFixed(2);
  fin.rawMatCostAcc = +(fin.rawMatCostAcc + rawCogs).toFixed(2);
  fin.mfgCostAcc = +(fin.mfgCostAcc + mfgCost).toFixed(2);
  fin.transportCostAcc = +(fin.transportCostAcc + transportCost).toFixed(2);
  fin.spoilageCostAcc = +(fin.spoilageCostAcc + spoilageCost).toFixed(2);
  fin.cogsAcc = +(fin.cogsAcc + cogs).toFixed(2);
  fin.grossProfitAcc = +(fin.grossProfitAcc + grossProfit).toFixed(2);
  fin.fixedOpexAcc = +(fin.fixedOpexAcc + fixedOpex).toFixed(2);
  fin.holdCostAcc = +(fin.holdCostAcc + holdCost).toFixed(2);
  fin.boPenaltyAcc = +(fin.boPenaltyAcc + boPenalty).toFixed(2);
  fin.whOpsCostAcc = +(fin.whOpsCostAcc + whOpsCost).toFixed(2);
  fin.expediteCostAcc = +(fin.expediteCostAcc + expediteCost).toFixed(2);
  fin.opexAcc = +(fin.opexAcc + opex).toFixed(2);
  fin.operatingProfitAcc = +(fin.operatingProfitAcc + operatingProfit).toFixed(2);
  fin.lostSalesOppAcc = +(fin.lostSalesOppAcc + lostSalesOpp).toFixed(2);

  // 2. Cash Flow (DSO 매출채권 회수 / DPO 매입채무 지급)
  const arDays = Math.max(0, Math.round(Number(cfg.arDays) || 0));
  const apDays = Math.max(0, Math.round(Number(cfg.apDays) || 0));

  if (revenue > 0) {
    fin.arQueue.push({ dueTurn: t + arDays, amount: revenue });
  }
  let cashInflow = 0;
  const nextAr = [];
  for (let i = 0; i < fin.arQueue.length; i += 1) {
    const item = fin.arQueue[i];
    if (item.dueTurn <= t) cashInflow += item.amount;
    else nextAr.push(item);
  }
  fin.arQueue = nextAr;
  cashInflow = +cashInflow.toFixed(2);
  fin.arOutstanding = +fin.arQueue.reduce((sum, it) => sum + it.amount, 0).toFixed(2);

  const rawPurchaseAmt = +(rawPurchased * landedRawUnit).toFixed(2);
  if (rawPurchaseAmt > 0) {
    fin.apQueue.push({ dueTurn: t + apDays, amount: rawPurchaseAmt });
  }
  let apPaid = 0;
  const nextAp = [];
  for (let i = 0; i < fin.apQueue.length; i += 1) {
    const item = fin.apQueue[i];
    if (item.dueTurn <= t) apPaid += item.amount;
    else nextAp.push(item);
  }
  fin.apQueue = nextAp;
  apPaid = +apPaid.toFixed(2);
  fin.apOutstanding = +fin.apQueue.reduce((sum, it) => sum + it.amount, 0).toFixed(2);

  const immediateCashOut = mfgCost + transportCost + fixedOpex + holdCost + boPenalty + whOpsCost + expediteCost;
  const cashOutflow = +(apPaid + immediateCashOut).toFixed(2);
  const netCashFlow = +(cashInflow - cashOutflow).toFixed(2);

  fin.cashBalance = +(fin.cashBalance + netCashFlow).toFixed(2);
  if (fin.cashBalance < fin.minCashBalance) {
    fin.minCashBalance = fin.cashBalance;
  }
  if (fin.cashBalance < 0 && fin.cashOutTurn === null) {
    fin.cashOutTurn = t;
  }
  fin.isBankrupt = fin.cashBalance < 0;

  // 3. Working Capital tied in Inventory & Cash Conversion Cycle (CCC)
  const nodes = state.nodes || {};
  const supOh = (nodes.SUPPLIER && nodes.SUPPLIER.oh) || 0;
  const rmStock = (state.facMetrics && state.facMetrics.rmStock) || 0;
  const facWip = (state.facMetrics && state.facMetrics.wip) || 0;
  const fgTotal = ((nodes.FACTORY && nodes.FACTORY.oh) || 0)
    + ((nodes.DISTRIBUTOR && nodes.DISTRIBUTOR.oh) || 0)
    + ((nodes.WHOLESALER && nodes.WHOLESALER.oh) || 0)
    + ((nodes.RETAILER && nodes.RETAILER.oh) || 0);
  fin.inventoryValue = +((supOh + rmStock) * landedRawUnit + (facWip + fgTotal) * (landedRawUnit * 1.35)).toFixed(2);

  const avgDailyCogs = Math.max(1, fin.cogsAcc / Math.max(1, t));
  const dio = Math.min(365, +(fin.inventoryValue / avgDailyCogs).toFixed(1));
  fin.cccDays = +(dio + arDays - apDays).toFixed(1);
  fin.bepDailyUnits = computeBepDailyUnits(cfg);

  fin.last = {
    revenue,
    rawCogs,
    mfgCost,
    transportCost,
    spoilageCost,
    cogs,
    grossProfit,
    fixedOpex,
    holdCost,
    boPenalty,
    whOpsCost,
    expediteCost,
    opex,
    operatingProfit,
    lostSalesOpp,
    cashInflow,
    cashOutflow,
    netCashFlow
  };
}
