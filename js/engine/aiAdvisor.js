// Phase 3: AI ‘파산 설계자 × 공급망 설계자’ 브리핑 파서 & 검증 리포트 생성기
// 순수 계산 모듈 (DOM/Three.js 비의존).
// - API Key가 없을 때: 자연어 기업 브리핑에서 재무·업종·위험 요소를 추출해 맞춤 위기/방어안 생성
// - Gemini API Key가 있을 때: LLM이 창의적 위기·방어안을 JSON으로 설계하고, 숫자 검증은 100% 코드 엔진이 수행

import { DC_CENTER_TYPES, getIndustryFinancePreset } from '../config.js';
import { CRISIS_SCENARIOS } from './stressTest.js';

export const COMPANY_BRIEF_EXAMPLES = {
  cosmetics_d2c: {
    label: '화장품 D2C 브랜드',
    text: '온라인 직배송(D2C) 화장품 브랜드입니다. 판매가 52달러, 원재료 15달러, 일 고정비 580달러, 초기 보유 현금 24,000달러, 일 평균 판매 45개입니다. 인플루언서 프로모션 피크가 크고, 해외 원료 통관 지연과 관세 10% 리스크가 걱정됩니다. 카드 정산(DSO)은 2일입니다.'
  },
  fresh_coldchain: {
    label: '신선식품 새벽배송',
    text: '신선식품 콜드체인 새벽배송 스타트업입니다. 판매가 38달러, 원물 원가 13달러, 일 고정비 520달러, 초기 현금 18,000달러입니다. 계절 변동이 크고 재고가 쌓이면 신선 폐기가 발생하며 품절 시 고객 이탈이 매우 높습니다. 대금 회수는 1일입니다.'
  },
  auto_tier1: {
    label: '정밀부품 B2B 제조',
    text: '반도체·자동차 정밀부품 B2B 제조사입니다. 납품가 150달러, 핵심 소재 원가 52달러, 일 고정비 1,200달러, 초기 운전자본 55,000달러입니다. 고객사 매출채권 회수(DSO)가 8일로 길고, 핵심 소재 공급 교란과 단가 급등 시 현금 고갈이 우려됩니다.'
  }
};

function extractNumberByPatterns(text, patterns) {
  for (let i = 0; i < patterns.length; i += 1) {
    const m = text.match(patterns[i]);
    if (m && m[1]) {
      const cleaned = Number(String(m[1]).replace(/,/g, ''));
      if (Number.isFinite(cleaned)) return cleaned;
    }
  }
  return null;
}

export function detectModelFromText(text) {
  const s = String(text || '').toLowerCase();
  if (/콜드체인|신선|새벽배송|식품|냉장|냉동|폐기/.test(s)) return 'coldchain';
  if (/반도체|b2b|정밀|자동차|부품|납품|파운드리|mto/.test(s)) return 'b2b_mto';
  if (/수입|해외|관세|항만|통관|무역|글로벌/.test(s) && !/d2c|온라인 직배송|이커머스/.test(s)) return 'global_import';
  if (/d2c|이커머스|온라인|풀필먼트|직배송|쿠팡|쇼핑몰|화장품/.test(s)) return 'd2c';
  return 'traditional';
}

