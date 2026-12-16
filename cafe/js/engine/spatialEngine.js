/**
 * Hot/Warm Path — Spatial Dynamics, Anonymous Vision-Object Simulation & Indoor Climate Physics
 * Simulates ceiling vision/LiDAR sensor streams, kiosk payment-to-avatar matching,
 * queue abandonment, drink lead times, seat utilization, and HVAC thermal/CO2 physics.
 */

import { MENU_CATALOG } from '../config/stores.js';

let globalCustomerSeq = 1001;

export class SpatialEngine {
  constructor(financeEngine, telemetryEngine) {
    this.financeEngine = financeEngine;
    this.telemetryEngine = telemetryEngine;
  }

  /**
   * Populate realistic initial occupancy so the 3D viewport is immediately alive on load.
   */
  seedInitialCustomers(stateStore) {
    const now = stateStore.simTimeSec;
    const seedCounts = {
      'store-1': { seated: 1, waiting: 2, unpaid: 0 },
      'store-2': { seated: 8, waiting: 1, unpaid: 1 },
      'store-3': { seated: 2, waiting: 0, unpaid: 1 },
    };

    stateStore.getStoreList().forEach((st) => {
      const counts = seedCounts[st.id];
      const seats = st.config.layout.seats;
      let seatIdx = 0;

      // Seed paid seated customers
      for (let i = 0; i < counts.seated && seatIdx < seats.length; i++, seatIdx++) {
        const seat = seats[seatIdx];
        st.customers.push({
          id: `obj-${globalCustomerSeq++}`,
          x: seat.x,
          z: seat.z,
          targetX: seat.x,
          targetZ: seat.z,
          facing: Math.atan2(seat.faceX - seat.x, seat.faceZ - seat.z),
          state: 'seated',
          paid: true,
          unpaidLongStay: false,
          seatId: seat.id,
          enteredAtSimSec: now - (600 + Math.random() * 1800),
          stateUntilSimSec: now + (900 + Math.random() * 2400),
          orderStartedSimSec: now - 900,
          orderedMenu: MENU_CATALOG[i % MENU_CATALOG.length],
          hasDrink: true,
        });
        st.spatial.totalEntered += 1;
        st.spatial.totalPurchased += 1;
      }

      // Seed unpaid long-stay customers
      for (let i = 0; i < counts.unpaid && seatIdx < seats.length; i++, seatIdx++) {
        const seat = seats[seatIdx];
        st.customers.push({
          id: `obj-${globalCustomerSeq++}`,
          x: seat.x,
          z: seat.z,
          targetX: seat.x,
          targetZ: seat.z,
          facing: Math.atan2(seat.faceX - seat.x, seat.faceZ - seat.z),
          state: 'seated',
          paid: false,
          unpaidLongStay: true,
          seatId: seat.id,
          enteredAtSimSec: now - (2100 + Math.random() * 1200),
          stateUntilSimSec: now + 3600,
          orderStartedSimSec: null,
          orderedMenu: null,
          hasDrink: false,
        });
        st.spatial.totalEntered += 1;
      }

      // Seed ordering / waiting customers
      for (let i = 0; i < counts.waiting; i++) {
        const anchor = st.config.layout.queueAnchor;
        st.customers.push({
          id: `obj-${globalCustomerSeq++}`,
          x: anchor.x + i * 0.65,
          z: anchor.z + i * 0.3,
          targetX: anchor.x + i * 0.65,
          targetZ: anchor.z + i * 0.3,
          facing: -Math.PI / 2,
          state: 'ordering',
          paid: false,
          unpaidLongStay: false,
          seatId: null,
          enteredAtSimSec: now - 30,
          stateUntilSimSec: now + 15 + i * 18,
          orderStartedSimSec: now - 10,
          orderedMenu: null,
          hasDrink: false,
        });
        st.spatial.totalEntered += 1;
      }
    });
  }

