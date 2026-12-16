/**
 * Dedicated Executive Dashboard Screen (경영 대시보드)
 * Displays Daily, Month-End (EOM), and Annual (FY) Revenue/Profit analytics,
 * 12-month seasonality chart, daily cumulative EOM projection chart,
 * and 3-store comparative profitability & operational efficiency table.
 */

import { formatKRW } from '../core/stateStore.js';
import { drawAnnualBarChart, drawMonthlyProjectionChart } from './charts.js';

function formatCompactKRW(val) {
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 100000000) {
    return `${sign}${(abs / 100000000).toFixed(2)}억원`;
  }
  if (abs >= 10000) {
    return `${sign}${Math.round(abs / 10000).toLocaleString('ko-KR')}만원`;
  }
  return formatKRW(val);
}

export class DashboardViewUI {
  constructor(stateStore, financeEngine, onJumpToStore3D) {
    this.stateStore = stateStore;
    this.financeEngine = financeEngine;
    this.onJumpToStore3D = onJumpToStore3D;

    this.elRoot = document.getElementById('dashboard-view');
    this.scopeStoreId = null; // null = all 3 stores consolidated
    this.lastRenderMs = 0;

    this.bindEvents();
  }

  bindEvents() {
    this.elRoot.addEventListener('click', (e) => {
      const scopeBtn = e.target.closest('[data-dash-scope]');
      if (scopeBtn) {
        const val = scopeBtn.getAttribute('data-dash-scope');
        this.scopeStoreId = val === 'all' ? null : val;
        this.render(true);
        return;
      }

      const jumpBtn = e.target.closest('[data-jump-store]');
      if (jumpBtn) {
        const storeId = jumpBtn.getAttribute('data-jump-store');
        this.onJumpToStore3D(storeId);
      }
    });
  }

