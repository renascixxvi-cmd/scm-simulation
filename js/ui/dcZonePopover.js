// 3D 물류센터(DC) · 풀필먼트 센터(FC) 내부 구역 클릭 시 열리는 퀵 제어 팝오버

import { simState, getNodeOO, isNodeBypassed, setWholesalerBypass } from '../engine/simulation.js';
import { formatDcOccupancy } from '../engine/kpi.js';
import { sceneRef } from './sceneRef.js';
import { getEl, showToast } from './dom.js';

const ZONE_INFO = {
  INBOUND: {
    title: '01 입고 · 바코드 스캔',
    desc: '공장에서 도착한 완제품을 검수하고, 크로스도킹 직통 물량과 AS/RS 보관 적치 물량으로 분기합니다.'
  },
  ASRS: {
    title: '02 AS/RS 3단 자동화 랙',
    desc: '크로스도킹 외 물량을 3단 팔레트 랙에 보관합니다. 스태커 크레인이 입출고를 수행하며 우측 게이지가 점유율을 표시합니다.'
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
    desc: '분류 완료된 화물을 상차 대기합니다. 미납(Backlog) 발생 시 출하 비콘이 적색으로 점멸합니다.'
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

  const info = ZONE_INFO[activeDcZoneId] || ZONE_INFO.CROSSDOCK;
  const dc = simState.nodes.DISTRIBUTOR;
  const dm = simState.dcMetrics;
  const occ = formatDcOccupancy(dc.oh, dm.capacityMax);
  const whBypassed = isNodeBypassed('WHOLESALER');

  titleEl.textContent = info.title;
  if (descEl) descEl.textContent = info.desc;
  if (badgeEl) {
    if (dc.backlog > 0) {
      badgeEl.textContent = `출하 지연 (${dc.backlog} EA)`;
      badgeEl.className = 'fac-pop-badge is-down';
    } else if (whBypassed) {
      badgeEl.textContent = '직배송 활성';
      badgeEl.className = 'fac-pop-badge is-ok';
    } else {
      badgeEl.textContent = `점유율 ${occ}`;
      badgeEl.className = 'fac-pop-badge';
    }
  }

  kpiEl.innerHTML = `
    <div class="int-kpi"><span>직전 입고</span><strong>${dc.lastArrived} EA</strong></div>
    <div class="int-kpi"><span>랙 보관 (OH)</span><strong>${dc.oh} EA (${occ})</strong></div>
    <div class="int-kpi"><span>크로스도킹</span><strong>${dm.lastCrossDocked} EA (${dm.crossDockRate}%)</strong></div>
    <div class="int-kpi"><span>직전 출고 / OO</span><strong>${dc.lastShipped} / ${getNodeOO('DISTRIBUTOR')} EA</strong></div>
  `;

  ctrlEl.innerHTML = `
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
    if (sceneRef.current) sceneRef.current.syncTurnState(simState);
    if (typeof onMutateHook === 'function') onMutateHook();
    renderDcZonePopover();
  };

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
    syncAll();
    showToast(on ? 'DC 직배송 익스프레스 모드를 켰습니다' : '도매상 경유 모드로 복원했습니다');
  });
}
