// 중소 제조공장 전용 AI ‘파산 설계자 × 공장 방어 설계자’ 브리핑 파서
// 숫자 계산은 100% factoryEngine.js 코드 엔진이 수행 (환각 0%)

import { extractJsonFromGeminiResponse, testGeminiApiKey } from '../engine/aiAdvisor.js';
import { FACTORY_CRISES, FACTORY_PRESETS, normalizeFactoryConfig } from './factoryEngine.js';

export { testGeminiApiKey };

export const FACTORY_BRIEF_EXAMPLES = {
  auto_cnc: {
    label: '자동차 부품 CNC 공장',
    text: '자동차 2차 벤더 부품 가공 공장입니다. 납품단가 48,000원, 원재료 19,500원, 일 수주 120개, 월 고정비 2,800만원, 초기 현금 9,000만원입니다. 현재 2교대로 돌리고 있고 고객사 대금 회수(DSO)가 45일입니다. 원자재가 25% 오르면서 고객사 결제가 65일로 밀리고 설비 고장까지 겹치면 흑자도산할지 걱정됩니다.'
  },
  cosmetics_oem: {
    label: '화장품 OEM 충전 공장',
    text: '화장품 OEM/ODM 제조공장입니다. 납품단가 12,500원, 원재료 5,200원, 일 수주 480개, 월 고정비 2,600만원, 보유 현금 8,000만원입니다. 현재 1교대 운영 중인데 프로모션 시즌 수주가 40% 급증할 때 2교대로 늘리는 게 나은지, 설비 가동률(OEE)을 올리는 게 나은지 확인하고 싶습니다.'
  },
  food_plant: {
    label: '식품·음료 소규모 공장',
    text: '식품·음료 소규모 제조공장입니다. 단가 8,500원, 원물 원가 3,900원, 일 수주 680개, 월 고정비 2,400만원, 초기 운전자본 6,500만원, DSO 15일입니다. 여름 성수기 원물 가격 급등과 클레임 불량률 급증, 원재료 납기 지연이 가장 걱정됩니다.'
  }
};

function parseKrwAmount(text, patterns) {
  for (let i = 0; i < patterns.length; i += 1) {
    const m = text.match(patterns[i]);
    if (!m) continue;
    // 예: "1억 1,000만원"
    if (m.groups && (m.groups.eok || m.groups.man)) {
      const eok = Number(String(m.groups.eok || '0').replace(/,/g, '')) || 0;
      const man = Number(String(m.groups.man || '0').replace(/,/g, '')) || 0;
      return Math.round(eok * 100000000 + man * 10000);
    }
    if (m[1]) {
      const val = Number(String(m[1]).replace(/,/g, ''));
      if (!Number.isFinite(val)) continue;
      const unit = m[2] || '';
      if (/억/.test(unit)) return Math.round(val * 100000000);
      if (/만/.test(unit)) return Math.round(val * 10000);
      return Math.round(val);
    }
  }
  return null;
}

function parsePlainNumber(text, patterns) {
  for (let i = 0; i < patterns.length; i += 1) {
    const m = text.match(patterns[i]);
    if (m && m[1]) {
      const v = Number(String(m[1]).replace(/,/g, ''));
      if (Number.isFinite(v)) return v;
    }
  }
  return null;
}

export function detectFactoryPresetFromText(text) {
  const s = String(text || '').toLowerCase();
  if (/화장품|oem|odm|생활용품|충전|포장/.test(s)) return 'cosmetics_oem';
  if (/식품|음료|원물|식자재|반찬|제과/.test(s)) return 'food_plant';
  return 'auto_cnc';
}