export function parseCompanyBriefing(briefText, fallbackFinConfig = null) {
  const text = String(briefText || '').trim();
  const modelId = detectModelFromText(text);
  const preset = getIndustryFinancePreset(modelId);
  const baseFin = { ...preset, ...(fallbackFinConfig && !text ? fallbackFinConfig : {}) };

  const unitPrice = extractNumberByPatterns(text, [
    /(?:판매가|납품가|단가|가격)\s*[:은는]?\s*\$?\s*([\d,]+(?:\.\d+)?)/i,
    /\$(\d+(?:\.\d+)?)\s*(?:판매|납품)/i
  ]);
  const rawUnitCost = extractNumberByPatterns(text, [
    /(?:원재료|원물|소재|원가|매입가)\s*(?:단가|원가)?\s*[:은는]?\s*\$?\s*([\d,]+(?:\.\d+)?)/i
  ]);
  const dailyFixedOpex = extractNumberByPatterns(text, [
    /(?:일\s*고정비|고정비|운영비)\s*[:은는]?\s*\$?\s*([\d,]+(?:\.\d+)?)/i
  ]);
  const initialCash = extractNumberByPatterns(text, [
    /(?:초기\s*보유\s*현금|초기\s*현금|보유\s*현금|초기\s*운전자본|운전자본|자본금|현금)\s*[:은는]?\s*\$?\s*([\d,]+)/i
  ]);
  const arDays = extractNumberByPatterns(text, [
    /(?:dso|회수일|대금\s*회수|정산)\s*(?:\([^)]*\))?\s*[은는이가:]?\s*(\d+)\s*일/i
  ]);
  const apDays = extractNumberByPatterns(text, [
    /(?:dpo|지급일|결제일)\s*(?:\([^)]*\))?\s*[은는이가:]?\s*(\d+)\s*일/i
  ]);
  const tariffRate = extractNumberByPatterns(text, [
    /(?:관세|관세율)\s*[:은는]?\s*(\d+(?:\.\d+)?)\s*%/i
  ]);
  const baseDemand = extractNumberByPatterns(text, [
    /(?:일\s*평균\s*판매|일\s*판매량?|평균\s*수요)\s*[:은는]?\s*([\d,]+)\s*(?:개|ea)/i
  ]);

  const finConfig = {
    ...baseFin,
    ...(unitPrice !== null ? { unitPrice: Math.max(1, unitPrice) } : {}),
    ...(rawUnitCost !== null ? { rawUnitCost: Math.max(0, rawUnitCost) } : {}),
    ...(dailyFixedOpex !== null ? { dailyFixedOpex: Math.max(0, dailyFixedOpex) } : {}),
    ...(initialCash !== null ? { initialCash: Math.max(500, initialCash) } : {}),
    ...(arDays !== null ? { arDays: Math.max(0, Math.min(45, Math.round(arDays))) } : {}),
    ...(apDays !== null ? { apDays: Math.max(0, Math.min(45, Math.round(apDays))) } : {}),
    ...(tariffRate !== null ? { tariffRate: Math.max(0, Math.min(80, tariffRate)) } : {})
  };

  // 브리핑 키워드 기반 파산 설계자(맞춤 위기 8종) 생성
  const customCrises = [
    CRISIS_SCENARIOS[0], // 기준 정상
    CRISIS_SCENARIOS[3], // 돌발 피크
    CRISIS_SCENARIOS[4], // 원자재 +25%
    CRISIS_SCENARIOS[6], // 공급 교란
    CRISIS_SCENARIOS[8], // 채권 회수 지연
    CRISIS_SCENARIOS[10], // 수요 위축 -25%
    CRISIS_SCENARIOS[11]  // 퍼펙트 스톰
  ];
  if (/통관|관세|해외|수입|중국|항만/.test(text)) {
    customCrises.push({
      id: 'ai_customs_tariff',
      name: '[맞춤] 통관 +3일 · 관세 +15%p',
      scenario: 'step',
      cv: 0.20,
      rawMult: 1.15,
      transMult: 1.25,
      tariffAdd: 15,
      arAdd: 1,
      disrupt: true,
      ltAdd: 3,
      demandMult: 1.0
    });
  } else if (/프로모션|피크|인플루언서|계절/.test(text)) {
    customCrises.push({
      id: 'ai_promo_whiplash',
      name: '[맞춤] 프로모션 폭주 후 급랭',
      scenario: 'spike',
      cv: 0.35,
      rawMult: 1.10,
      transMult: 1.15,
      tariffAdd: 0,
      arAdd: 2,
      disrupt: false,
      ltAdd: 1,
      demandMult: 1.05
    });
  } else {
    customCrises.push(CRISIS_SCENARIOS[7]); // 리드타임 지연 +2일
  }

  // 공급망 설계자(맞춤 방어 전략 12종) 생성
  const centerPool = modelId === 'coldchain'
    ? ['DISTRIBUTION_DC', 'DELIVERY_CAMP', 'INTEGRATED_FC']
    : modelId === 'b2b_mto'
      ? ['STORAGE_HUB', 'DISTRIBUTION_DC', 'INTEGRATED_FC']
      : ['STORAGE_HUB', 'DISTRIBUTION_DC', 'INTEGRATED_FC'];

  const customStrategies = [];
  let sIdx = 0;
  for (const posSharing of [false, true]) {
    for (const bypassWh of [false, true]) {
      for (const centerType of centerPool) {
        sIdx += 1;
        const cShort = (DC_CENTER_TYPES[centerType] && DC_CENTER_TYPES[centerType].short) || centerType;
        const ssMult = posSharing ? 0.85 : 1.25;
        const smedEnabled = posSharing;
        customStrategies.push({
          id: `AI_D${sIdx}`,
          label: `${posSharing ? 'POS' : '독립'} · ${bypassWh ? '직배송' : '5단계'} · ${cShort} · ${ssMult < 1 ? '슬림SS' : '보수SS'}${smedEnabled ? ' · SMED' : ''}`,
          posSharing,
          bypassWh,
          centerType,
          ssMult,
          smedEnabled
        });
      }
    }
  }

  return {
    source: 'local-architect',
    modelId,
    baseDemand: baseDemand !== null ? Math.max(15, Math.min(120, Math.round(baseDemand))) : 40,
    finConfig,
    customCrises,
    customStrategies,
    architectNote: `브리핑에서 [${modelId}] 업종 구조와 재무 파라미터(판매가 $${finConfig.unitPrice}, 원가 $${finConfig.rawUnitCost}, 고정비 $${finConfig.dailyFixedOpex}/일, 초기 현금 $${finConfig.initialCash.toLocaleString()}, DSO ${finConfig.arDays}일)를 추출해 ${customCrises.length}개 맞춤 위기 × ${customStrategies.length}개 방어 전략(${customCrises.length * customStrategies.length}개 공급망)을 설계했습니다.`
  };
}

