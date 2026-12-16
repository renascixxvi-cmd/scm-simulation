/**
 * Dedicated Predictive What-If Simulation Screen (예측 시뮬레이션)
 * Evaluates scenarios non-destructively starting from the live 3-store state,
 * comparing Baseline vs Scenario (No AI) vs Scenario (AI Autonomous Ops).
 */

import { FINANCE_CONSTANTS } from '../config/stores.js';
import { formatKRW, formatSimTime } from '../core/stateStore.js';
import { drawSimulationCompareChart } from './charts.js';

const SCENARIOS = [
  {
    id: 'heatwave_peak',
    title: '폭염 + 피크타임 급증',
    tag: '전 지점',
    desc: '외기 34.5°C 폭염과 점심·오후 주문 급증이 겹쳐 냉방 전력과 얼음·컵 소진이 가속되는 상황',
    defaults: { trafficDeltaPct: 45, outsideTempC: 35, targetStore: 'all' },
  },
  {
    id: 'cup_jam',
    title: '1호점 머신 컵 걸림 (E-402)',
    tag: '1호점 강남',
    desc: '커피머신 A 컵 디스펜서 장애로 제조 용량이 50% 저하되고 키오스크 대기열 이탈이 급증하는 상황',
    defaults: { trafficDeltaPct: 10, outsideTempC: 28, targetStore: 'store-1' },
  },
  {
    id: 'ice_outage',
    title: '1호점 제빙기 가동 중단',
    tag: '1호점 강남',
    desc: '제빙기 생산 중단으로 얼음이 조기 고갈되어 아이스 음료 판매가 중단되는 상황',
    defaults: { trafficDeltaPct: 15, outsideTempC: 30, targetStore: 'store-1' },
  },
  {
    id: 'crowd_co2_trash',
    title: '2호점 CO₂ · 쓰레기통 임계',
    tag: '2호점 신촌',
    desc: '카공족 밀집으로 CO₂ 1,300ppm 초과, 냉방비 급증 및 쓰레기통 조기 포화가 발생하는 상황',
    defaults: { trafficDeltaPct: 25, outsideTempC: 31, targetStore: 'store-2' },
  },
  {
    id: 'night_loiter',
    title: '3호점 심야 비구매 장기 체류',
    tag: '3호점 래미안',
    desc: '비구매 장기 체류로 좌석 회전율 저하 및 불필요한 공조 전력 낭비가 발생하는 상황',
    defaults: { trafficDeltaPct: -15, outsideTempC: 26, targetStore: 'store-3' },
  },
  {
    id: 'vending_jam',
    title: '자판기 투출 걸림 (Drop Failure)',
    tag: '1호점 자판기',
    desc: '1호점 자판기 슬롯 상품 낙하 실패로 연쇄 걸림·클레임 및 이탈 방어력 저하가 우려되는 상황',
    defaults: { trafficDeltaPct: 10, outsideTempC: 28, targetStore: 'store-1' },
  },
  {
    id: 'vending_cooling',
    title: '자판기 냉각 이상 (온도 상승)',
    tag: '2호점 자판기',
    desc: '2호점 자판기 내부 냉장 온도 상승(11.4°C)으로 냉장·신선 상품 변질 및 폐기 위험이 발생하는 상황',
    defaults: { trafficDeltaPct: 5, outsideTempC: 32, targetStore: 'store-2' },
  },
  {
    id: 'vending_expiry',
    title: '자판기 신선 간식 소비기한 임박',
    tag: '3호점 자판기',
    desc: '3호점 자판기 신선 디저트 소비기한 임박(D-1)으로 마감 할인 미적용 시 전액 폐기 로스가 발생하는 상황',
    defaults: { trafficDeltaPct: 0, outsideTempC: 26, targetStore: 'store-3' },
  },
  {
    id: 'grinder_degrade',
    title: '[전조] 커피머신 그라인더 막힘 지연',
    tag: '1호점 머신 A',
    desc: '완전 고장 전 1샷 추출 시간이 26초 -> 36초로 서서히 악화되는 전조 증상 (예방 린스 시점 포착)',
    defaults: { trafficDeltaPct: 15, outsideTempC: 28, targetStore: 'store-1' },
  },
  {
    id: 'icemaker_overheat',
    title: '[전조] 제빙기 응축기 과열 · 생산 저하',
    tag: '2호점 제빙기',
    desc: '필터 먼지 누적으로 응축기 온도가 49.5°C까지 상승해 얼음 생산 효율이 58%로 떨어지는 전조 상황',
    defaults: { trafficDeltaPct: 10, outsideTempC: 32, targetStore: 'store-2' },
  },
  {
    id: 'kiosk_lag',
    title: '[전조] 키오스크 통신·PG 응답 지연',
    tag: '1호점 키오스크',
    desc: '결제 응답 지연이 980ms까지 급등해 대기열 정체와 기회손실이 누적되는 전조 상황',
    defaults: { trafficDeltaPct: 20, outsideTempC: 27, targetStore: 'store-1' },
  },
];

