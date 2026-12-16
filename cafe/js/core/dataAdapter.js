/**
 * Data Adapter Layer — Complete separation between UI/3D Viewport and Data Source.
 * Currently powered by MockLiveBroker emitting real-API-compatible payloads.
 * To connect a real store gateway (WebSocket + REST), implement the same DataAdapter interface.
 */

import { MENU_CATALOG } from '../config/stores.js';
import { FinanceEngine } from '../engine/financeEngine.js';
import { TelemetryEngine } from '../engine/telemetryEngine.js';
import { SpatialEngine } from '../engine/spatialEngine.js';
import { AiOpsEngine } from '../engine/aiOpsEngine.js';

export class DataAdapter {
  connect() { throw new Error('Not implemented'); }
  disconnect() { throw new Error('Not implemented'); }
  sendCommand(_storeId, _commandType, _payload) { throw new Error('Not implemented'); }
  injectIncident(_scenarioId) { throw new Error('Not implemented'); }
}

export class MockLiveBroker extends DataAdapter {
  constructor(stateStore) {
    super();
    this.stateStore = stateStore;
    this.financeEngine = new FinanceEngine();
    this.telemetryEngine = new TelemetryEngine();
    this.spatialEngine = new SpatialEngine(this.financeEngine, this.telemetryEngine);
    this.aiOpsEngine = new AiOpsEngine(this);

    this.timerId = null;
    this.lastFrameMs = 0;
    this.warmAccumSimSec = 0;
    this.dvrAccumSimSec = 0;
  }

  connect() {
    this.financeEngine.seedBaseline(this.stateStore, MENU_CATALOG);
    this.spatialEngine.seedInitialCustomers(this.stateStore);

    // Warm up 10 minutes of historical ticks so charts & DVR timeline have data immediately
    const origSim = this.stateStore.simTimeSec;
    this.stateStore.simTimeSec = origSim - 600;
    for (let i = 0; i < 12; i++) {
      this.stepSimulation(50, 0.2);
      this.stateStore.pushWarmSample();
      this.stateStore.captureDvrSnapshot();
    }
    this.aiOpsEngine.updateLevel3Advisory(this.stateStore);
    this.stateStore.recordEvent('store-1', 'info', '3개 지점 라이브 텔레메트리 게이트웨이 연결 완료');
    this.stateStore.notify('all');

    this.lastFrameMs = performance.now();
    this.timerId = window.setInterval(() => this.tick(), 100);
  }