export function parseFactoryBriefing(briefText, fallbackConfig = null) {
  const text = String(briefText || '').trim();
  const presetId = text ? detectFactoryPresetFromText(text) : (fallbackConfig?.presetId || 'auto_cnc');
  const preset = FACTORY_PRESETS[presetId] || FACTORY_PRESETS.auto_cnc;
  const base = normalizeFactoryConfig({ ...preset, ...(fallbackConfig && !text ? fallbackConfig : {}) });

  const unitPrice = parseKrwAmount(text, [
    /(?:납품단가|납품가|판매가|단가)\s*[:은는]?\s*([\d,]+(?:\.\d+)?)\s*(억원|억|만원|만|원)?/i
  ]);
  const materialCost = parseKrwAmount(text, [
    /(?:원재료비?|원물\s*원가|소재\s*원가|원가)\s*[:은는]?\s*([\d,]+(?:\.\d+)?)\s*(억원|억|만원|만|원)?/i
  ]);
  const monthlyFixedCost = parseKrwAmount(text, [
    /(?:월\s*고정비|고정비)\s*[:은는]?\s*(?:(?<eok>[\d,]+)\s*억\s*)?(?:(?<man>[\d,]+)\s*만\s*원?)?/i,
    /(?:월\s*고정비|고정비)\s*[:은는]?\s*([\d,]+(?:\.\d+)?)\s*(억원|억|만원|만|원)/i
  ]);
  const initialCash = parseKrwAmount(text, [
    /(?:초기\s*보유\s*현금|초기\s*현금|보유\s*현금|초기\s*운전자본|운전자본|현금)\s*[:은는]?\s*(?<eok>[\d,]+)\s*억\s*(?:(?<man>[\d,]+)\s*만)?\s*원?/i,
    /(?:초기\s*보유\s*현금|초기\s*현금|보유\s*현금|초기\s*운전자본|운전자본|현금)\s*[:은는]?\s*([\d,]+(?:\.\d+)?)\s*(억원|억|만원|만|원)/i
  ]);
  const dailyOrder = parsePlainNumber(text, [
    /(?:일\s*평균\s*수주|일\s*수주량?|일\s*주문)\s*[:은는]?\s*([\d,]+)\s*(?:개|ea)/i
  ]);
  const dsoDays = parsePlainNumber(text, [
    /(?:dso|대금\s*회수|결제\s*주기|회수일)\s*(?:\([^)]*\))?\s*[은는이가:]?\s*(\d+)\s*일/i
  ]);
  const dpoDays = parsePlainNumber(text, [
    /(?:dpo|지급일|결제일)\s*(?:\([^)]*\))?\s*[은는이가:]?\s*(\d+)\s*일/i
  ]);
  const oeePct = parsePlainNumber(text, [
    /(?:oee|가동률)\s*[:은는]?\s*(\d+(?:\.\d+)?)\s*%/i
  ]);

  let shiftHours = base.shiftHours;
  if (/3교대|24시간/.test(text)) shiftHours = 24;
  else if (/2교대|16시간/.test(text)) shiftHours = 16;
  else if (/1교대|8시간/.test(text)) shiftHours = 8;

  const config = normalizeFactoryConfig({
    ...base,
    presetId,
    shiftHours,
    ...(unitPrice !== null && unitPrice >= 500 ? { unitPrice } : {}),
    ...(materialCost !== null && materialCost > 0 ? { materialCost } : {}),
    ...(monthlyFixedCost !== null && monthlyFixedCost > 0 ? { monthlyFixedCost } : {}),
    ...(initialCash !== null && initialCash > 0 ? { initialCash } : {}),
    ...(dailyOrder !== null && dailyOrder > 0 ? { dailyOrder: Math.round(dailyOrder) } : {}),
    ...(dsoDays !== null ? { dsoDays: Math.round(dsoDays) } : {}),
    ...(dpoDays !== null ? { dpoDays: Math.round(dpoDays) } : {}),
    ...(oeePct !== null ? { oeePct } : {})
  });

  // 브리핑 키워드 기반 맞춤 파산 위기 추가
  const customCrises = [...FACTORY_CRISES];
  if (/65일|60일|밀리|흑자도산|어음/.test(text)) {
    customCrises.push({
      id: 'brief_dso_shock',
      name: '[맞춤] 대기업 결제 +25일 & 원가 +25%',
      shortName: '[맞춤] 결제·원가 복합',
      category: '맞춤',
      materialMult: 1.25,
      demandMult: 1.0,
      oeeDeltaPct: -8,
      defectDeltaPct: 1,
      dsoDeltaDays: 25,
      outageDays: 0
    });
  }
  if (/프로모션|40%|급증|성수기/.test(text)) {
    customCrises.push({
      id: 'brief_peak_surge',
      name: '[맞춤] 성수기 수주 +40% & 원가 +12%',
      shortName: '[맞춤] 성수기 +40%',
      category: '맞춤',
      materialMult: 1.12,
      demandMult: 1.40,
      oeeDeltaPct: -5,
      defectDeltaPct: 1.5,
      dsoDeltaDays: 5,
      outageDays: 0
    });
  }

  return {
    source: 'local',
    presetId,
    config,
    crises: customCrises,
    aiCrisesNames: [],
    architectNote: `${FACTORY_PRESETS[presetId].shortName} 조건으로 브리핑을 구조화했습니다. 코드 엔진이 교대제·TPM·결제조건 방어안과 ${customCrises.length}종 공장 위기를 전수 검증합니다.`
  };
}

