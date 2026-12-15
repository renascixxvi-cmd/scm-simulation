// 중소 제조공장 특화 손익(P&L) · 현금흐름 · 파산 스트레스 테스트 엔진
// 순수 계산 모듈 (DOM / Three.js 비의존 — 브라우저·Node.js 공용)

export const WORKING_DAYS_PER_MONTH = 22;

export const FACTORY_PRESETS = {
  auto_cnc: {
    id: 'auto_cnc',
    name: '정밀·자동차 부품 가공 (CNC/프레스)',
    shortName: '정밀·자동차 부품',
    description: '2차 벤더 부품 가공 공장. 납품단가가 높지만 대기업 결제 주기(DSO 45일)와 설비 가동률(OEE)이 생존을 좌우합니다.',
    unitPrice: 48000,         // 원/EA
    materialCost: 19500,      // 원/EA
    dailyOrder: 120,          // 영업일 기준 EA/일
    monthlyFixedCost: 28000000, // 월 고정비 2,800만원 (임대·감가·관리·기본급)
    shiftHours: 16,           // 2교대 (16시간)
    hourlyRate: 11,           // 시간당 설비 이론 생산능력 (EA/h)
    oeePct: 78,               // 설비 종합효율 (%)
    defectPct: 2.5,           // 공정 불량률 (%)
    laborPerShiftDay: 600000, // 1교대당 일 현장 인건비 (60만원, CNC 작업자 3~4명)
    latePenaltyPerUnit: 8500, // 납기 지연 패널티 / 긴급 외주 추가비 (원/EA)
    initialCash: 90000000,    // 초기 보유 현금 / 운전자본 (9,000만원)
    dsoDays: 45,              // 매출채권 회수일 (달력일)
    dpoDays: 20,              // 원재료 대금 지급일 (달력일)
    newLineMode: false
  },
  cosmetics_oem: {
    id: 'cosmetics_oem',
    name: '화장품·생활용품 OEM/ODM 제조',
    shortName: '화장품 OEM/ODM',
    description: '다품종 소량·프로모션 변동이 큰 충전·포장 공장. 품목 교체(OEE)와 급증 수주 시 납기 대응이 핵심입니다.',
    unitPrice: 12500,
    materialCost: 5200,
    dailyOrder: 480,
    monthlyFixedCost: 26000000,
    shiftHours: 8,
    hourlyRate: 80,
    oeePct: 74,
    defectPct: 2.0,
    laborPerShiftDay: 950000,
    latePenaltyPerUnit: 2600,
    initialCash: 80000000,
    dsoDays: 30,
    dpoDays: 15,
    newLineMode: false
  },
  food_plant: {
    id: 'food_plant',
    name: '식품·음료 소규모 제조공장',
    shortName: '식품·음료 제조',
    description: '원물 가격 변동과 불량·폐기 리스크가 크지만 대금 회수(DSO 15일)가 빠른 박리다매형 공장입니다.',
    unitPrice: 8500,
    materialCost: 3900,
    dailyOrder: 680,
    monthlyFixedCost: 22000000,
    shiftHours: 16,
    hourlyRate: 58,
    oeePct: 80,
    defectPct: 3.0,
    laborPerShiftDay: 650000,
    latePenaltyPerUnit: 1800,
    initialCash: 65000000,
    dsoDays: 15,
    dpoDays: 10,
    newLineMode: false
  }
};