  step(stateStore, dtSimSec, dtRealSec) {
    const now = stateStore.simTimeSec;
    const hour = Math.floor((now / 3600) % 24);

    stateStore.getStoreList().forEach((st) => {
      // 1. Spawn new arrivals based on archetype hourly traffic
      this.trySpawnCustomer(st, hour, dtSimSec, now, stateStore);

      // 2. Update customer state machines & movement
      this.updateCustomers(st, dtSimSec, now, stateStore);

      // 3. Door animation decay
      if (now - st.door.lastOpenedSimSec > 8) {
        st.door.openLevel = Math.max(0, st.door.openLevel - dtRealSec * 1.8);
      } else {
        st.door.openLevel = Math.min(1, st.door.openLevel + dtRealSec * 2.5);
      }

      // 4. Indoor climate & HVAC physics
      this.updateEnvironment(st, dtSimSec, stateStore.heatwaveActive);

      // 5. Recompute spatial KPIs
      this.recomputeSpatialKpis(st, dtSimSec);
    });
  }

  trySpawnCustomer(store, hour, dtSimSec, now, stateStore) {
    if (store.door.locked) return;
    const maxCap = store.config.layout.seats.length + 7;
    if (store.customers.length >= maxCap) return;

    const traffic = store.config.hourlyTraffic[hour] || 0.4;
    const baseRatePerHr = store.id === 'store-1' ? 19 : store.id === 'store-2' ? 14 : 7.5;
    const heatBoost = stateStore.heatwaveActive ? 1.35 : 1.0;
    const lambdaPerSec = (baseRatePerHr * traffic * heatBoost) / 3600;
    const prob = 1 - Math.exp(-lambdaPerSec * dtSimSec);

    if (Math.random() < prob) {
      const door = store.config.layout.door;
      const isLoiterer = Math.random() < store.config.unpaidLoiterProb && this.findFreeSeat(store) !== null;
      // Scenario 3: Standalone vending walk-in (highest in Store 3 apartment family store)
      const vendingOnlyProb = store.id === 'store-3' ? 0.28 : store.id === 'store-2' ? 0.12 : 0.10;
      const isVendingOnly = !isLoiterer && Math.random() < vendingOnlyProb;
      const anchor = store.config.layout.queueAnchor;
      const vmPos = this.getVendingStandPoint(store);

      // Wake up dimmed lights when someone enters
      if (store.lights.dimmed) {
        store.lights.dimmed = false;
        store.lights.level = 1.0;
      }

      store.door.lastOpenedSimSec = now;
      store.spatial.totalEntered += 1;

      const customer = {
        id: `obj-${globalCustomerSeq++}`,
        x: door.x + (Math.random() - 0.5) * 0.3,
        z: door.z - 0.2,
        targetX: isVendingOnly ? vmPos.x : anchor.x,
        targetZ: isVendingOnly ? vmPos.z : anchor.z,
        facing: Math.PI,
        state: isLoiterer ? 'walking_to_seat' : isVendingOnly ? 'vending_walk' : 'entering',
        paid: false,
        unpaidLongStay: false,
        seatId: null,
        enteredAtSimSec: now,
        stateUntilSimSec: now + 15,
        orderStartedSimSec: null,
        orderedMenu: null,
        hasDrink: false,
        hasVendingItem: false,
        vendingReason: isVendingOnly ? 'standalone' : null,
      };

      if (isLoiterer) {
        const seat = this.findFreeSeat(store);
        if (seat) {
          customer.seatId = seat.id;
          customer.targetX = seat.x;
          customer.targetZ = seat.z;
          customer.stateUntilSimSec = now + 2400 + Math.random() * 1800;
        } else {
          customer.state = 'entering';
        }
      }

      store.customers.push(customer);
    }
  }

  getVendingStandPoint(store) {
    const v = store.config.layout.vending;
    const dist = 0.85;
    return {
      x: v.x + Math.sin(v.rotY || 0) * dist,
      z: v.z + Math.cos(v.rotY || 0) * dist,
    };
  }

