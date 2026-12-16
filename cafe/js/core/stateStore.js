/**
 * Separated State Store following Digital Twin Core Architecture:
 * 1. Hot Path  : High-frequency 3D entity positions, device states, door/TTS animations
 * 2. Warm Path : Time-series metrics (temp, CO2, power, inventory) + DVR replay snapshots
 * 3. Cold Path : Financial ledger, unit-economics P&L, cashflow schedule, AI logs & cards
 */

import { STORE_CONFIGS, FINANCE_CONSTANTS, VENDING_SLOTS_BY_STORE } from '../config/stores.js';

const MAX_TIMESERIES_POINTS = 120;
const MAX_DVR_SNAPSHOTS = 90;

export function createInitialStoreState(cfg) {
  const machines = cfg.layout.machines.map((m) => ({
    id: m.id,
    label: m.label,
    x: m.x,
    z: m.z,
    status: 'online', // 'online' | 'warning' | 'fault' | 'rinsing' | 'rebooting'
    busyUntilSimSec: 0,
    boilerTempC: 93.2 + (Math.random() - 0.5) * 0.6,
    brewPressureBar: 9.0 + (Math.random() - 0.5) * 0.2,
    shotTimeSec: 25.5 + (Math.random() - 0.5) * 1.2,
    groundsBinPct: Math.floor(24 + Math.random() * 25),
    minsSinceRinse: Math.floor(45 + Math.random() * 60),
    degrading: false,
    shotTimeHistory: [25.2, 25.4, 25.3, 25.6, 25.5, 25.7, 25.4, 25.6],
    faultCode: null,
    shotsToday: Math.floor(18 + Math.random() * 25),
  }));

  const gridCols = 8;
  const gridRows = 8;

  return {
    id: cfg.id,
    code: cfg.code,
    name: cfg.name,
    archetype: cfg.archetype,
    areaPyeong: cfg.areaPyeong,
    riskProfile: cfg.riskProfile,
    config: cfg,

    // --- HOT PATH (3D / Real-time Stream) ---
    customers: [],
    door: {
      openLevel: 0, // 0..1
      locked: false,
      lastOpenedSimSec: 0,
    },
    hvac: {
      id: cfg.layout.hvac.id,
      label: cfg.layout.hvac.label,
      mode: 'cool', // 'cool' | 'heat' | 'eco' | 'off'
      targetTempC: cfg.id === 'store-2' ? 23.0 : 24.0,
      powerKw: 0.9,
      fanLevel: 0.5, // 0..1
    },
    lights: {
      dimmed: false,
      level: 1.0,
    },
    kiosk: {
      id: `kiosk-${cfg.id}`,
      label: '무인 키오스크',
      status: 'online', // 'online' | 'warning' | 'critical' | 'fault'
      soldOutMenuIds: [],
      queueLength: 0,
      pgLatencyMs: 118,
      receiptPaperPct: 76,
      lagFault: false,
      latencyHistory: [110, 115, 112, 120, 118, 114, 122, 118],
    },
    machines,
    iceMaker: {
      id: cfg.layout.iceMaker.id,
      label: cfg.layout.iceMaker.label,
      status: 'online', // 'online' | 'warning' | 'critical' | 'fault'
      producing: true,
      powerKw: 0.35,
      condenserTempC: 35.8,
      productionRatePct: 100,
      overheating: false,
      condenserHistory: [35.2, 35.4, 35.6, 35.5, 35.8, 35.7, 35.9, 35.8],
    },
    trash: {
      id: cfg.layout.trash.id,
      label: cfg.layout.trash.label,
      fillPct: cfg.initialInventory.trashPct,
      status: cfg.initialInventory.trashPct >= 80 ? 'warning' : 'online',
    },
    vending: {
      id: cfg.layout.vending.id,
      label: cfg.layout.vending.label,
      status: 'online', // 'online' | 'warning' | 'fault'
      internalTempC: 4.2,
      targetTempC: 4.0,
      coolingFault: false,
      compressorKw: 0.38,
      dropSensorStatus: 'ok', // 'ok' | 'jam'
      lastDispenseSimSec: -999,
      lastFaultNote: null,
      stockPct: 75,
      minExpiryDays: 1,
      tempHistory: [4.1, 4.2, 4.0, 4.3, 4.2, 4.1, 4.2, 4.2],
      slots: (VENDING_SLOTS_BY_STORE[cfg.id] || []).map((s) => ({
        ...s,
        basePrice: s.price,
        discountPct: 0,
        locked: false,
        jammed: false,
        soldToday: Math.floor(Math.random() * 4),
      })),
    },
    speaker: {
      activeUntilSimSec: 0,
      lastMessage: '',
    },
    emptyDurationMin: 0,

    // --- WARM PATH (Environment, Telemetry, Spatial KPIs, History) ---
    env: {
      tempC: cfg.id === 'store-2' ? 24.8 : 23.5,
      humidityPct: cfg.id === 'store-2' ? 56 : 48,
      co2Ppm: cfg.id === 'store-2' ? 780 : 510,
      outsideTempC: 27.5,
    },
    inventory: {
      beansG: cfg.initialInventory.beansG,
      powderG: cfg.initialInventory.powderG,
      cups: cfg.initialInventory.cups,
      iceKg: cfg.initialInventory.iceKg,
    },
    inventoryEtaMin: {
      beans: 360,
      powder: 420,
      cups: 280,
      ice: 240,
      trash: 180,
    },
    power: {
      currentKw: 1.6,
      todayKwh: cfg.id === 'store-2' ? 14.2 : 8.5,
    },
    spatial: {
      totalEntered: 0,
      totalPurchased: 0,
      totalAbandoned: 0,
      abandonmentRatePct: 0,
      avgLeadTimeSec: 34,
      leadTimeSamples: [],
      seatUtilizationPct: 0,
      unpaidLongStayCount: 0,
      motionGrid: new Float32Array(gridCols * gridRows),
      gridCols,
      gridRows,
    },
    series: {
      timestamps: [],
      tempC: [],
      co2Ppm: [],
      powerKw: [],
      occupancy: [],
      revenueCumulative: [],
    },

    // --- COLD PATH (Financial Ledger & Unit Economics) ---
    finance: {
      grossRevenue: 0,
      netRevenueExVat: 0,
      bomCost: 0,
      cardFee: 0,
      electricityCost: 0,
      proratedFixedCost: 0,
      operatingProfit: 0,
      bepAchievementPct: 0,
      orderCount: 0,
      pendingSettlementAR: 0, // T+2 unsettled card sales
      recentOrders: [],
      // Vending machine separate tracking
      vendingRevenue: 0,
      vendingCost: 0,
      vendingRentalCost: 0,
      vendingWasteLoss: 0,
      vendingOrderCount: 0,
      abandonmentSavedRevenue: 0,
      abandonmentSavedCount: 0,
      equipmentOpportunityLoss: 0,
      equipmentOpportunityLossCount: 0,
    },
    deviceLogs: [],
  };
}

