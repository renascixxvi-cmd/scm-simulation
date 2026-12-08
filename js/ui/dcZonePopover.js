// 3D 물류센터(DC) · 풀필먼트 센터(FC) 내부 구역 클릭 시 열리는 퀵 제어 팝오버

import { WAREHOUSE_OPS } from '../config.js';
import { simState, getNodeOO, isNodeBypassed, setWholesalerBypass, syncWarehouseDerived } from '../engine/simulation.js';
import { formatDcOccupancy } from '../engine/kpi.js';
import { sceneRef } from './sceneRef.js';
import { getEl, showToast } from './dom.js';
import { playToggle } from './soundFx.js';

const ZONE_INFO = {
  INBOUND: {
    title: '01 입고 · 하역 도크 스캔',
    desc: '공장에서 도착한 완제품을 하역 베이에서 검수·하역합니다. 보관·하역 모드 ON 시 도크 한도를 초과한 물량은 야드에서 대기(체선료)합니다.'
  },
  ASRS: {
    title: '02 AS/RS 3단 자동화 랙',
    desc: '크로스도킹 외 물량을 3단 팔레트 랙에 보관합니다. 보관 용량(capacityMax)을 넘기면 임시 적치 초과 비용이 발생합니다.'
  },
  CROSSDOCK: {
    title: '03 크로스도킹 직통 · AGV 피킹',
    desc: '보관 랙을 거치지 않고 입고 즉시 분류기로 직행(리드타임 단축·버퍼 절감)하며, 보관 물량은 AGV가 분류기로 운반합니다.'
  },
  SORTER: {
    title: '04 자동 분류기 · 다이버터',
    desc: '바코드 스캔 후 다이버터 패들이 일반 도매 출하 슈트와 직배송 익스프레스 슈트로 자동 분류합니다.'
  },
  DISPATCH: {
    title: '05 출하 도크 · 스테이징',
    desc: '분류 완료된 화물을 상차 대기합니다. 하역 한도 초과 또는 미납(Backlog) 발생 시 출하 비콘이 적색으로 점멸합니다.'
  }
};

const D2C_FC_ZONE_INFO = {
  INBOUND: {
    title: '01 랜덤 스토우 (Random Stow)',
    desc: '쿠팡/아마존 방식: 입고 상품을 빈 선반에 즉시 랜덤 진열하고 바코드로 위치를 자동 매핑해 적치 시간을 단축합니다.'
  },
  ASRS: {
    title: '02 AGV Kiva 파드 (Goods-to-Person)',
    desc: '작업자가 걸어 다니지 않고 오렌지 AGV 로봇이 선반(Pod)을 통째로 들어 올려 피킹 스테이션으로 운반합니다.'
  },
  CROSSDOCK: {
    title: '03 오토배거 · 자동 송장 (Auto-Bagger)',
    desc: '피킹 완료된 상품을 폴리백/로켓박스로 자동 포장하고 운송장 바코드를 고속 부착합니다.'
  },
  SORTER: {
    title: '04 소팅봇 아레나 (Sorting Bot)',
    desc: '쿠팡 대구 FC 방식: 틸트-트레이 소팅봇들이 운송장을 인식해 수도권·경기·지방·새벽 4개 캠프 슈트로 자동 투하합니다.'
  },
  DISPATCH: {
    title: '05 로켓 캠프 롤테이너 도크',
    desc: '캠프별로 분류된 택배를 롤테이너 케이지에 적재해 당일/새벽 출차합니다. 처리 용량(fcPickCapa)을 넘기면 익일 이월됩니다.'
  }
};

let activeDcZoneId = null;
let onMutateHook = null;

export function bindDcZonePopover(onMutate) {
  onMutateHook = onMutate;
  const closeBtn = getEl('dc-pop-close');
  if (closeBtn) {
    closeBtn.addEventListener('click', () => closeDcZonePopover());
  }
}

export function openDcZonePopover(zoneId) {
  activeDcZoneId = zoneId;
  const pop = getEl('dc-zone-pop');
  if (pop) pop.classList.remove('hidden');
  renderDcZonePopover();
}

export function closeDcZonePopover() {
  activeDcZoneId = null;
  const pop = getEl('dc-zone-pop');
  if (pop) pop.classList.add('hidden');
}

export function syncDcZonePopover() {
  if (!activeDcZoneId || simState.focusedInteriorId !== 'DISTRIBUTOR') {
    if (activeDcZoneId) closeDcZonePopover();
    return;
  }
  renderDcZonePopover();
}

