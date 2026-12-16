/**
 * Cold Path — Live Finance & Unit Economics Engine
 * Separates real-time P&L (accrued profit) from Cashflow (T+2 PG settlement & scheduled outflows).
 */

import { FINANCE_CONSTANTS, SCHEDULED_OUTFLOWS, VENDING_DAILY_RENTAL_KRW } from '../config/stores.js';

export class FinanceEngine {
  /**
   * Seed realistic morning-to-11:30 baseline sales so the dashboard starts with meaningful P&L.
   */
  seedBaseline(stateStore, menuCatalog) {
    const startOfDayHours = (stateStore.simTimeSec % 86400) / 3600; // e.g., 11.5h
    const baselineOrders = {
      'store-1': 58, // Office morning rush already happened
      'store-2': 36, // University morning moderate
      'store-3': 22, // Apartment low-moderate
    };

    stateStore.getStoreList().forEach((st) => {
      const count = baselineOrders[st.id] || 20;
      for (let i = 0; i < count; i++) {
        const menu = menuCatalog[i % menuCatalog.length];
        this.recordOrder(st, menu, stateStore.simTimeSec - (count - i) * 180, false);
      }
      // Seed realistic morning vending sales (including abandonment saves at Store 1)
      const vSeeds = st.id === 'store-1' ? 9 : st.id === 'store-2' ? 7 : 6;
      for (let i = 0; i < vSeeds; i++) {
        const slot = st.vending.slots[i % st.vending.slots.length];
        if (slot) {
          this.recordVendingOrder(st, slot, stateStore.simTimeSec - (vSeeds - i) * 600, st.id === 'store-1' && i < 4);
        }
      }
      st.power.todayKwh = st.id === 'store-2' ? 14.5 : st.id === 'store-1' ? 10.2 : 9.8;
      this.recomputeStorePnl(st, startOfDayHours);
    });
  }

  recordOrder(store, menu, simTimeSec, logRecent = true) {
    const f = store.finance;
    const gross = menu.price;
    const netExVat = gross / (1 + FINANCE_CONSTANTS.VAT_RATE);
    const cardFee = gross * FINANCE_CONSTANTS.CARD_FEE_RATE;

    f.grossRevenue += gross;
    f.netRevenueExVat += netExVat;
    f.bomCost += menu.bomCost;
    f.cardFee += cardFee;
    f.orderCount += 1;
    // Card settlement enters T+2 accounts receivable (net of card fee)
    f.pendingSettlementAR += (gross - cardFee);

    if (logRecent) {
      f.recentOrders.unshift({
        simTimeSec,
        menuName: menu.name,
        price: gross,
        bomCost: menu.bomCost,
        margin: Math.round(netExVat - menu.bomCost - cardFee),
      });
      if (f.recentOrders.length > 15) f.recentOrders.pop();
    }
  }

  recordVendingOrder(store, slot, simTimeSec, isAbandonmentSave = false) {
    const f = store.finance;
    const gross = slot.price;
    const netExVat = gross / (1 + FINANCE_CONSTANTS.VAT_RATE);
    const cardFee = gross * FINANCE_CONSTANTS.CARD_FEE_RATE;

    f.grossRevenue += gross;
    f.netRevenueExVat += netExVat;
    f.bomCost += slot.cost;
    f.cardFee += cardFee;
    f.orderCount += 1;
    f.pendingSettlementAR += (gross - cardFee);

    f.vendingRevenue += gross;
    f.vendingCost += slot.cost;
    f.vendingOrderCount += 1;
    if (isAbandonmentSave) {
      f.abandonmentSavedRevenue += gross;
      f.abandonmentSavedCount += 1;
    }

    f.recentOrders.unshift({
      simTimeSec,
      menuName: `[자판기] ${slot.name}`,
      price: gross,
      bomCost: slot.cost,
      margin: Math.round(netExVat - slot.cost - cardFee),
    });
    if (f.recentOrders.length > 15) f.recentOrders.pop();
  }

  recordVendingWaste(store, slot, qty) {
    if (qty <= 0) return;
    store.finance.vendingWasteLoss += slot.cost * qty;
  }