export const GEMINI_MODEL_CANDIDATES = [
  'gemini-2.5-flash',
  'gemini-2.0-flash',
  'gemini-2.5-flash-lite'
];

export function extractJsonFromGeminiResponse(data) {
  const parts = data && data.candidates && data.candidates[0] && data.candidates[0].content && Array.isArray(data.candidates[0].content.parts)
    ? data.candidates[0].content.parts
    : [];
  // Filter out Gemini 2.5 thinking parts so JSON.parse never fails on reasoning text
  const outputParts = parts.filter((p) => !p.thought && typeof p.text === 'string');
  const rawTxt = (outputParts.length ? outputParts : parts)
    .map((p) => (typeof p.text === 'string' ? p.text : ''))
    .join('')
    .trim();
  if (!rawTxt) throw new Error('Gemini 응답이 비어 있습니다.');

  const cleaned = rawTxt
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error('Gemini 응답에서 JSON을 파싱하지 못했습니다.');
  }
}

function mergeValidFinanceFields(baseFin, incoming) {
  if (!incoming || typeof incoming !== 'object') return { ...baseFin };
  const merged = { ...baseFin };
  const rules = {
    unitPrice: [1, 10000],
    rawUnitCost: [0, 5000],
    transportUnitCost: [0, 500],
    transportFixedCost: [0, 5000],
    dailyFixedOpex: [0, 100000],
    initialCash: [500, 10000000],
    arDays: [0, 45],
    apDays: [0, 45],
    tariffRate: [0, 80]
  };
  Object.keys(rules).forEach((k) => {
    const raw = incoming[k];
    if (raw === null || raw === undefined || raw === '') return;
    const n = Number(raw);
    if (!Number.isFinite(n)) return;
    const [min, max] = rules[k];
    merged[k] = (k === 'arDays' || k === 'apDays')
      ? Math.round(Math.min(max, Math.max(min, n)))
      : Math.min(max, Math.max(min, n));
  });
  return merged;
}

function buildGeminiUrl(key, model) {
  if (String(key).startsWith('AQ.')) {
    return `https://aiplatform.googleapis.com/v1/publishers/google/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
  }
  return `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
}

async function callGeminiGenerateContent(key, body, fetchImpl = fetch) {
  let lastErr = null;
  for (let i = 0; i < GEMINI_MODEL_CANDIDATES.length; i += 1) {
    const model = GEMINI_MODEL_CANDIDATES[i];
    const url = buildGeminiUrl(key, model);
    const resp = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (resp.ok) {
      const data = await resp.json();
      return { model, data };
    }
    let detail = `HTTP ${resp.status}`;
    try {
      const errJson = await resp.json();
      if (errJson && errJson.error && errJson.error.message) {
        detail = `${resp.status}: ${errJson.error.message}`;
      }
    } catch {
      // ignore non-json error
    }
    lastErr = new Error(detail);
    // Stop immediately on invalid API key / auth error (400/401/403)
    if (resp.status === 400 || resp.status === 401 || resp.status === 403) {
      if (/API key|permission|unauthenticated|invalid/i.test(detail)) {
        throw lastErr;
      }
    }
  }
  throw lastErr || new Error('Gemini API 호출 실패');
}

export async function testGeminiApiKey(apiKey, fetchImpl = fetch) {
  const key = String(apiKey || '').trim();
  if (!key) throw new Error('API 키를 입력해 주세요.');
  const { model } = await callGeminiGenerateContent(key, {
    contents: [{ role: 'user', parts: [{ text: 'Reply with {"ok":true}' }] }],
    generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 32, temperature: 0 }
  }, fetchImpl);
  return { ok: true, model };
}