export class StateStore {
  constructor() {
    this.reset();
  }

  reset() {
    // Start simulation at 11:30 AM (pre-lunch ramp-up so action is immediate & rich)
    this.simTimeSec = 11 * 3600 + 30 * 60;
    this.simSpeed = 1; // 1x, 5x, 20x
    this.paused = false;
    this.heatwaveActive = false;

    this.stores = {};
    STORE_CONFIGS.forEach((cfg) => {
      this.stores[cfg.id] = createInitialStoreState(cfg);
    });

    this.globalFinance = {
      bankBalance: FINANCE_CONSTANTS.INITIAL_BANK_BALANCE,
      previousDaysAR: 1640000, // Prior 2 days card sales awaiting T+2 deposit
    };

    // AI Ops Governance State
    this.ai = {
      autonomousLogs: [],     // Level 1 executed logs
      pendingActions: [],     // Level 2 awaiting owner approval
      resolvedActions: [],    // Approved / rejected history
      lastAdvisoryRunSec: 0,
      restockRoute: [],       // Level 3 optimal visit priority
      briefingSummary: '',
      qaHistory: [],
      externalApiKey: '',
      externalProvider: 'fallback', // 'fallback' | 'gemini' | 'openai'
    };

    // DVR & Timeline State
    this.dvr = {
      mode: 'live', // 'live' | 'replay'
      replayIndex: -1,
      snapshots: [],
      events: [],   // { simTimeSec, storeId, severity, label }
    };

    // UI Selection State
    this.ui = {
      activeView: 'overview',      // 'overview' | 'store-1' | 'store-2' | 'store-3'
      activeLayer: 'default',      // 'default' | 'thermal' | 'equipment' | 'motion'
      activeInspectorTab: 'finance', // 'finance' | 'control' | 'ai'
      selectedObject: null,        // { storeId, kind: 'machine'|'hvac'|'trash'|'iceMaker'|'kiosk'|'door'|'customer', id }
    };

    this.listeners = new Set();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify(channel = 'all') {
    this.listeners.forEach((fn) => fn(channel, this));
  }

  getStoreList() {
    return STORE_CONFIGS.map((c) => this.stores[c.id]);
  }

  getSelectedStore() {
    if (this.ui.activeView === 'overview') return null;
    return this.stores[this.ui.activeView] || null;
  }

  recordEvent(storeId, severity, label) {
    this.dvr.events.push({
      simTimeSec: this.simTimeSec,
      storeId,
      severity, // 'info' | 'warning' | 'danger' | 'ai'
      label,
    });
    if (this.dvr.events.length > 80) {
      this.dvr.events.shift();
    }
  }

  pushWarmSample() {
    const stores = this.getStoreList();
    stores.forEach((st) => {
      const s = st.series;
      s.timestamps.push(this.simTimeSec);
      s.tempC.push(Number(st.env.tempC.toFixed(1)));
      s.co2Ppm.push(Math.round(st.env.co2Ppm));
      s.powerKw.push(Number(st.power.currentKw.toFixed(2)));
      s.occupancy.push(st.customers.length);
      s.revenueCumulative.push(Math.round(st.finance.grossRevenue));
      if (s.timestamps.length > MAX_TIMESERIES_POINTS) {
        s.timestamps.shift();
        s.tempC.shift();
        s.co2Ppm.shift();
        s.powerKw.shift();
        s.occupancy.shift();
        s.revenueCumulative.shift();
      }
    });
  }

  captureDvrSnapshot() {
    const storeSnapshots = {};
    this.getStoreList().forEach((st) => {
      storeSnapshots[st.id] = {
        customers: st.customers.map((c) => ({
          id: c.id,
          x: Number(c.x.toFixed(2)),
          z: Number(c.z.toFixed(2)),
          state: c.state,
          paid: c.paid,
          unpaidLongStay: c.unpaidLongStay,
          facing: Number(c.facing.toFixed(2)),
        })),
        env: { ...st.env },
        hvac: { ...st.hvac },
        lights: { ...st.lights },
        trash: { ...st.trash },
        vending: {
          status: st.vending.status,
          internalTempC: st.vending.internalTempC,
          stockPct: st.vending.stockPct,
          minExpiryDays: st.vending.minExpiryDays,
          slots: st.vending.slots.map((sl) => ({
            id: sl.id,
            stock: sl.stock,
            maxStock: sl.maxStock,
            jammed: sl.jammed,
            locked: sl.locked,
          })),
        },
        iceMaker: { ...st.iceMaker },
        machines: st.machines.map((m) => ({
          id: m.id,
          status: m.status,
          boilerTempC: m.boilerTempC,
          brewPressureBar: m.brewPressureBar,
          shotTimeSec: m.shotTimeSec,
        })),
        inventory: { ...st.inventory },
        finance: {
          grossRevenue: st.finance.grossRevenue,
          operatingProfit: st.finance.operatingProfit,
          orderCount: st.finance.orderCount,
        },
        occupancy: st.customers.length,
      };
    });

    this.dvr.snapshots.push({
      simTimeSec: this.simTimeSec,
      stores: storeSnapshots,
      totalRevenue: this.getStoreList().reduce((sum, s) => sum + s.finance.grossRevenue, 0),
      totalOccupancy: this.getStoreList().reduce((sum, s) => sum + s.customers.length, 0),
    });

    if (this.dvr.snapshots.length > MAX_DVR_SNAPSHOTS) {
      this.dvr.snapshots.shift();
      if (this.dvr.mode === 'replay' && this.dvr.replayIndex > 0) {
        this.dvr.replayIndex -= 1;
      }
    }
  }

  getActiveDvrSnapshot() {
    if (this.dvr.mode !== 'replay' || this.dvr.snapshots.length === 0) return null;
    const idx = Math.max(0, Math.min(this.dvr.replayIndex, this.dvr.snapshots.length - 1));
    return this.dvr.snapshots[idx];
  }
}

export function formatSimTime(simTimeSec) {
  const totalMin = Math.floor(simTimeSec / 60) % (24 * 60);
  const hh = String(Math.floor(totalMin / 60)).padStart(2, '0');
  const mm = String(totalMin % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatKRW(val) {
  const sign = val < 0 ? '-' : '';
  return `${sign}${Math.round(Math.abs(val)).toLocaleString('ko-KR')}원`;
}