export const FACTORY_CRISES = [
  {
    id: 'baseline',
    name: '정상 기준 (위기 없음)',
    shortName: '정상 기준',
    category: '기준',
    materialMult: 1.0,
    demandMult: 1.0,
    oeeDeltaPct: 0,
    defectDeltaPct: 0,
    dsoDeltaDays: 0,
    outageDays: 0
  },
  {
    id: 'material_surge',
    name: '원자재 단가 +22% 급등',
    shortName: '원자재 +22%',
    category: '원가',
    materialMult: 1.22,
    demandMult: 1.0,
    oeeDeltaPct: 0,
    defectDeltaPct: 0,
    dsoDeltaDays: 0,
    outageDays: 0
  },
  {
    id: 'dso_delay',
    name: '고객사 결제 +25일 지연 (흑자도산 유발)',
    shortName: '결제 +25일 지연',
    category: '현금',
    materialMult: 1.0,
    demandMult: 1.0,
    oeeDeltaPct: 0,
    defectDeltaPct: 0,
    dsoDeltaDays: 25,
    outageDays: 0
  },
  {
    id: 'demand_drop',
    name: '수주 -25% 급감 (고정비 압박)',
    shortName: '수주 -25% 급감',
    category: '수주',
    materialMult: 1.0,
    demandMult: 0.75,
    oeeDeltaPct: 0,
    defectDeltaPct: 0,
    dsoDeltaDays: 0,
    outageDays: 0
  },
  {
    id: 'demand_spike',
    name: '수주 +35% 급증 (납기 지연·외주 폭증)',
    shortName: '수주 +35% 급증',
    category: '수주',
    materialMult: 1.0,
    demandMult: 1.35,
    oeeDeltaPct: 0,
    defectDeltaPct: 0,
    dsoDeltaDays: 0,
    outageDays: 0
  },
  {
    id: 'oee_drop',
    name: '핵심 설비 노후·고장 (OEE -20%p)',
    shortName: '설비 OEE -20%p',
    category: '설비',
    materialMult: 1.0,
    demandMult: 1.0,
    oeeDeltaPct: -20,
    defectDeltaPct: 2,
    dsoDeltaDays: 0,
    outageDays: 0
  },
  {
    id: 'quality_claim',
    name: '품질 불량 급증 (불량률 +6%p)',
    shortName: '불량률 +6%p',
    category: '품질',
    materialMult: 1.0,
    demandMult: 1.0,
    oeeDeltaPct: -4,
    defectDeltaPct: 6,
    dsoDeltaDays: 0,
    outageDays: 0
  },
  {
    id: 'supply_stop',
    name: '원자재 납기 지연 (5일 생산 중단)',
    shortName: '5일 생산 중단',
    category: '납기',
    materialMult: 1.05,
    demandMult: 1.0,
    oeeDeltaPct: 0,
    defectDeltaPct: 0,
    dsoDeltaDays: 0,
    outageDays: 5
  },
  {
    id: 'cost_and_dso',
    name: '원가 +15% & 결제 +20일 복합 쇼크',
    shortName: '원가+15%·결제+20일',
    category: '복합',
    materialMult: 1.15,
    demandMult: 1.0,
    oeeDeltaPct: 0,
    defectDeltaPct: 0,
    dsoDeltaDays: 20,
    outageDays: 0
  },
  {
    id: 'perfect_storm',
    name: '퍼펙트 스톰 (원가 +20% · OEE -15%p · 결제 +20일)',
    shortName: '퍼펙트 스톰',
    category: '극한',
    materialMult: 1.20,
    demandMult: 0.92,
    oeeDeltaPct: -15,
    defectDeltaPct: 3,
    dsoDeltaDays: 20,
    outageDays: 3
  }
];

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export function normalizeFactoryConfig(raw = {}) {
  const base = FACTORY_PRESETS[raw.presetId] || FACTORY_PRESETS.auto_cnc;
  const shiftHours = [8, 16, 24].includes(Number(raw.shiftHours)) ? Number(raw.shiftHours) : base.shiftHours;
  return {
    presetId: raw.presetId || base.id,
    unitPrice: Math.max(100, Number(raw.unitPrice ?? base.unitPrice) || base.unitPrice),
    materialCost: Math.max(0, Number(raw.materialCost ?? base.materialCost) || 0),
    dailyOrder: Math.max(1, Math.round(Number(raw.dailyOrder ?? base.dailyOrder) || base.dailyOrder)),
    monthlyFixedCost: Math.max(0, Number(raw.monthlyFixedCost ?? base.monthlyFixedCost) || 0),
    shiftHours,
    hourlyRate: Math.max(1, Number(raw.hourlyRate ?? base.hourlyRate) || base.hourlyRate),
    oeePct: clamp(Number(raw.oeePct ?? base.oeePct) || base.oeePct, 25, 98),
    defectPct: clamp(Number(raw.defectPct ?? base.defectPct) || 0, 0, 35),
    laborPerShiftDay: Math.max(0, Number(raw.laborPerShiftDay ?? base.laborPerShiftDay) || 0),
    latePenaltyPerUnit: Math.max(0, Number(raw.latePenaltyPerUnit ?? base.latePenaltyPerUnit) || 0),
    initialCash: Math.max(0, Number(raw.initialCash ?? base.initialCash) || 0),
    dsoDays: clamp(Math.round(Number(raw.dsoDays ?? base.dsoDays) || 0), 0, 120),
    dpoDays: clamp(Math.round(Number(raw.dpoDays ?? base.dpoDays) || 0), 0, 120),
    newLineMode: Boolean(raw.newLineMode ?? base.newLineMode),
    // 3층 공장 공간·설비 구성 (공장 설계자 방어안 연동)
    assemblyLines: Number(raw.assemblyLines) === 3 ? 3 : 2,
    aoiUpgrade: Boolean(raw.aoiUpgrade ?? false),
    tpmActive: Boolean(raw.tpmActive ?? false),
    // 방어안 추가 투자/효과(선택)
    extraMonthlyOpex: Math.max(0, Number(raw.extraMonthlyOpex || 0))
  };
}

/**
 * 교대제 야간 수당 가중치 반영 일일 현장 인건비
 */
export function getDailyLaborCost(config) {
  const shifts = config.shiftHours / 8;
  const nightMultiplier = shifts === 3 ? 1.08 : shifts === 2 ? 1.04 : 1.0;
  return Math.round(config.laborPerShiftDay * shifts * nightMultiplier);
}

/**
 * 1일 유효 양품 생산능력(EA/영업일) 및 정적 BEP 계산
 */
