/**
 * Right Inspector Panel — Tabbed Panel ([돈 흐름] / [재고·설비 제어] / [AI 관제실])
 * Plus Contextual 3D Direct-Manipulation Control Card when any 3D object is clicked.
 */

import { MENU_CATALOG } from '../config/stores.js';
import { formatSimTime, formatKRW } from '../core/stateStore.js';
import { drawCashflowChart, drawMiniTrendSparkline } from './charts.js';

export class InspectorPanelUI {
  constructor(stateStore, dataAdapter, financeEngine, aiOpsEngine) {
    this.stateStore = stateStore;
    this.dataAdapter = dataAdapter;
    this.financeEngine = financeEngine;
    this.aiOpsEngine = aiOpsEngine;

    this.elContextCard = document.getElementById('context-object-card');
    this.elTabFinance = document.getElementById('tab-body-finance');
    this.elTabControl = document.getElementById('tab-body-control');
    this.elTabAiDynamic = document.getElementById('tab-ai-dynamic');
    this.elQaMessages = document.getElementById('ai-qa-messages');
    this.elQaForm = document.getElementById('ai-qa-form');
    this.elQaInput = document.getElementById('ai-qa-input');
    this.elLlmProvider = document.getElementById('ai-llm-provider');
    this.elLlmKey = document.getElementById('ai-llm-key');

    this.lastRenderMs = 0;
    this.controlFilterIssuesOnly = false;
    this.bindEvents();
  }

