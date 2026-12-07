// 시나리오 KPI 스냅샷 저장·비교 및 턴 이력 CSV 내보내기

import { NODE_IDS, getSupplyChainModel } from '../config.js';
import { simState, getNodeBWE } from '../engine/simulation.js';
import { formatFillRate, formatBullwhip } from '../engine/kpi.js';
import { getEl, showToast } from './dom.js';

const STORAGE_KEY = 'scm_sim_snapshots_v1';
const MAX_SNAPSHOTS = 12;

const SCENARIO_LABELS = {
  stable: '안정',
  step: '계단',
  seasonal: '계절',
  spike: '피크'
};

export function captureSnapshot(state = simState) {
  const bwe = getNodeBWE('SUPPLIER');
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    savedAt: new Date().toLocaleTimeString('ko-KR', { hour12: false }),
    turn: state.turn,
    model: getSupplyChainModel(state.modelId).shortName,
    scenario: SCENARIO_LABELS[state.scenario] || state.scenario,
    seed: state.seed,
    dist: state.demandDist === 'poisson' ? '포아송' : `정규(${Number(state.demandCV).toFixed(2)})`,
    flags: [
      state.posSharing ? 'POS' : null,
      state.disruption ? '교란' : null,
      state.facMetrics && state.facMetrics.processOpen ? '5공정' : null
    ].filter(Boolean).join('·') || '기본',
    totalCost: Math.round(state.totalCost),
    fillRate: `${formatFillRate(state.nodes.RETAILER)}%`,
    upperBwe: formatBullwhip(bwe),
    oee: `${state.facMetrics.oee.toFixed(1)}%`,
    lostCost: Math.round(state.retMetrics.lostSalesCostAcc)
  };
}

export function buildHistoryCsv(state = simState) {
  const h = state.history;
  const headers = [
    'Turn',
    'Demand',
    ...NODE_IDS.flatMap((id) => [`${id}_Order`, `${id}_OH`, `${id}_BO`, `${id}_OO`, `${id}_Ship`]),
    'FAC_Prod',
    'FAC_Capa',
    'FAC_RM',
    'FAC_WIP',
    'DC_CrossDock',
    'RET_LostSales'
  ];
  const rows = [headers.join(',')];
  const count = (h.turns || []).length;
  for (let i = 0; i < count; i += 1) {
    const cols = [
      h.turns[i],
      h.demand[i],
      ...NODE_IDS.flatMap((id) => [
        h.orders[id][i] ?? '',
        h.oh[id][i] ?? '',
        h.bo[id][i] ?? '',
        h.oo[id][i] ?? '',
        h.ship[id][i] ?? ''
      ]),
      h.facProd[i] ?? '',
      h.facCapa[i] ?? '',
      h.facRm[i] ?? '',
      h.facWip[i] ?? '',
      h.dcCross[i] ?? '',
      h.retLost[i] ?? ''
    ];
    rows.push(cols.join(','));
  }
  return `\uFEFF${rows.join('\r\n')}`;
}

function loadSnapshots() {
  try {
    const raw = globalThis.localStorage ? globalThis.localStorage.getItem(STORAGE_KEY) : null;
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveSnapshots(list) {
  try {
    if (globalThis.localStorage) {
      globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, MAX_SNAPSHOTS)));
    }
  } catch {
    // 저장소 용량 초과 등은 무시
  }
}

function renderSnapshots(list) {
  const tbody = getEl('ct-ov-snapshots');
  if (!tbody) return;
  if (!list.length) {
    tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; color:#64748b; padding:14px;">저장된 스냅샷이 없습니다. 시뮬레이션을 실행한 뒤 [현재 스냅샷 저장]을 눌러 조건별 KPI를 비교해 보세요.</td></tr>';
    return;
  }
  tbody.innerHTML = list.map((s, idx) => `
    <tr>
      <td>#${list.length - idx} <span style="color:#64748b; font-size:11px;">${s.savedAt}</span></td>
      <td>${s.model ? `[${s.model}] ` : ''}${s.scenario} / ${s.dist}</td>
      <td>${s.flags}</td>
      <td class="num">${s.turn}</td>
      <td class="num">$${s.totalCost.toLocaleString()}</td>
      <td class="num">${s.fillRate}</td>
      <td class="num">${s.upperBwe}</td>
      <td class="num">${s.oee}</td>
      <td class="num">$${s.lostCost.toLocaleString()}</td>
      <td class="num"><button class="btn btn-sm" data-del-snap="${s.id}">삭제</button></td>
    </tr>
  `).join('');
}

let cachedSnapshots = [];

export function saveCurrentSnapshot() {
  const snap = captureSnapshot(simState);
  cachedSnapshots = [snap, ...cachedSnapshots].slice(0, MAX_SNAPSHOTS);
  saveSnapshots(cachedSnapshots);
  renderSnapshots(cachedSnapshots);
  return snap;
}

export function initSnapshotControls() {
  cachedSnapshots = loadSnapshots();
  renderSnapshots(cachedSnapshots);

  const btnSave = getEl('btn-snap-save');
  const btnClear = getEl('btn-snap-clear');
  const btnCsv = getEl('btn-export-csv');
  const tbody = getEl('ct-ov-snapshots');

  if (btnSave) {
    btnSave.addEventListener('click', () => {
      const snap = saveCurrentSnapshot();
      showToast(`TURN ${snap.turn} 스냅샷을 저장했습니다`);
    });
  }

  if (btnClear) {
    btnClear.addEventListener('click', () => {
      cachedSnapshots = [];
      saveSnapshots(cachedSnapshots);
      renderSnapshots(cachedSnapshots);
      showToast('저장된 스냅샷을 모두 지웠습니다');
    });
  }

  if (tbody) {
    tbody.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-del-snap]');
      if (!btn) return;
      const id = btn.dataset.delSnap;
      cachedSnapshots = cachedSnapshots.filter((item) => item.id !== id);
      saveSnapshots(cachedSnapshots);
      renderSnapshots(cachedSnapshots);
    });
  }

  if (btnCsv) {
    btnCsv.addEventListener('click', () => {
      if (!simState.history.turns.length) {
        showToast('내보낼 턴 이력이 없습니다. 최소 1턴 이상 진행해 주세요.');
        return;
      }
      const csv = buildHistoryCsv(simState);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `scm-simulation-${simState.scenario}-turn${simState.turn}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast(`턴 이력 CSV(${simState.history.turns.length}턴)를 내려받았습니다`);
    });
  }
}