export function computeStaticFactoryMetrics(rawConfig) {
  const cfg = normalizeFactoryConfig(rawConfig);
  const oee = cfg.oeePct / 100;
  const defect = cfg.defectPct / 100;
  const grossCap = cfg.hourlyRate * cfg.shiftHours * oee;
  const dailyGoodCap = Math.max(1, Math.floor(grossCap * (1 - defect)));
  const dailyLabor = getDailyLaborCost(cfg);
  const effectiveMaterialPerGood = defect < 0.95 ? cfg.materialCost / (1 - defect) : cfg.materialCost;
  const unitContribution = cfg.unitPrice - effectiveMaterialPerGood;
  const monthlyLabor = dailyLabor * WORKING_DAYS_PER_MONTH;
  const totalMonthlyFixedAndLabor = cfg.monthlyFixedCost + cfg.extraMonthlyOpex + monthlyLabor;
  const monthlyBepUnits = unitContribution > 0 ? Math.ceil(totalMonthlyFixedAndLabor / unitContribution) : Infinity;
  const dailyBepUnits = Number.isFinite(monthlyBepUnits) ? Math.ceil(monthlyBepUnits / WORKING_DAYS_PER_MONTH) : Infinity;
  const capacityUtilPct = Math.min(999, Math.round((cfg.dailyOrder / dailyGoodCap) * 1000) / 10);
  const cccDays = Math.max(-30, cfg.dsoDays - cfg.dpoDays);

  return {
    dailyGoodCap,
    monthlyGoodCap: dailyGoodCap * WORKING_DAYS_PER_MONTH,
    dailyLabor,
    monthlyLabor,
    effectiveMaterialPerGood: Math.round(effectiveMaterialPerGood),
    unitContribution: Math.round(unitContribution),
    monthlyBepUnits,
    dailyBepUnits,
    capacityUtilPct,
    cccDays
  };
}

/**
 * 90달력일 (약 3개월, 주 5일 가동) 공장 손익(P&L) + 현금흐름 시뮬레이션
 */