const HORIZONS = [
  { id: '2h', label: '향후 2시간', hours: 2 },
  { id: '6h', label: '향후 6시간', hours: 6 },
  { id: 'eod', label: '오늘 마감 (12시간)', hours: 12 },
];

export class SimulationViewUI {
  constructor(stateStore, dataAdapter, onJumpTo3D) {
    this.stateStore = stateStore;
    this.dataAdapter = dataAdapter;
    this.onJumpTo3D = onJumpTo3D;

    this.elRoot = document.getElementById('simulation-view');
    this.state = {
      scenarioId: 'heatwave_peak',
      horizonId: '6h',
      trafficDeltaPct: 45,
      outsideTempC: 35,
      aiEnabled: true,
    };

    this.bindEvents();
  }

  bindEvents() {
    this.elRoot.addEventListener('click', (e) => {
      const scenBtn = e.target.closest('[data-sim-scenario]');
      if (scenBtn) {
        const id = scenBtn.getAttribute('data-sim-scenario');
        const sc = SCENARIOS.find((s) => s.id === id);
        if (sc) {
          this.state.scenarioId = id;
          this.state.trafficDeltaPct = sc.defaults.trafficDeltaPct;
          this.state.outsideTempC = sc.defaults.outsideTempC;
          this.render();
        }
        return;
      }

      const horBtn = e.target.closest('[data-sim-horizon]');
      if (horBtn) {
        this.state.horizonId = horBtn.getAttribute('data-sim-horizon');
        this.render();
        return;
      }

      const aiBtn = e.target.closest('[data-sim-ai]');
      if (aiBtn) {
        this.state.aiEnabled = aiBtn.getAttribute('data-sim-ai') === 'on';
        this.render();
        return;
      }

      const applyLiveBtn = e.target.closest('[data-apply-live]');
      if (applyLiveBtn) {
        this.dataAdapter.injectIncident(this.state.scenarioId);
        const sc = SCENARIOS.find((s) => s.id === this.state.scenarioId);
        const targetView = sc && sc.defaults.targetStore !== 'all' ? sc.defaults.targetStore : 'overview';
        this.onJumpTo3D(targetView);
      }
    });

    this.elRoot.addEventListener('input', (e) => {
      if (e.target.id === 'sim-slider-traffic') {
        this.state.trafficDeltaPct = Number(e.target.value);
        this.render();
      } else if (e.target.id === 'sim-slider-temp') {
        this.state.outsideTempC = Number(e.target.value);
        this.render();
      }
    });
  }

