// 물류센터(DC) 보관 용량(Storage) · 하역 도크(Dock Loading/Unloading) 순수 엔진 모듈
// warehouseOpsOpen === false일 때는 기존 시뮬레이션 계산에 개입하지 않습니다.

import { WAREHOUSE_OPS, DC_CENTER_TYPES } from '../config.js';

function clamp(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

export function normalizeWarehouseConfig(dm) {
  const L = WAREHOUSE_OPS.limits;
  dm.warehouseOpsOpen = Boolean(dm.warehouseOpsOpen);
  dm.storagePolicy = dm.storagePolicy === 'slotting' ? 'slotting' : 'fifo';
  dm.mechanizedDock = Boolean(dm.mechanizedDock);
  dm.capacityMax = Math.round(clamp(dm.capacityMax, L.capacityMax.min, L.capacityMax.max));
  dm.dockBays = Math.round(clamp(dm.dockBays, L.dockBays.min, L.dockBays.max));
  dm.handlingCrew = Math.round(clamp(dm.handlingCrew, L.handlingCrew.min, L.handlingCrew.max));
}

export function computeHandlingCapa(dm) {
  const bayCapa = dm.dockBays * WAREHOUSE_OPS.capaPerDockBay;
  const crewCapa = dm.handlingCrew * WAREHOUSE_OPS.capaPerCrew;
  const base = Math.min(bayCapa, crewCapa);
  const mechMult = dm.mechanizedDock ? WAREHOUSE_OPS.mechanizedMult : 1;
  const slotMult = dm.storagePolicy === 'slotting' ? WAREHOUSE_OPS.slottingMult : 1;
  return Math.max(10, Math.floor(base * mechMult * slotMult));
}

export function refreshWarehouseMetrics(dm) {
  normalizeWarehouseConfig(dm);
  dm.handlingCapa = computeHandlingCapa(dm);
  return dm.handlingCapa;
}

export function resetWarehouseRuntime(dm) {
  refreshWarehouseMetrics(dm);
  dm.inboundDockQueue = 0;
  dm.lastUnloaded = 40;
  dm.lastOverflow = 0;
  dm.outboundDockBlocked = 0;
  dm.handlingCostAcc = 0;
  dm.overflowCostAcc = 0;
  dm.demurrageCostAcc = 0;
  dm.lastSpoiled = 0;
  dm.spoiledAcc = 0;
  dm.spoilageCostAcc = 0;
  dm.dockUtilPct = Math.min(100, Math.round((40 / Math.max(1, dm.handlingCapa)) * 100));
}

export function applyDcCenterTypePreset(dm, centerTypeId, { enableOps = true } = {}) {
  const preset = DC_CENTER_TYPES[centerTypeId];
  if (!dm || !preset) return null;
  dm.centerType = preset.id;
  dm.crossDockRate = preset.crossDockRate;
  dm.capacityMax = preset.capacityMax;
  dm.dockBays = preset.dockBays;
  dm.handlingCrew = preset.handlingCrew;
  dm.mechanizedDock = preset.mechanizedDock;
  dm.storagePolicy = preset.storagePolicy;
  dm.agvAutomation = preset.agvAutomation;
  if (enableOps) dm.warehouseOpsOpen = true;
  refreshWarehouseMetrics(dm);
  return preset;
}

export function applyColdchainSpoilage(dm, dcOh) {
  if (!dm || !(dm.spoilageRate > 0) || !(dcOh > 0)) {
    if (dm) dm.lastSpoiled = 0;
    return { spoiled: 0, cost: 0 };
  }
  const spoiled = Math.floor(dcOh * dm.spoilageRate);
  const cost = +(spoiled * WAREHOUSE_OPS.spoilageUnitCost).toFixed(2);
  dm.lastSpoiled = spoiled;
  dm.spoiledAcc = (dm.spoiledAcc || 0) + spoiled;
  dm.spoilageCostAcc = (dm.spoilageCostAcc || 0) + cost;
  return { spoiled, cost };
}

export function processInboundUnloading(dm, arrivedQty) {
  if (!dm || !dm.warehouseOpsOpen) {
    return { unloaded: arrivedQty, queue: 0, demurrageCost: 0 };
  }
  const capa = refreshWarehouseMetrics(dm);
  const total = Math.max(0, arrivedQty) + Math.max(0, dm.inboundDockQueue || 0);
  const unloaded = Math.min(total, capa);
  const queue = total - unloaded;
  const demurrageCost = +(queue * WAREHOUSE_OPS.demurrageUnitCost).toFixed(2);
  dm.inboundDockQueue = queue;
  dm.lastUnloaded = unloaded;
  dm.demurrageCostAcc = (dm.demurrageCostAcc || 0) + demurrageCost;
  return { unloaded, queue, demurrageCost };
}

export function evaluateStorageAndDockCosts(dm, dcOh, unloadedQty, shippedQty) {
  if (!dm || !dm.warehouseOpsOpen) return 0;
  const capa = refreshWarehouseMetrics(dm);
  const overflow = Math.max(0, dcOh - dm.capacityMax);
  const overflowCost = +(overflow * WAREHOUSE_OPS.overflowUnitCost).toFixed(2);
  const handlingCost = dm.handlingCrew * WAREHOUSE_OPS.crewCostPerTurn
    + (dm.mechanizedDock ? WAREHOUSE_OPS.mechanizedCostPerTurn : 0)
    + (dm.storagePolicy === 'slotting' ? WAREHOUSE_OPS.slottingCostPerTurn : 0);

  dm.lastOverflow = overflow;
  dm.overflowCostAcc = (dm.overflowCostAcc || 0) + overflowCost;
  dm.handlingCostAcc = (dm.handlingCostAcc || 0) + handlingCost;
  dm.dockUtilPct = Math.min(100, Math.round((Math.max(unloadedQty, shippedQty) / Math.max(1, capa)) * 100));
  return handlingCost + overflowCost;
}