export function simulateFactory(rawConfig, crisis = null, horizonDays = 90) {
  const cfg = normalizeFactoryConfig(rawConfig);
  const c = crisis || FACTORY_CRISES[0];

  const effPrice = cfg.unitPrice * (c.priceMult ?? 1.0);
  const effMaterial = cfg.materialCost * (c.materialMult ?? 1.0);
  const effOee = clamp((cfg.oeePct + (c.oeeDeltaPct || 0)) / 100, 0.2, 0.98);
  const effDefect = clamp((cfg.defectPct + (c.defectDeltaPct || 0)) / 100, 0.002, 0.4);
  const effDso = clamp(Math.round(cfg.dsoDays + (c.dsoDeltaDays || 0)), 0, 150);
  const effDpo = clamp(Math.round(cfg.dpoDays + (c.dpoDeltaDays || 0)), 0, 120);
  const baseOrder = Math.max(0, Math.round(cfg.dailyOrder * (c.demandMult ?? 1.0)));

  const dailyGoodCap = Math.max(0, Math.floor(cfg.hourlyRate * cfg.shiftHours * effOee * (1 - effDefect)));
  const dailyLabor = getDailyLaborCost(cfg);
  const dailyFixedCalendar = (cfg.monthlyFixedCost + cfg.extraMonthlyOpex) / 30;

  // 달력일 기반 AR(매출채권) / AP(매입채무) 큐
  const arQueue = new Array(horizonDays + effDso + 10).fill(0);
  const apQueue = new Array(horizonDays + effDpo + 10).fill(0);

  // 기존 가동 공장(newLineMode=false)이면 정상 영업 기준 초기 AR/AP 파이프라인 승계
  if (!cfg.newLineMode) {
    const baseMetrics = computeStaticFactoryMetrics(cfg);
    const steadyShipped = Math.min(baseMetrics.dailyGoodCap, cfg.dailyOrder);
    const steadyGross = cfg.defectPct < 95 ? Math.round(steadyShipped / (1 - cfg.defectPct / 100)) : steadyShipped;
    const steadyDailyRev = steadyShipped * cfg.unitPrice;
    const steadyDailyMat = steadyGross * cfg.materialCost;

    // 위기 시 DSO가 지연되면 기존 채권도 일부 밀림
    for (let past = 1; past <= cfg.dsoDays; past += 1) {
      const dueDay = (cfg.dsoDays - past) + Math.round((c.dsoDeltaDays || 0) * 0.6);
      const isPastWorkday = ((700 - past) % 7) < 5;
      if (isPastWorkday && dueDay >= 0 && dueDay < arQueue.length) {
        arQueue[dueDay] += steadyDailyRev;
      }
    }
    for (let past = 1; past <= cfg.dpoDays; past += 1) {
      const dueDay = cfg.dpoDays - past;
      const isPastWorkday = ((700 - past) % 7) < 5;
      if (isPastWorkday && dueDay >= 0 && dueDay < apQueue.length) {
        apQueue[dueDay] += steadyDailyMat;
      }
    }
  }

  let cash = cfg.initialCash;
  let minCash = cash;
  let bankruptDay = null;
  let backlog = 0;

  let totalRevenue = 0;
  let totalMaterialCost = 0;
  let totalLaborCost = 0;
  let totalFixedCost = 0;
  let totalLatePenalty = 0;
  let totalOperatingProfit = 0;
  let totalDemand = 0;
  let totalShipped = 0;
  let totalScrap = 0;

  const outageStart = 21; // 4주차 초에 돌발 중단 발생 가정
  const outageEnd = outageStart + (c.outageDays || 0);

  const series = [];

  for (let day = 0; day < horizonDays; day += 1) {
    const isWorkday = (day % 7) < 5; // 월~금 가동
    const isOutage = (c.outageDays || 0) > 0 && day >= outageStart && day < outageEnd;

    let dayRevenue = 0;
    let dayMaterial = 0;
    let dayLabor = 0;
    let dayPenalty = 0;
    let dayShipped = 0;
    let dayDemand = 0;

    if (isWorkday) {
      dayDemand = baseOrder;
      const capToday = isOutage ? 0 : dailyGoodCap;
      const need = dayDemand + backlog;
      dayShipped = Math.min(capToday, need);
      const unmet = Math.max(0, need - dayShipped);
      dayPenalty = unmet * cfg.latePenaltyPerUnit;
      // 2일치 이상 미납은 주문 취소(이탈)로 처리
      backlog = Math.min(unmet, dayDemand * 2);

      const grossToday = effDefect < 0.95 ? Math.round(dayShipped / (1 - effDefect)) : dayShipped;
      const scrapToday = Math.max(0, grossToday - dayShipped);

      dayRevenue = dayShipped * effPrice;
      dayMaterial = grossToday * effMaterial;
      dayLabor = dailyLabor;

      totalDemand += dayDemand;
      totalShipped += dayShipped;
      totalScrap += scrapToday;

      // 채권/채무 스케줄링
      const arDue = day + effDso;
      if (arDue < arQueue.length) arQueue[arDue] += dayRevenue;
      const apDue = day + effDpo;
      if (apDue < apQueue.length) apQueue[apDue] += dayMaterial;
    }

    const dayFixed = dailyFixedCalendar;
    const dayProfit = dayRevenue - dayMaterial - dayLabor - dayFixed - dayPenalty;

    // 현금 유입/유출
    const cashIn = arQueue[day] || 0;
    const cashOut = (apQueue[day] || 0) + dayLabor + dayFixed + dayPenalty;
    cash += cashIn - cashOut;

    if (cash < minCash) minCash = cash;
    if (bankruptDay === null && cash <= 0) {
      bankruptDay = day + 1;
    }

    totalRevenue += dayRevenue;
    totalMaterialCost += dayMaterial;
    totalLaborCost += dayLabor;
    totalFixedCost += dayFixed;
    totalLatePenalty += dayPenalty;
    totalOperatingProfit += dayProfit;

    series.push({
      day: day + 1,
      cash: Math.round(cash),
      cumProfit: Math.round(totalOperatingProfit),
      revenue: Math.round(dayRevenue),
      shipped: dayShipped,
      demand: dayDemand
    });
  }

  const months = horizonDays / 30;
  const fillRatePct = totalDemand > 0 ? Math.min(100, Math.round((totalShipped / totalDemand) * 1000) / 10) : 100;
  const operatingMarginPct = totalRevenue > 0 ? Math.round((totalOperatingProfit / totalRevenue) * 1000) / 10 : 0;

  return {
    horizonDays,
    crisisId: c.id,
    crisisName: c.name,
    survived: bankruptDay === null,
    bankruptDay,
    endingCash: Math.round(cash),
    minCash: Math.round(minCash),
    totalRevenue: Math.round(totalRevenue),
    totalMaterialCost: Math.round(totalMaterialCost),
    totalLaborCost: Math.round(totalLaborCost),
    totalFixedCost: Math.round(totalFixedCost),
    totalLatePenalty: Math.round(totalLatePenalty),
    totalOperatingProfit: Math.round(totalOperatingProfit),
    monthlyRevenue: Math.round(totalRevenue / months),
    monthlyOperatingProfit: Math.round(totalOperatingProfit / months),
    operatingMarginPct,
    fillRatePct,
    totalScrap,
    dailyGoodCap,
    effDso,
    effDpo,
    series
  };
}

/**
 * 1교대(8h) · 2교대(16h) · 3교대(24h) 즉시 비교
 */
export function compareShifts(rawConfig, horizonDays = 90) {
  const cfg = normalizeFactoryConfig(rawConfig);
  return [8, 16, 24].map((shiftHours) => {
    const subCfg = { ...cfg, shiftHours };
    const stat = computeStaticFactoryMetrics(subCfg);
    const sim = simulateFactory(subCfg, FACTORY_CRISES[0], horizonDays);
    return {
      shiftHours,
      label: shiftHours === 8 ? '1교대 (8시간)' : shiftHours === 16 ? '2교대 (16시간)' : '3교대 (24시간)',
      isCurrent: cfg.shiftHours === shiftHours,
      dailyGoodCap: stat.dailyGoodCap,
      capacityUtilPct: stat.capacityUtilPct,
      fillRatePct: sim.fillRatePct,
      monthlyLabor: stat.monthlyLabor,
      monthlyOperatingProfit: sim.monthlyOperatingProfit,
      operatingMarginPct: sim.operatingMarginPct,
      minCash: sim.minCash,
      survived: sim.survived
    };
  });
}