  /**
   * Non-destructive predictive model starting from the current live state of all 3 stores.
   */
  runForecast() {
    const stores = this.stateStore.getStoreList();
    const horizon = HORIZONS.find((h) => h.id === this.state.horizonId) || HORIZONS[1];
    const hours = horizon.hours;
    const scId = this.state.scenarioId;
    const trafficMult = 1 + this.state.trafficDeltaPct / 100;
    const tempDelta = Math.max(0, this.state.outsideTempC - 26);

    const storeResults = stores.map((st) => {
      const baseOrdersPerHr = st.id === 'store-1' ? 16 : st.id === 'store-2' ? 13 : 7.5;
      const avgOrderPrice = 2450;
      const avgMarginRatio = 0.56; // Net ex-VAT minus BOM & card fee

      // Baseline over horizon
      const baseOrders = baseOrdersPerHr * hours;
      const baseRev = baseOrders * avgOrderPrice;
      const basePowerKw = st.power.currentKw;
      const baseElecCost = basePowerKw * hours * FINANCE_CONSTANTS.POWER_KRW_PER_KWH;
      const fixedCost = st.config.dailyFixedCost * (hours / 24);
      const baseProfit = baseRev * avgMarginRatio - baseElecCost - fixedCost;

      // Scenario impact (Without AI vs With AI Autonomous Ops)
      let abandonNoAi = st.spatial.abandonmentRatePct / 100;
      let abandonWithAi = abandonNoAi;
      let powerMultNoAi = 1 + tempDelta * 0.045;
      let powerMultWithAi = 1 + tempDelta * 0.025;
      let stockoutLossNoAi = 0;
      let stockoutLossWithAi = 0;
      let riskNote = '정상 범위 유지';

      const scenOrders = baseOrders * trafficMult;

      if (scId === 'heatwave_peak') {
        abandonNoAi += 0.14;
        abandonWithAi += 0.05;
        powerMultNoAi += 0.35;
        powerMultWithAi += 0.16;
        if (st.inventory.cups < scenOrders * 0.8) {
          stockoutLossNoAi = 0.22;
          stockoutLossWithAi = 0.08;
        }
        riskNote = '냉방 전력 급증 · 컵/얼음 조기 소진 주의';
      } else if (scId === 'cup_jam' && st.id === 'store-1') {
        abandonNoAi += 0.42;
        abandonWithAi += 0.09; // AI Level 2 remote reboot recovers in ~1 min
        riskNote = '머신 A 정지 -> AI 원격 리부트 승인 시 이탈 33%p 방어';
      } else if (scId === 'ice_outage' && st.id === 'store-1') {
        stockoutLossNoAi = 0.48; // Ice runs out, customers abandon
        stockoutLossWithAi = 0.14; // AI auto sold-out + icemaker reset
        riskNote = '얼음 고갈 -> AI 제빙기 리셋·핫메뉴 유도';
      } else if (scId === 'crowd_co2_trash' && st.id === 'store-2') {
        abandonNoAi += 0.16;
        abandonWithAi += 0.04;
        powerMultNoAi += 0.28;
        powerMultWithAi += 0.14;
        riskNote = 'CO₂ 1,300ppm 초과 -> AI 환기·냉방 선제 강화';
      } else if (scId === 'night_loiter' && st.id === 'store-3') {
        abandonNoAi += 0.18;
        abandonWithAi += 0.03; // AI TTS clears unpaid seats + Eco HVAC
        powerMultNoAi += 0.22;
        powerMultWithAi -= 0.18;
        riskNote = '비구매 체류 -> AI TTS 안내 및 공조 절전 전환';
      } else if (scId === 'vending_jam' && st.id === 'store-1') {
        stockoutLossNoAi = 0.22;
        stockoutLossWithAi = 0.04; // AI Level 1 auto-locks jammed slot & auto-refunds
        riskNote = '자판기 투출 걸림 -> AI 즉시 슬롯 잠금·결제취소로 클레임 차단';
      } else if (scId === 'vending_cooling' && st.id === 'store-2') {
        stockoutLossNoAi = 0.26;
        stockoutLossWithAi = 0.08; // AI Level 2 selectively locks chilled slots, keeps ambient snacks open
        powerMultNoAi += 0.18;
        powerMultWithAi += 0.06;
        riskNote = '자판기 냉각 이상 -> AI 냉장 슬롯만 선별 중단, 상온 스낵 매출 유지';
      } else if (scId === 'vending_expiry' && st.id === 'store-3') {
        stockoutLossNoAi = 0.19;
        stockoutLossWithAi = 0.03; // AI Level 1 applies 30% closing discount to recover cost
        riskNote = '신선 간식 기한 임박 -> AI 30% 마감 할인 자동 적용으로 폐기 로스 방어';
      } else if (scId === 'grinder_degrade' && st.id === 'store-1') {
        abandonNoAi += 0.28;
        abandonWithAi += 0.05;
        riskNote = '그라인더 막힘 전조 -> 대기자 없을 때 AI 원격 린스 승인으로 완전 정지 사전 차단';
      } else if (scId === 'icemaker_overheat' && st.id === 'store-2') {
        stockoutLossNoAi = 0.24;
        stockoutLossWithAi = 0.06;
        powerMultNoAi += 0.16;
        powerMultWithAi += 0.04;
        riskNote = '응축기 과열 전조 -> AI 제빙 사이클 리셋 및 얼음 수량 관리로 품절 방어';
      } else if (scId === 'kiosk_lag' && st.id === 'store-1') {
        abandonNoAi += 0.34;
        abandonWithAi += 0.06;
        riskNote = '키오스크 PG 지연 -> AI 원격 앱 재시작 승인으로 대기 이탈 기회손실 차단';
      }

      const revNoAi = scenOrders * (1 - Math.min(0.85, abandonNoAi + stockoutLossNoAi)) * avgOrderPrice;
      const revWithAi = scenOrders * (1 - Math.min(0.85, abandonWithAi + stockoutLossWithAi)) * avgOrderPrice;

      const elecNoAi = basePowerKw * powerMultNoAi * hours * FINANCE_CONSTANTS.POWER_KRW_PER_KWH;
      const elecWithAi = basePowerKw * Math.max(0.45, powerMultWithAi) * hours * FINANCE_CONSTANTS.POWER_KRW_PER_KWH;

      const profitNoAi = revNoAi * avgMarginRatio - elecNoAi - fixedCost;
      const profitWithAi = revWithAi * avgMarginRatio - elecWithAi - fixedCost;

      // Predicted inventory ETA under scenario
      const cupsEtaMin = Math.max(0, Math.round((st.inventory.cups / Math.max(1, baseOrdersPerHr * trafficMult)) * 60));
      const trashEtaMin = Math.max(0, Math.round(((100 - st.trash.fillPct) / Math.max(1, baseOrdersPerHr * trafficMult * 1.1)) * 60));

      return {
        storeId: st.id,
        code: st.code,
        name: st.name,
        baseRev: Math.round(baseRev),
        baseProfit: Math.round(baseProfit),
        revNoAi: Math.round(revNoAi),
        profitNoAi: Math.round(profitNoAi),
        revWithAi: Math.round(revWithAi),
        profitWithAi: Math.round(profitWithAi),
        elecNoAi: Math.round(elecNoAi),
        elecWithAi: Math.round(elecWithAi),
        abandonNoAiPct: Math.round(abandonNoAi * 1000) / 10,
        abandonWithAiPct: Math.round(abandonWithAi * 1000) / 10,
        cupsEtaMin,
        trashEtaMin,
        riskNote,
      };
    });

    const sum = (key) => storeResults.reduce((s, r) => s + r[key], 0);
    const totalBaseRev = sum('baseRev');
    const totalBaseProfit = sum('baseProfit');
    const totalRevNoAi = sum('revNoAi');
    const totalProfitNoAi = sum('profitNoAi');
    const totalRevWithAi = sum('revWithAi');
    const totalProfitWithAi = sum('profitWithAi');
    const totalElecNoAi = sum('elecNoAi');
    const totalElecWithAi = sum('elecWithAi');

    const activeRev = this.state.aiEnabled ? totalRevWithAi : totalRevNoAi;
    const activeProfit = this.state.aiEnabled ? totalProfitWithAi : totalProfitNoAi;
    const activeElec = this.state.aiEnabled ? totalElecWithAi : totalElecNoAi;
    const activeAbandon =
      storeResults.reduce((s, r) => s + (this.state.aiEnabled ? r.abandonWithAiPct : r.abandonNoAiPct), 0) /
      storeResults.length;

    // Build time-horizon curve (6 steps)
    const steps = 6;
    const series = [];
    for (let i = 0; i <= steps; i++) {
      const frac = i / steps;
      const stepHr = Math.round(hours * frac * 10) / 10;
      series.push({
        label: i === 0 ? '현재' : `+${stepHr}h`,
        baseline: Math.round(totalBaseProfit * frac),
        noAi: Math.round(totalProfitNoAi * frac),
        withAi: Math.round(totalProfitWithAi * frac),
      });
    }

    return {
      horizon,
      totalBaseRev,
      totalBaseProfit,
      activeRev,
      activeProfit,
      activeElec,
      activeAbandon,
      aiSavedProfit: totalProfitWithAi - totalProfitNoAi,
      minEtaMin: Math.min(...storeResults.map((r) => Math.min(r.cupsEtaMin, r.trashEtaMin))),
      storeResults,
      series,
    };
  }