export async function requestGeminiDesign(apiKey, briefText, fallbackFinConfig, fetchImpl = fetch) {
  const local = parseCompanyBriefing(briefText, fallbackFinConfig);
  const key = String(apiKey || '').trim();
  if (!key) return local;

  const prompt = [
    '당신은 공급망 리스크 시뮬레이션의 "파산 설계자(공격)"이자 "공급망 설계자(방어)"입니다.',
    '아래 기업 브리핑을 분석해 순수 JSON 객체만 반환하세요(설명·마크다운 코드블록 금지).',
    '스키마:',
    '{',
    '  "modelId": "traditional" | "d2c" | "coldchain" | "b2b_mto" | "global_import",',
    '  "baseDemand": 15~120 정수,',
    '  "finConfig": { "unitPrice": number, "rawUnitCost": number, "dailyFixedOpex": number, "initialCash": number, "arDays": integer, "apDays": integer, "tariffRate": number },',
    '  "architectNote": "1~2문장 한국어 설계 요약",',
    '  "extraCrises": [ { "id": "string", "name": "한국어 위기명(16자 이내)", "scenario": "stable"|"step"|"seasonal"|"spike", "cv": 0.1~0.4, "rawMult": 0.9~1.6, "transMult": 1.0~1.5, "tariffAdd": 0~25, "arAdd": 0~10, "disrupt": boolean, "ltAdd": 0~3, "demandMult": 0.6~1.3 } ]',
    '}',
    '',
    `기업 브리핑: ${briefText}`
  ].join('\n');

  const { model, data } = await callGeminiGenerateContent(key, {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: { responseMimeType: 'application/json', temperature: 0.35 }
  }, fetchImpl);

  const parsed = extractJsonFromGeminiResponse(data);

  const validModels = ['traditional', 'd2c', 'coldchain', 'b2b_mto', 'global_import'];
  const modelId = validModels.includes(parsed.modelId) ? parsed.modelId : local.modelId;
  const finConfig = mergeValidFinanceFields(local.finConfig, parsed.finConfig);
  const extraCrises = Array.isArray(parsed.extraCrises)
    ? parsed.extraCrises.slice(0, 3).map((c, idx) => ({
      id: `gem_c${idx + 1}`,
      name: String(c.name || `[AI 위기 ${idx + 1}]`).slice(0, 26),
      scenario: ['stable', 'step', 'seasonal', 'spike'].includes(c.scenario) ? c.scenario : 'spike',
      cv: Math.max(0.05, Math.min(0.45, Number(c.cv) || 0.22)),
      rawMult: Math.max(0.8, Math.min(1.8, Number(c.rawMult) || 1.2)),
      transMult: Math.max(1.0, Math.min(1.8, Number(c.transMult) || 1.1)),
      tariffAdd: Math.max(0, Math.min(35, Number(c.tariffAdd) || 0)),
      arAdd: Math.max(0, Math.min(15, Math.round(Number(c.arAdd) || 0))),
      disrupt: Boolean(c.disrupt),
      ltAdd: Math.max(0, Math.min(4, Math.round(Number(c.ltAdd) || 0))),
      demandMult: Math.max(0.5, Math.min(1.4, Number(c.demandMult) || 1.0))
    }))
    : [];

  return {
    ...local,
    source: model,
    aiCrisesNames: extraCrises.map((c) => c.name),
    modelId,
    baseDemand: Number.isFinite(Number(parsed.baseDemand))
      ? Math.max(15, Math.min(120, Math.round(Number(parsed.baseDemand))))
      : local.baseDemand,
    finConfig,
    customCrises: [...local.customCrises.slice(0, 6), ...extraCrises],
    architectNote: parsed.architectNote || local.architectNote
  };
}

export function buildAiLoopReport(design, stressResult) {
  const s = stressResult.summary;
  const th = stressResult.decisionThresholds;
  const best = stressResult.topDefenses[0];
  const verdict = s.survivalRatePct >= 90
    ? { level: 'ok', title: '고생존 구조 (강건)', desc: `전체 ${stressResult.meta.totalRuns}회 위기 리허설 중 ${s.survivalRatePct}%가 현금 고갈 없이 생존했습니다.` }
    : s.survivalRatePct >= 65
      ? { level: 'warn', title: '조건부 생존 (임계점 주의)', desc: `생존율 ${s.survivalRatePct}%입니다. 특정 복합 위기에서 유동성 압박이 발생하므로 아래 임계점을 현장에서 반드시 점검하세요.` }
      : { level: 'danger', title: '고위험 구조 (재설계 권고)', desc: `생존율이 ${s.survivalRatePct}%에 불과합니다. 초기 운전자본 확충 또는 최강 방어 전략 전환 없이는 현금 고갈 위험이 매우 높습니다.` };

  const isGemini = Boolean(design.source && design.source.startsWith('gemini-'));
  return {
    sourceLabel: isGemini ? `Gemini (${design.source}) 설계 + 코드 전수 검증` : '내장 설계자 + 코드 전수 검증',
    aiCrisesNames: design.aiCrisesNames || [],
    architectNote: design.architectNote,
    verdict,
    bestDefense: best ? {
      label: best.strategy.label,
      survivalPct: best.survivalPct,
      profitP10: best.profitP10,
      profitP50: best.profitP50,
      strategy: best.strategy
    } : null,
    thresholds: th
  };
}
