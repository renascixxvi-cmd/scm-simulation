// 화장품·생활용품 OEM/ODM 제조공장 전용 손익(P&L) · 현금흐름 · 전체 경우의 수 시뮬레이션 엔진
// 순수 계산 모듈 (DOM / Three.js 비의존 — 브라우저·Node.js 공용)

export const WORKING_DAYS_PER_MONTH = 22;

// 단일 공장(화장품·생활용품 OEM/ODM) 내 대표 품목(SKU)별 실제 입력 데이터 샘플
export const FACTORY_PRESETS = {
  skincare_serum: {
    id: 'skincare_serum',
    name: '기초 스킨케어 (세럼·크림 OEM)',
    shortName: '기초 스킨케어',
    description: '표준 K-뷰티 기초화장품 OEM/ODM 라인. 프로모션 수주 변동과 부자재(펌프·유리용기) 리드타임, 품목 교체 세척(CIP)이 핵심입니다.',
    unitPrice: 12500,           // 납품단가 (원/EA)
    materialCost: 5200,         // 원료+용기·부자재 원가 (원/EA)
    dailyOrder: 480,            // 영업일 기준 일 수주량 (EA/일)
    monthlyFixedCost: 26000000, // 월 클린룸·설비·관리 고정비 (2,600만원)
    shiftHours: 8,              // 기본 1교대 (8시간)
    hourlyRate: 88,             // 시간당 충진·포장 이론능력 (EA/h → 1교대 일 510EA)
    oeePct: 74,                 // 설비 종합효율 OEE (세척·품목교체 포함 %)
    defectPct: 2.0,             // 공정 불량률 (용기·충진량·라벨 %)
    laborPerShiftDay: 850000,   // 1교대당 일 현장 인건비 (85만원)
    latePenaltyPerUnit: 2600,   // 납기지연 패널티 / 긴급 외주비 (원/EA)
    initialCash: 80000000,      // 초기 보유 현금 / 운전자본 (8,000만원)
    dsoDays: 30,                // 브랜드사 대금 회수일 DSO (달력일)
    dpoDays: 15,                // 원료·부자재 지급일 DPO (달력일)
    newLineMode: false
  },
  color_cushion: {
    id: 'color_cushion',
    name: '색조 화장품 (쿠션·립 다품종 소량)',
    shortName: '색조 다품종',
    description: '호수·컬러 교체마다 탱크·충진기 세척(CIP) 로스가 크고 불량·용기 단가가 높은 고마진 다품종 라인입니다.',
    unitPrice: 16500,
    materialCost: 6800,
    dailyOrder: 360,
    monthlyFixedCost: 28000000,
    shiftHours: 8,
    hourlyRate: 76,
    oeePct: 68,
    defectPct: 3.2,
    laborPerShiftDay: 900000,
    latePenaltyPerUnit: 3500,
    initialCash: 85000000,
    dsoDays: 35,
    dpoDays: 15,
    newLineMode: false
  },
  body_maskpack: {
    id: 'body_maskpack',
    name: '생활용품·마스크팩 (대량 고속 라인)',
    shortName: '대량 생활·팩',
    description: '단가는 낮지만 대량 수주·2교대 고속 충진으로 회전하는 박리다매 라인. 원부자재 급등과 비수기 가동률 하락에 민감합니다.',
    unitPrice: 6800,
    materialCost: 3100,
    dailyOrder: 1100,
    monthlyFixedCost: 25000000,
    shiftHours: 16,
    hourlyRate: 95,
    oeePct: 80,
    defectPct: 1.8,
    laborPerShiftDay: 800000,
    latePenaltyPerUnit: 1400,
    initialCash: 75000000,
    dsoDays: 25,
    dpoDays: 15,
    newLineMode: false
  }
};