  render() {
    if (this.stateStore.ui.activeView !== 'simulation') return;

    const sc = SCENARIOS.find((s) => s.id === this.state.scenarioId) || SCENARIOS[0];
    const f = this.runForecast();
    const revDelta = f.activeRev - f.totalBaseRev;
    const profitDelta = f.activeProfit - f.totalBaseProfit;

    this.elRoot.innerHTML = `
      <div class="dash-container">
        <div class="dash-header">
          <div>
            <h2 class="dash-title">예측 시뮬레이션 (What-If Sandbox)</h2>
            <p class="dash-sub">현재 실시간 상태(${formatSimTime(this.stateStore.simTimeSec)} 기준)를 바탕으로 돌발·수요 변화 시 향후 매출·이익·재고 충격을 비파괴 시뮬레이션합니다.</p>
          </div>
          <div class="btn-row">
            <div class="dash-scope-pills">
              ${HORIZONS.map((h) => `
                <button class="view-tab ${this.state.horizonId === h.id ? 'is-active' : ''}" data-sim-horizon="${h.id}">${h.label}</button>
              `).join('')}
            </div>
            <button class="btn btn-sm btn-danger" data-apply-live="true">3D 라이브에 시험 주입</button>
          </div>
        </div>

        <div class="sim-layout">
          <!-- LEFT: SCENARIO & PARAMETER CONTROLS -->
          <div class="dash-panel sim-controls-panel">
            <div class="dash-panel-head">
              <div>
                <h3>1. 시나리오 선택</h3>
                <span class="muted-xs">현재 매장 데이터 위에 가정할 운영 리스크</span>
              </div>
            </div>

            <div class="sim-scenario-list">
              ${SCENARIOS.map((item) => `
                <button class="sim-scenario-btn ${this.state.scenarioId === item.id ? 'is-selected' : ''}" data-sim-scenario="${item.id}">
                  <div class="sim-scen-top">
                    <strong>${item.title}</strong>
                    <span class="badge badge-blue">${item.tag}</span>
                  </div>
                  <div class="muted-xs">${item.desc}</div>
                </button>
              `).join('')}
            </div>

            <div class="sim-params">
              <div class="sim-param-row">
                <div class="inv-top">
                  <span>유입 고객 증감률</span>
                  <strong>${this.state.trafficDeltaPct >= 0 ? '+' : ''}${this.state.trafficDeltaPct}%</strong>
                </div>
                <input id="sim-slider-traffic" type="range" min="-30" max="80" step="5" value="${this.state.trafficDeltaPct}" />
              </div>

              <div class="sim-param-row">
                <div class="inv-top">
                  <span>외기 온도 (냉방 부하)</span>
                  <strong>${this.state.outsideTempC}°C</strong>
                </div>
                <input id="sim-slider-temp" type="range" min="18" max="38" step="1" value="${this.state.outsideTempC}" />
              </div>

              <div class="sim-param-row">
                <div class="inv-top">
                  <span>AI 자율 관제 대응 모드</span>
                </div>
                <div class="btn-row">
                  <button class="btn btn-xs ${this.state.aiEnabled ? 'btn-primary' : ''}" data-sim-ai="on">AI 자동 대응 ON</button>
                  <button class="btn btn-xs ${!this.state.aiEnabled ? 'btn-danger' : ''}" data-sim-ai="off">AI 미개입 (방치)</button>
                </div>
              </div>
            </div>
          </div>

          <!-- RIGHT: FORECAST IMPACT RESULTS -->
          <div class="sim-results-col">
            <div class="sim-ai-banner">
              <div>
                <strong>AI 자율 관제 방어 효과 (${f.horizon.label} 기준)</strong>
                <div class="muted-xs">${sc.title} 발생 시 AI 자동 제어·승인 복구를 적용하면 미개입 대비 영업이익 손실을 크게 줄일 수 있습니다.</div>
              </div>
              <strong class="text-blue" style="font-size:16px; white-space:nowrap;">+${formatKRW(Math.max(0, f.aiSavedProfit))} 방어</strong>
            </div>

            <div class="sim-kpi-grid">
              <div class="dash-card">
                <span class="dash-card-label">예측 구간 매출 (${f.horizon.label})</span>
                <strong class="dash-card-value">${formatKRW(f.activeRev)}</strong>
                <span class="dash-card-sub ${revDelta >= 0 ? 'text-green' : 'text-red'}">현재 추세 대비 ${revDelta >= 0 ? '+' : ''}${formatKRW(revDelta)}</span>
              </div>
              <div class="dash-card">
                <span class="dash-card-label">예측 구간 영업이익</span>
                <strong class="dash-card-value ${f.activeProfit >= 0 ? 'text-green' : 'text-red'}">${formatKRW(f.activeProfit)}</strong>
                <span class="dash-card-sub ${profitDelta >= 0 ? 'text-green' : 'text-red'}">현재 추세 대비 ${profitDelta >= 0 ? '+' : ''}${formatKRW(profitDelta)}</span>
              </div>
              <div class="dash-card">
                <span class="dash-card-label">예상 전력비</span>
                <strong class="dash-card-value">${formatKRW(f.activeElec)}</strong>
                <span class="dash-card-sub">평균 이탈률 ${f.activeAbandon.toFixed(1)}%</span>
              </div>
              <div class="dash-card">
                <span class="dash-card-label">최단 재고·쓰레기 임계</span>
                <strong class="dash-card-value ${f.minEtaMin < 90 ? 'text-red' : ''}">${f.minEtaMin}분 후</strong>
                <span class="dash-card-sub">선제 보충·교체 권장</span>
              </div>
            </div>

            <div class="dash-panel">
              <div class="dash-panel-head">
                <div>
                  <h3>구간별 누적 영업이익 시뮬레이션 비교</h3>
                  <span class="muted-xs">회색 점선: 현재 추세 · 적색: AI 미개입 · 청색: AI 자율 대응 적용</span>
                </div>
              </div>
              <div class="dash-canvas-box">
                <canvas id="sim-compare-chart" height="190"></canvas>
              </div>
            </div>

            <div class="dash-panel">
              <div class="dash-panel-head">
                <h3>지점별 시뮬레이션 충격 및 대응 요약</h3>
              </div>
              <div class="dash-table-wrap">
                <table class="dash-table">
                  <thead>
                    <tr>
                      <th>지점</th>
                      <th class="num">예측 매출</th>
                      <th class="num">AI 미개입 이익</th>
                      <th class="num">AI 대응 이익</th>
                      <th class="num">컵 / 쓰레기 임계</th>
                      <th>리스크 진단</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${f.storeResults.map((r) => `
                      <tr>
                        <td><strong>${r.code} ${r.name}</strong></td>
                        <td class="num">${formatKRW(this.state.aiEnabled ? r.revWithAi : r.revNoAi)}</td>
                        <td class="num ${r.profitNoAi >= 0 ? '' : 'text-red'}">${formatKRW(r.profitNoAi)}</td>
                        <td class="num text-blue"><strong>${formatKRW(r.profitWithAi)}</strong></td>
                        <td class="num">${r.cupsEtaMin}분 / ${r.trashEtaMin}분</td>
                        <td class="muted-xs">${r.riskNote}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    drawSimulationCompareChart(document.getElementById('sim-compare-chart'), f.series);
  }
}