  /**
   * Update continuous costs (electricity & prorated fixed cost) every simulation tick.
   */
  step(stateStore, dtSimSec) {
    const dtHours = dtSimSec / 3600;
    const elapsedDayHours = Math.max(0.5, (stateStore.simTimeSec % 86400) / 3600);

    stateStore.getStoreList().forEach((st) => {
      st.power.todayKwh += st.power.currentKw * dtHours;
      this.recomputeStorePnl(st, elapsedDayHours);
    });
  }

  recomputeStorePnl(store, elapsedDayHours) {
    const f = store.finance;
    f.electricityCost = store.power.todayKwh * FINANCE_CONSTANTS.POWER_KRW_PER_KWH;
    // Prorate daily fixed cost + vending machine daily rental across 24 hours
    f.vendingRentalCost = VENDING_DAILY_RENTAL_KRW * Math.min(1, elapsedDayHours / 24);
    f.proratedFixedCost = (store.config.dailyFixedCost + VENDING_DAILY_RENTAL_KRW) * Math.min(1, elapsedDayHours / 24);
    f.operatingProfit =
      f.netRevenueExVat -
      f.bomCost -
      f.cardFee -
      f.electricityCost -
      f.proratedFixedCost -
      f.vendingWasteLoss;

    // BEP achievement against full daily fixed cost + variable costs accrued so far
    const contributionMargin = f.netRevenueExVat - f.bomCost - f.cardFee - f.electricityCost;
    const dailyTarget = store.config.dailyFixedCost;
    f.bepAchievementPct = Math.max(0, Math.min(250, (contributionMargin / dailyTarget) * 100));
  }

  /**
   * Build 10-day cashflow forecast separating P&L from actual bank account movements.
   */
  getCashflowForecast(stateStore) {
    const stores = stateStore.getStoreList();
    const todayAR = stores.reduce((s, st) => s + st.finance.pendingSettlementAR, 0);
    const prevAR = stateStore.globalFinance.previousDaysAR;
    const startBal = stateStore.globalFinance.bankBalance;

    // Estimate daily net card inflow based on current run rate across 3 stores
    const elapsedHours = Math.max(2, (stateStore.simTimeSec % 86400) / 3600);
    const projectedDailyInflow = Math.max(420000, (todayAR / elapsedHours) * 16);

    const points = [];
    let runningBalance = startBal;

    for (let day = 0; day <= 10; day++) {
      let inflow = 0;
      let outflow = 0;
      const notes = [];

      if (day === 1) {
        inflow = Math.round(prevAR * 0.52);
        notes.push('전전일 카드매출 입금');
      } else if (day === 2) {
        inflow = Math.round(prevAR * 0.48 + todayAR);
        notes.push('전일·금일 카드매출 입금');
      } else if (day > 2) {
        inflow = Math.round(projectedDailyInflow);
      }

      SCHEDULED_OUTFLOWS.forEach((o) => {
        if (o.daysFromNow === day) {
          outflow += o.amount;
          notes.push(o.label);
        }
      });

      if (day > 0) {
        runningBalance = runningBalance + inflow - outflow;
      }

      points.push({
        day,
        label: day === 0 ? '오늘' : `D+${day}`,
        inflow,
        outflow,
        balance: Math.round(runningBalance),
        notes,
      });
    }

    return {
      currentBalance: startBal,
      totalUnsettledAR: Math.round(prevAR + todayAR),
      todayAccruedAR: Math.round(todayAR),
      upcomingOutflowsTotal: SCHEDULED_OUTFLOWS.reduce((s, o) => s + o.amount, 0),
      scheduledOutflows: SCHEDULED_OUTFLOWS,
      points,
    };
  }