/**
 * 중소 제조공장 현실 방어 전략(Defense Portfolio) 자동 생성
 */
export function buildFactoryDefenses(rawConfig) {
  const cfg = normalizeFactoryConfig(rawConfig);
  const shifts = [8, 16, 24];
  const strategies = [
    {
      id: 'current_baseline',
      name: '현재 공장 조건 유지',
      shortName: '현재 조건 유지',
      patch: {}
    }
  ];

  // 교대제 + 3층 공장 공간·설비 개선(2F 3라인 증설 / 3F AOI 자동화 / TPM) + 결제·단가 방어
  const tpmOpts = [
    { key: 'base', label: '', spatialNote: '', patch: {} },
    {
      key: 'tpm_aoi',
      label: '+2F·3F 스마트개선(TPM+AOI)',
      spatialNote: '2층 예방보전(OEE+8%p) + 3층 AOI 광학검사 자동화(불량-1.2%p)',
      patch: {
        oeePct: Math.min(95, cfg.oeePct + 8),
        defectPct: Math.max(0.5, Number((cfg.defectPct - 1.2).toFixed(1))),
        aoiUpgrade: true,
        tpmActive: true,
        extraMonthlyOpex: 2500000
      }
    },
    {
      key: 'line3',
      label: '+2F 조립 3라인 증설',
      spatialNote: '2층 병렬 조립라인 2→3라인 증설(시간당 능력 +25%) + 3층 AOI 자동화',
      patch: {
        hourlyRate: Math.round(cfg.hourlyRate * 1.25),
        oeePct: Math.min(95, cfg.oeePct + 4),
        defectPct: Math.max(0.5, Number((cfg.defectPct - 0.8).toFixed(1))),
        assemblyLines: 3,
        aoiUpgrade: true,
        extraMonthlyOpex: 3800000
      }
    }
  ];

  const cashOpts = [
    { key: 'base', label: '', patch: {} },
    {
      key: 'dso',
      label: '+결제단축(DSO-15일)',
      patch: {
        dsoDays: Math.max(7, cfg.dsoDays - 15),
        unitPrice: Math.round(cfg.unitPrice * 0.985) // 1.5% 조기결제/팩토링 비용 반영
      }
    },
    {
      key: 'price',
      label: '+납품단가 연동(+5%)',
      patch: {
        unitPrice: Math.round(cfg.unitPrice * 1.05)
      }
    }
  ];

  shifts.forEach((sh) => {
    tpmOpts.forEach((tpm) => {
      cashOpts.forEach((co) => {
        if (sh === cfg.shiftHours && tpm.key === 'base' && co.key === 'base') return;
        const shLabel = sh === 8 ? '1교대' : sh === 16 ? '2교대' : '3교대';
        const parts = [shLabel, tpm.label, co.label].filter(Boolean);
        strategies.push({
          id: `def_${sh}h_${tpm.key}_${co.key}`,
          name: parts.join(' '),
          shortName: parts.join(' '),
          patch: {
            shiftHours: sh,
            ...tpm.patch,
            ...co.patch
          }
        });
      });
    });
  });

  return strategies;
}

function percentile(sortedArr, p) {
  if (!sortedArr.length) return 0;
  const idx = Math.min(sortedArr.length - 1, Math.max(0, Math.floor((sortedArr.length - 1) * p)));
  return sortedArr[idx];
}

/**
 * 파산 설계자(위기 N종) × 공장 방어 설계자(전략 M종) 전수 코드 검증 루프
 */
