// 요소 찾기와 텍스트 갱신. 같은 문자열이면 DOM을 다시 쓰지 않습니다.

import { UI } from '../config.js';

export const uiCache = {
  el: Object.create(null),
  text: Object.create(null),
  inspTabEls: null,
  ctTabEls: null,
  ctPaneEls: null,
  matrixRows: null,
  intKpiValEls: null,
  toastTimer: null
};

export function getEl(id) {
  let el = uiCache.el[id];
  if (!el || !el.isConnected) {
    el = document.getElementById(id);
    if (el) uiCache.el[id] = el;
  }
  return el;
}

export function setText(id, val) {
  const str = String(val);
  if (uiCache.text[id] === str) return;
  const el = getEl(id);
  if (el) {
    el.textContent = str;
    uiCache.text[id] = str;
  }
}

export function setChecked(id, boolVal) {
  const el = getEl(id);
  if (el && el.checked !== boolVal) el.checked = boolVal;
}

export function showToast(msg) {
  const el = getEl('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(uiCache.toastTimer);
  uiCache.toastTimer = setTimeout(() => el.classList.remove('show'), UI.toastMs);
}

export function syncSlider(sldId, valId, value) {
  setText(valId, value);
  const s = getEl(sldId);
  if (s && document.activeElement !== s) {
    const strVal = String(value);
    if (s.value !== strVal) s.value = strVal;
  }
}