  bindEvents() {
    // Tab switching
    document.querySelectorAll('[data-inspector-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.getAttribute('data-inspector-tab');
        this.stateStore.ui.activeInspectorTab = tab;
        this.syncTabVisibility();
        this.render(true);
      });
    });

    // Delegated click handler for all dynamic buttons inside Inspector & Context Card
    const panelRoot = document.getElementById('inspector-panel');
    panelRoot.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-cmd]');
      if (!btn) return;
      const cmd = btn.getAttribute('data-cmd');
      const storeId = btn.getAttribute('data-store');
      const id = btn.getAttribute('data-id');
      const val = btn.getAttribute('data-val');

      if (cmd === 'close_context') {
        this.stateStore.ui.selectedObject = null;
        this.render(true);
        return;
      }
      if (cmd === 'rinse_machine') {
        this.dataAdapter.sendCommand(storeId, 'rinse_machine', { machineId: id });
      } else if (cmd === 'reboot_machine') {
        this.dataAdapter.sendCommand(storeId, 'reboot_machine', { machineId: id });
      } else if (cmd === 'reset_icemaker') {
        this.dataAdapter.sendCommand(storeId, 'reset_icemaker', {});
      } else if (cmd === 'hvac_mode') {
        this.dataAdapter.sendCommand(storeId, 'set_hvac', { mode: val });
      } else if (cmd === 'hvac_temp_delta') {
        const st = this.stateStore.stores[storeId];
        if (st) {
          this.dataAdapter.sendCommand(storeId, 'set_hvac', {
            targetTempC: st.hvac.targetTempC + Number(val),
          });
        }
      } else if (cmd === 'door_lock') {
        this.dataAdapter.sendCommand(storeId, 'set_door', { locked: val === 'true' });
      } else if (cmd === 'door_open') {
        this.dataAdapter.sendCommand(storeId, 'set_door', { pulseOpen: true });
      } else if (cmd === 'toggle_soldout') {
        this.dataAdapter.sendCommand(storeId, 'toggle_menu_soldout', {
          menuId: id,
          soldOut: val === 'true',
        });
      } else if (cmd === 'broadcast_tts') {
        const input = document.getElementById(`tts-input-${storeId}`);
        const msg = (input && input.value.trim()) || val || '안녕하세요. 쾌적한 이용을 위해 1인 1음료 주문을 부탁드립니다.';
        this.dataAdapter.sendCommand(storeId, 'broadcast_tts', { message: msg });
      } else if (cmd === 'restock_store') {
        this.dataAdapter.sendCommand(storeId, 'restock_store', {});
      } else if (cmd === 'vending_discount') {
        this.dataAdapter.sendCommand(storeId, 'vending_set_discount', { slotId: id, discountPct: Number(val) });
      } else if (cmd === 'vending_lock') {
        this.dataAdapter.sendCommand(storeId, 'vending_toggle_lock', { slotId: id, locked: val === 'true' });
      } else if (cmd === 'vending_clear_jam') {
        this.dataAdapter.sendCommand(storeId, 'vending_clear_jam', { slotId: id });
      } else if (cmd === 'vending_fix_cooling') {
        this.dataAdapter.sendCommand(storeId, 'vending_fix_cooling', {});
      } else if (cmd === 'vending_restock') {
        this.dataAdapter.sendCommand(storeId, 'vending_restock', {});
      } else if (cmd === 'restart_kiosk') {
        this.dataAdapter.sendCommand(storeId, 'restart_kiosk', {});
      } else if (cmd === 'filter_devices') {
        this.controlFilterIssuesOnly = val === 'issues';
      } else if (cmd === 'ai_approve') {
        this.aiOpsEngine.approveAction(this.stateStore, id);
      } else if (cmd === 'ai_reject') {
        this.aiOpsEngine.rejectAction(this.stateStore, id);
      } else if (cmd === 'quick_qa') {
        this.submitQa(val);
      }
      this.render(true);
    });

    // AI Q&A Form
    this.elQaForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = this.elQaInput.value.trim();
      if (!q) return;
      this.elQaInput.value = '';
      this.submitQa(q);
    });

    // Optional External LLM config
    this.elLlmProvider.addEventListener('change', () => {
      this.stateStore.ai.externalProvider = this.elLlmProvider.value;
    });
    this.elLlmKey.addEventListener('change', () => {
      this.stateStore.ai.externalApiKey = this.elLlmKey.value.trim();
    });

    this.syncTabVisibility();
  }

  async submitQa(question) {
    this.stateStore.ai.qaHistory.push({ role: 'user', text: question });
    this.renderQaMessages();
    const answer = await this.aiOpsEngine.answerQuestion(this.stateStore, question);
    this.stateStore.ai.qaHistory.push({ role: 'ai', text: answer });
    if (this.stateStore.ai.qaHistory.length > 16) {
      this.stateStore.ai.qaHistory.splice(0, 2);
    }
    this.renderQaMessages();
  }

  syncTabVisibility() {
    const active = this.stateStore.ui.activeInspectorTab;
    document.querySelectorAll('[data-inspector-tab]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.getAttribute('data-inspector-tab') === active);
    });
    document.getElementById('pane-finance').classList.toggle('is-hidden', active !== 'finance');
    document.getElementById('pane-control').classList.toggle('is-hidden', active !== 'control');
    document.getElementById('pane-ai').classList.toggle('is-hidden', active !== 'ai');
  }

  render(force = false) {
    const now = performance.now();
    // Throttle DOM re-renders to ~2.5Hz during live ticks to keep UI crisp & zero-jank
    if (!force && now - this.lastRenderMs < 400) return;
    this.lastRenderMs = now;

    this.renderContextObjectCard();

    const active = this.stateStore.ui.activeInspectorTab;
    if (active === 'finance') {
      this.renderFinanceTab();
    } else if (active === 'control') {
      this.renderControlTab();
    } else if (active === 'ai') {
      this.renderAiTab();
    }
  }

  // =========================================================================
  // 3D DIRECT MANIPULATION CONTEXT CARD
  // =========================================================================
  renderContextObjectCard() {
    const sel = this.stateStore.ui.selectedObject;
    if (!sel) {
      this.elContextCard.classList.add('is-hidden');
      return;
    }
    const st = this.stateStore.stores[sel.storeId];
    if (!st) {
      this.elContextCard.classList.add('is-hidden');
      return;
    }
    this.elContextCard.classList.remove('is-hidden');

    let title = '';
    let bodyHtml = '';

    if (sel.kind === 'machine') {
      const m = st.machines.find((x) => x.id === sel.id) || st.machines[0];
      title = `${st.code} · ${m.label}`;
      bodyHtml = `
        <div class="kv-grid">
          <div><span class="kv-label">상태</span><span class="status-pill status-${m.status}">${m.status.toUpperCase()}</span></div>
          <div><span class="kv-label">보일러 온도</span><strong>${m.boilerTempC.toFixed(1)}°C</strong></div>
          <div><span class="kv-label">추출 압력</span><strong>${m.brewPressureBar.toFixed(1)} bar</strong></div>
          <div><span class="kv-label">1샷 추출시간</span><strong>${m.shotTimeSec.toFixed(1)}초</strong></div>
        </div>
        ${m.faultCode ? `<div class="alert-line alert-danger">${m.faultCode}</div>` : ''}
        <div class="btn-row">
          <button class="btn btn-sm" data-cmd="rinse_machine" data-store="${st.id}" data-id="${m.id}">원격 세척(Rinse)</button>
          <button class="btn btn-sm btn-primary" data-cmd="reboot_machine" data-store="${st.id}" data-id="${m.id}">원격 리부트</button>
        </div>
      `;
    } else if (sel.kind === 'hvac') {
      title = `${st.code} · ${st.hvac.label}`;
      bodyHtml = `
        <div class="kv-grid">
          <div><span class="kv-label">실내 온도</span><strong>${st.env.tempC.toFixed(1)}°C</strong></div>
          <div><span class="kv-label">목표 온도</span><strong>${st.hvac.targetTempC.toFixed(1)}°C</strong></div>
          <div><span class="kv-label">CO2 농도</span><strong>${Math.round(st.env.co2Ppm)} ppm</strong></div>
          <div><span class="kv-label">소비 전력</span><strong>${st.hvac.powerKw.toFixed(2)} kW</strong></div>
        </div>
        <div class="btn-row">
          ${['cool', 'heat', 'eco', 'off'].map((mode) => `
            <button class="btn btn-sm ${st.hvac.mode === mode ? 'btn-primary' : ''}" data-cmd="hvac_mode" data-store="${st.id}" data-val="${mode}">${mode.toUpperCase()}</button>
          `).join('')}
          <button class="btn btn-sm" data-cmd="hvac_temp_delta" data-store="${st.id}" data-val="-1">-1°C</button>
          <button class="btn btn-sm" data-cmd="hvac_temp_delta" data-store="${st.id}" data-val="1">+1°C</button>
        </div>
      `;
    } else if (sel.kind === 'trash') {
      title = `${st.code} · ${st.trash.label}`;
      bodyHtml = `
        <div class="kv-grid">
          <div><span class="kv-label">적재율</span><strong>${Math.round(st.trash.fillPct)}%</strong></div>
          <div><span class="kv-label">포화 예상</span><strong>${st.inventoryEtaMin.trash}분 후</strong></div>
        </div>
        <div class="btn-row">
          <button class="btn btn-sm btn-primary" data-cmd="restock_store" data-store="${st.id}">비우기·보충 완료 처리</button>
        </div>
      `;
    } else if (sel.kind === 'iceMaker') {
      title = `${st.code} · ${st.iceMaker.label}`;
      bodyHtml = `
        <div class="kv-grid">
          <div><span class="kv-label">상태</span><span class="status-pill status-${st.iceMaker.status}">${st.iceMaker.status.toUpperCase()}</span></div>
          <div><span class="kv-label">얼음 잔량</span><strong>${st.inventory.iceKg.toFixed(1)} kg</strong></div>
        </div>
        <div class="btn-row">
          <button class="btn btn-sm btn-primary" data-cmd="reset_icemaker" data-store="${st.id}">제빙기 원격 재가동</button>
        </div>
      `;
    } else if (sel.kind === 'door') {
      title = `${st.code} · 출입문 제어`;
      bodyHtml = `
        <div class="kv-grid">
          <div><span class="kv-label">잠금 상태</span><strong>${st.door.locked ? '잠김' : '정상 개방'}</strong></div>
        </div>
        <div class="btn-row">
          <button class="btn btn-sm" data-cmd="door_open" data-store="${st.id}">원격 열기</button>
          <button class="btn btn-sm ${st.door.locked ? 'btn-primary' : 'btn-danger'}" data-cmd="door_lock" data-store="${st.id}" data-val="${!st.door.locked}">${st.door.locked ? '잠금 해제' : '원격 잠금'}</button>
        </div>
      `;
    } else if (sel.kind === 'kiosk') {
      title = `${st.code} · 무인 키오스크`;
      bodyHtml = `
        <div class="kv-grid">
          <div><span class="kv-label">상태</span><span class="status-pill status-${st.kiosk.status}">${st.kiosk.status.toUpperCase()}</span></div>
          <div><span class="kv-label">PG 응답지연</span><strong class="${st.kiosk.pgLatencyMs >= 550 ? 'text-red' : ''}">${Math.round(st.kiosk.pgLatencyMs)} ms</strong></div>
          <div><span class="kv-label">대기열</span><strong>${st.kiosk.queueLength}명</strong></div>
          <div><span class="kv-label">영수증 용지</span><strong>${Math.round(st.kiosk.receiptPaperPct)}%</strong></div>
        </div>
        <div class="btn-row" style="margin-bottom:8px;">
          <button class="btn btn-xs btn-primary" data-cmd="restart_kiosk" data-store="${st.id}">키오스크 앱 원격 재시작</button>
        </div>
        <div class="chip-grid">
          ${MENU_CATALOG.map((m) => {
            const isOut = st.kiosk.soldOutMenuIds.includes(m.id);
            return `<button class="btn btn-xs ${isOut ? 'btn-danger' : ''}" data-cmd="toggle_soldout" data-store="${st.id}" data-id="${m.id}" data-val="${!isOut}">${m.name} ${isOut ? '(품절)' : ''}</button>`;
          }).join('')}
        </div>
      `;
    } else if (sel.kind === 'vending') {
      const vm = st.vending;
      title = `${st.code} · ${vm.label}`;
      bodyHtml = `
        <div class="kv-grid">
          <div><span class="kv-label">설비 상태</span><span class="status-pill status-${vm.status}">${vm.status.toUpperCase()}</span></div>
          <div><span class="kv-label">내부 냉장온도</span><strong class="${vm.internalTempC > 8 ? 'text-red' : 'text-blue'}">${vm.internalTempC.toFixed(1)}°C</strong></div>
          <div><span class="kv-label">전체 재고율</span><strong>${vm.stockPct}%</strong></div>
          <div><span class="kv-label">컴프레서 부하</span><strong>${vm.compressorKw.toFixed(2)} kW</strong></div>
        </div>
        ${vm.lastFaultNote ? `<div class="alert-line alert-danger">${vm.lastFaultNote}</div>` : ''}
        <div class="btn-row" style="margin-bottom:8px;">
          ${vm.dropSensorStatus === 'jam' ? `<button class="btn btn-xs btn-primary" data-cmd="vending_clear_jam" data-store="${st.id}">모터 재구동·결제취소</button>` : ''}
          ${vm.coolingFault ? `<button class="btn btn-xs btn-primary" data-cmd="vending_fix_cooling" data-store="${st.id}">냉각기 원격 복구</button>` : ''}
          <button class="btn btn-xs" data-cmd="vending_restock" data-store="${st.id}">전 슬롯 보충·기한회수</button>
        </div>
        <div class="vm-slot-list">
          ${vm.slots.map((sl) => `
            <div class="vm-slot-row">
              <div>
                <strong>${sl.name}</strong>
                <span class="muted-xs">${sl.stock}/${sl.maxStock} · ${sl.price.toLocaleString('ko-KR')}원 · D-${sl.expiryDays}</span>
              </div>
              <div class="btn-row">
                <button class="btn btn-xs ${sl.discountPct > 0 ? 'btn-primary' : ''}" data-cmd="vending_discount" data-store="${st.id}" data-id="${sl.id}" data-val="${sl.discountPct > 0 ? 0 : 30}">${sl.discountPct > 0 ? '할인해제' : '30%할인'}</button>
                <button class="btn btn-xs ${sl.locked ? 'btn-danger' : ''}" data-cmd="vending_lock" data-store="${st.id}" data-id="${sl.id}" data-val="${!sl.locked}">${sl.locked ? '잠금해제' : '잠금'}</button>
              </div>
            </div>
          `).join('')}
        </div>
      `;
    } else if (sel.kind === 'customer') {
      const c = st.customers.find((x) => x.id === sel.id);
      title = `${st.code} · 익명 객체 ${sel.id}`;
      if (!c) {
        bodyHtml = '<p class="muted-text">해당 고객이 매장을 퇴장했습니다.</p>';
      } else {
        const dwellMin = Math.max(1, Math.round((this.stateStore.simTimeSec - c.enteredAtSimSec) / 60));
        const typeLabel = c.unpaidLongStay ? '비구매 장기 체류' : c.paid ? '구매 확인 고객' : '주문 진행 중';
        bodyHtml = `
          <div class="kv-grid">
            <div><span class="kv-label">구분</span><strong class="${c.unpaidLongStay ? 'text-red' : ''}">${typeLabel}</strong></div>
            <div><span class="kv-label">체류 시간</span><strong>${dwellMin}분</strong></div>
            <div><span class="kv-label">결제 메뉴</span><strong>${c.orderedMenu ? c.orderedMenu.name : '미결제'}</strong></div>
            <div><span class="kv-label">행동 상태</span><strong>${c.state}</strong></div>
          </div>
          ${c.unpaidLongStay ? `
            <div class="btn-row">
              <button class="btn btn-sm btn-primary" data-cmd="broadcast_tts" data-store="${st.id}" data-val="안녕하세요, 고객님. 쾌적한 매장 이용을 위해 1인 1음료 주문을 부탁드립니다.">정중 안내 TTS 송출</button>
            </div>` : ''}
        `;
      }
    }

    this.elContextCard.innerHTML = `
      <div class="context-header">
        <strong>${title}</strong>
        <button class="btn-icon" data-cmd="close_context" title="닫기">닫기</button>
      </div>
      <div class="context-body">${bodyHtml}</div>
    `;
  }

  // =========================================================================
  // TAB 1: LIVE FINANCE (Unit Economics P&L vs Cashflow Separation)
  // =========================================================================
  renderFinanceTab() {
    const selectedStore = this.stateStore.getSelectedStore();
    const targetStores = selectedStore ? [selectedStore] : this.stateStore.getStoreList();

    const agg = targetStores.reduce(
      (acc, st) => {
        const f = st.finance;
        acc.gross += f.grossRevenue;
        acc.net += f.netRevenueExVat;
        acc.bom += f.bomCost;
        acc.card += f.cardFee;
        acc.elec += f.electricityCost;
        acc.fixed += f.proratedFixedCost;
        acc.profit += f.operatingProfit;
        acc.orders += f.orderCount;
        acc.dailyFixed += st.config.dailyFixedCost;
        acc.vmRev += f.vendingRevenue;
        acc.vmCost += f.vendingCost;
        acc.vmWaste += f.vendingWasteLoss;
        acc.vmOrders += f.vendingOrderCount;
        acc.savedRev += f.abandonmentSavedRevenue;
        acc.savedCnt += f.abandonmentSavedCount;
        acc.oppLoss += f.equipmentOpportunityLoss;
        acc.oppLossCnt += f.equipmentOpportunityLossCount;
        return acc;
      },
      { gross: 0, net: 0, bom: 0, card: 0, elec: 0, fixed: 0, profit: 0, orders: 0, dailyFixed: 0, vmRev: 0, vmCost: 0, vmWaste: 0, vmOrders: 0, savedRev: 0, savedCnt: 0, oppLoss: 0, oppLossCnt: 0 }
    );
    const coffeeRev = agg.gross - agg.vmRev;
    const coffeeCost = agg.bom - agg.vmCost;
    const coffeeContrib = coffeeRev / 1.1 - coffeeCost;
    const vmContrib = agg.vmRev / 1.1 - agg.vmCost - agg.vmWaste;

    const contrib = agg.net - agg.bom - agg.card - agg.elec;
    const bepPct = Math.max(0, Math.min(200, (contrib / Math.max(1, agg.dailyFixed)) * 100));
    const cashflow = this.financeEngine.getCashflowForecast(this.stateStore);
    const period = this.financeEngine.getPeriodMetrics(
      this.stateStore,
      selectedStore ? selectedStore.id : null
    );

    const scopeLabel = selectedStore ? `${selectedStore.code} ${selectedStore.name}` : '3개 지점 통합';

    this.elTabFinance.innerHTML = `
      <section class="panel-section">
        <div class="section-head">
          <h3>월말 · 연간 매출 전망 (${scopeLabel})</h3>
        </div>
        <div class="kv-grid compact">
          <div class="metric-box">
            <span class="kv-label">월말 예상 매출 (12월)</span>
            <strong class="text-blue">${Math.round(period.eomRevenue / 10000).toLocaleString('ko-KR')}만원</strong>
            <div class="muted-xs">예상 이익 ${Math.round(period.eomProfit / 10000).toLocaleString('ko-KR')}만원 (${period.eomMarginPct.toFixed(1)}%)</div>
          </div>
          <div class="metric-box">
            <span class="kv-label">연간 예상 매출 (FY)</span>
            <strong>${(period.annualRevenue / 100000000).toFixed(2)}억원</strong>
            <div class="muted-xs">예상 이익 ${Math.round(period.annualProfit / 10000).toLocaleString('ko-KR')}만원 (${period.annualMarginPct.toFixed(1)}%)</div>
          </div>
        </div>
      </section>

      <section class="panel-section">
        <div class="section-head">
          <h3>실시간 단위 경제성 (${scopeLabel})</h3>
          <span class="badge ${bepPct >= 100 ? 'badge-green' : 'badge-amber'}">BEP ${bepPct.toFixed(0)}%</span>
        </div>
        <div class="pnl-table">
          <div class="pnl-row"><span>총 매출 (VAT 포함 · ${agg.orders}건)</span><strong>${formatKRW(agg.gross)}</strong></div>
          <div class="pnl-row"><span>순 매출 (VAT 10% 제외)</span><span>${formatKRW(agg.net)}</span></div>
          <div class="pnl-row sub"><span>- 원재료 원가 (BOM)</span><span class="text-red">-${formatKRW(agg.bom)}</span></div>
          <div class="pnl-row sub"><span>- 카드 결제 수수료 (1.5%)</span><span class="text-red">-${formatKRW(agg.card)}</span></div>
          <div class="pnl-row sub"><span>- 실시간 전력비 (공조·머신 연동)</span><span class="text-red">-${formatKRW(agg.elec)}</span></div>
          <div class="pnl-row sub"><span>- 일할 고정비 (임대·렌탈·보안·자판기)</span><span class="text-red">-${formatKRW(agg.fixed)}</span></div>
          ${agg.vmWaste > 0 ? `<div class="pnl-row sub"><span>- 자판기 소비기한 폐기 손실</span><span class="text-red">-${formatKRW(agg.vmWaste)}</span></div>` : ''}
          <div class="pnl-row total">
            <span>실시간 추정 영업이익</span>
            <strong class="${agg.profit >= 0 ? 'text-green' : 'text-red'}">${formatKRW(agg.profit)}</strong>
          </div>
          ${agg.oppLoss > 0 ? `<div class="pnl-row sub" style="margin-top:4px;"><span>[참고] 설비 장애·지연 기회손실 (${agg.oppLossCnt}건)</span><span class="text-red">-${formatKRW(agg.oppLoss)}</span></div>` : ''}
        </div>
      </section>

      <section class="panel-section">
        <div class="section-head">
          <h3>커피 vs 멀티 자판기 부문 성과</h3>
          <span class="badge badge-blue">이탈 방어 ${formatKRW(agg.savedRev)}</span>
        </div>
        <div class="kv-grid compact">
          <div class="metric-box">
            <span class="kv-label">커피 부문 매출 / 기여이익</span>
            <strong>${formatKRW(coffeeRev)}</strong>
            <div class="muted-xs">기여이익 ${formatKRW(coffeeContrib)}</div>
          </div>
          <div class="metric-box">
            <span class="kv-label">자판기 매출 (${agg.vmOrders}건)</span>
            <strong class="text-blue">${formatKRW(agg.vmRev)}</strong>
            <div class="muted-xs">기여이익 ${formatKRW(vmContrib)} · 이탈흡수 ${agg.savedCnt}건</div>
          </div>
        </div>
      </section>

      <section class="panel-section">
        <div class="section-head">
          <h3>지점별 손익 및 공간 효율</h3>
        </div>
        <div class="store-mini-list">
          ${this.stateStore.getStoreList().map((st) => `
            <div class="store-mini-row">
              <div>
                <strong>${st.code} ${st.name}</strong>
                <div class="muted-xs">이탈률 ${st.spatial.abandonmentRatePct.toFixed(1)}% · 리드타임 ${st.spatial.avgLeadTimeSec}초 · 좌석 ${st.spatial.seatUtilizationPct}%</div>
              </div>
              <div class="text-right">
                <strong class="${st.finance.operatingProfit >= 0 ? 'text-green' : 'text-red'}">${formatKRW(st.finance.operatingProfit)}</strong>
                <div class="muted-xs">BEP ${st.finance.bepAchievementPct.toFixed(0)}%</div>
              </div>
            </div>
          `).join('')}
        </div>
      </section>

      <section class="panel-section">
        <div class="section-head">
          <h3>현금흐름 분리 관제 (통장 예상 잔고)</h3>
        </div>
        <div class="kv-grid compact">
          <div class="metric-box">
            <span class="kv-label">현재 통장 잔고</span>
            <strong>${formatKRW(cashflow.currentBalance)}</strong>
          </div>
          <div class="metric-box">
            <span class="kv-label">카드 미수금 (T+2 입금대기)</span>
            <strong class="text-blue">+${formatKRW(cashflow.totalUnsettledAR)}</strong>
          </div>
        </div>
        <div class="chart-wrap">
          <canvas id="cashflow-canvas" height="110"></canvas>
        </div>
        <div class="outflow-list">
          ${cashflow.scheduledOutflows.map((o) => `
            <div class="outflow-row">
              <span>D+${o.daysFromNow} · ${o.label}</span>
              <span class="text-red">-${formatKRW(o.amount)}</span>
            </div>
          `).join('')}
        </div>
      </section>
    `;

    const canvas = document.getElementById('cashflow-canvas');
    drawCashflowChart(canvas, cashflow.points);
  }

  // =========================================================================
  // TAB 2: EQUIPMENT TELEMETRY, INVENTORY & REMOTE CONTROL
  // =========================================================================
  renderControlTab() {
    const st = this.stateStore.getSelectedStore() || this.stateStore.stores['store-1'];
    const max = st.config.inventoryMax;
    const invItems = [
      { label: '원두', val: `${Math.round(st.inventory.beansG)}g`, pct: (st.inventory.beansG / max.beansG) * 100, eta: st.inventoryEtaMin.beans },
      { label: '파우더', val: `${Math.round(st.inventory.powderG)}g`, pct: (st.inventory.powderG / max.powderG) * 100, eta: st.inventoryEtaMin.powder },
      { label: '일회용 컵', val: `${Math.round(st.inventory.cups)}개`, pct: (st.inventory.cups / max.cups) * 100, eta: st.inventoryEtaMin.cups },
      { label: '얼음', val: `${st.inventory.iceKg.toFixed(1)}kg`, pct: (st.inventory.iceKg / max.iceKg) * 100, eta: st.inventoryEtaMin.ice },
      { label: '쓰레기통 적재', val: `${Math.round(st.trash.fillPct)}%`, pct: st.trash.fillPct, eta: st.inventoryEtaMin.trash, inverse: true },
    ];

    this.elTabControl.innerHTML = `
      <section class="panel-section">
        <div class="section-head">
          <h3>${st.code} ${st.name} · 재고 및 예상 소진</h3>
          <button class="btn btn-xs" data-cmd="restock_store" data-store="${st.id}">보충·비우기 완료</button>
        </div>
        <div class="inv-list">
          ${invItems.map((it) => {
            const danger = it.inverse ? it.pct >= 85 : it.pct <= 20;
            const warn = it.inverse ? it.pct >= 70 : it.pct <= 38;
            const barCls = danger ? 'bar-red' : warn ? 'bar-amber' : 'bar-green';
            const etaText = it.eta >= 999 ? '충분' : `${it.eta}분`;
            return `
              <div class="inv-row">
                <div class="inv-top">
                  <span>${it.label} <strong>${it.val}</strong></span>
                  <span class="muted-xs">${it.inverse ? '포화 예상' : '소진 예상'} ${etaText}</span>
                </div>
                <div class="progress-track"><div class="progress-fill ${barCls}" style="width:${Math.max(2, Math.min(100, it.pct))}%"></div></div>
              </div>
            `;
          }).join('')}
        </div>
      </section>

      <section class="panel-section">
        <div class="section-head">
          <h3>설비 상태 관제 및 고장 전조</h3>
          <div class="btn-row">
            <button class="btn btn-xs ${!this.controlFilterIssuesOnly ? 'btn-primary' : ''}" data-cmd="filter_devices" data-val="all">전체 기기</button>
            <button class="btn btn-xs ${this.controlFilterIssuesOnly ? 'btn-danger' : ''}" data-cmd="filter_devices" data-val="issues">주의·장애만</button>
          </div>
        </div>
        ${st.machines.filter((m) => !this.controlFilterIssuesOnly || m.status !== 'online').map((m) => `
          <div class="device-card">
            <div class="device-head">
              <strong>${m.label}</strong>
              <span class="status-pill status-${m.status}">${m.status.toUpperCase()}</span>
            </div>
            <div class="telemetry-strip">
              <span>보일러 ${m.boilerTempC.toFixed(1)}°C</span>
              <span>압력 ${m.brewPressureBar.toFixed(1)}bar</span>
              <span>추출 ${m.shotTimeSec.toFixed(1)}초</span>
              <span>찌꺼기 ${Math.round(m.groundsBinPct)}%</span>
            </div>
            <div class="mini-trend-wrap"><canvas id="trend-machine-${m.id}" height="30"></canvas></div>
            ${m.faultCode ? `<div class="alert-line alert-danger">${m.faultCode}</div>` : ''}
            <div class="btn-row">
              <button class="btn btn-xs" data-cmd="rinse_machine" data-store="${st.id}" data-id="${m.id}">원격 세척 (${Math.round(m.minsSinceRinse)}분 경과)</button>
              <button class="btn btn-xs btn-primary" data-cmd="reboot_machine" data-store="${st.id}" data-id="${m.id}">원격 리부트</button>
            </div>
          </div>
        `).join('')}

        ${(!this.controlFilterIssuesOnly || st.iceMaker.status !== 'online') ? `
        <div class="device-card">
          <div class="device-head">
            <strong>제빙기 (응축기 ${st.iceMaker.condenserTempC.toFixed(1)}°C · 효율 ${st.iceMaker.productionRatePct}%)</strong>
            <span class="status-pill status-${st.iceMaker.status}">${st.iceMaker.status.toUpperCase()}</span>
          </div>
          <div class="mini-trend-wrap"><canvas id="trend-icemaker-${st.id}" height="30"></canvas></div>
          <div class="btn-row">
            <button class="btn btn-xs btn-primary" data-cmd="reset_icemaker" data-store="${st.id}">제빙 사이클 리셋</button>
          </div>
        </div>` : ''}

        ${(!this.controlFilterIssuesOnly || st.kiosk.status !== 'online') ? `
        <div class="device-card">
          <div class="device-head">
            <strong>무인 키오스크 (PG 응답 ${Math.round(st.kiosk.pgLatencyMs)}ms · 용지 ${Math.round(st.kiosk.receiptPaperPct)}%)</strong>
            <span class="status-pill status-${st.kiosk.status}">${st.kiosk.status.toUpperCase()}</span>
          </div>
          <div class="mini-trend-wrap"><canvas id="trend-kiosk-${st.id}" height="30"></canvas></div>
          <div class="btn-row">
            <button class="btn btn-xs btn-primary" data-cmd="restart_kiosk" data-store="${st.id}">키오스크 앱 원격 재시작</button>
          </div>
        </div>` : ''}

        ${(!this.controlFilterIssuesOnly || st.env.co2Ppm >= 1050) ? `
        <div class="device-card">
          <div class="device-head">
            <strong>냉난방·공기질 (${st.env.tempC.toFixed(1)}°C / CO2 ${Math.round(st.env.co2Ppm)}ppm)</strong>
            <span class="muted-xs">${st.power.currentKw.toFixed(2)} kW</span>
          </div>
          <div class="btn-row">
            ${['cool', 'heat', 'eco', 'off'].map((mode) => `
              <button class="btn btn-xs ${st.hvac.mode === mode ? 'btn-primary' : ''}" data-cmd="hvac_mode" data-store="${st.id}" data-val="${mode}">${mode.toUpperCase()}</button>
            `).join('')}
            <button class="btn btn-xs" data-cmd="hvac_temp_delta" data-store="${st.id}" data-val="-1">-1°C</button>
            <span class="temp-readout">${st.hvac.targetTempC.toFixed(1)}°C</span>
            <button class="btn btn-xs" data-cmd="hvac_temp_delta" data-store="${st.id}" data-val="1">+1°C</button>
          </div>
        </div>` : ''}

        ${!this.controlFilterIssuesOnly ? `
        <div class="device-card">
          <div class="device-head">
            <strong>출입문 · 매장 스피커(TTS)</strong>
          </div>
          <div class="btn-row">
            <button class="btn btn-xs" data-cmd="door_open" data-store="${st.id}">출입문 개방</button>
            <button class="btn btn-xs ${st.door.locked ? 'btn-danger' : ''}" data-cmd="door_lock" data-store="${st.id}" data-val="${!st.door.locked}">${st.door.locked ? '출입문 잠금해제' : '출입문 잠금'}</button>
          </div>
          <div class="tts-row">
            <input id="tts-input-${st.id}" class="input-sm" type="text" placeholder="안내방송 문구 입력 (예: 1인 1음료 안내)" />
            <button class="btn btn-xs btn-primary" data-cmd="broadcast_tts" data-store="${st.id}">TTS 송출</button>
          </div>
        </div>` : ''}

        ${(!this.controlFilterIssuesOnly || st.vending.status !== 'online') ? `
        <div class="device-card">
          <div class="device-head">
            <strong>멀티 자판기 (${st.vending.internalTempC.toFixed(1)}°C · 재고 ${st.vending.stockPct}%)</strong>
            <span class="status-pill status-${st.vending.status}">${st.vending.status.toUpperCase()}</span>
          </div>
          <div class="telemetry-strip">
            <span>컴프레서 ${st.vending.compressorKw.toFixed(2)}kW</span>
            <span>투출센서 ${st.vending.dropSensorStatus.toUpperCase()}</span>
            <span>최단기한 D-${st.vending.minExpiryDays}</span>
          </div>
          <div class="mini-trend-wrap"><canvas id="trend-vending-${st.id}" height="30"></canvas></div>
          ${st.vending.lastFaultNote ? `<div class="alert-line alert-danger">${st.vending.lastFaultNote}</div>` : ''}
          <div class="btn-row" style="margin-bottom:8px;">
            ${st.vending.dropSensorStatus === 'jam' ? `<button class="btn btn-xs btn-primary" data-cmd="vending_clear_jam" data-store="${st.id}">모터 재구동</button>` : ''}
            ${st.vending.coolingFault ? `<button class="btn btn-xs btn-primary" data-cmd="vending_fix_cooling" data-store="${st.id}">냉각기 복구</button>` : ''}
            <button class="btn btn-xs" data-cmd="vending_restock" data-store="${st.id}">보충·기한회수 완료</button>
          </div>
          <div class="vm-slot-list">
            ${st.vending.slots.map((sl) => `
              <div class="vm-slot-row">
                <div>
                  <strong>${sl.name}</strong>
                  <span class="muted-xs">${sl.stock}/${sl.maxStock} · ${sl.price.toLocaleString('ko-KR')}원 · D-${sl.expiryDays}</span>
                </div>
                <div class="btn-row">
                  <button class="btn btn-xs ${sl.discountPct > 0 ? 'btn-primary' : ''}" data-cmd="vending_discount" data-store="${st.id}" data-id="${sl.id}" data-val="${sl.discountPct > 0 ? 0 : 30}">${sl.discountPct > 0 ? '할인해제' : '30%할인'}</button>
                  <button class="btn btn-xs ${sl.locked ? 'btn-danger' : ''}" data-cmd="vending_lock" data-store="${st.id}" data-id="${sl.id}" data-val="${!sl.locked}">${sl.locked ? '해제' : '잠금'}</button>
                </div>
              </div>
            `).join('')}
          </div>
        </div>` : ''}

        ${!this.controlFilterIssuesOnly ? `
        <div class="device-card">
          <div class="device-head">
            <strong>키오스크 메뉴 일시 품절 제어</strong>
          </div>
          <div class="chip-grid">
            ${MENU_CATALOG.map((m) => {
              const isOut = st.kiosk.soldOutMenuIds.includes(m.id);
              return `<button class="btn btn-xs ${isOut ? 'btn-danger' : ''}" data-cmd="toggle_soldout" data-store="${st.id}" data-id="${m.id}" data-val="${!isOut}">${m.name} ${isOut ? '품절' : '판매중'}</button>`;
            }).join('')}
          </div>
        </div>` : ''}

        <div class="device-card">
          <div class="device-head">
            <strong>기기 단위 실시간 이벤트 로그</strong>
          </div>
          <div class="log-list">
            ${st.deviceLogs.length === 0
              ? '<p class="muted-text">최근 기기 상태 변화 이력이 없습니다.</p>'
              : st.deviceLogs.slice(0, 5).map((l) => `
                <div class="log-item">
                  <span class="log-time">${formatSimTime(l.simTimeSec)}</span>
                  <span>${l.text}</span>
                </div>
              `).join('')}
          </div>
        </div>
      </section>
    `;

    // Render 30-min predictive mini trend sparklines
    st.machines.forEach((m) => {
      const c = document.getElementById(`trend-machine-${m.id}`);
      if (c) drawMiniTrendSparkline(c, m.shotTimeHistory, 30.5, m.status !== 'online' ? '#dc2626' : '#2563eb');
    });
    const cIce = document.getElementById(`trend-icemaker-${st.id}`);
    if (cIce) drawMiniTrendSparkline(cIce, st.iceMaker.condenserHistory, 44, st.iceMaker.status !== 'online' ? '#dc2626' : '#2563eb');
    const cKiosk = document.getElementById(`trend-kiosk-${st.id}`);
    if (cKiosk) drawMiniTrendSparkline(cKiosk, st.kiosk.latencyHistory, 550, st.kiosk.status !== 'online' ? '#dc2626' : '#16a34a');
    const cVm = document.getElementById(`trend-vending-${st.id}`);
    if (cVm) drawMiniTrendSparkline(cVm, st.vending.tempHistory, 8.5, st.vending.status !== 'online' ? '#dc2626' : '#2563eb');
  }

  // =========================================================================
  // TAB 3: AI AUTONOMOUS OPS ROOM (3-Tier Governance)
  // =========================================================================
  renderAiTab() {
    const ai = this.stateStore.ai;

    this.elTabAiDynamic.innerHTML = `
      <section class="panel-section">
        <div class="section-head">
          <h3>Level 2 · 점주 승인 대기 (${ai.pendingActions.length}건)</h3>
          <span class="badge ${ai.pendingActions.length > 0 ? 'badge-amber' : 'badge-green'}">Human-in-the-Loop</span>
        </div>
        ${ai.pendingActions.length === 0
          ? '<p class="muted-text">현재 승인이 필요한 위험·고객영향 조치가 없습니다.</p>'
          : ai.pendingActions.map((card) => `
            <div class="action-card border-${card.severity}">
              <div class="action-title">${card.title}</div>
              <div class="action-desc">${card.diagnosis}</div>
              <div class="action-impact">예상 효과: ${card.impact}</div>
              <div class="btn-row">
                <button class="btn btn-xs btn-primary" data-cmd="ai_approve" data-id="${card.id}">${card.actionLabel}</button>
                <button class="btn btn-xs" data-cmd="ai_reject" data-id="${card.id}">보류</button>
              </div>
            </div>
          `).join('')}
      </section>

      <section class="panel-section">
        <div class="section-head">
          <h3>Level 3 · 3지점 최적 순회 동선 및 브리핑</h3>
        </div>
        <div class="route-list">
          ${ai.restockRoute.map((r, idx) => `
            <div class="route-row">
              <span class="route-rank">${idx + 1}</span>
              <div class="route-info">
                <strong>${r.code} ${r.name}</strong>
                <span class="muted-xs">최우선 항목: ${r.bottleneckLabel} (${r.bottleneckPct}%)</span>
              </div>
              <span class="badge badge-${r.urgency === 'danger' ? 'red' : r.urgency === 'warning' ? 'amber' : 'green'}">
                ${r.minEtaMin >= 999 ? '여유' : `${r.minEtaMin}분`}
              </span>
            </div>
          `).join('')}
        </div>
        <p class="briefing-box">${ai.briefingSummary}</p>
      </section>

      <section class="panel-section">
        <div class="section-head">
          <h3>Level 1 · 완전 자동 실행 로그</h3>
          <span class="badge badge-blue">Autonomous</span>
        </div>
        <div class="log-list">
          ${ai.autonomousLogs.length === 0
            ? '<p class="muted-text">아직 자동 실행된 최적화 이력이 없습니다.</p>'
            : ai.autonomousLogs.slice(0, 6).map((l) => `
              <div class="log-item">
                <span class="log-time">${formatSimTime(l.simTimeSec)}</span>
                <span>${l.message}</span>
              </div>
            `).join('')}
        </div>
      </section>
    `;

    this.renderQaMessages();
  }

  renderQaMessages() {
    if (this.stateStore.ai.qaHistory.length === 0) {
      this.elQaMessages.innerHTML = `
        <div class="qa-empty">
          3개 지점 실시간 데이터를 근거로 답변합니다.
          <div class="chip-grid" style="margin-top:6px;">
            <button class="btn btn-xs" data-cmd="quick_qa" data-val="지금 어느 지점부터 순회 보충해야 해?">순회 동선 추천</button>
            <button class="btn btn-xs" data-cmd="quick_qa" data-val="3개 지점 수익성 비교해줘">수익성 진단</button>
            <button class="btn btn-xs" data-cmd="quick_qa" data-val="전력비랑 온도 상태 어때?">전력·공조 진단</button>
            <button class="btn btn-xs" data-cmd="quick_qa" data-val="지금 이상 징후 있는 곳 알려줘">이상 징후 요약</button>
          </div>
        </div>
      `;
      return;
    }

    this.elQaMessages.innerHTML = this.stateStore.ai.qaHistory
      .map((m) => `<div class="qa-bubble qa-${m.role}">${m.text.replace(/\n/g, '<br>')}</div>`)
      .join('');
    this.elQaMessages.scrollTop = this.elQaMessages.scrollHeight;
  }
}