export function runFactoryStressTest(rawConfig, options = {}) {
  const cfg = normalizeFactoryConfig(rawConfig);
  const horizonDays = options.horizonDays || 90;
  const crises = Array.isArray(options.crises) && options.crises.length ? options.crises : FACTORY_CRISES;
  const defenses = Array.isArray(options.defenses) && options.defenses.length ? options.defenses : buildFactoryDefenses(cfg);

  const allRuns = [];
  const defenseSummary = [];
  const crisisBuckets = new Map(crises.map((c) => [c.id, { crisis: c, total: 0, survived: 0, profits: [], minCashes: [] }]));

  defenses.forEach((def) => {
    const mergedCfg = normalizeFactoryConfig({ ...cfg, ...(def.patch || {}) });
    let survivedCount = 0;
    const profits = [];
    const minCashes = [];
    const fillRates = [];

    crises.forEach((crisis) => {
      const res = simulateFactory(mergedCfg, crisis, horizonDays);
      allRuns.push({ defenseId: def.id, defenseName: def.name, crisisId: crisis.id, crisisName: crisis.name, ...res });
      if (res.survived) survivedCount += 1;
      profits.push(res.totalOperatingProfit);
      minCashes.push(res.minCash);
      fillRates.push(res.fillRatePct);

      const bucket = crisisBuckets.get(crisis.id);
      bucket.total += 1;
      if (res.survived) bucket.survived += 1;
      bucket.profits.push(res.totalOperatingProfit);
      bucket.minCashes.push(res.minCash);
    });

    profits.sort((a, b) => a - b);
    minCashes.sort((a, b) => a - b);

    defenseSummary.push({
      id: def.id,
      name: def.name,
      patch: def.patch || {},
      survivalRatePct: Math.round((survivedCount / crises.length) * 1000) / 10,
      avgProfit: Math.round(profits.reduce((a, b) => a + b, 0) / profits.length),
      p10Profit: percentile(profits, 0.1),
      medianProfit: percentile(profits, 0.5),
      worstMinCash: minCashes[0],
      avgFillRatePct: Math.round((fillRates.reduce((a, b) => a + b, 0) / fillRates.length) * 10) / 10
    });
  });

  // 생존율 우선, 동일 시 P10(최악 10%) 수익 우선, 그다음 평균 수익 순으로 정렬
  defenseSummary.sort((a, b) => {
    if (b.survivalRatePct !== a.survivalRatePct) return b.survivalRatePct - a.survivalRatePct;
    if (b.p10Profit !== a.p10Profit) return b.p10Profit - a.p10Profit;
    return b.avgProfit - a.avgProfit;
  });

  const allProfits = allRuns.map((r) => r.totalOperatingProfit).sort((a, b) => a - b);
  const allMinCashes = allRuns.map((r) => r.minCash).sort((a, b) => a - b);
  const totalSurvived = allRuns.filter((r) => r.survived).length;

  // 현재 공장 조건만의 위기별 생존 결과
  const baselineRuns = allRuns.filter((r) => r.defenseId === defenses[0].id);
  const baselineSurvived = baselineRuns.filter((r) => r.survived).length;
  const baselineWorstCash = baselineRuns.length ? Math.min(...baselineRuns.map((r) => r.minCash)) : cfg.initialCash;

  // 90% 생존을 위한 최소 추가 필요 운전자본 (현재 조건 기준)
  const baselineMinCashesSorted = baselineRuns.map((r) => r.minCash).sort((a, b) => a - b);
  const p10MinCash = percentile(baselineMinCashesSorted, 0.1);
  const requiredCashFor90Pct = Math.max(cfg.initialCash, cfg.initialCash - Math.min(0, p10MinCash) + 5000000);

  // 허용 최대 DSO 탐색 (정상 조건 + 원가 15% 상승에서도 90일 생존 가능한 최대 DSO)
  let maxSafeDso = 0;
  for (let dso = 0; dso <= 120; dso += 5) {
    const testRes = simulateFactory({ ...cfg, dsoDays: dso }, FACTORY_CRISES[1], horizonDays);
    if (testRes.survived) maxSafeDso = dso;
    else break;
  }

  const staticMetrics = computeStaticFactoryMetrics(cfg);

  const crisisBreakdown = Array.from(crisisBuckets.values()).map((b) => ({
    id: b.crisis.id,
    name: b.crisis.name,
    shortName: b.crisis.shortName || b.crisis.name,
    category: b.crisis.category || '위기',
    survivalRatePct: Math.round((b.survived / Math.max(1, b.total)) * 1000) / 10,
    avgProfit: Math.round(b.profits.reduce((x, y) => x + y, 0) / Math.max(1, b.profits.length)),
    worstMinCash: Math.min(...b.minCashes)
  }));

  // 10-bin 히스토그램 생성
  const minP = allProfits[0] ?? 0;
  const maxP = allProfits[allProfits.length - 1] ?? 1;
  const binCount = 10;
  const span = Math.max(1, maxP - minP);
  const bins = Array.from({ length: binCount }, (_, i) => ({
    from: Math.round(minP + (span * i) / binCount),
    to: Math.round(minP + (span * (i + 1)) / binCount),
    count: 0
  }));
  allProfits.forEach((p) => {
    const idx = Math.min(binCount - 1, Math.floor(((p - minP) / span) * binCount));
    bins[idx].count += 1;
  });

  const topDefenses = defenseSummary.slice(0, 5);
  const bestDefense = topDefenses[0] || null;
  const decisionCliff = computeDecisionCliff(cfg, horizonDays);

  // 현장 실사 체크리스트 (계약·증설 전 대표/공장장이 직접 확인할 숫자)
  const checklist = [
    `월 최소 ${staticMetrics.monthlyBepUnits.toLocaleString('ko-KR')}개 (영업일 기준 일 ${staticMetrics.dailyBepUnits.toLocaleString('ko-KR')}개) 수주가 확정되어 있는가?`,
    `위기 시 흑자도산을 막기 위해 최소 ${formatKrwMan(requiredCashFor90Pct)} 이상의 가용 운전자본(또는 마이너스 통장 한도)이 확보되어 있는가?`,
    `원자재 +22% 급등 시에도 생존하려면 고객사 대금 회수일(DSO)이 최대 ${maxSafeDso}일 이내로 계약되어 있는가? (현재 ${cfg.dsoDays}일)`,
    `핵심 설비의 실제 가동률(OEE)이 최소 ${Math.max(60, cfg.oeePct - 5)}% 이상 유지되며, 예비 부품·긴급 외주처가 확보되어 있는가?`,
    bestDefense && bestDefense.id !== 'current_baseline'
      ? `최강 방어안 [${bestDefense.name}] 적용 시 생존율이 ${Math.round((baselineSurvived / Math.max(1, baselineRuns.length)) * 100)}% → ${bestDefense.survivalRatePct}%로 개선됩니다. 현장 실행 가능성을 검토했는가?`
      : '현재 공장 조건이 테스트된 모든 방어안 중 최상위권입니다. 원재료 단가 연동 조항만 계약서에 추가 검토하세요.'
  ];

  const stressOut = {
    totalCases: allRuns.length,
    crisisCount: crises.length,
    defenseCount: defenses.length,
    horizonDays,
    overallSurvivalRatePct: Math.round((totalSurvived / Math.max(1, allRuns.length)) * 1000) / 10,
    baselineSurvivalRatePct: Math.round((baselineSurvived / Math.max(1, baselineRuns.length)) * 1000) / 10,
    baselineWorstCash,
    p10Profit: percentile(allProfits, 0.1),
    medianProfit: percentile(allProfits, 0.5),
    p90Profit: percentile(allProfits, 0.9),
    worstMinCash: allMinCashes[0] ?? 0,
    thresholds: {
      monthlyBepUnits: staticMetrics.monthlyBepUnits,
      dailyBepUnits: staticMetrics.dailyBepUnits,
      requiredCashFor90Pct: Math.round(requiredCashFor90Pct),
      maxSafeDso,
      dailyGoodCap: staticMetrics.dailyGoodCap
    },
    crisisBreakdown,
    histogram: bins,
    topDefenses,
    bestDefense,
    decisionCliff,
    checklist,
    allRuns
  };
  stressOut.adversarialRounds = buildAdversarialLoop(cfg, stressOut);
  return stressOut;
}

