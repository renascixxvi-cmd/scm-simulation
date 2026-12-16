// 화장품·생활용품 OEM/ODM 제조공장 전용 AI ‘파산 설계자 × 공장 방어 설계자’ 브리핑 파서
// 숫자 계산은 100% factoryEngine.js 코드 엔진이 수행 (환각 0%)

import { extractJsonFromGeminiResponse, testGeminiApiKey } from '../engine/aiAdvisor.js';
import { FACTORY_CRISES, FACTORY_PRESETS, normalizeFactoryConfig } from './factoryEngine.js';

export { testGeminiApiKey };

export const FACTORY_BRIEF_EXAMPLES = {
  skincare_serum: {
    label: '기초 스킨케어 세럼 OEM',
    text: '기초 스킨케어 세럼·크림 OEM 공장입니다. 납품단가 12,500원, 원재료·부자재 5,200원, 일 수주 480개, 월 고정비 2,600만원, 보유 현금 8,000만원, DSO 30일입니다. 현재 1교대 운영 중인데 올리브영·인플루언서 프로모션으로 수주가 45% 급증하고 해외 펌프 용기 통관이 5일 지연될 때 2교대 전환이 나을지 충진 3라인 증설이 나을지 알고 싶습니다.'
  },
  color_cushion: {
    label: '색조 쿠션·립 다품종',
    text: '색조 화장품(쿠션·립) 다품종 소량 OEM 공장입니다. 납품단가 16,500원, 원가 6,800원, 일 수주 360개, 월 고정비 2,800만원, 초기 운전자본 8,500만원, DSO 35일입니다. 컬러·호수 교체마다 세척(CIP) 로스로 OEE가 떨어지고 브랜드사 결제가 60일로 밀릴까 봐 걱정됩니다.'
  },
  body_maskpack: {
    label: '바디워시·마스크팩 대량',
    text: '생활용품·마스크팩 고속 충진 OEM 공장입니다. 단가 6,800원, 원가 3,100원, 일 수주 1,100개, 월 고정비 2,500만원, 초기 현금 7,500만원, 2교대, DSO 25일입니다. 원부자재 단가가 22% 오르면서 비수기 수주 감소와 라벨·이물 클레임이 겹치면 버틸 수 있을지 검증해 주세요.'
  }
};

function parseKrwAmount(text, patterns) {
  for (let i = 0; i < patterns.length; i += 1) {
    const m = text.match(patterns[i]);
    if (!m) continue;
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
  if (/색조|쿠션|립|다품종|컬러|호수/.test(s)) return 'color_cushion';
  if (/마스크팩|바디워시|생활용품|대량|샴푸/.test(s)) return 'body_maskpack';
  return 'skincare_serum';
}

export function parseFactoryBriefing(briefText, fallbackConfig = null) {
  const text = String(briefText || '').trim();
  const presetId = text ? detectFactoryPresetFromText(text) : (fallbackConfig?.presetId || 'skincare_serum');
  const preset = FACTORY_PRESETS[presetId] || FACTORY_PRESETS.skincare_serum;
  const base = normalizeFactoryConfig({ ...preset, ...(fallbackConfig && !text ? fallbackConfig : {}) });

  const unitPrice = parseKrwAmount(text, [
    /(?:납품단가|납품가|판매가|단가)\s*[:은는]?\s*([\d,]+(?:\.\d+)?)\s*(억원|억|만원|만|원)?/i
  ]);
  const materialCost = parseKrwAmount(text, [
    /(?:원재료·부자재|원부자재|원재료비?|원료비?|원가)\s*[:은는]?\s*([\d,]+(?:\.\d+)?)\s*(억원|억|만원|만|원)?/i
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
  const curShiftMatch = text.match(/현재\s*([123])교대/);
  if (curShiftMatch) {
    shiftHours = Number(curShiftMatch[1]) * 8;
  } else if (/3교대|24시간/.test(text)) shiftHours = 24;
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

  const customCrises = [...FACTORY_CRISES];
  if (/올리브영|인플루언서|프로모션|45%/.test(text)) {
    customCrises.push({
      id: 'brief_kbeauty_viral',
      name: '[맞춤] 바이럴 수주 +50% & 부자재 4일 지연',
      shortName: '[맞춤] 바이럴+지연',
      category: '맞춤',
      materialMult: 1.12,
      demandMult: 1.50,
      oeeDeltaPct: -6,
      defectDeltaPct: 1.5,
      dsoDeltaDays: 10,
      outageDays: 4
    });
  }
  if (/60일|밀릴|어음|흑자도산|cip|세척/.test(text)) {
    customCrises.push({
      id: 'brief_cip_dso',
      name: '[맞춤] CIP 세척 -20%p & 결제 +25일',
      shortName: '[맞춤] CIP+결제지연',
      category: '맞춤',
      materialMult: 1.10,
      demandMult: 1.0,
      oeeDeltaPct: -20,
      defectDeltaPct: 2,
      dsoDeltaDays: 25,
      outageDays: 0
    });
  }

  return {
    source: 'local',
    presetId,
    config,
    crises: customCrises,
    aiCrisesNames: [],
    architectNote: `화장품 OEM [${FACTORY_PRESETS[presetId].shortName}] 조건으로 브리핑을 구조화했습니다. 코드 엔진이 교대제·CIP/AOI·충진 3라인·결제조건 조합과 ${customCrises.length}종 현장 위기의 모든 경우의 수를 검증합니다.`
  };
}

const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-2.5-flash-lite'];

function buildFactoryGeminiUrl(key, model) {
  if (String(key).startsWith('AQ.')) {
    return `https://aiplatform.googleapis.com/v1/publishers/google/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
  }
  return `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
}

async function callGeminiFactory(key, body, fetchImpl = fetch) {
  let lastErr = null;
  for (let i = 0; i < GEMINI_MODELS.length; i += 1) {
    const model = GEMINI_MODELS[i];
    const url = buildFactoryGeminiUrl(key, model);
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
    '당신은 화장품·생활용품 OEM/ODM 제조공장 시뮬레이션의 "파산 설계자(공격)"입니다.',
    '아래 공장 브리핑을 읽고 화장품 OEM 현장에서 실제로 발생 가능한 극한 위기 3종을 순수 JSON 객체로 반환하세요(마크다운 금지).',
    '스키마:',
    '{',
    '  "architectNote": "1~2문장 한국어 화장품 OEM 리스크 진단 요약",',
    '  "extraCrises": [',
    '    { "name": "한국어 위기명(18자 이내)", "category": "원가|현금|설비|납기|품질|복합", "materialMult": 0.95~1.5, "demandMult": 0.6~1.6, "oeeDeltaPct": -25~0, "defectDeltaPct": 0~10, "dsoDeltaDays": 0~40, "outageDays": 0~10 }',
    '  ]',
    '}',
    '',
    `공장 브리핑: ${briefText}`
  ].join('\n');

  const { model, data } = await callGeminiFactory(key, {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: { responseMimeType: 'application/json', temperature: 0.35 }
  }, fetchImpl);

  const parsed = extractJsonFromGeminiResponse(data);
  const extraCrises = Array.isArray(parsed.extraCrises)
    ? parsed.extraCrises.slice(0, 3).map((c, idx) => ({
      id: `gem_oem_${idx + 1}`,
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