  /**
   * Monthly (MTD + Month-End Projection) and Annual (12-Month & FY Projection)
   * grounded in each store's live run-rate, archetype baseline, and Korean cafe seasonality.
   */
  getPeriodMetrics(stateStore, scopeStoreId = null) {
    const stores = scopeStoreId && stateStore.stores[scopeStoreId]
      ? [stateStore.stores[scopeStoreId]]
      : stateStore.getStoreList();

    // Realistic baseline daily revenue & net margin by store archetype (KRW/day)
    const BASE_DAILY_REV = {
      'store-1': 385000, // 강남 오피스 테이크아웃 고회전
      'store-2': 445000, // 신촌 대학가 중형
      'store-3': 245000, // 아파트 단지 중소형
    };
    const SEASONALITY = [
      0.86, // 1월 (한파)
      0.88, // 2월
      0.96, // 3월 (개강/봄)
      1.02, // 4월
      1.08, // 5월
      1.14, // 6월 (초여름)
      1.22, // 7월 (아이스 성수기)
      1.24, // 8월 (폭염 피크)
      1.06, // 9월
      1.00, // 10월
      0.93, // 11월
      0.95, // 12월 (연말)
    ];

    const todayDay = 16;   // 12월 16일 기준
    const daysInMonth = 31;
    const currentMonthIdx = 11; // 0-indexed (12월)

    const elapsedHours = Math.max(4, (stateStore.simTimeSec % 86400) / 3600);
    const dayProgressFactor = Math.min(1, elapsedHours / 18);

    const perStore = stores.map((st) => {
      const baseDaily = BASE_DAILY_REV[st.id] || 300000;
      const liveTodayRev = st.finance.grossRevenue;
      // Blend live today run-rate with baseline so live simulation changes smoothly move EOM & Annual projections
      const liveProjectedToday = liveTodayRev / Math.max(0.35, dayProgressFactor);
      const effectiveDailyRev = baseDaily * 0.65 + liveProjectedToday * 0.35;

      // Variable cost ratio from live unit economics
      const revSafe = Math.max(1, st.finance.grossRevenue);
      const varRatio = Math.min(
        0.58,
        Math.max(0.28, (st.finance.bomCost + st.finance.cardFee + st.finance.electricityCost) / revSafe)
      );
      const netExVatRatio = 1 / (1 + FINANCE_CONSTANTS.VAT_RATE);

      // Month-to-date (days 1..15) + live today (day 16)
      const pastDaysRev = baseDaily * SEASONALITY[currentMonthIdx] * (todayDay - 1);
      const mtdRevenue = pastDaysRev + liveTodayRev;
      const remainingDaysRev = effectiveDailyRev * (daysInMonth - todayDay);
      const eomProjectedRevenue = mtdRevenue + remainingDaysRev;

      const monthlyFixed = st.config.dailyFixedCost * daysInMonth;
      const eomProjectedProfit = eomProjectedRevenue * (netExVatRatio - varRatio) - monthlyFixed;
      const mtdProfit = mtdRevenue * (netExVatRatio - varRatio) - st.config.dailyFixedCost * todayDay;

      // Annual 12-month series (Jan..Nov actuals + Dec EOM projection)
      const monthlySeries = SEASONALITY.map((mult, mIdx) => {
        const mDays = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mIdx];
        const rev = mIdx === currentMonthIdx
          ? eomProjectedRevenue
          : baseDaily * mult * mDays;
        const profit = rev * (netExVatRatio - varRatio) - st.config.dailyFixedCost * mDays;
        return {
          month: mIdx + 1,
          label: `${mIdx + 1}월`,
          revenue: Math.round(rev),
          profit: Math.round(profit),
          isCurrent: mIdx === currentMonthIdx,
        };
      });

      const annualRevenue = monthlySeries.reduce((s, m) => s + m.revenue, 0);
      const annualProfit = monthlySeries.reduce((s, m) => s + m.profit, 0);
      const ytdRevenue = annualRevenue - remainingDaysRev;

      return {
        storeId: st.id,
        code: st.code,
        name: st.name,
        archetype: st.archetype,
        todayRevenue: Math.round(liveTodayRev),
        todayProfit: Math.round(st.finance.operatingProfit),
        mtdRevenue: Math.round(mtdRevenue),
        mtdProfit: Math.round(mtdProfit),
        eomRevenue: Math.round(eomProjectedRevenue),
        eomProfit: Math.round(eomProjectedProfit),
        eomMarginPct: (eomProjectedProfit / Math.max(1, eomProjectedRevenue)) * 100,
        ytdRevenue: Math.round(ytdRevenue),
        annualRevenue: Math.round(annualRevenue),
        annualProfit: Math.round(annualProfit),
        annualMarginPct: (annualProfit / Math.max(1, annualRevenue)) * 100,
        bepPct: st.finance.bepAchievementPct,
        abandonmentPct: st.spatial.abandonmentRatePct,
        seatUtilPct: st.spatial.seatUtilizationPct,
        occupancy: st.customers.length,
        monthlySeries,
        dailyBase: effectiveDailyRev,
      };
    });

