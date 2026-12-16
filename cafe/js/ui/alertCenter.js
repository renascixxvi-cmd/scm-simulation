/**
 * Proactive Alert Center & Actionable Floating Toast Stack
 * Philosophy: Exception-driven operations — instead of constantly checking dashboards,
 * the owner receives timely actionable alerts with 1-click resolution + upcoming risk forecasts.
 */

import { formatSimTime } from '../core/stateStore.js';

export class AlertCenterUI {
  constructor(stateStore, dataAdapter, aiOpsEngine, onJumpToStore3D) {
    this.stateStore = stateStore;
    this.dataAdapter = dataAdapter;
    this.aiOpsEngine = aiOpsEngine;
    this.onJumpToStore3D = onJumpToStore3D;

    this.elToastStack = document.getElementById('alert-toast-stack');
    this.elPopover = document.getElementById('alert-center-popover');
    this.elTriggerBtn = document.getElementById('btn-alert-center');

    this.isOpen = false;
    this.seenCardIds = new Set();
    this.dismissedToastIds = new Set();
    this.desktopNotifyEnabled = false;
    this.lastRenderMs = 0;

    this.bindEvents();
  }

  bindEvents() {
    if (this.elTriggerBtn) {
      this.elTriggerBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.isOpen = !this.isOpen;
        this.elPopover.classList.toggle('is-hidden', !this.isOpen);
        if (this.isOpen) this.renderPopover();
      });
    }

    // Close popover when clicking outside
    document.addEventListener('click', (e) => {
      if (!this.isOpen) return;
      if (!this.elPopover.contains(e.target) && !this.elTriggerBtn.contains(e.target)) {
        this.isOpen = false;
        this.elPopover.classList.add('is-hidden');
      }
    });

    // Delegated actions for both Toast Stack & Alert Center Popover
    const handleAction = (e) => {
      const btn = e.target.closest('[data-alert-cmd]');
      if (!btn) return;
      const cmd = btn.getAttribute('data-alert-cmd');
      const cardId = btn.getAttribute('data-card-id');
      const storeId = btn.getAttribute('data-store');

      if (cmd === 'approve') {
        this.aiOpsEngine.approveAction(this.stateStore, cardId);
        this.dismissedToastIds.add(cardId);
      } else if (cmd === 'dismiss') {
        this.dismissedToastIds.add(cardId);
      } else if (cmd === 'jump_store') {
        this.isOpen = false;
        this.elPopover.classList.add('is-hidden');
        this.onJumpToStore3D(storeId);
      } else if (cmd === 'toggle_push') {
        this.toggleDesktopNotifications();
      } else if (cmd === 'close_popover') {
        this.isOpen = false;
        this.elPopover.classList.add('is-hidden');
      }
      this.render(true);
    };

    this.elToastStack.addEventListener('click', handleAction);
    this.elPopover.addEventListener('click', handleAction);
  }

  async toggleDesktopNotifications() {
    if (!('Notification' in window)) return;
    if (this.desktopNotifyEnabled) {
      this.desktopNotifyEnabled = false;
      this.render(true);
      return;
    }
    if (Notification.permission === 'granted') {
      this.desktopNotifyEnabled = true;
    } else if (Notification.permission !== 'denied') {
      const res = await Notification.requestPermission();
      this.desktopNotifyEnabled = res === 'granted';
    }
    this.render(true);
  }

  fireDesktopNotification(card) {
    if (!this.desktopNotifyEnabled || !('Notification' in window) || Notification.permission !== 'granted') {
      return;
    }
    try {
      new Notification(`[Store OS] ${card.title}`, {
        body: `${card.diagnosis}\n권장 조치: ${card.actionLabel}`,
      });
    } catch (_e) {
      // Ignore browser notification errors in restricted contexts
    }
  }

  /**
   * Compute upcoming risks BEFORE they become outages (Predictive Forecast)
   */
  getUpcomingRisks() {
    const risks = [];
    this.stateStore.getStoreList().forEach((st) => {
      if (st.inventoryEtaMin.cups < 120) {
        risks.push({
          storeId: st.id,
          storeCode: st.code,
          severity: st.inventoryEtaMin.cups < 60 ? 'danger' : 'warning',
          etaMin: st.inventoryEtaMin.cups,
          title: `${st.code} 일회용 컵 소진 예고`,
          detail: `현재 ${Math.round(st.inventory.cups)}개 남음 · 약 ${st.inventoryEtaMin.cups}분 후 소진 예상`,
        });
      }
      if (st.inventoryEtaMin.trash < 120 || st.trash.fillPct >= 75) {
        risks.push({
          storeId: st.id,
          storeCode: st.code,
          severity: st.trash.fillPct >= 88 ? 'danger' : 'warning',
          etaMin: st.inventoryEtaMin.trash,
          title: `${st.code} 쓰레기통 포화 예고 (${Math.round(st.trash.fillPct)}%)`,
          detail: `약 ${st.inventoryEtaMin.trash}분 후 만재 예상 · 방문 교체 권장`,
        });
      }
      if (st.inventoryEtaMin.ice < 120) {
        risks.push({
          storeId: st.id,
          storeCode: st.code,
          severity: st.inventoryEtaMin.ice < 50 ? 'danger' : 'warning',
          etaMin: st.inventoryEtaMin.ice,
          title: `${st.code} 얼음 부족 예고 (${st.inventory.iceKg.toFixed(1)}kg)`,
          detail: `약 ${st.inventoryEtaMin.ice}분 후 아이스 음료 제조 제한 예상`,
        });
      }
      const nearExpSlots = st.vending.slots.filter((sl) => sl.stock > 0 && sl.expiryDays <= 1);
      if (nearExpSlots.length > 0) {
        risks.push({
          storeId: st.id,
          storeCode: st.code,
          severity: 'warning',
          etaMin: 60,
          title: `${st.code} 자판기 소비기한 임박 (${nearExpSlots.length}종)`,
          detail: `${nearExpSlots.map((s) => s.name).join(', ')} · 마감 할인 또는 회수 필요`,
        });
      }
      if (st.env.co2Ppm >= 950) {
        risks.push({
          storeId: st.id,
          storeCode: st.code,
          severity: st.env.co2Ppm >= 1150 ? 'danger' : 'warning',
          etaMin: 15,
          title: `${st.code} 실내 CO₂ 상승 (${Math.round(st.env.co2Ppm)}ppm)`,
          detail: `밀집도 증가 · 환기/냉방 부하 주의`,
        });
      }
    });

    return risks.sort((a, b) => a.etaMin - b.etaMin);
  }

  render(force = false) {
    const now = performance.now();
    if (!force && now - this.lastRenderMs < 500) return;
    this.lastRenderMs = now;

    // Detect brand-new Level 2 cards for optional OS desktop notifications
    this.stateStore.ai.pendingActions.forEach((card) => {
      if (!this.seenCardIds.has(card.id)) {
        this.seenCardIds.add(card.id);
        this.fireDesktopNotification(card);
      }
    });

    this.renderToastStack();
    if (this.isOpen) {
      this.renderPopover();
    }
  }

  renderToastStack() {
    // Show up to 2 most urgent undismissed Level 2 actionable alert toasts
    const activeToasts = this.stateStore.ai.pendingActions
      .filter((c) => !this.dismissedToastIds.has(c.id))
      .slice(0, 2);

    if (activeToasts.length === 0) {
      this.elToastStack.innerHTML = '';
      return;
    }

    this.elToastStack.innerHTML = activeToasts
      .map(
        (card) => `
        <div class="alert-toast toast-${card.severity}">
          <div class="toast-head">
            <span class="badge badge-${card.severity === 'danger' ? 'red' : 'amber'}">${card.storeCode} 즉시 대응</span>
            <span class="muted-xs">${formatSimTime(card.createdAtSimSec)}</span>
            <button class="btn-icon" data-alert-cmd="dismiss" data-card-id="${card.id}" title="닫기">닫기</button>
          </div>
          <div class="toast-title">${card.title}</div>
          <div class="toast-desc">${card.diagnosis}</div>
          <div class="btn-row">
            <button class="btn btn-xs btn-primary" data-alert-cmd="approve" data-card-id="${card.id}">${card.actionLabel}</button>
            <button class="btn btn-xs" data-alert-cmd="jump_store" data-store="${card.storeId}">3D 현장 보기</button>
          </div>
        </div>
      `
      )
      .join('');
  }

  renderPopover() {
    const pending = this.stateStore.ai.pendingActions;
    const upcoming = this.getUpcomingRisks();

    this.elPopover.innerHTML = `
      <div class="ac-header">
        <div>
          <strong>실시간 알림 · 사전 예고 센터</strong>
          <div class="muted-xs">대시보드를 매번 열지 않아도 문제 발생 전후로 즉시 대응</div>
        </div>
        <div class="btn-row">
          <button class="btn btn-xs ${this.desktopNotifyEnabled ? 'btn-primary' : ''}" data-alert-cmd="toggle_push">
            ${this.desktopNotifyEnabled ? '브라우저 알림 ON' : '브라우저 알림 켜기'}
          </button>
          <button class="btn-icon" data-alert-cmd="close_popover">닫기</button>
        </div>
      </div>

      <div class="ac-body">
        <div class="ac-section">
          <div class="ac-sec-title">
            <span>지금 즉시 대응 필요 (${pending.length}건)</span>
            <span class="badge ${pending.length > 0 ? 'badge-red' : 'badge-green'}">Action Required</span>
          </div>
          ${pending.length === 0
            ? '<p class="muted-text">현재 승인이 필요한 긴급 장애가 없습니다.</p>'
            : pending.map((card) => `
              <div class="ac-item border-${card.severity}">
                <div class="ac-item-title">${card.title}</div>
                <div class="muted-xs">${card.diagnosis}</div>
                <div class="btn-row" style="margin-top:6px;">
                  <button class="btn btn-xs btn-primary" data-alert-cmd="approve" data-card-id="${card.id}">${card.actionLabel}</button>
                  <button class="btn btn-xs" data-alert-cmd="jump_store" data-store="${card.storeId}">3D 이동</button>
                </div>
              </div>
            `).join('')}
        </div>

        <div class="ac-section">
          <div class="ac-sec-title">
            <span>곧 발생할 문제 사전 예고 (${upcoming.length}건)</span>
            <span class="badge badge-amber">Predictive Radar</span>
          </div>
          ${upcoming.length === 0
            ? '<p class="muted-text">향후 2시간 내 임계 도달 예상 항목이 없습니다.</p>'
            : upcoming.map((r) => `
              <div class="ac-item border-${r.severity}">
                <div class="ac-item-top">
                  <strong>${r.title}</strong>
                  <button class="btn btn-xs" data-alert-cmd="jump_store" data-store="${r.storeId}">3D 확인</button>
                </div>
                <div class="muted-xs">${r.detail}</div>
              </div>
            `).join('')}
        </div>
      </div>
    `;
  }
}
