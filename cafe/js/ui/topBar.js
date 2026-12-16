/**
 * Top Bar Controller
 * Displays integrated 3-store KPIs, view switcher (Overview / Store 1·2·3),
 * simulation clock/speed controls, and Incident Injection menu.
 */

import { formatSimTime, formatKRW } from '../core/stateStore.js';

export class TopBarUI {
  constructor(stateStore, dataAdapter, viewportManager) {
    this.stateStore = stateStore;
    this.dataAdapter = dataAdapter;
    this.viewportManager = viewportManager;

    this.elRevenue = document.getElementById('kpi-revenue');
    this.elProfit = document.getElementById('kpi-profit');
    this.elOccupancy = document.getElementById('kpi-occupancy');
    this.elAlerts = document.getElementById('kpi-alerts');
    this.elClock = document.getElementById('sim-clock');
    this.elPlayBtn = document.getElementById('btn-play-pause');

    this.bindEvents();
  }

  bindEvents() {
    // View switcher tabs
    document.querySelectorAll('[data-view-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const viewId = btn.getAttribute('data-view-tab');
        this.switchView(viewId);
      });
    });

    // Play/Pause
    this.elPlayBtn.addEventListener('click', () => {
      this.stateStore.paused = !this.stateStore.paused;
      this.elPlayBtn.textContent = this.stateStore.paused ? '재생' : '일시정지';
      this.elPlayBtn.classList.toggle('is-active', this.stateStore.paused);
    });

    // Speed buttons
    document.querySelectorAll('[data-speed]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const spd = Number(btn.getAttribute('data-speed'));
        this.stateStore.simSpeed = spd;
        this.stateStore.paused = false;
        this.elPlayBtn.textContent = '일시정지';
        this.elPlayBtn.classList.remove('is-active');
        document.querySelectorAll('[data-speed]').forEach((b) =>
          b.classList.toggle('is-active', Number(b.getAttribute('data-speed')) === spd)
        );
      });
    });
  }

  switchView(viewId) {
    this.stateStore.ui.activeView = viewId;
    this.stateStore.ui.selectedObject = null;
    if (viewId !== 'dashboard' && viewId !== 'simulation') {
      this.viewportManager.setView(viewId, 'iso');
    }
    this.updateViewTabs();
    this.stateStore.notify('ui');
  }

  updateViewTabs() {
    const active = this.stateStore.ui.activeView;
    document.querySelectorAll('[data-view-tab]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.getAttribute('data-view-tab') === active);
    });
  }

  render() {
    const stores = this.stateStore.getStoreList();
    const dvrSnap = this.stateStore.getActiveDvrSnapshot();

    let totalRev = 0;
    let totalProfit = 0;
    let totalOcc = 0;
    let alertCount = this.stateStore.ai.pendingActions.length;

    stores.forEach((st) => {
      if (dvrSnap) {
        const s = dvrSnap.stores[st.id];
        totalRev += s.finance.grossRevenue;
        totalProfit += s.finance.operatingProfit;
        totalOcc += s.occupancy;
      } else {
        totalRev += st.finance.grossRevenue;
        totalProfit += st.finance.operatingProfit;
        totalOcc += st.customers.length;
      }
      if (st.trash.fillPct >= 85) alertCount += 1;
      if (st.env.co2Ppm >= 1100) alertCount += 1;

      // Update per-store health status dot in top navigation tab
      const dotEl = document.getElementById(`tab-dot-${st.id}`);
      if (dotEl) {
        const statuses = [
          ...st.machines.map((m) => m.status),
          st.iceMaker.status,
          st.vending.status,
          st.kiosk.status,
          st.trash.status,
        ];
        const hasSevere = statuses.includes('fault') || statuses.includes('critical');
        const hasWarn = statuses.includes('warning') || st.env.co2Ppm >= 1050;
        dotEl.className = `tab-status-dot ${hasSevere ? 'dot-red' : hasWarn ? 'dot-amber' : 'dot-green'}`;
      }
    });

    const displayTime = dvrSnap ? dvrSnap.simTimeSec : this.stateStore.simTimeSec;
    this.elClock.textContent = formatSimTime(displayTime);
    this.elRevenue.textContent = formatKRW(totalRev);
    this.elProfit.textContent = formatKRW(totalProfit);
    this.elProfit.className = `kpi-value ${totalProfit >= 0 ? 'text-green' : 'text-red'}`;
    this.elOccupancy.textContent = `${totalOcc}명`;
    this.elAlerts.textContent = `${alertCount}건`;
    this.elAlerts.className = `kpi-value ${alertCount > 0 ? 'text-red' : 'text-green'}`;
  }
}