function renderDcZonePopover() {
  const titleEl = getEl('dc-pop-title');
  const badgeEl = getEl('dc-pop-badge');
  const descEl = getEl('dc-pop-desc');
  const kpiEl = getEl('dc-pop-kpis');
  const ctrlEl = getEl('dc-pop-ctrls');
  if (!titleEl || !kpiEl || !ctrlEl) return;

  const isD2c = simState.modelId === 'd2c';
  const info = (isD2c ? D2C_FC_ZONE_INFO[activeDcZoneId] : ZONE_INFO[activeDcZoneId]) || ZONE_INFO.CROSSDOCK;
  const dc = simState.nodes.DISTRIBUTOR;
  const dm = simState.dcMetrics;
  const occ = formatDcOccupancy(dc.oh, dm.capacityMax);
  const whBypassed = isNodeBypassed('WHOLESALER');
  const whOps = Boolean(dm.warehouseOpsOpen);
  const L = WAREHOUSE_OPS.limits;
  const slaPct = dm.sameDayOrders > 0
    ? ((dm.sameDayFulfilled / dm.sameDayOrders) * 100).toFixed(1)
    : '100.0';

  titleEl.textContent = info.title;
  if (descEl) descEl.textContent = info.desc;
  if (badgeEl) {
    if (whOps && dm.inboundDockQueue > 0) {
      badgeEl.textContent = `하역 대기 ${dm.inboundDockQueue} EA`;
      badgeEl.className = 'fac-pop-badge is-warn';
    } else if (whOps && dm.lastOverflow > 0) {
      badgeEl.textContent = `보관 초과 +${dm.lastOverflow}`;
      badgeEl.className = 'fac-pop-badge is-down';
    } else if (dc.backlog > 0) {
      badgeEl.textContent = `출하 지연 (${dc.backlog} EA)`;
      badgeEl.className = 'fac-pop-badge is-down';
    } else if (isD2c) {
      badgeEl.textContent = `당일 SLA ${slaPct}%`;
      badgeEl.className = 'fac-pop-badge is-ok';
    } else if (whBypassed) {
      badgeEl.textContent = '직배송 활성';
      badgeEl.className = 'fac-pop-badge is-ok';
    } else {
      badgeEl.textContent = `점유율 ${occ}`;
      badgeEl.className = 'fac-pop-badge';
    }
  }

  kpiEl.innerHTML = isD2c
    ? `
      <div class="int-kpi"><span>당일 출고율 (SLA)</span><strong>${slaPct}%</strong></div>
      <div class="int-kpi"><span>FC 피킹·분류 한도</span><strong>${dc.lastShipped} / ${dm.fcPickCapa} EA</strong></div>
      <div class="int-kpi"><span>파드 보관 (OH)</span><strong>${dc.oh} / ${dm.capacityMax} EA</strong></div>
      <div class="int-kpi"><span>하역 한도 · 대기</span><strong>${whOps ? `${dm.handlingCapa} EA · 대기 ${dm.inboundDockQueue}` : '무제한'}</strong></div>
    `
    : `
      <div class="int-kpi"><span>직전 하역 / 입고</span><strong>${whOps ? dm.lastUnloaded : dc.lastArrived} / ${dc.lastArrived} EA</strong></div>
      <div class="int-kpi"><span>랙 보관 / 용량</span><strong>${dc.oh} / ${dm.capacityMax} EA (${occ})</strong></div>
      <div class="int-kpi"><span>도크 한도 · 가동</span><strong>${whOps ? `${dm.handlingCapa} EA (${dm.dockUtilPct}%)` : '무제한'}</strong></div>
      <div class="int-kpi"><span>대기 · 초과 재고</span><strong>${whOps ? `대기 ${dm.inboundDockQueue} · 초과 ${dm.lastOverflow}` : `${dc.lastShipped} / ${getNodeOO('DISTRIBUTOR')} OO`}</strong></div>
    `;

  const agvRow = isD2c
    ? `
      <label class="toggle-wrap toggle-row" style="margin-bottom:4px;">
        <span>AGV · 소팅봇 자동화 (한도 65↔110 EA, $18/턴)</span>
        <input id="dc-pop-agv" type="checkbox" ${dm.agvAutomation ? 'checked' : ''} />
        <span class="switch"></span>
      </label>
    `
    : '';

  const whOpsControls = whOps
    ? `
      <div class="slider-item">
        <div class="slider-head"><span>랙 보관 용량 (Capacity)</span><strong class="tabular">${dm.capacityMax} EA</strong></div>
        <input id="dc-pop-cap" type="range" min="${L.capacityMax.min}" max="${L.capacityMax.max}" step="20" value="${dm.capacityMax}" />
      </div>
      <div class="slider-item">
        <div class="slider-head"><span>하역 도크 베이 수</span><strong class="tabular">${dm.dockBays} 개</strong></div>
        <input id="dc-pop-bays" type="range" min="${L.dockBays.min}" max="${L.dockBays.max}" step="1" value="${dm.dockBays}" />
      </div>
      <div class="slider-item">
        <div class="slider-head"><span>하역 작업반 (Crew)</span><strong class="tabular">${dm.handlingCrew} 조</strong></div>
        <input id="dc-pop-crew" type="range" min="${L.handlingCrew.min}" max="${L.handlingCrew.max}" step="1" value="${dm.handlingCrew}" />
      </div>
      <label class="toggle-wrap toggle-row">
        <span>자동 하역 설비 (도크레벨러 +35%, $${WAREHOUSE_OPS.mechanizedCostPerTurn}/턴)</span>
        <input id="dc-pop-mech" type="checkbox" ${dm.mechanizedDock ? 'checked' : ''} />
        <span class="switch"></span>
      </label>
      <label class="toggle-wrap toggle-row">
        <span>ABC 슬로팅 보관 (동선 +20%, $${WAREHOUSE_OPS.slottingCostPerTurn}/턴)</span>
        <input id="dc-pop-slot" type="checkbox" ${dm.storagePolicy === 'slotting' ? 'checked' : ''} />
        <span class="switch"></span>
      </label>
    `
    : '';

  ctrlEl.innerHTML = `
    ${agvRow}
    <label class="toggle-wrap toggle-row" style="margin-bottom:4px;">
      <span>보관·하역 운영 제약 모드 (한도 ${dm.handlingCapa} EA)</span>
      <input id="dc-pop-whops" type="checkbox" ${whOps ? 'checked' : ''} />
      <span class="switch"></span>
    </label>
    ${whOpsControls}
    <div class="slider-item">
      <div class="slider-head"><span>크로스도킹 비율</span><strong class="tabular">${dm.crossDockRate}%</strong></div>
      <input id="dc-pop-cd" type="range" min="0" max="80" step="5" value="${dm.crossDockRate}" />
    </div>
    <div class="slider-item">
      <div class="slider-head"><span>안전재고 (유효 버퍼 ${dm.effectiveBuffer} EA)</span><strong class="tabular">${dc.safetyStock} EA</strong></div>
      <input id="dc-pop-ss" type="range" min="10" max="150" step="5" value="${dc.safetyStock}" />
    </div>
    <div class="slider-item">
      <div class="slider-head"><span>계획 출하 리드타임</span><strong class="tabular">${dc.plannedLT} 턴</strong></div>
      <input id="dc-pop-lt" type="range" min="1" max="5" step="1" value="${dc.plannedLT}" />
    </div>
    <label class="toggle-wrap toggle-row" style="margin-top:4px;">
      <span>도매 생략 (소매 직배송 익스프레스)</span>
      <input id="dc-pop-bypass" type="checkbox" ${whBypassed ? 'checked' : ''} />
      <span class="switch"></span>
    </label>
  `;

  const syncAll = () => {
    syncWarehouseDerived();
    if (sceneRef.current) sceneRef.current.syncTurnState(simState);
    if (typeof onMutateHook === 'function') onMutateHook();
    renderDcZonePopover();
  };

  const agvEl = getEl('dc-pop-agv');
  if (agvEl) {
    agvEl.addEventListener('change', (e) => {
      dm.agvAutomation = e.target.checked;
      dm.fcPickCapa = dm.agvAutomation ? 110 : 65;
      playToggle(e.target.checked);
      syncAll();
      showToast(dm.agvAutomation ? 'AGV·소팅봇 자동화 ON (처리 한도 110 EA)' : 'AGV·소팅봇 OFF (수동 처리 한도 65 EA)');
    });
  }

  getEl('dc-pop-whops').addEventListener('change', (e) => {
    dm.warehouseOpsOpen = e.target.checked;
    playToggle(e.target.checked);
    syncAll();
    showToast(e.target.checked ? `보관·하역 제약 모드 ON (도크 한도 ${dm.handlingCapa} EA/턴)` : '보관·하역 제약 모드 OFF (기존 무제한 처리)');
  });

  if (whOps) {
    getEl('dc-pop-cap').addEventListener('input', (e) => {
      dm.capacityMax = Number(e.target.value);
      syncAll();
    });
    getEl('dc-pop-bays').addEventListener('input', (e) => {
      dm.dockBays = Number(e.target.value);
      syncAll();
    });
    getEl('dc-pop-crew').addEventListener('input', (e) => {
      dm.handlingCrew = Number(e.target.value);
      syncAll();
    });
    getEl('dc-pop-mech').addEventListener('change', (e) => {
      dm.mechanizedDock = e.target.checked;
      playToggle(e.target.checked);
      syncAll();
    });
    getEl('dc-pop-slot').addEventListener('change', (e) => {
      dm.storagePolicy = e.target.checked ? 'slotting' : 'fifo';
      playToggle(e.target.checked);
      syncAll();
    });
  }

  getEl('dc-pop-cd').addEventListener('input', (e) => {
    dm.crossDockRate = Number(e.target.value);
    syncAll();
  });
  getEl('dc-pop-ss').addEventListener('input', (e) => {
    dc.safetyStock = Number(e.target.value);
    syncAll();
  });
  getEl('dc-pop-lt').addEventListener('input', (e) => {
    dc.plannedLT = Number(e.target.value);
    syncAll();
  });
  getEl('dc-pop-bypass').addEventListener('change', (e) => {
    const on = setWholesalerBypass(e.target.checked);
    playToggle(on);
    syncAll();
    showToast(on ? 'DC 직배송 익스프레스 모드를 켰습니다' : '도매상 경유 모드로 복원했습니다');
  });
}
