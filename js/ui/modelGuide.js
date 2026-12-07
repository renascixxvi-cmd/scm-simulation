// 업종 및 공급망 구성요소(01~05) 역할 가이드 모달 + 우측 인스펙터 실시간 역할 브리핑 카드

import {
  NODE_IDS,
  SUPPLY_CHAIN_MODELS,
  getSupplyChainModel,
  getNodeDisplayMeta,
  getIndustryGuideData
} from '../config.js';
import { simState, isNodeBypassed } from '../engine/simulation.js';
import { getEl } from './dom.js';

const MODEL_ORDER = ['traditional', 'd2c', 'coldchain', 'b2b_mto', 'global_import'];

let viewingModelId = 'traditional';
let onRequestSwitch = null;
let onFocusInterior = null;

export function syncInspectorRoleCard() {
  const card = getEl('insp-role-card');
  if (!card) return;
  const nodeId = simState.selectedNodeId;
  const model = getSupplyChainModel(simState.modelId);
  const guide = getIndustryGuideData(simState.modelId);
  const info = guide.nodeRoles && guide.nodeRoles[nodeId];
  if (!info) return;

  const bypassed = isNodeBypassed(nodeId);
  const badgeText = bypassed ? `${model.shortName} · 직배송 생략` : `${model.shortName} 역할`;
  card.innerHTML = `
    <div class="role-card-head">
      <span class="role-card-tag${bypassed ? ' is-muted' : ''}">${badgeText}</span>
      <button id="btn-insp-open-guide" class="role-card-link" type="button">전체 업종 가이드 ›</button>
    </div>
    <p class="role-card-desc">${info.role}</p>
    <div class="role-card-levers"><strong>핵심 레버:</strong> ${info.levers}</div>
  `;
  const linkBtn = getEl('btn-insp-open-guide');
  if (linkBtn) {
    linkBtn.addEventListener('click', () => openModelGuideModal(simState.modelId));
  }
}

export function openModelGuideModal(modelId) {
  viewingModelId = modelId || simState.modelId || 'traditional';
  const modal = getEl('model-guide-modal');
  if (modal) modal.classList.remove('hidden');
  renderModelGuideModal();
}

export function closeModelGuideModal() {
  const modal = getEl('model-guide-modal');
  if (modal) modal.classList.add('hidden');
}

export function initModelGuideModal(requestSwitchFn, focusInteriorFn) {
  onRequestSwitch = requestSwitchFn;
  onFocusInterior = focusInteriorFn;

  const openBtn = getEl('btn-model-guide');
  const closeBtn = getEl('mgm-close');
  const modal = getEl('model-guide-modal');

  if (openBtn) {
    openBtn.addEventListener('click', () => openModelGuideModal(simState.modelId));
  }
  if (closeBtn) {
    closeBtn.addEventListener('click', () => closeModelGuideModal());
  }
  if (modal) {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModelGuideModal();
    });
  }
}

function renderModelGuideModal() {
  const tabsEl = getEl('mgm-tabs');
  const bodyEl = getEl('mgm-body');
  const footerEl = getEl('mgm-footer');
  if (!tabsEl || !bodyEl || !footerEl) return;

  const model = getSupplyChainModel(viewingModelId);
  const guide = getIndustryGuideData(viewingModelId);
  const isCurrent = viewingModelId === simState.modelId;
  const bypassSet = new Set(model.bypassNodes || []);
  const activeCount = NODE_IDS.length - bypassSet.size;

  // 1. Industry selector tabs
  tabsEl.innerHTML = MODEL_ORDER.map((id) => {
    const m = SUPPLY_CHAIN_MODELS[id];
    const activeCls = id === viewingModelId ? ' active' : '';
    const curDot = id === simState.modelId ? '<span class="mgm-cur-dot" title="현재 실행 중인 업종">●</span>' : '';
    return `<button class="mgm-tab${activeCls}" data-guide-model="${id}" type="button">${curDot}${m.shortName}</button>`;
  }).join('');

  tabsEl.querySelectorAll('[data-guide-model]').forEach((btn) => {
    btn.addEventListener('click', () => {
      viewingModelId = btn.dataset.guideModel;
      renderModelGuideModal();
    });
  });

  // 2. Industry overview + 5-node role cards
  const chips = [
    `${activeCount}단계 활성 구조`,
    model.run && model.run.posSharing ? 'POS 공유 기본 ON' : '독립 발주 (POS OFF)',
    model.run && model.run.processOpen ? '5공정 오픈 기본 ON' : '단일 공정 기본'
  ];

  const nodeCardsHtml = NODE_IDS.map((id) => {
    const meta = getNodeDisplayMeta(id, viewingModelId);
    const roleObj = (guide.nodeRoles && guide.nodeRoles[id]) || { role: '', levers: '' };
    const bypassed = bypassSet.has(id);
    const go3dBtn = (isCurrent && !bypassed)
      ? `<button class="btn btn-sm" data-guide-3d="${id}" type="button">3D 내부</button>`
      : '';

    return `
      <div class="mgm-node-card${bypassed ? ' is-bypassed' : ''}" style="border-left: 4px solid ${meta.color};">
        <div class="mgm-node-head">
          <div style="display:flex; align-items:center; gap:7px;">
            <span class="fac-code-pill" style="background:${meta.color};">${meta.code}</span>
            <strong>${meta.short}</strong>
            ${bypassed ? '<span class="badge badge-muted">직배송 생략</span>' : ''}
          </div>
          ${go3dBtn}
        </div>
        <p class="mgm-node-role">${roleObj.role}</p>
        <div class="mgm-node-levers"><span>핵심 레버</span> ${roleObj.levers}</div>
      </div>
    `;
  }).join('');

  bodyEl.innerHTML = `
    <div class="mgm-summary">
      <div class="mgm-summary-title">
        <strong>${model.name}</strong>
        <div class="mgm-chips">${chips.map((c) => `<span class="mgm-chip">${c}</span>`).join('')}</div>
      </div>
      <div class="mgm-meta-row"><strong>대표 사례:</strong> ${guide.examples}</div>
      <div class="mgm-meta-row"><strong>핵심 관찰 KPI:</strong> ${guide.focusKpi}</div>
      <p class="mgm-summary-desc">${guide.summary}</p>
    </div>
    <div class="mgm-node-list">
      ${nodeCardsHtml}
    </div>
  `;

  bodyEl.querySelectorAll('[data-guide-3d]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nodeId = btn.dataset.guide3d;
      closeModelGuideModal();
      if (typeof onFocusInterior === 'function') onFocusInterior(nodeId);
    });
  });

  // 3. Footer actions
  footerEl.innerHTML = isCurrent
    ? `<span class="mgm-cur-note">현재 선택되어 실행 중인 업종입니다.</span>
       <button id="mgm-ok" class="btn btn-primary" type="button">닫기</button>`
    : `<button id="mgm-apply-model" class="btn btn-primary" type="button">[${model.shortName}] 업종으로 전환</button>
       <button id="mgm-ok" class="btn" type="button">닫기</button>`;

  const okBtn = getEl('mgm-ok');
  if (okBtn) okBtn.addEventListener('click', () => closeModelGuideModal());

  const applyBtn = getEl('mgm-apply-model');
  if (applyBtn) {
    applyBtn.addEventListener('click', () => {
      const targetId = viewingModelId;
      closeModelGuideModal();
      if (typeof onRequestSwitch === 'function') onRequestSwitch(targetId);
    });
  }
}