  pickVendingSlot(store) {
    const usable = store.vending.slots.filter((s) => !s.locked && !s.jammed && s.stock > 0);
    if (usable.length === 0) return null;
    // Discounted items attract ~2x higher selection weight
    const weights = usable.map((s) => (s.discountPct > 0 ? 2.2 : 1.0));
    const total = weights.reduce((a, b) => a + b, 0);
    let r = Math.random() * total;
    for (let i = 0; i < usable.length; i++) {
      r -= weights[i];
      if (r <= 0) return usable[i];
    }
    return usable[0];
  }

  findFreeSeat(store) {
    const occupiedIds = new Set(store.customers.map((c) => c.seatId).filter(Boolean));
    const free = store.config.layout.seats.filter((s) => !occupiedIds.has(s.id));
    if (free.length === 0) return null;
    return free[Math.floor(Math.random() * free.length)];
  }

  pickAvailableMenu(store) {
    const available = MENU_CATALOG.filter((m) => {
      if (store.kiosk.soldOutMenuIds.includes(m.id)) return false;
      if (store.inventory.cups < m.uses.cups) return false;
      if (store.inventory.beansG < m.uses.beansG) return false;
      if (store.inventory.powderG < m.uses.powderG) return false;
      if (m.requiresIce && store.inventory.iceKg < m.uses.iceKg) return false;
      return true;
    });

    if (available.length === 0) return null;
    const totalW = available.reduce((s, m) => s + m.weight, 0);
    let r = Math.random() * totalW;
    for (const m of available) {
      r -= m.weight;
      if (r <= 0) return m;
    }
    return available[0];
  }

