/**
 * Warm/Hot Path — Equipment Telemetry & Physically Coupled Inventory Engine
 * Tracks consumables, ice maker production, trash accumulation, burn-rate ETAs,
 * and coffee machine predictive telemetry (boiler temp, brew pressure, shot time).
 */

import { FINANCE_CONSTANTS } from '../config/stores.js';

export class TelemetryEngine {
  consumeForOrder(store, menu) {
    const inv = store.inventory;
    inv.beansG = Math.max(0, inv.beansG - menu.uses.beansG);
    inv.powderG = Math.max(0, inv.powderG - menu.uses.powderG);
    inv.cups = Math.max(0, inv.cups - menu.uses.cups);
    inv.iceKg = Math.max(0, inv.iceKg - menu.uses.iceKg);
  }

  onCustomerTrashDrop(store, hadDrink, hadVendingItem = false) {
    if (!hadDrink && !hadVendingItem) return;
    // Cans, PET bottles, and snack wrappers have larger volume than coffee cups
    let delta = 0;
    if (hadDrink) delta += store.id === 'store-2' ? 1.8 : 1.3;
    if (hadVendingItem) delta += 2.6;
    store.trash.fillPct = Math.min(100, store.trash.fillPct + delta);
    this.updateTrashStatus(store);
  }

  updateTrashStatus(store) {
    if (store.trash.fillPct >= 92) {
      store.trash.status = 'fault';
    } else if (store.trash.fillPct >= 78) {
      store.trash.status = 'warning';
    } else {
      store.trash.status = 'online';
    }
  }

  step(stateStore, dtSimSec) {
    const dtHours = dtSimSec / 3600;
    const now = stateStore.simTimeSec;

    stateStore.getStoreList().forEach((st) => {
      // 1. Ice maker automatic production
      const maxIce = st.config.inventoryMax.iceKg;
      if (st.iceMaker.status === 'online') {
        if (st.inventory.iceKg < maxIce) {
          st.iceMaker.producing = true;
          st.iceMaker.powerKw = 0.42;
          st.inventory.iceKg = Math.min(
            maxIce,
            st.inventory.iceKg + st.config.iceProductionKgPerHr * dtHours
          );
        } else {
          st.iceMaker.producing = false;
          st.iceMaker.powerKw = 0.12;
        }
      } else {
        st.iceMaker.producing = false;
        st.iceMaker.powerKw = 0.04;
      }

      // 2. Coffee machines predictive telemetry drift & recovery
      let machinesPowerKw = 0;
      st.machines.forEach((m) => {
        if (m.status === 'rinsing' || m.status === 'rebooting') {
          if (now >= m.busyUntilSimSec) {
            m.status = 'online';
            m.faultCode = null;
            m.boilerTempC = 93.2;
            m.brewPressureBar = 9.0;
            m.shotTimeSec = 25.4;
          }
          machinesPowerKw += 0.9;
        } else if (m.status === 'fault') {
          m.boilerTempC += (84.0 - m.boilerTempC) * Math.min(1, dtSimSec * 0.02);
          m.brewPressureBar += (3.2 - m.brewPressureBar) * Math.min(1, dtSimSec * 0.05);
          machinesPowerKw += 0.2;
        } else {
          // Subtle physical telemetry fluctuation
          const isBusy = now < m.busyUntilSimSec;
          const targetBoiler = isBusy ? 92.6 : 93.4;
          m.boilerTempC += (targetBoiler - m.boilerTempC) * 0.08 + (Math.random() - 0.5) * 0.15;
          m.brewPressureBar += (9.0 - m.brewPressureBar) * 0.08 + (Math.random() - 0.5) * 0.06;

          // Gradual shot-time drift as shots accumulate (grind/scale wear)
          if (m.status === 'warning') {
            m.shotTimeSec = Math.min(44, m.shotTimeSec + dtSimSec * 0.008);
          } else {
            m.shotTimeSec += (25.5 + Math.min(4, m.shotsToday * 0.03) - m.shotTimeSec) * 0.03;
            if (m.shotTimeSec > 34.5 || m.boilerTempC < 88.5 || m.brewPressureBar < 7.6) {
              m.status = 'warning';
              m.faultCode = '추출 지연 전조 (압력/분쇄 점검)';
            }
          }
          machinesPowerKw += isBusy ? 1.45 : 0.32;
        }
      });

      // 2B. Vending Machine 24h Refrigeration Physics, Telemetry & Expiry Check
      const vm = st.vending;
      const dtMin = dtSimSec / 60;
      if (vm.coolingFault) {
        vm.internalTempC = Math.min(16.5, vm.internalTempC + 0.18 * dtMin);
        vm.compressorKw = 0.62;
      } else {
        vm.internalTempC += (vm.targetTempC - vm.internalTempC) * Math.min(1, dtMin * 0.25) + (Math.random() - 0.5) * 0.04;
        vm.compressorKw = 0.38;
      }

      let totalStock = 0;
      let totalMax = 0;
      let minExp = 99;
      let hasJam = false;
      vm.slots.forEach((sl) => {
        totalStock += sl.stock;
        totalMax += sl.maxStock;
        if (sl.stock > 0 && sl.expiryDays < minExp) minExp = sl.expiryDays;
        if (sl.jammed) hasJam = true;
      });
      vm.stockPct = totalMax > 0 ? Math.round((totalStock / totalMax) * 100) : 0;
      vm.minExpiryDays = minExp;
      vm.dropSensorStatus = hasJam ? 'jam' : 'ok';

      if (hasJam || vm.coolingFault || vm.internalTempC > 8.5) {
        vm.status = 'fault';
      } else if (vm.stockPct < 35 || vm.minExpiryDays <= 1) {
        vm.status = 'warning';
      } else {
        vm.status = 'online';
      }

      // 3. Total store instantaneous power (kW) — includes 24h vending compressor base load
      const lightKw = st.lights.dimmed ? 0.14 : 0.36;
      st.power.currentKw =
        FINANCE_CONSTANTS.BASE_POWER_KW +
        lightKw +
        st.hvac.powerKw +
        st.iceMaker.powerKw +
        vm.compressorKw +
        machinesPowerKw;

      // 4. Update Trash status
      this.updateTrashStatus(st);

      // 5. Compute burn-rate ETAs (minutes until empty / full)
      this.computeEtas(st, now);
    });
  }