  disconnect() {
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  tick() {
    const nowMs = performance.now();
    const dtRealSec = Math.min(0.25, (nowMs - this.lastFrameMs) / 1000);
    this.lastFrameMs = nowMs;

    if (this.stateStore.paused) return;

    // Base time compression: 1x = 4 sim-sec per real-sec so customer motion & events feel lively
    const dtSimSec = dtRealSec * 4 * this.stateStore.simSpeed;
    this.stepSimulation(dtSimSec, dtRealSec);

    this.warmAccumSimSec += dtSimSec;
    if (this.warmAccumSimSec >= 30) {
      this.warmAccumSimSec = 0;
      this.stateStore.pushWarmSample();
    }

    this.dvrAccumSimSec += dtSimSec;
    if (this.dvrAccumSimSec >= 45) {
      this.dvrAccumSimSec = 0;
      this.stateStore.captureDvrSnapshot();
    }

    this.stateStore.notify('tick');
  }

  stepSimulation(dtSimSec, dtRealSec) {
    this.stateStore.simTimeSec += dtSimSec;
    this.spatialEngine.step(this.stateStore, dtSimSec, dtRealSec);
    this.telemetryEngine.step(this.stateStore, dtSimSec);
    this.financeEngine.step(this.stateStore, dtSimSec);
    this.aiOpsEngine.step(this.stateStore);
  }

  /**
   * Bidirectional Remote Control Command Execution
   */
  sendCommand(storeId, commandType, payload = {}) {
    const st = this.stateStore.stores[storeId];
    if (!st) return { ok: false, error: 'Store not found' };
    const now = this.stateStore.simTimeSec;

    switch (commandType) {
      case 'set_hvac': {
        if (payload.mode) st.hvac.mode = payload.mode;
        if (typeof payload.targetTempC === 'number') {
          st.hvac.targetTempC = Math.max(18, Math.min(28, payload.targetTempC));
        }
        this.stateStore.recordEvent(
          storeId,
          'info',
          `${st.code} 냉난방기 설정 변경 (${st.hvac.mode.toUpperCase()} / ${st.hvac.targetTempC.toFixed(1)}°C)`
        );
        break;
      }

      case 'set_lights': {
        st.lights.dimmed = Boolean(payload.dimmed);
        st.lights.level = st.lights.dimmed ? 0.45 : 1.0;
        break;
      }

      case 'rinse_machine': {
        const m = st.machines.find((x) => x.id === payload.machineId) || st.machines[0];
        if (m) {
          m.status = 'rinsing';
          m.busyUntilSimSec = now + 35;
          m.faultCode = '원격 세척 진행 중';
          st.deviceLogs.unshift({ simTimeSec: now, text: `${m.label} 원격 세척(Rinse) 실행` });
          if (st.deviceLogs.length > 15) st.deviceLogs.pop();
          this.stateStore.recordEvent(storeId, 'info', `${st.code} ${m.label} 원격 세척(Rinse) 시작`);
        }
        break;
      }

      case 'reboot_machine': {
        const m = st.machines.find((x) => x.id === payload.machineId) || st.machines[0];
        if (m) {
          m.status = 'rebooting';
          m.busyUntilSimSec = now + 50;
          m.faultCode = '원격 리부트 중';
          st.deviceLogs.unshift({ simTimeSec: now, text: `${m.label} 원격 리부트 실행` });
          if (st.deviceLogs.length > 15) st.deviceLogs.pop();
          this.stateStore.recordEvent(storeId, 'info', `${st.code} ${m.label} 원격 리부트 실행`);
        }
        break;
      }

      case 'reset_icemaker': {
        st.iceMaker.status = 'online';
        st.iceMaker.producing = true;
        st.iceMaker.overheating = false;
        st.iceMaker.condenserTempC = 35.8;
        st.iceMaker.productionRatePct = 100;
        st.deviceLogs.unshift({ simTimeSec: now, text: '제빙기 사이클 리셋 및 응축기 정상화' });
        if (st.deviceLogs.length > 15) st.deviceLogs.pop();
        this.stateStore.recordEvent(storeId, 'info', `${st.code} 제빙기 원격 재가동 완료`);
        break;
      }

      case 'restart_kiosk': {
        st.kiosk.lagFault = false;
        st.kiosk.pgLatencyMs = 115;
        st.kiosk.status = 'online';
        st.deviceLogs.unshift({ simTimeSec: now, text: '키오스크 앱 원격 재시작 -> PG 응답 정상화(115ms)' });
        if (st.deviceLogs.length > 15) st.deviceLogs.pop();
        this.stateStore.recordEvent(storeId, 'info', `${st.code} 키오스크 앱 원격 재시작 완료`);
        break;
      }

      case 'toggle_menu_soldout': {
        const { menuId, soldOut } = payload;
        const set = new Set(st.kiosk.soldOutMenuIds);
        if (soldOut) set.add(menuId);
        else set.delete(menuId);
        st.kiosk.soldOutMenuIds = Array.from(set);
        const menu = MENU_CATALOG.find((m) => m.id === menuId);
        this.stateStore.recordEvent(
          storeId,
          'info',
          `${st.code} 키오스크 [${menu ? menu.name : menuId}] ${soldOut ? '일시품절' : '판매재개'}`
        );
        break;
      }

      case 'set_door': {
        if (typeof payload.locked === 'boolean') {
          st.door.locked = payload.locked;
          this.stateStore.recordEvent(
            storeId,
            'info',
            `${st.code} 출입문 원격 ${payload.locked ? '잠금' : '잠금 해제'}`
          );
        }
        if (payload.pulseOpen) {
          st.door.locked = false;
          st.door.lastOpenedSimSec = now;
          st.door.openLevel = 1;
          this.stateStore.recordEvent(storeId, 'info', `${st.code} 출입문 원격 개방`);
        }
        break;
      }

      case 'broadcast_tts': {
        const msg = payload.message || '쾌적한 매장 이용을 위해 1인 1음료 주문을 부탁드립니다.';
        st.speaker.activeUntilSimSec = now + 22;
        st.speaker.lastMessage = msg;
        this.stateStore.recordEvent(storeId, 'info', `${st.code} TTS 안내방송 송출`);

        // Behavioral feedback: Unpaid long-stay customers react by ordering or leaving
        st.customers.forEach((c) => {
          if (c.unpaidLongStay) {
            c.unpaidLongStay = false;
            c.seatId = null;
            if (Math.random() < 0.4) {
              c.state = 'entering';
              c.targetX = st.config.layout.queueAnchor.x;
              c.targetZ = st.config.layout.queueAnchor.z;
            } else {
              c.state = 'exiting';
              c.targetX = st.config.layout.door.x;
              c.targetZ = st.config.layout.door.z;
            }
          }
        });
        break;
      }

      case 'restock_store': {
        st.inventory.beansG = st.config.inventoryMax.beansG;
        st.inventory.powderG = st.config.inventoryMax.powderG;
        st.inventory.cups = st.config.inventoryMax.cups;
        st.inventory.iceKg = st.config.inventoryMax.iceKg;
        st.trash.fillPct = 5;
        st.trash.status = 'online';
        st.kiosk.soldOutMenuIds = [];
        this.stateStore.recordEvent(storeId, 'info', `${st.code} 원재료 보충 및 쓰레기통 비우기 완료`);
        break;
      }

      case 'vending_set_discount': {
        const sl = st.vending.slots.find((x) => x.id === payload.slotId);
        if (sl) {
          const pct = Math.max(0, Math.min(50, Number(payload.discountPct) || 0));
          sl.discountPct = pct;
          sl.price = Math.round((sl.basePrice * (1 - pct / 100)) / 100) * 100;
          this.stateStore.recordEvent(
            storeId,
            'info',
            `${st.code} 자판기 [${sl.name}] ${pct > 0 ? `${pct}% 할인 적용 (${sl.price}원)` : '정가 복원'}`
          );
        }
        break;
      }

      case 'vending_toggle_lock': {
        const sl = st.vending.slots.find((x) => x.id === payload.slotId);
        if (sl) {
          sl.locked = Boolean(payload.locked);
          this.stateStore.recordEvent(
            storeId,
            'info',
            `${st.code} 자판기 [${sl.name}] 슬롯 ${sl.locked ? '판매 잠금' : '판매 재개'}`
          );
        }
        break;
      }

      case 'vending_clear_jam': {
        const sl = st.vending.slots.find((x) => x.id === payload.slotId) || st.vending.slots.find((x) => x.jammed);
        if (sl) {
          sl.jammed = false;
          sl.locked = false;
          st.vending.dropSensorStatus = 'ok';
          st.vending.lastFaultNote = null;
          this.stateStore.recordEvent(storeId, 'info', `${st.code} 자판기 [${sl.name}] 모터 원격 재구동 및 결제 취소 완료`);
        }
        break;
      }

      case 'vending_lock_chilled': {
        st.vending.slots.forEach((sl) => {
          if (sl.chilled) sl.locked = true;
        });
        this.stateStore.recordEvent(storeId, 'warning', `${st.code} 자판기 냉장·신선 슬롯 선별 판매 중단 (상온 스낵 유지)`);
        break;
      }

      case 'vending_fix_cooling': {
        st.vending.coolingFault = false;
        st.vending.internalTempC = 4.2;
        st.vending.lastFaultNote = null;
        st.vending.slots.forEach((sl) => {
          if (!sl.jammed) sl.locked = false;
        });
        this.stateStore.recordEvent(storeId, 'info', `${st.code} 자판기 컴프레서 원격 복구 및 냉장 정상화`);
        break;
      }

      case 'vending_restock': {
        let wasteQty = 0;
        st.vending.slots.forEach((sl) => {
          if (sl.expiryDays <= 1 && sl.stock > 0) {
            this.financeEngine.recordVendingWaste(st, sl, sl.stock);
            wasteQty += sl.stock;
          }
          sl.stock = sl.maxStock;
          sl.expiryDays = sl.chilled ? 7 : 45;
          sl.discountPct = 0;
          sl.price = sl.basePrice;
          sl.locked = false;
          sl.jammed = false;
        });
        st.vending.coolingFault = false;
        st.vending.internalTempC = 4.2;
        st.vending.lastFaultNote = null;
        this.stateStore.recordEvent(
          storeId,
          'info',
          `${st.code} 자판기 전 슬롯 보충 완료${wasteQty > 0 ? ` (임박 상품 ${wasteQty}개 회수·폐기 집계)` : ''}`
        );
        break;
      }

      default:
        return { ok: false, error: `Unknown command ${commandType}` };
    }

    this.stateStore.notify('command');
    return { ok: true };
  }

  /**
   * Incident Injection Scenarios for Stress-Testing Store OS & AI Ops
   */
  injectIncident(scenarioId) {
    const now = this.stateStore.simTimeSec;
    switch (scenarioId) {
      case 'heatwave_peak': {
        this.stateStore.heatwaveActive = true;
        this.stateStore.getStoreList().forEach((st) => {
          st.env.tempC = Math.min(31, st.env.tempC + 3.8);
          st.env.co2Ppm = Math.min(1500, st.env.co2Ppm + 340);
          // Spawn burst of 3 customers at Store 1 & Store 2
          if (st.id !== 'store-3') {
            for (let i = 0; i < 3; i++) {
              st.customers.push({
                id: `inc-${Math.floor(Math.random() * 9000 + 1000)}`,
                x: st.config.layout.door.x + (i - 1) * 0.4,
                z: st.config.layout.door.z - 0.3,
                targetX: st.config.layout.queueAnchor.x,
                targetZ: st.config.layout.queueAnchor.z,
                facing: Math.PI,
                state: 'entering',
                paid: false,
                unpaidLongStay: false,
                seatId: null,
                enteredAtSimSec: now,
                stateUntilSimSec: now + 15,
                orderStartedSimSec: null,
                orderedMenu: null,
                hasDrink: false,
              });
            }
          }
        });
        this.stateStore.recordEvent('store-1', 'danger', '[돌발주입] 폭염(34.5°C) + 피크타임 주문 급증 발생');
        break;
      }

      case 'cup_jam': {
        const st1 = this.stateStore.stores['store-1'];
        const m = st1.machines[0];
        m.status = 'fault';
        m.faultCode = '컵 디스펜서 걸림 (E-402)';
        m.brewPressureBar = 3.4;
        m.boilerTempC = 86.2;
        this.stateStore.recordEvent('store-1', 'danger', '[돌발주입] 1호점 커피머신 A 컵 걸림 장애(E-402)');
        break;
      }

      case 'ice_outage': {
        const st1 = this.stateStore.stores['store-1'];
        st1.iceMaker.status = 'fault';
        st1.iceMaker.producing = false;
        st1.inventory.iceKg = Math.min(st1.inventory.iceKg, 1.4);
        this.stateStore.recordEvent('store-1', 'danger', '[돌발주입] 1호점 제빙기 가동 중단 (얼음 잔량 급감)');
        break;
      }

      case 'night_loiter': {
        const st3 = this.stateStore.stores['store-3'];
        const freeSeats = st3.config.layout.seats.filter(
          (s) => !st3.customers.some((c) => c.seatId === s.id)
        );
        for (let i = 0; i < Math.min(2, freeSeats.length); i++) {
          const seat = freeSeats[i];
          st3.customers.push({
            id: `loit-${Math.floor(Math.random() * 9000 + 1000)}`,
            x: seat.x,
            z: seat.z,
            targetX: seat.x,
            targetZ: seat.z,
            facing: Math.atan2(seat.faceX - seat.x, seat.faceZ - seat.z),
            state: 'seated',
            paid: false,
            unpaidLongStay: true,
            seatId: seat.id,
            enteredAtSimSec: now - 2400,
            stateUntilSimSec: now + 3600,
            orderStartedSimSec: null,
            orderedMenu: null,
            hasDrink: false,
          });
        }
        this.stateStore.recordEvent('store-3', 'warning', '[돌발주입] 3호점 비구매 장기 체류자 2명 발생');
        break;
      }

      case 'crowd_co2_trash': {
        const st2 = this.stateStore.stores['store-2'];
        st2.env.co2Ppm = 1320;
        st2.env.tempC = 27.6;
        st2.trash.fillPct = 91;
        st2.trash.status = 'warning';
        this.stateStore.recordEvent('store-2', 'danger', '[돌발주입] 2호점 밀집 CO2(1320ppm) 및 쓰레기통 91% 임계');
        break;
      }

      case 'vending_jam': {
        const st1 = this.stateStore.stores['store-1'];
        const sl = st1.vending.slots[1] || st1.vending.slots[0];
        sl.jammed = true;
        st1.vending.dropSensorStatus = 'jam';
        st1.vending.status = 'fault';
        st1.vending.lastFaultNote = `[${sl.name}] 적외선 투출 센서 걸림 (Drop Failure)`;
        this.stateStore.recordEvent('store-1', 'danger', `[돌발주입] 1호점 자판기 [${sl.name}] 투출 걸림(Drop Failure)`);
        break;
      }

      case 'vending_cooling': {
        const st2 = this.stateStore.stores['store-2'];
        st2.vending.coolingFault = true;
        st2.vending.internalTempC = 11.4;
        st2.vending.status = 'fault';
        st2.vending.lastFaultNote = '컴프레서 냉각 이상 (내부 11.4°C · 변질 위험)';
        this.stateStore.recordEvent('store-2', 'danger', '[돌발주입] 2호점 자판기 냉각 이상 (내부 온도 11.4°C 상승)');
        break;
      }

      case 'vending_expiry': {
        const st3 = this.stateStore.stores['store-3'];
        const freshSlot = st3.vending.slots.find((s) => s.chilled) || st3.vending.slots[0];
        freshSlot.expiryDays = 1;
        freshSlot.discountPct = 0;
        freshSlot.price = freshSlot.basePrice;
        freshSlot.stock = Math.max(4, freshSlot.stock);
        this.stateStore.recordEvent('store-3', 'warning', `[돌발주입] 3호점 자판기 [${freshSlot.name}] 소비기한 임박(D-1)`);
        break;
      }

      case 'grinder_degrade': {
        const st1 = this.stateStore.stores['store-1'];
        const m = st1.machines[0];
        m.degrading = true;
        m.shotTimeSec = 32.8;
        m.brewPressureBar = 7.7;
        m.status = 'warning';
        m.faultCode = '그라인더 막힘 전조 (추출 32.8초 지연)';
        st1.deviceLogs.unshift({ simTimeSec: now, text: `${m.label} 추출 30초 초과 전조 감지` });
        this.stateStore.recordEvent('store-1', 'warning', '[전조주입] 1호점 커피머신 A 그라인더 막힘 전조 발생');
        break;
      }

      case 'icemaker_overheat': {
        const st2 = this.stateStore.stores['store-2'];
        st2.iceMaker.overheating = true;
        st2.iceMaker.condenserTempC = 49.5;
        st2.iceMaker.productionRatePct = 58;
        st2.iceMaker.status = 'warning';
        st2.deviceLogs.unshift({ simTimeSec: now, text: '제빙기 응축기 과열(49.5°C) · 생산 속도 저하' });
        this.stateStore.recordEvent('store-2', 'warning', '[전조주입] 2호점 제빙기 응축기 과열 전조 발생');
        break;
      }

      case 'kiosk_lag': {
        const st1 = this.stateStore.stores['store-1'];
        st1.kiosk.lagFault = true;
        st1.kiosk.pgLatencyMs = 980;
        st1.kiosk.status = 'critical';
        st1.deviceLogs.unshift({ simTimeSec: now, text: '키오스크 PG 통신 지연 급등 (980ms)' });
        this.stateStore.recordEvent('store-1', 'danger', '[전조주입] 1호점 키오스크 통신·PG 응답 지연(980ms)');
        break;
      }
    }

    // Trigger immediate AI evaluation
    this.aiOpsEngine.lastEvalSimSec = 0;
    this.aiOpsEngine.step(this.stateStore);
    this.stateStore.captureDvrSnapshot();
    this.stateStore.notify('incident');
  }
}