    // Aggregate 12-month series
    const annualSeries = Array.from({ length: 12 }, (_, mIdx) => ({
      month: mIdx + 1,
      label: `${mIdx + 1}월`,
      revenue: perStore.reduce((s, p) => s + p.monthlySeries[mIdx].revenue, 0),
      profit: perStore.reduce((s, p) => s + p.monthlySeries[mIdx].profit, 0),
      isCurrent: mIdx === currentMonthIdx,
    }));

    // Daily cumulative trajectory for current month (days 1..31)
    const totalPastDaily = perStore.reduce((s, p) => s + (p.mtdRevenue - p.todayRevenue) / (todayDay - 1), 0);
    const totalFutureDaily = perStore.reduce((s, p) => s + (p.eomRevenue - p.mtdRevenue) / (daysInMonth - todayDay), 0);
    const dailySeries = [];
    let cum = 0;
    for (let d = 1; d <= daysInMonth; d++) {
      // Deterministic mild weekday/weekend wave
      const wave = (d % 7 === 0 || d % 7 === 6) ? 1.07 : 0.97;
      let dayRev = 0;
      if (d < todayDay) dayRev = totalPastDaily * wave;
      else if (d === todayDay) dayRev = perStore.reduce((s, p) => s + p.todayRevenue, 0);
      else dayRev = totalFutureDaily * wave;
      cum += dayRev;
      dailySeries.push({
        day: d,
        label: `${d}일`,
        dailyRevenue: Math.round(dayRev),
        cumulativeRevenue: Math.round(cum),
        isProjected: d > todayDay,
        isToday: d === todayDay,
      });
    }

    const totTodayRev = perStore.reduce((s, p) => s + p.todayRevenue, 0);
    const totTodayProfit = perStore.reduce((s, p) => s + p.todayProfit, 0);
    const totMtdRev = perStore.reduce((s, p) => s + p.mtdRevenue, 0);
    const totEomRev = perStore.reduce((s, p) => s + p.eomRevenue, 0);
    const totEomProfit = perStore.reduce((s, p) => s + p.eomProfit, 0);
    const totYtdRev = perStore.reduce((s, p) => s + p.ytdRevenue, 0);
    const totAnnualRev = perStore.reduce((s, p) => s + p.annualRevenue, 0);
    const totAnnualProfit = perStore.reduce((s, p) => s + p.annualProfit, 0);

    return {
      todayDay,
      daysInMonth,
      todayRevenue: totTodayRev,
      todayProfit: totTodayProfit,
      mtdRevenue: totMtdRev,
      eomRevenue: totEomRev,
      eomProfit: totEomProfit,
      eomMarginPct: (totEomProfit / Math.max(1, totEomRev)) * 100,
      ytdRevenue: totYtdRev,
      annualRevenue: totAnnualRev,
      annualProfit: totAnnualProfit,
      annualMarginPct: (totAnnualProfit / Math.max(1, totAnnualRev)) * 100,
      avgBepPct: perStore.reduce((s, p) => s + p.bepPct, 0) / Math.max(1, perStore.length),
      avgSeatUtilPct: perStore.reduce((s, p) => s + p.seatUtilPct, 0) / Math.max(1, perStore.length),
      avgAbandonPct: perStore.reduce((s, p) => s + p.abandonmentPct, 0) / Math.max(1, perStore.length),
      perStore,
      annualSeries,
      dailySeries,
    };
  }
}