const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-2.5-flash-lite'];

async function callGeminiFactory(key, body, fetchImpl = fetch) {
  let lastErr = null;
  for (let i = 0; i < GEMINI_MODELS.length; i += 1) {
    const model = GEMINI_MODELS[i];
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
    const resp = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (resp.ok) {
      return { model, data: await resp.json() };
    }
    let detail = `HTTP ${resp.status}`;
    try {
      const errJson = await resp.json();
      if (errJson?.error?.message) detail = `${resp.status}: ${errJson.error.message}`;
    } catch {
      // ignore
    }
    lastErr = new Error(detail);
    if ((resp.status === 400 || resp.status === 401 || resp.status === 403) && /API key|permission|unauthenticated|invalid/i.test(detail)) {
      throw lastErr;
    }
  }
  throw lastErr || new Error('Gemini API 호출 실패');
}

export async function requestFactoryGeminiDesign(apiKey, briefText, fallbackConfig, fetchImpl = fetch) {
  const local = parseFactoryBriefing(briefText, fallbackConfig);
  const key = String(apiKey || '').trim();
  if (!key) return local;

  const prompt = [
    '당신은 중소 제조공장 리스크 시뮬레이션의 "파산 설계자(공격)"입니다.',
    '아래 공장 브리핑을 읽고 순수 JSON 객체만 반환하세요(마크다운 금지).',
    '스키마:',
    '{',
    '  "architectNote": "1~2문장 한국어 공장 리스크 진단 요약",',
    '  "extraCrises": [',
    '    { "name": "한국어 위기명(18자 이내)", "category": "원가|현금|설비|납기|복합", "materialMult": 0.95~1.5, "demandMult": 0.6~1.5, "oeeDeltaPct": -25~0, "defectDeltaPct": 0~10, "dsoDeltaDays": 0~40, "outageDays": 0~10 }',
    '  ]',
    '}',
    '',
    `공장 브리핑: ${briefText}`
  ].join('\n');

  const { model, data } = await callGeminiFactory(key, {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { responseMimeType: 'application/json', temperature: 0.35 }
  }, fetchImpl);

  const parsed = extractJsonFromGeminiResponse(data);
  const extraCrises = Array.isArray(parsed.extraCrises)
    ? parsed.extraCrises.slice(0, 3).map((c, idx) => ({
      id: `gem_fac_${idx + 1}`,
      name: String(c.name || `[AI 위기 ${idx + 1}]`).slice(0, 24),
      shortName: String(c.name || `[AI 위기 ${idx + 1}]`).slice(0, 14),
      category: String(c.category || 'AI'),
      materialMult: Math.max(0.85, Math.min(1.6, Number(c.materialMult) || 1.15)),
      demandMult: Math.max(0.5, Math.min(1.6, Number(c.demandMult) || 1.0)),
      oeeDeltaPct: Math.max(-30, Math.min(0, Number(c.oeeDeltaPct) || 0)),
      defectDeltaPct: Math.max(0, Math.min(15, Number(c.defectDeltaPct) || 0)),
      dsoDeltaDays: Math.max(0, Math.min(45, Math.round(Number(c.dsoDeltaDays) || 0))),
      outageDays: Math.max(0, Math.min(14, Math.round(Number(c.outageDays) || 0)))
    }))
    : [];

  return {
    ...local,
    source: model,
    aiCrisesNames: extraCrises.map((c) => c.name),
    crises: [...local.crises.slice(0, 8), ...extraCrises],
    architectNote: parsed.architectNote || local.architectNote
  };
}