/**
 * 의사결정 절벽 (Decision Cliff) 탐색:
 * 일 수주량(50%~140%) 및 DSO(15~90일) 변화에 따른 90일 최저 현금·생존 경계 산출
 */
export function computeDecisionCliff(rawConfig, horizonDays = 90) {
  const cfg = normalizeFactoryConfig(rawConfig);
  const stressCrisis = FACTORY_CRISES.find((c) => c.id === 'cost_and_dso') || FACTORY_CRISES[1];

  const orderSweep = [];
  let orderCliff = null;
  for (let pct = 50; pct <= 140; pct += 10) {
    const dailyOrder = Math.max(10, Math.round((cfg.dailyOrder * pct) / 100));
    const normalRes = simulateFactory({ ...cfg, dailyOrder }, FACTORY_CRISES[0], horizonDays);
    const stressRes = simulateFactory({ ...cfg, dailyOrder }, stressCrisis, horizonDays);
    const pt = {
      pct,
      dailyOrder,
      normalProfit: normalRes.monthlyOperatingProfit,
      normalMinCash: normalRes.minCash,
      stressMinCash: stressRes.minCash,
      survivedNormal: normalRes.survived,
      survivedStress: stressRes.survived
    };
    orderSweep.push(pt);
    if (orderCliff === null && pt.normalProfit >= 0 && pt.survivedNormal) {
      orderCliff = dailyOrder;
    }
  }

  const dsoSweep = [];
  let dsoCliff = 0;
  for (let dso = 15; dso <= 90; dso += 15) {
    const stressRes = simulateFactory({ ...cfg, dsoDays: dso }, FACTORY_CRISES[1], horizonDays);
    dsoSweep.push({
      dso,
      minCash: stressRes.minCash,
      survived: stressRes.survived,
      bankruptDay: stressRes.bankruptDay
    });
    if (stressRes.survived) dsoCliff = dso;
  }

  return {
    orderCliff: orderCliff || cfg.dailyOrder,
    dsoCliff,
    orderSweep,
    dsoSweep
  };
}

/**
 * ‘만 개의 가게’ 적대적 공방 루프 (Adversarial Loop) 3라운드 요약 생성
 * Round 1: 파산 설계자 공격 → Round 2: 공장 설계자 공간·설비·운영 방어 → Round 3: 극한 재검증 & 의사결정 절벽
 */