  updateCustomers(store, dtSimSec, now, stateStore) {
    const walkSpeed = 1.25; // meters per sim-second
    const maxStep = Math.min(2.5, walkSpeed * dtSimSec);
    const queueList = store.customers.filter((c) => c.state === 'ordering' || c.state === 'entering');
    store.kiosk.queueLength = queueList.length;

    const toRemove = [];

    for (let i = 0; i < store.customers.length; i++) {
      const c = store.customers[i];

      // Move smoothly toward target
      const dx = c.targetX - c.x;
      const dz = c.targetZ - c.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.08) {
        const step = Math.min(dist, maxStep);
        c.x += (dx / dist) * step;
        c.z += (dz / dist) * step;
        c.facing = Math.atan2(dx, dz);
        this.addMotionDensity(store, c.x, c.z, dtSimSec);
      }

      // State transitions
      if (c.state === 'entering') {
        // Assign queue slot
        const qIdx = queueList.indexOf(c);
        const anchor = store.config.layout.queueAnchor;
        c.targetX = anchor.x + Math.min(3, qIdx) * 0.55;
        c.targetZ = anchor.z + Math.min(3, qIdx) * 0.35;

        // Queue abandonment if queue is long (>= 4) or all machines are faulted or kiosk severely lagging
        // Scenario 2: Abandonment Absorption — divert to vending machine or log equipment opportunity loss
        const workingMachines = store.machines.filter((m) => m.status === 'online' || m.status === 'warning' || m.status === 'critical');
        const kioskSevereLag = store.kiosk.pgLatencyMs >= 900;
        if ((queueList.length >= 4 && Math.random() < 0.015 * dtSimSec) || workingMachines.length === 0 || (kioskSevereLag && Math.random() < 0.03 * dtSimSec)) {
          store.spatial.totalAbandoned += 1;
          const absorbProb = store.id === 'store-1' ? 0.62 : 0.45;
          if (Math.random() < absorbProb && this.pickVendingSlot(store)) {
            const vmPos = this.getVendingStandPoint(store);
            c.state = 'vending_walk';
            c.vendingReason = 'abandon_save';
            c.targetX = vmPos.x;
            c.targetZ = vmPos.z;
          } else {
            // Track opportunity loss in KRW if caused by equipment fault/degradation
            if (workingMachines.length === 0 || kioskSevereLag || store.machines.some((m) => m.status !== 'online')) {
              store.finance.equipmentOpportunityLoss += 2500;
              store.finance.equipmentOpportunityLossCount += 1;
            }
            c.state = 'exiting';
            c.targetX = store.config.layout.door.x;
            c.targetZ = store.config.layout.door.z;
          }
          continue;
        }

        if (dist < 0.25) {
          c.state = 'ordering';
          c.orderStartedSimSec = now;
          c.stateUntilSimSec = now + 18 + Math.random() * 14;
        }
      } else if (c.state === 'ordering') {
        if (now >= c.stateUntilSimSec) {
          const menu = this.pickAvailableMenu(store);
          const machine = this.pickBestMachine(store, now);

          if (!menu || !machine) {
            // Abandon due to stockout / machine fault -> record equipment opportunity loss
            store.finance.equipmentOpportunityLoss += 2500;
            store.finance.equipmentOpportunityLossCount += 1;
            c.state = 'exiting';
            c.targetX = store.config.layout.door.x;
            c.targetZ = store.config.layout.door.z;
            store.spatial.totalAbandoned += 1;
            continue;
          }

          // Kiosk Payment-to-Avatar Matching!
          c.paid = true;
          c.orderedMenu = menu;
          store.spatial.totalPurchased += 1;
          this.financeEngine.recordOrder(store, menu, now, true);
          this.telemetryEngine.consumeForOrder(store, menu);

          // Schedule machine brew
          const brewDelay = machine.status === 'warning' ? machine.shotTimeSec * 1.35 : menu.prepSec;
          const finishAt = Math.max(now, machine.busyUntilSimSec) + brewDelay;
          machine.busyUntilSimSec = finishAt;
          machine.shotsToday += 1;
          machine.groundsBinPct = Math.min(100, machine.groundsBinPct + 1.2);
          store.kiosk.receiptPaperPct = Math.max(5, store.kiosk.receiptPaperPct - 0.35);

          c.state = 'waiting_pickup';
          c.stateUntilSimSec = finishAt;
          const p = store.config.layout.pickupPoint;
          c.targetX = p.x + (Math.random() - 0.5) * 0.5;
          c.targetZ = p.z + (Math.random() - 0.5) * 0.6;
        }
      } else if (c.state === 'waiting_pickup') {
        if (now >= c.stateUntilSimSec) {
          c.hasDrink = true;
          const leadSec = Math.max(15, now - (c.orderStartedSimSec || now - 30));
          store.spatial.leadTimeSamples.push(leadSec);
          if (store.spatial.leadTimeSamples.length > 25) store.spatial.leadTimeSamples.shift();

          // Scenario 1: Companion Purchase (highest in Store 2 study cafe)
          const companionProb = store.id === 'store-2' ? 0.34 : store.id === 'store-1' ? 0.18 : 0.22;
          if (!c.hasVendingItem && Math.random() < companionProb && this.pickVendingSlot(store)) {
            const vmPos = this.getVendingStandPoint(store);
            c.state = 'vending_walk';
            c.vendingReason = 'companion';
            c.targetX = vmPos.x;
            c.targetZ = vmPos.z;
            continue;
          }

          const wantSeat = Math.random() > store.config.takeoutRatio;
          const freeSeat = wantSeat ? this.findFreeSeat(store) : null;

          if (freeSeat) {
            c.seatId = freeSeat.id;
            c.state = 'walking_to_seat';
            c.targetX = freeSeat.x;
            c.targetZ = freeSeat.z;
            c.stateUntilSimSec = now + store.config.avgStayMin * 60 * (0.6 + Math.random() * 0.9);
          } else {
            c.state = 'exiting';
            c.targetX = store.config.layout.door.x;
            c.targetZ = store.config.layout.door.z;
          }
        }
      } else if (c.state === 'walking_to_seat') {
        if (dist < 0.2) {
          c.state = 'seated';
          const seat = store.config.layout.seats.find((s) => s.id === c.seatId);
          if (seat) {
            c.facing = Math.atan2(seat.faceX - seat.x, seat.faceZ - seat.z);
          }
        }
      } else if (c.state === 'seated') {
        // Flag unpaid customers staying > 15 min
        if (!c.paid && now - c.enteredAtSimSec > 15 * 60) {
          c.unpaidLongStay = true;
        }
        if (now >= c.stateUntilSimSec) {
          c.seatId = null;
          if (c.hasDrink || c.hasVendingItem) {
            // Walk to trash bin before exiting
            c.state = 'dropping_trash';
            c.targetX = store.config.layout.trash.x - 0.5;
            c.targetZ = store.config.layout.trash.z;
          } else {
            c.state = 'exiting';
            c.targetX = store.config.layout.door.x;
            c.targetZ = store.config.layout.door.z;
          }
        }
      } else if (c.state === 'vending_walk') {
        if (dist < 0.35) {
          c.state = 'vending_buy';
          c.stateUntilSimSec = now + 10 + Math.random() * 8;
        }
      } else if (c.state === 'vending_buy') {
        if (now >= c.stateUntilSimSec) {
          const slot = this.pickVendingSlot(store);
          if (slot) {
            slot.stock = Math.max(0, slot.stock - 1);
            slot.soldToday += 1;
            store.vending.lastDispenseSimSec = now;
            c.paid = true;
            c.hasVendingItem = true;
            store.spatial.totalPurchased += 1;
            this.financeEngine.recordVendingOrder(store, slot, now, c.vendingReason === 'abandon_save');
          }

          // After vending purchase: sit if seat available & not takeout/abandon_save, else exit
          const wantSeat = c.vendingReason !== 'abandon_save' && Math.random() > store.config.takeoutRatio * 0.8;
          const freeSeat = wantSeat ? this.findFreeSeat(store) : null;
          if (freeSeat) {
            c.seatId = freeSeat.id;
            c.state = 'walking_to_seat';
            c.targetX = freeSeat.x;
            c.targetZ = freeSeat.z;
            c.stateUntilSimSec = now + store.config.avgStayMin * 60 * (0.5 + Math.random() * 0.7);
          } else {
            c.state = 'exiting';
            c.targetX = store.config.layout.door.x;
            c.targetZ = store.config.layout.door.z;
          }
        }
      } else if (c.state === 'dropping_trash') {
        if (dist < 0.45) {
          this.telemetryEngine.onCustomerTrashDrop(store, c.hasDrink, c.hasVendingItem);
          c.hasDrink = false;
          c.hasVendingItem = false;
          c.state = 'exiting';
          c.targetX = store.config.layout.door.x;
          c.targetZ = store.config.layout.door.z;
        }
      } else if (c.state === 'exiting') {
        if (dist < 0.35) {
          store.door.lastOpenedSimSec = now;
          toRemove.push(c.id);
        }
      }
    }