// 화장품·생활용품 OEM/ODM 공장 실제 발생 위기 시나리오 10종
export const FACTORY_CRISES = [
  {
    id: 'baseline',
    name: '정상 가동 (기준선)',
    shortName: '정상 가동',
    category: '기준',
    materialMult: 1.0,
    demandMult: 1.0,
    oeeDeltaPct: 0,
    defectDeltaPct: 0,
    dsoDeltaDays: 0,
    outageDays: 0
  },
  {
    id: 'promo_surge',
    name: '인플루언서·올리브영 수주 +45% 급증',
    shortName: '프로모션 +45%',
    category: '수주',
    materialMult: 1.03,
    demandMult: 1.45,
    oeeDeltaPct: -2,
    defectDeltaPct: 0.5,
    dsoDeltaDays: 0,
    outageDays: 0
  },
  {
    id: 'cip_loss',
    name: '다품종 소량 품목교체·세척(CIP) 폭증 (OEE -18%p)',
    shortName: 'CIP 세척 -18%p',
    category: '설비',
    materialMult: 1.02,
    demandMult: 1.0,
    oeeDeltaPct: -18,
    defectDeltaPct: 1.5,
    dsoDeltaDays: 0,
    outageDays: 0
  },
  {
    id: 'bottle_delay',
    name: '해외 용기·펌프 부자재 통관 지연 (5일 충진 중단)',
    shortName: '용기 5일 중단',
    category: '납기',
    materialMult: 1.06,
    demandMult: 1.0,
    oeeDeltaPct: 0,
    defectDeltaPct: 0,
    dsoDeltaDays: 0,
    outageDays: 5
  },
  {
    id: 'material_surge',
    name: '핵심 원료·용기 단가 +22% 급등',
    shortName: '원료·용기 +22%',
    category: '원가',
    materialMult: 1.22,
    demandMult: 1.0,
    oeeDeltaPct: 0,
    defectDeltaPct: 0,
    dsoDeltaDays: 0,
    outageDays: 0
  },
  {
    id: 'qc_claim',
    name: '미생물·이물·라벨 불량 급증 (불량률 +6%p)',
    shortName: '품질불량 +6%p',
    category: '품질',
    materialMult: 1.0,
    demandMult: 1.0,
    oeeDeltaPct: -5,
    defectDeltaPct: 6,
    dsoDeltaDays: 0,
    outageDays: 0
  },
  {
    id: 'dso_delay',
    name: '브랜드사 대금 결제 +25일 지연 (흑자도산 유발)',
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
    id: 'offseason_drop',
    name: '비수기·브랜드 발주 취소 수주 -30% 급감',
    shortName: '수주 -30% 급감',
    category: '수주',
    materialMult: 1.0,
    demandMult: 0.70,
    oeeDeltaPct: 0,
    defectDeltaPct: 0,
    dsoDeltaDays: 0,
    outageDays: 0
  },
  {
    id: 'export_peak_shock',
    name: '수출 성수기 복합 쇼크 (수주+35%·원료+15%·결제+15일)',
    shortName: '수출 복합쇼크',
    category: '복합',
    materialMult: 1.15,
    demandMult: 1.35,
    oeeDeltaPct: -5,
    defectDeltaPct: 1,
    dsoDeltaDays: 15,
    outageDays: 0
  },
  {
    id: 'perfect_storm',
    name: '퍼펙트 스톰 (원료+22% · CIP -15%p · 용기3일 · 결제+20일)',
    shortName: '퍼펙트 스톰',
    category: '극한',
    materialMult: 1.22,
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
  const base = FACTORY_PRESETS[raw.presetId] || FACTORY_PRESETS.skincare_serum;
  const shiftHours = [8, 16, 24].includes(Number(raw.shiftHours)) ? Number(raw.shiftHours) : base.shiftHours;
  return {
    presetId: FACTORY_PRESETS[raw.presetId] ? raw.presetId : base.id,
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
    // 단층 화장품 OEM 공장 설비·하역 구성 (충진 3라인 / 비전 AOI / CIP 고속세척 / 하역 도크)
    assemblyLines: Number(raw.assemblyLines) === 3 ? 3 : 2,
    aoiUpgrade: Boolean(raw.aoiUpgrade ?? false),
    tpmActive: Boolean(raw.tpmActive ?? false),
    dockBays: clamp(Math.round(Number(raw.dockBays ?? 2) || 2), 1, 6),
    dockCapPerBay: Math.max(100, Math.round(Number(raw.dockCapPerBay ?? 350) || 350)),
    demurragePerUnit: Math.max(0, Math.round(Number(raw.demurragePerUnit ?? 800) || 0)),
    extraMonthlyOpex: Math.max(0, Number(raw.extraMonthlyOpex || 0))
  };
}

export function getDailyLaborCost(config) {
  const shifts = config.shiftHours / 8;
  const nightMultiplier = shifts === 3 ? 1.08 : shifts === 2 ? 1.04 : 1.0;
  return Math.round(config.laborPerShiftDay * shifts * nightMultiplier);
}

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
  const dailyDockCap = Math.round(cfg.dockBays * cfg.dockCapPerBay * (cfg.shiftHours / 8));
  const dockUtilPct = dailyDockCap > 0 ? Math.min(999, Math.round((cfg.dailyOrder / dailyDockCap) * 1000) / 10) : 999;
  const cccDays = Math.max(-30, cfg.dsoDays - cfg.dpoDays);

  return {
    dailyGoodCap,
    monthlyGoodCap: dailyGoodCap * WORKING_DAYS_PER_MONTH,
    dailyDockCap,
    dockUtilPct,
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
 * 90달력일 (주 5일 가동) 화장품 OEM/ODM 공장 일별 손익(P&L) + 현금흐름 시뮬레이션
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
  const dailyDockCap = Math.max(1, Math.round(cfg.dockBays * cfg.dockCapPerBay * (cfg.shiftHours / 8)));
  const dailyLabor = getDailyLaborCost(cfg);
  const dailyFixedCalendar = (cfg.monthlyFixedCost + cfg.extraMonthlyOpex) / 30;

  const arQueue = new Array(horizonDays + effDso + 10).fill(0);
  const apQueue = new Array(horizonDays + effDpo + 10).fill(0);

  if (!cfg.newLineMode) {
    const baseMetrics = computeStaticFactoryMetrics(cfg);
    const steadyShipped = Math.min(baseMetrics.dailyGoodCap, cfg.dailyOrder);
    const steadyGross = cfg.defectPct < 95 ? Math.round(steadyShipped / (1 - cfg.defectPct / 100)) : steadyShipped;
    const steadyDailyRev = steadyShipped * cfg.unitPrice;
    const steadyDailyMat = steadyGross * cfg.materialCost;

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
  let totalDockDemurrage = 0;
  let totalOperatingProfit = 0;
  let totalDemand = 0;
  let totalShipped = 0;
  let totalScrap = 0;

  const outageStart = 21;
  const outageEnd = outageStart + (c.outageDays || 0);
  const series = [];

  for (let day = 0; day < horizonDays; day += 1) {
    const isWorkday = (day % 7) < 5;
    const isOutage = (c.outageDays || 0) > 0 && day >= outageStart && day < outageEnd;

    let dayRevenue = 0;
    let dayMaterial = 0;
    let dayLabor = 0;
    let dayPenalty = 0;
    let dayDockDemurrage = 0;
    let dayShipped = 0;
    let dayDemand = 0;

    if (isWorkday) {
      dayDemand = baseOrder;
      const capToday = isOutage ? 0 : dailyGoodCap;
      const need = dayDemand + backlog;
      dayShipped = Math.min(capToday, need);
      const unmet = Math.max(0, need - dayShipped);
      dayPenalty = unmet * cfg.latePenaltyPerUnit;
      backlog = Math.min(unmet, dayDemand * 2);

      // 하역 도크 처리 용량 초과 시 상하차 체선료 / 긴급 용차비 발생
      const dockOverflow = Math.max(0, dayShipped - dailyDockCap);
      dayDockDemurrage = dockOverflow * cfg.demurragePerUnit;

      const grossToday = effDefect < 0.95 ? Math.round(dayShipped / (1 - effDefect)) : dayShipped;
      const scrapToday = Math.max(0, grossToday - dayShipped);

      dayRevenue = dayShipped * effPrice;
      dayMaterial = grossToday * effMaterial;
      dayLabor = dailyLabor;

      totalDemand += dayDemand;
      totalShipped += dayShipped;
      totalScrap += scrapToday;

      const arDue = day + effDso;
      if (arDue < arQueue.length) arQueue[arDue] += dayRevenue;
      const apDue = day + effDpo;
      if (apDue < apQueue.length) apQueue[apDue] += dayMaterial;
    }

    const dayFixed = dailyFixedCalendar;
    const dayProfit = dayRevenue - dayMaterial - dayLabor - dayFixed - dayPenalty - dayDockDemurrage;

    const cashIn = arQueue[day] || 0;
    const cashOut = (apQueue[day] || 0) + dayLabor + dayFixed + dayPenalty + dayDockDemurrage;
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
    totalDockDemurrage += dayDockDemurrage;
    totalOperatingProfit += dayProfit;

    series.push({
      day: day + 1,
      isWorkday,
      isOutage,
      cash: Math.round(cash),
      cumProfit: Math.round(totalOperatingProfit),
      revenue: Math.round(dayRevenue),
      shipped: dayShipped,
      demand: dayDemand,
      backlog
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
    totalDockDemurrage: Math.round(totalDockDemurrage),
    totalOperatingProfit: Math.round(totalOperatingProfit),
    monthlyRevenue: Math.round(totalRevenue / months),
    monthlyOperatingProfit: Math.round(totalOperatingProfit / months),
    operatingMarginPct,
    fillRatePct,
    totalScrap,
    dailyGoodCap,
    dailyDockCap,
    dockUtilPct: dailyDockCap > 0 ? Math.min(999, Math.round((baseOrder / dailyDockCap) * 1000) / 10) : 999,
    effDso,
    effDpo,
    effOeePct: Math.round(effOee * 100),
    effDefectPct: Number((effDefect * 100).toFixed(1)),
    series
  };
}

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
 * 화장품 OEM/ODM 공장 운영·설비 방어 조합 자동 생성 (교대제 3 × 설비 3 × 재무계약 3 = 최대 27개 전략)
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

  const equipOpts = [
    { key: 'base', label: '', patch: {} },
    {
      key: 'cip_aoi',
      label: '+CIP고속세척·AOI',
      patch: {
        oeePct: Math.min(95, cfg.oeePct + 8),
        defectPct: Math.max(0.4, Number((cfg.defectPct - 1.2).toFixed(1))),
        aoiUpgrade: true,
        tpmActive: true,
        extraMonthlyOpex: 2200000
      }
    },
    {
      key: 'line3',
      label: '+충진3라인·도크증설',
      patch: {
        hourlyRate: Math.round(cfg.hourlyRate * 1.25),
        oeePct: Math.min(95, cfg.oeePct + 4),
        defectPct: Math.max(0.4, Number((cfg.defectPct - 0.8).toFixed(1))),
        assemblyLines: 3,
        aoiUpgrade: true,
        dockBays: Math.min(6, cfg.dockBays + 1),
        extraMonthlyOpex: 3500000
      }
    }
  ];

  const cashOpts = [
    { key: 'base', label: '', patch: {} },
    {
      key: 'dso',
      label: '+선금/DSO-15일',
      patch: {
        dsoDays: Math.max(7, cfg.dsoDays - 15),
        unitPrice: Math.round(cfg.unitPrice * 0.985)
      }
    },
    {
      key: 'price',
      label: '+원료연동단가+5%',
      patch: {
        unitPrice: Math.round(cfg.unitPrice * 1.05)
      }
    }
  ];

  shifts.forEach((sh) => {
    equipOpts.forEach((eq) => {
      cashOpts.forEach((co) => {
        if (sh === cfg.shiftHours && eq.key === 'base' && co.key === 'base') return;
        const shLabel = sh === 8 ? '1교대' : sh === 16 ? '2교대' : '3교대';
        const parts = [shLabel, eq.label, co.label].filter(Boolean);
        strategies.push({
          id: `def_${sh}h_${eq.key}_${co.key}`,
          name: parts.join(' '),
          shortName: parts.join(' '),
          patch: {
            shiftHours: sh,
            ...eq.patch,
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
 * 입력 데이터 기반 전체 경우의 수(위기 N종 × 공장 전략 M종) 전수 검증 + 히트맵 매트릭스 생성
 */
export function runFactoryStressTest(rawConfig, options = {}) {
  const cfg = normalizeFactoryConfig(rawConfig);
  const horizonDays = options.horizonDays || 90;
  const crises = Array.isArray(options.crises) && options.crises.length ? options.crises : FACTORY_CRISES;
  const defenses = Array.isArray(options.defenses) && options.defenses.length ? options.defenses : buildFactoryDefenses(cfg);

  const allRuns = [];
  const defenseSummary = [];
  const matrixRows = [];
  const crisisBuckets = new Map(crises.map((c) => [c.id, { crisis: c, total: 0, survived: 0, profits: [], minCashes: [] }]));

  defenses.forEach((def) => {
    const mergedCfg = normalizeFactoryConfig({ ...cfg, ...(def.patch || {}) });
    let survivedCount = 0;
    const profits = [];
    const minCashes = [];
    const fillRates = [];
    const rowCells = [];

    crises.forEach((crisis) => {
      const res = simulateFactory(mergedCfg, crisis, horizonDays);
      const cell = {
        defenseId: def.id,
        defenseName: def.name,
        defensePatch: def.patch || {},
        crisisId: crisis.id,
        crisisName: crisis.name,
        crisisShortName: crisis.shortName || crisis.name,
        survived: res.survived,
        bankruptDay: res.bankruptDay,
        totalOperatingProfit: res.totalOperatingProfit,
        monthlyOperatingProfit: res.monthlyOperatingProfit,
        minCash: res.minCash,
        endingCash: res.endingCash,
        fillRatePct: res.fillRatePct,
        operatingMarginPct: res.operatingMarginPct
      };
      allRuns.push(cell);
      rowCells.push(cell);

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

    const summary = {
      id: def.id,
      name: def.name,
      patch: def.patch || {},
      survivalRatePct: Math.round((survivedCount / crises.length) * 1000) / 10,
      avgProfit: Math.round(profits.reduce((a, b) => a + b, 0) / profits.length),
      p10Profit: percentile(profits, 0.1),
      medianProfit: percentile(profits, 0.5),
      worstMinCash: minCashes[0],
      avgFillRatePct: Math.round((fillRates.reduce((a, b) => a + b, 0) / fillRates.length) * 10) / 10
    };
    defenseSummary.push(summary);
    matrixRows.push({ defense: summary, cells: rowCells });
  });

  defenseSummary.sort((a, b) => {
    if (b.survivalRatePct !== a.survivalRatePct) return b.survivalRatePct - a.survivalRatePct;
    if (b.p10Profit !== a.p10Profit) return b.p10Profit - a.p10Profit;
    return b.avgProfit - a.avgProfit;
  });

  // Matrix rows sorted with current_baseline first, then top survival/profit order
  matrixRows.sort((a, b) => {
    if (a.defense.id === 'current_baseline') return -1;
    if (b.defense.id === 'current_baseline') return 1;
    if (b.defense.survivalRatePct !== a.defense.survivalRatePct) return b.defense.survivalRatePct - a.defense.survivalRatePct;
    return b.defense.p10Profit - a.defense.p10Profit;
  });

  const allProfits = allRuns.map((r) => r.totalOperatingProfit).sort((a, b) => a - b);
  const allMinCashes = allRuns.map((r) => r.minCash).sort((a, b) => a - b);
  const totalSurvived = allRuns.filter((r) => r.survived).length;

  const baselineRuns = allRuns.filter((r) => r.defenseId === defenses[0].id);
  const baselineSurvived = baselineRuns.filter((r) => r.survived).length;
  const baselineWorstCash = baselineRuns.length ? Math.min(...baselineRuns.map((r) => r.minCash)) : cfg.initialCash;

  const baselineMinCashesSorted = baselineRuns.map((r) => r.minCash).sort((a, b) => a - b);
  const p10MinCash = percentile(baselineMinCashesSorted, 0.1);
  const requiredCashFor90Pct = Math.max(cfg.initialCash, cfg.initialCash - Math.min(0, p10MinCash) + 5000000);

  let maxSafeDso = 0;
  const matCrisis = crises.find((c) => c.id === 'material_surge') || crises[1] || crises[0];
  for (let dso = 0; dso <= 120; dso += 5) {
    const testRes = simulateFactory({ ...cfg, dsoDays: dso }, matCrisis, horizonDays);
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

  const checklist = [
    `월 최소 ${staticMetrics.monthlyBepUnits.toLocaleString('ko-KR')}개 (영업일 기준 일 ${staticMetrics.dailyBepUnits.toLocaleString('ko-KR')}개) 발주가 확정되어 있는가?`,
    `위기 시 흑자도산을 막기 위해 최소 ${formatKrwMan(requiredCashFor90Pct)} 이상의 가용 운전자본(또는 신용한도)이 확보되어 있는가?`,
    `원료·용기 단가 +22% 급등 시에도 생존하려면 브랜드사 결제일(DSO)이 최대 ${maxSafeDso}일 이내로 계약되어 있는가? (현재 ${cfg.dsoDays}일)`,
    `다품종 품목교체 세척(CIP) 시간을 단축해 충진 라인 OEE를 최소 ${Math.max(58, cfg.oeePct - 5)}% 이상 유지하고, 핵심 용기·펌프 예비재고를 확보했는가?`,
    bestDefense && bestDefense.id !== 'current_baseline'
      ? `최강 방어안 [${bestDefense.name}] 적용 시 생존율이 ${Math.round((baselineSurvived / Math.max(1, baselineRuns.length)) * 100)}% → ${bestDefense.survivalRatePct}%로 개선됩니다. 현장 적용을 검토했는가?`
      : '현재 화장품 OEM 공장 조건이 테스트된 모든 전략 중 최상위권입니다. 부자재 단가 연동 조항만 추가 검토하세요.'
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
    matrix: {
      crises,
      rows: matrixRows
    },
    allRuns
  };
  stressOut.adversarialRounds = buildAdversarialLoop(cfg, stressOut);
  return stressOut;
}

export function computeDecisionCliff(rawConfig, horizonDays = 90) {
  const cfg = normalizeFactoryConfig(rawConfig);
  const stressCrisis = FACTORY_CRISES.find((c) => c.id === 'export_peak_shock') || FACTORY_CRISES[1];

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
  const matCrisis = FACTORY_CRISES.find((c) => c.id === 'material_surge') || FACTORY_CRISES[1];
  for (let dso = 15; dso <= 90; dso += 15) {
    const stressRes = simulateFactory({ ...cfg, dsoDays: dso }, matCrisis, horizonDays);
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
    spatialChanges.push('충진·캡핑 2→3라인 및 하역 도크 증설(+25% 능력)');
  }
  if (bestCfg.aoiUpgrade && !cfg.aoiUpgrade) {
    spatialChanges.push('비전·이물 AOI 광학검사 자동화');
  }
  if (bestCfg.tpmActive && !cfg.tpmActive) {
    spatialChanges.push('배합·충진 CIP 고속세척·예방보전(OEE +8%p)');
  }
  if (bestCfg.shiftHours !== cfg.shiftHours) {
    spatialChanges.push(`공장 교대제 ${cfg.shiftHours}h → ${bestCfg.shiftHours}h 전환`);
  }
  if (bestCfg.dsoDays < cfg.dsoDays) {
    spatialChanges.push(`브랜드사 선금/DSO ${cfg.dsoDays}일 → ${bestCfg.dsoDays}일 단축`);
  }
  if (bestCfg.unitPrice > cfg.unitPrice) {
    spatialChanges.push(`원료·용기 연동 단가 +${Math.round(((bestCfg.unitPrice / cfg.unitPrice) - 1) * 100)}%`);
  }

  return [
    {
      round: 1,
      role: 'bankruptcy_architect',
      badge: 'ROUND 1 · 파산 설계자 공격',
      title: `가장 치명적인 현장 위기: [${worstCrisis ? worstCrisis.name : '복합 위기'}]`,
      detail: beforeWorstRun.survived
        ? `${stressResult.crisisCount}종 화장품 OEM 위기 중 최악 상황에서 보유 현금이 ${formatKrwMan(beforeWorstRun.minCash)}까지 감소했습니다(현재 조건 생존율 ${stressResult.baselineSurvivalRatePct}%).`
        : `현재 공장 조건은 [${worstCrisis.shortName}] 발생 시 Day ${beforeWorstRun.bankruptDay}에 현금이 0원 아래(${formatKrwMan(beforeWorstRun.minCash)})로 추락하며 흑자도산합니다(생존율 ${stressResult.baselineSurvivalRatePct}%).`,
      metricLabel: '현재 조건 생존율',
      metricValue: `${stressResult.baselineSurvivalRatePct}%`,
      tone: stressResult.baselineSurvivalRatePct >= 90 ? 'ok' : stressResult.baselineSurvivalRatePct >= 60 ? 'warn' : 'danger'
    },
    {
      round: 2,
      role: 'factory_architect',
      badge: 'ROUND 2 · 공장 설계자 반격 (3층 설비·운영 재설계)',
      title: best ? `최강 방어 설계안: [${best.name}]` : '현재 공장 구조 유지',
      detail: spatialChanges.length
        ? `3D 화장품 OEM 공장을 [${spatialChanges.join(' · ')}] 구조로 재설계하면 생존율이 ${stressResult.baselineSurvivalRatePct}% → ${best.survivalRatePct}%로 개선되고, 최악 10%(P10) 손익이 ${formatKrwMan(best.p10Profit)}로 방어됩니다.`
        : `현재 공장 구조가 테스트된 ${stressResult.defenseCount}개 전략 중 최상위 생존율(${best?.survivalRatePct ?? 100}%)을 기록했습니다.`,
      metricLabel: '방어 후 생존율',
      metricValue: `${best ? best.survivalRatePct : stressResult.baselineSurvivalRatePct}%`,
      tone: 'indigo'
    },
    {
      round: 3,
      role: 'decision_cliff',
      badge: 'ROUND 3 · 전체 경우의 수 & 의사결정 절벽',
      title: `현장 임계점: 일 ${stressResult.thresholds.dailyBepUnits}개 · 운전자본 ${formatKrwMan(stressResult.thresholds.requiredCashFor90Pct)} · DSO ${stressResult.thresholds.maxSafeDso}일`,
      detail: `총 ${stressResult.totalCases}개 경우의 수를 코드 엔진으로 전수 검증한 결과, 최악 위기 최저 현금이 ${formatKrwMan(beforeWorstRun.minCash)} → ${formatKrwMan(afterWorstRun.minCash)}로 방어됩니다. 아래 경우의 수 히트맵에서 원하는 조합을 클릭해 3D로 확인하세요.`,
      metricLabel: '검증 경우의 수',
      metricValue: `${stressResult.totalCases}개 케이스`,
      tone: 'ok'
    }
  ];
}

/**
 * 경영자 의사결정용 전체 금액 환산(KRW) 엔진:
 * 1) 월간·연간 5대 운영 손실(누수) 금액표
 * 2) 핵심 운영 레버 1칸 변경 시 월간 금액 민감도
 * 3) 5대 운영·투자 의사결정별 ROI / 순이익 증감 / 유동성 효과 비교표
 */
export function computeExecutiveFinancialValuation(rawConfig, crisis = null, horizonDays = 90) {
  const cfg = normalizeFactoryConfig(rawConfig);
  const c = crisis || FACTORY_CRISES[0];
  const months = horizonDays / 30;
  const baseSim = simulateFactory(cfg, c, horizonDays);

  // 1. 5대 운영 누수(돈이 새는 곳) 월간·연간 금액 환산
  // 1) 설비 OEE 비가동·세척(CIP) 손실: OEE 95% 기준 대비 놓친 영업이익 + 유휴 고정비 손실
  const idealOeeSim = simulateFactory({ ...cfg, oeePct: 95 }, c, horizonDays);
  const oeeOpportunityMonthly = Math.max(0, idealOeeSim.monthlyOperatingProfit - baseSim.monthlyOperatingProfit);
  const idleRatio = Math.max(0, (85 - baseSim.effOeePct) / 100);
  const idleFixedBurnMonthly = Math.round((cfg.monthlyFixedCost + getDailyLaborCost(cfg) * WORKING_DAYS_PER_MONTH) * idleRatio * 0.45);
  const oeeLossMonthly = Math.max(oeeOpportunityMonthly, idleFixedBurnMonthly);

  // 2) 불량·폐기 원가 손실: 불량품에 투입된 원부자재 폐기액 + 불량 0% 대비 이익 차이
  const effMaterial = cfg.materialCost * (c.materialMult ?? 1.0);
  const scrapDirectMonthly = Math.round((baseSim.totalScrap * effMaterial) / months);
  const zeroDefectSim = simulateFactory({ ...cfg, defectPct: 0 }, c, horizonDays);
  const scrapLossMonthly = Math.max(scrapDirectMonthly, Math.max(0, zeroDefectSim.monthlyOperatingProfit - baseSim.monthlyOperatingProfit));

  // 3) 납기 지연 패널티·긴급 외주비 손실
  const latePenaltyMonthly = Math.round(baseSim.totalLatePenalty / months);

  // 4) 하역 도크 체선료·긴급 용차비 손실
  const demurrageMonthly = Math.round(baseSim.totalDockDemurrage / months);

  // 5) 운전자본(DSO - DPO) 묶인 현금 & 연 6% 조달 금융비용 환산
  const netCccDays = Math.max(0, baseSim.effDso - baseSim.effDpo);
  const dailyRev = baseSim.monthlyRevenue / 30;
  const workingCapitalTiedUp = Math.round(dailyRev * netCccDays);
  const workingCapitalInterestMonthly = Math.round((workingCapitalTiedUp * 0.06) / 12);

  const leakages = [
    {
      id: 'oee_loss',
      label: '설비 비가동·CIP 세척 손실',
      metric: `유효 OEE ${baseSim.effOeePct}% (목표 85% 대비)`,
      monthlyWon: oeeLossMonthly,
      annualWon: oeeLossMonthly * 12,
      actionHint: 'CIP 고속세척·예방보전 도입'
    },
    {
      id: 'scrap_loss',
      label: '공정 불량·용기/원료 폐기 손실',
      metric: `불량률 ${baseSim.effDefectPct}% (90일 ${baseSim.totalScrap.toLocaleString('ko-KR')}EA 폐기)`,
      monthlyWon: scrapLossMonthly,
      annualWon: scrapLossMonthly * 12,
      actionHint: '비전·이물 AOI 광학검사 자동화'
    },
    {
      id: 'late_penalty',
      label: '납기 지연 패널티·긴급 외주비',
      metric: `수주 충족률 ${baseSim.fillRatePct}%`,
      monthlyWon: latePenaltyMonthly,
      annualWon: latePenaltyMonthly * 12,
      actionHint: '충진 3라인 증설 또는 교대제 확대'
    },
    {
      id: 'dock_demurrage',
      label: '하역 도크 체선·긴급 용차비',
      metric: `하역 부하율 ${baseSim.dockUtilPct}% (${cfg.dockBays}베이)`,
      monthlyWon: demurrageMonthly,
      annualWon: demurrageMonthly * 12,
      actionHint: '입출고 하역 도크 베이 증설'
    },
    {
      id: 'wc_finance',
      label: '운전자본 묶임 금융비용 (연 6%)',
      metric: `묶인 현금 ${formatKrwMan(workingCapitalTiedUp)} (CCC ${netCccDays}일)`,
      monthlyWon: workingCapitalInterestMonthly,
      annualWon: workingCapitalInterestMonthly * 12,
      actionHint: '브랜드사 선금·DSO 결제일 단축'
    }
  ];

  const totalMonthlyLeakage = leakages.reduce((acc, x) => acc + x.monthlyWon, 0);
  const totalAnnualLeakage = totalMonthlyLeakage * 12;

  // 2. 핵심 운영 레버 1단위 변경 시 월간 금액 민감도 (실제 시뮬레이션 델타)
  const simOeePlus1 = simulateFactory({ ...cfg, oeePct: Math.min(98, cfg.oeePct + 1) }, c, horizonDays);
  const simDefMinus1 = simulateFactory({ ...cfg, defectPct: Math.max(0, Number((cfg.defectPct - 1).toFixed(1))) }, c, horizonDays);
  const simMatMinus500 = simulateFactory({ ...cfg, materialCost: Math.max(0, cfg.materialCost - 500) }, c, horizonDays);
  const simPricePlus500 = simulateFactory({ ...cfg, unitPrice: cfg.unitPrice + 500 }, c, horizonDays);
  const simDsoMinus5 = simulateFactory({ ...cfg, dsoDays: Math.max(0, cfg.dsoDays - 5) }, c, horizonDays);

  const leverValues = [
    {
      label: '설비 OEE +1%p 개선',
      monthlyWon: simOeePlus1.monthlyOperatingProfit - baseSim.monthlyOperatingProfit,
      type: 'profit',
      note: '병목 시 매출 증가 · 여유 시 인건비/고정비 효율화'
    },
    {
      label: '불량률 -1%p 감축',
      monthlyWon: simDefMinus1.monthlyOperatingProfit - baseSim.monthlyOperatingProfit,
      type: 'profit',
      note: '원부자재 폐기 절감 + 양품 출하 증가'
    },
    {
      label: '원료·용기 원가 -500원 절감',
      monthlyWon: simMatMinus500.monthlyOperatingProfit - baseSim.monthlyOperatingProfit,
      type: 'profit',
      note: '공급사 복수화·대량 발주 단가 협상 효과'
    },
    {
      label: '납품단가 +500원 인상',
      monthlyWon: simPricePlus500.monthlyOperatingProfit - baseSim.monthlyOperatingProfit,
      type: 'profit',
      note: '원가연동 계약·프리미엄 제형 단가 반영'
    },
    {
      label: '결제일 DSO -5일 단축',
      monthlyWon: simDsoMinus5.minCash - baseSim.minCash,
      type: 'cash',
      note: '즉시 추가 확보되는 운전자본(최저 현금 개선)'
    }
  ];

  // 3. 5대 경영자 운영 의사결정 ROI · 순이익 비교표
  const bestAltShift = cfg.shiftHours === 8 ? 16 : cfg.shiftHours === 16 ? 8 : 16;
  const shiftLabel = bestAltShift === 16 ? '2교대(16h) 확대' : '1교대(8h) 축소';
  const shiftDeltaCost = (getDailyLaborCost({ ...cfg, shiftHours: bestAltShift }) - getDailyLaborCost(cfg)) * WORKING_DAYS_PER_MONTH;

  const candidates = [
    {
      id: 'dec_cip_aoi',
      title: 'CIP 고속세척 + 비전 AOI 자동화',
      desc: 'OEE +8%p, 불량률 -1.2%p (월 투자·유지비 220만원)',
      monthlyInvest: 2200000,
      patch: {
        oeePct: Math.min(95, cfg.oeePct + 8),
        defectPct: Math.max(0.4, Number((cfg.defectPct - 1.2).toFixed(1))),
        aoiUpgrade: true,
        tpmActive: true,
        extraMonthlyOpex: cfg.extraMonthlyOpex + 2200000
      }
    },
    {
      id: 'dec_line3_dock',
      title: '충진 3라인 + 하역 도크 1베이 증설',
      desc: '시간당 충진능력 +25%, 도크 +1베이 (월 리스·유지비 350만원)',
      monthlyInvest: 3500000,
      patch: {
        hourlyRate: Math.round(cfg.hourlyRate * 1.25),
        oeePct: Math.min(95, cfg.oeePct + 4),
        defectPct: Math.max(0.4, Number((cfg.defectPct - 0.8).toFixed(1))),
        assemblyLines: 3,
        aoiUpgrade: true,
        dockBays: Math.min(6, cfg.dockBays + 1),
        extraMonthlyOpex: cfg.extraMonthlyOpex + 3500000
      }
    },
    {
      id: 'dec_shift',
      title: `공장 교대제 ${shiftLabel}`,
      desc: `일 가동시간 ${cfg.shiftHours}h → ${bestAltShift}h (월 인건비 ${shiftDeltaCost >= 0 ? '+' : ''}${formatKrwMan(shiftDeltaCost)})`,
      monthlyInvest: Math.max(0, shiftDeltaCost),
      patch: { shiftHours: bestAltShift }
    },
    {
      id: 'dec_dso_cut',
      title: '브랜드사 선금·DSO 15일 단축',
      desc: `결제일 ${cfg.dsoDays}일 → ${Math.max(7, cfg.dsoDays - 15)}일 (조기결제 할인 1.5% 반영)`,
      monthlyInvest: Math.round(baseSim.monthlyRevenue * 0.015),
      patch: {
        dsoDays: Math.max(7, cfg.dsoDays - 15),
        unitPrice: Math.round(cfg.unitPrice * 0.985)
      }
    },
    {
      id: 'dec_price_up',
      title: '원부자재 연동 납품단가 +5% 협상',
      desc: `납품단가 ${formatKrwWon(cfg.unitPrice)} → ${formatKrwWon(Math.round(cfg.unitPrice * 1.05))}`,
      monthlyInvest: 0,
      patch: { unitPrice: Math.round(cfg.unitPrice * 1.05) }
    }
  ];

  const decisionCards = candidates.map((cand) => {
    const altSim = simulateFactory({ ...cfg, ...cand.patch }, c, horizonDays);
    const monthlyProfitDelta = altSim.monthlyOperatingProfit - baseSim.monthlyOperatingProfit;
    const annualProfitDelta = monthlyProfitDelta * 12;
    const cashDelta = altSim.minCash - baseSim.minCash;
    const rescuesBankruptcy = !baseSim.survived && altSim.survived;
    const roiPct = cand.monthlyInvest > 0
      ? Math.round((monthlyProfitDelta / cand.monthlyInvest) * 100)
      : (monthlyProfitDelta > 0 ? 999 : 0);

    let verdict = '보류·비추천';
    let tone = 'danger';
    if (rescuesBankruptcy) {
      verdict = '생존 필수 (파산 방어)';
      tone = 'ok';
    } else if (monthlyProfitDelta >= 3000000) {
      verdict = '적극 추천';
      tone = 'ok';
    } else if (monthlyProfitDelta > 0 || cashDelta >= 15000000) {
      verdict = cashDelta >= 15000000 && monthlyProfitDelta <= 0 ? '유동성 방어용' : '조건부 추천';
      tone = 'warn';
    }

    return {
      id: cand.id,
      title: cand.title,
      desc: cand.desc,
      monthlyInvest: cand.monthlyInvest,
      monthlyProfitDelta,
      annualProfitDelta,
      cashDelta,
      roiPct,
      rescuesBankruptcy,
      verdict,
      tone,
      patch: cand.patch
    };
  });

  return {
    baseMonthlyRevenue: baseSim.monthlyRevenue,
    baseMonthlyProfit: baseSim.monthlyOperatingProfit,
    baseAnnualProfit: baseSim.monthlyOperatingProfit * 12,
    workingCapitalTiedUp,
    totalMonthlyLeakage,
    totalAnnualLeakage,
    leakages,
    leverValues,
    decisionCards
  };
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