  computeEtas(store, simTimeSec) {
    const hour = Math.floor((simTimeSec / 3600) % 24);
    const trafficMult = store.config.hourlyTraffic[hour] || 0.5;
    // Expected orders per hour based on archetype & current time
    const baseOrdersPerHr = store.id === 'store-1' ? 16 : store.id === 'store-2' ? 13 : 7;
    const ordersPerHr = Math.max(1.5, baseOrdersPerHr * trafficMult);

    const beansPerHr = ordersPerHr * 16.5;
    const powderPerHr = ordersPerHr * 13.5;
    const cupsPerHr = ordersPerHr * 1.0;
    const iceNetBurnPerHr =
      ordersPerHr * 0.145 - (store.iceMaker.status === 'online' ? store.config.iceProductionKgPerHr * 0.55 : 0);
    const trashPctPerHr = ordersPerHr * (store.id === 'store-2' ? 1.45 : 0.95);

    store.inventoryEtaMin.beans = Math.round((store.inventory.beansG / Math.max(1, beansPerHr)) * 60);
    store.inventoryEtaMin.powder = Math.round((store.inventory.powderG / Math.max(1, powderPerHr)) * 60);
    store.inventoryEtaMin.cups = Math.round((store.inventory.cups / Math.max(0.5, cupsPerHr)) * 60);
    store.inventoryEtaMin.ice =
      iceNetBurnPerHr > 0.15
        ? Math.round((store.inventory.iceKg / iceNetBurnPerHr) * 60)
        : 999; // Ice maker keeping up
    store.inventoryEtaMin.trash =
      store.trash.fillPct >= 99
        ? 0
        : Math.round(((100 - store.trash.fillPct) / Math.max(0.5, trashPctPerHr)) * 60);
  }
}