    if (toRemove.length > 0) {
      const remSet = new Set(toRemove);
      store.customers = store.customers.filter((c) => !remSet.has(c.id));
    }
  }

  pickBestMachine(store, now) {
    const usable = store.machines.filter((m) => m.status === 'online' || m.status === 'warning');
    if (usable.length === 0) return null;
    usable.sort((a, b) => Math.max(now, a.busyUntilSimSec) - Math.max(now, b.busyUntilSimSec));
    return usable[0];
  }

  addMotionDensity(store, x, z, dtSimSec) {
    const { width, depth } = store.config.dimensions;
    const { gridCols, gridRows, motionGrid } = store.spatial;
    const u = Math.max(0, Math.min(0.999, (x + width / 2) / width));
    const v = Math.max(0, Math.min(0.999, (z + depth / 2) / depth));
    const col = Math.floor(u * gridCols);
    const row = Math.floor(v * gridRows);
    const idx = row * gridCols + col;
    motionGrid[idx] = Math.min(100, motionGrid[idx] + dtSimSec * 0.45);
  }

  updateEnvironment(store, dtSimSec, heatwaveActive) {
    const dtMin = dtSimSec / 60;
    const occ = store.customers.length;
    const areaFactor = store.areaPyeong / 15; // Larger space buffers heat/CO2 slower

    // Outside temperature
    store.env.outsideTempC = heatwaveActive ? 34.5 : 27.5;

    // Natural drift toward outside temp + human body heat + 24h vending compressor rear heat
    const vendingHeatGain = (store.vending.compressorKw * 0.11) / areaFactor;
    const passiveHeatGain = (store.env.outsideTempC - store.env.tempC) * 0.015 + (occ * 0.035) / areaFactor + vendingHeatGain;

    let hvacEffect = 0;
    let hvacKw = 0.05;
    let fanLevel = 0;
    const diff = store.env.tempC - store.hvac.targetTempC;

    if (store.hvac.mode === 'cool') {
      if (diff > 0.2) {
        const load = Math.min(1, diff / 3.5 + 0.25);
        hvacEffect = -0.32 * load;
        hvacKw = store.config.hvacRatedKw * (0.35 + 0.65 * load);
        fanLevel = 0.35 + 0.65 * load;
      } else {
        hvacKw = store.config.hvacRatedKw * 0.14;
        fanLevel = 0.2;
      }
    } else if (store.hvac.mode === 'heat') {
      if (diff < -0.2) {
        const load = Math.min(1, -diff / 3.5 + 0.25);
        hvacEffect = 0.32 * load;
        hvacKw = store.config.hvacRatedKw * (0.4 + 0.6 * load);
        fanLevel = 0.35 + 0.65 * load;
      } else {
        hvacKw = store.config.hvacRatedKw * 0.14;
        fanLevel = 0.2;
      }
    } else if (store.hvac.mode === 'eco') {
      if (diff > 1.8) {
        hvacEffect = -0.14;
        hvacKw = store.config.hvacRatedKw * 0.28;
        fanLevel = 0.3;
      } else {
        hvacKw = store.config.hvacRatedKw * 0.08;
        fanLevel = 0.1;
      }
    } else {
      hvacKw = 0.02;
      fanLevel = 0;
    }

    store.hvac.powerKw = hvacKw;
    store.hvac.fanLevel = fanLevel;
    store.env.tempC = Math.max(17, Math.min(35, store.env.tempC + (passiveHeatGain + hvacEffect) * dtMin));

    // CO2 physics (ppm): baseline 430ppm, rises with occupancy, drops with HVAC ventilation
    const co2Gen = (occ * 19.5) / areaFactor;
    const ventRate = store.hvac.mode === 'off' ? 0.035 : 0.075 + fanLevel * 0.08;
    const co2Drop = (store.env.co2Ppm - 430) * ventRate;
    store.env.co2Ppm = Math.max(420, Math.min(1950, store.env.co2Ppm + (co2Gen - co2Drop) * dtMin));

    // Humidity (%)
    const targetHum = heatwaveActive ? 62 : 48;
    const humDelta = ((targetHum + occ * 0.9 - store.env.humidityPct) * 0.04 - (store.hvac.mode === 'cool' ? fanLevel * 0.6 : 0)) * dtMin;
    store.env.humidityPct = Math.max(32, Math.min(82, store.env.humidityPct + humDelta));
  }

  recomputeSpatialKpis(store, dtSimSec) {
    const sp = store.spatial;
    const totalIntent = sp.totalPurchased + sp.totalAbandoned;
    sp.abandonmentRatePct = totalIntent > 0 ? (sp.totalAbandoned / totalIntent) * 100 : 0;

    if (sp.leadTimeSamples.length > 0) {
      const sum = sp.leadTimeSamples.reduce((a, b) => a + b, 0);
      sp.avgLeadTimeSec = Math.round(sum / sp.leadTimeSamples.length);
    }

    const seatedCount = store.customers.filter((c) => c.state === 'seated').length;
    const totalSeats = Math.max(1, store.config.layout.seats.length);
    sp.seatUtilizationPct = Math.round((seatedCount / totalSeats) * 100);
    sp.unpaidLongStayCount = store.customers.filter((c) => c.unpaidLongStay).length;

    if (store.customers.length === 0) {
      store.emptyDurationMin += dtSimSec / 60;
    } else {
      store.emptyDurationMin = 0;
    }
  }
}