export function buildAdversarialLoop(rawConfig, stressResult) {
  const cfg = normalizeFactoryConfig(rawConfig);
  const worstCrisis = [...stressResult.crisisBreakdown].sort((a, b) => a.worstMinCash - b.worstMinCash)[0];
  const best = stressResult.bestDefense;
  const bestCfg = best ? normalizeFactoryConfig({ ...cfg, ...(best.patch || {}) }) : cfg;
  const worstCrisisObj = FACTORY_CRISES.find((c) => c.id === worstCrisis?.id) || FACTORY_CRISES[FACTORY_CRISES.length - 1];
  const beforeWorstRun = simulateFactory(cfg, worstCrisisObj, stressResult.horizonDays);
  const afterWorstRun = simulateFactory(bestCfg, worstCrisisObj, stressResult.horizonDays);

  const spatialChanges = [];
  if (bestCfg.assemblyLines === 3 && cfg.assemblyLines !== 3) {
    spatialChanges.push('2층 병렬 조립라인 2→3라인 증설(시간당 능력 +25%)');
  }
  if (bestCfg.aoiUpgrade && !cfg.aoiUpgrade) {
    spatialChanges.push('3층 AOI 광학검사 자동화(불량률 감소)');
  }
  if (bestCfg.tpmActive && !cfg.tpmActive) {
    spatialChanges.push('1~2층 설비 TPM 예방보전(OEE +8%p)');
  }
  if (bestCfg.shiftHours !== cfg.shiftHours) {
    spatialChanges.push(`공장 교대제 ${cfg.shiftHours}h → ${bestCfg.shiftHours}h 전환`);
  }
  if (bestCfg.dsoDays < cfg.dsoDays) {
    spatialChanges.push(`결제조건 DSO ${cfg.dsoDays}일 → ${bestCfg.dsoDays}일 단축`);
  }
  if (bestCfg.unitPrice > cfg.unitPrice) {
    spatialChanges.push(`납품단가 원가연동 +${Math.round(((bestCfg.unitPrice / cfg.unitPrice) - 1) * 100)}%`);
  }

  return [
    {
      round: 1,
      role: 'bankruptcy_architect',
      badge: 'ROUND 1 · 파산 설계자 공격',
      title: `가장 치명적인 약점 포착: [${worstCrisis ? worstCrisis.name : '복합 위기'}]`,
      detail: beforeWorstRun.survived
        ? `현재 공장 조건에 ${stressResult.crisisCount}종 위기를 투입한 결과, 최악 위기에서 보유 현금이 ${formatKrwMan(beforeWorstRun.minCash)}까지 급감했습니다(현재 조건 전체 생존율 ${stressResult.baselineSurvivalRatePct}%).`
        : `현재 공장 조건은 [${worstCrisis.shortName}] 공격 시 Day ${beforeWorstRun.bankruptDay}에 현금이 0원 아래(${formatKrwMan(beforeWorstRun.minCash)})로 추락하며 흑자도산합니다(생존율 ${stressResult.baselineSurvivalRatePct}%).`,
      metricLabel: '공격 후 생존율',
      metricValue: `${stressResult.baselineSurvivalRatePct}%`,
      tone: stressResult.baselineSurvivalRatePct >= 90 ? 'ok' : stressResult.baselineSurvivalRatePct >= 60 ? 'warn' : 'danger'
    },
    {
      round: 2,
      role: 'factory_architect',
      badge: 'ROUND 2 · 공장 설계자 반격 (3층 공간·설비·운영 재설계)',
      title: best ? `최강 방어 설계안 도출: [${best.name}]` : '현재 공장 구조 유지',
      detail: spatialChanges.length
        ? `3D 공장 설비·운영을 [${spatialChanges.join(' · ')}] 구조로 재설계하면 위기 생존율이 ${stressResult.baselineSurvivalRatePct}% → ${best.survivalRatePct}%로 상승하고, 최악 10%(P10) 손익이 ${formatKrwMan(best.p10Profit)}로 방어됩니다.`
        : `현재 공장 구조가 테스트된 ${stressResult.defenseCount}개 설계안 중 최상위 생존율(${best?.survivalRatePct ?? 100}%)을 기록했습니다.`,
      metricLabel: '방어 후 생존율',
      metricValue: `${best ? best.survivalRatePct : stressResult.baselineSurvivalRatePct}%`,
      tone: 'indigo'
    },
    {
      round: 3,
      role: 'decision_cliff',
      badge: 'ROUND 3 · 코드 전수 검증 & 의사결정 절벽(Decision Cliff)',
      title: `현장 확인 임계점: 일 ${stressResult.thresholds.dailyBepUnits}개 이상 · 운전자본 ${formatKrwMan(stressResult.thresholds.requiredCashFor90Pct)} · DSO ${stressResult.thresholds.maxSafeDso}일 이내`,
      detail: `총 ${stressResult.totalCases}개 가상 공장(90일)을 코드 엔진으로 전수 검증한 결과, 최악 위기 시 최저 현금이 ${formatKrwMan(beforeWorstRun.minCash)} → ${formatKrwMan(afterWorstRun.minCash)}로 개선되었습니다. 계약·증설 전 이 3가지 임계 숫자만 현장에서 확인하세요.`,
      metricLabel: '검증 시나리오',
      metricValue: `${stressResult.totalCases}개 공장`,
      tone: 'ok'
    }
  ];
}

export function formatKrwMan(won) {
  const n = Math.round(Number(won) || 0);
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  if (abs >= 100000000) {
    const eok = Math.floor(abs / 100000000);
    const man = Math.round((abs % 100000000) / 10000);
    return man > 0 ? `${sign}${eok}억 ${man.toLocaleString('ko-KR')}만원` : `${sign}${eok}억원`;
  }
  if (abs >= 10000) {
    return `${sign}${Math.round(abs / 10000).toLocaleString('ko-KR')}만원`;
  }
  return `${sign}${abs.toLocaleString('ko-KR')}원`;
}

export function formatKrwWon(won) {
  const n = Math.round(Number(won) || 0);
  return `${n.toLocaleString('ko-KR')}원`;
}
