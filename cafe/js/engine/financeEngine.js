/**
 * Cold Path — Live Finance & Unit Economics Engine
 * Separates real-time P&L (accrued profit) from Cashflow (T+2 PG settlement & scheduled outflows).
 */

import { FINANCE_CONSTANTS, SCHEDULED_OUTFLOWS } from '../config/stores.js';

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
    // Prorate daily fixed cost across 24 hours
    f.proratedFixedCost = store.config.dailyFixedCost * Math.min(1, elapsedDayHours / 24);
    f.operatingProfit =
      f.netRevenueExVat -
      f.bomCost -
      f.cardFee -
      f.electricityCost -
      f.proratedFixedCost;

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
}