  render(force = false) {
    if (this.stateStore.ui.activeView !== 'dashboard') return;
    const now = performance.now();
    if (!force && now - this.lastRenderMs < 700) return;
    this.lastRenderMs = now;

    const m = this.financeEngine.getPeriodMetrics(this.stateStore, this.scopeStoreId);
    const allM = this.financeEngine.getPeriodMetrics(this.stateStore, null);
    const cashflow = this.financeEngine.getCashflowForecast(this.stateStore);

    const scopes = [
      { id: 'all', label: '3개 지점 통합' },
      { id: 'store-1', label: '1호점 강남' },
      { id: 'store-2', label: '2호점 신촌' },
      { id: 'store-3', label: '3호점 래미안' },
    ];

    this.elRoot.innerHTML = `
      <div class="dash-container">
        <div class="dash-header">
          <div>
            <h2 class="dash-title">통합 경영 대시보드</h2>
            <p class="dash-sub">일·월말·연간 매출 및 영업이익 추정 · 12월 ${m.todayDay}일 실시간 텔레메트리 반영</p>
          </div>
          <div class="dash-scope-pills">
            ${scopes.map((s) => `
              <button class="view-tab ${(this.scopeStoreId || 'all') === s.id ? 'is-active' : ''}" data-dash-scope="${s.id}">${s.label}</button>
            `).join('')}
          </div>
        </div>

        <!-- TOP KPI CARDS -->
        <div class="dash-kpi-grid">
          <div class="dash-card">
            <span class="dash-card-label">오늘 실시간 매출</span>
            <strong class="dash-card-value">${formatKRW(m.todayRevenue)}</strong>
            <span class="dash-card-sub ${m.todayProfit >= 0 ? 'text-green' : 'text-red'}">추정 영업이익 ${formatKRW(m.todayProfit)}</span>
          </div>

          <div class="dash-card">
            <span class="dash-card-label">월말 예상 매출 (12월 EOM)</span>
            <strong class="dash-card-value text-blue">${formatCompactKRW(m.eomRevenue)}</strong>
            <span class="dash-card-sub">월 누적(MTD) ${formatCompactKRW(m.mtdRevenue)} · 예상 이익률 ${m.eomMarginPct.toFixed(1)}%</span>
          </div>

          <div class="dash-card">
            <span class="dash-card-label">월말 예상 영업이익</span>
            <strong class="dash-card-value ${m.eomProfit >= 0 ? 'text-green' : 'text-red'}">${formatCompactKRW(m.eomProfit)}</strong>
            <span class="dash-card-sub">일 평균 BEP 달성률 ${m.avgBepPct.toFixed(0)}%</span>
          </div>

          <div class="dash-card">
            <span class="dash-card-label">연간 예상 매출 (FY 2026)</span>
            <strong class="dash-card-value">${formatCompactKRW(m.annualRevenue)}</strong>
            <span class="dash-card-sub">연 누적(YTD) ${formatCompactKRW(m.ytdRevenue)}</span>
          </div>

          <div class="dash-card">
            <span class="dash-card-label">연간 예상 영업이익</span>
            <strong class="dash-card-value ${m.annualProfit >= 0 ? 'text-green' : 'text-red'}">${formatCompactKRW(m.annualProfit)}</strong>
            <span class="dash-card-sub">연간 순이익률 ${m.annualMarginPct.toFixed(1)}% · 통장잔고 ${formatCompactKRW(cashflow.currentBalance)}</span>
          </div>
        </div>

        <!-- CHARTS ROW -->
        <div class="dash-charts-grid">
          <div class="dash-panel">
            <div class="dash-panel-head">
              <div>
                <h3>연간 월별 매출 및 영업이익 추이 (1월 ~ 12월)</h3>
                <span class="muted-xs">막대: 월 매출(12월 청색=예상) · 녹색 선: 월 영업이익</span>
              </div>
              <strong>연간 ${formatCompactKRW(m.annualRevenue)}</strong>
            </div>
            <div class="dash-canvas-box">
              <canvas id="dash-annual-chart" height="190"></canvas>
            </div>
          </div>

          <div class="dash-panel">
            <div class="dash-panel-head">
              <div>
                <h3>이번 달 일별 누적 및 월말 매출 예측 (1일 ~ ${m.daysInMonth}일)</h3>
                <span class="muted-xs">실선: 실적(1~${m.todayDay}일) · 청색 점선: 현재 페이스 기반 월말 예측</span>
              </div>
              <strong class="text-blue">월말 ${formatCompactKRW(m.eomRevenue)}</strong>
            </div>
            <div class="dash-canvas-box">
              <canvas id="dash-monthly-chart" height="190"></canvas>
            </div>
          </div>
        </div>

        <!-- 3-STORE COMPARATIVE TABLE -->
        <div class="dash-panel">
          <div class="dash-panel-head">
            <div>
              <h3>3개 지점 월말·연간 매출 및 수익성 비교</h3>
              <span class="muted-xs">각 지점의 실시간 3D 트윈 데이터와 손익 구조를 한눈에 비교합니다.</span>
            </div>
            <button class="btn btn-xs" data-jump-store="overview">3D 전체 오버뷰로 이동</button>
          </div>

          <div class="dash-table-wrap">
            <table class="dash-table">
              <thead>
                <tr>
                  <th>지점</th>
                  <th class="num">오늘 매출</th>
                  <th class="num">월말 예상 매출</th>
                  <th class="num">월말 예상 이익</th>
                  <th class="num">연간 예상 매출</th>
                  <th class="num">연간 예상 이익</th>
                  <th class="num">좌석 / 이탈률</th>
                  <th>관제</th>
                </tr>
              </thead>
              <tbody>
                ${allM.perStore.map((p) => `
                  <tr>
                    <td>
                      <strong>${p.code} ${p.name}</strong>
                      <div class="muted-xs">${p.archetype}</div>
                    </td>
                    <td class="num">${formatKRW(p.todayRevenue)}</td>
                    <td class="num"><strong>${formatCompactKRW(p.eomRevenue)}</strong></td>
                    <td class="num ${p.eomProfit >= 0 ? 'text-green' : 'text-red'}">
                      ${formatCompactKRW(p.eomProfit)}
                      <div class="muted-xs">${p.eomMarginPct.toFixed(1)}%</div>
                    </td>
                    <td class="num"><strong>${formatCompactKRW(p.annualRevenue)}</strong></td>
                    <td class="num ${p.annualProfit >= 0 ? 'text-green' : 'text-red'}">
                      ${formatCompactKRW(p.annualProfit)}
                      <div class="muted-xs">${p.annualMarginPct.toFixed(1)}%</div>
                    </td>
                    <td class="num">
                      ${p.seatUtilPct}% · ${p.abandonmentPct.toFixed(1)}%
                      <div class="muted-xs">재실 ${p.occupancy}명</div>
                    </td>
                    <td>
                      <button class="btn btn-xs" data-jump-store="${p.storeId}">3D 관제</button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    drawAnnualBarChart(document.getElementById('dash-annual-chart'), m.annualSeries);
    drawMonthlyProjectionChart(document.getElementById('dash-monthly-chart'), m.dailySeries);
  }
}
