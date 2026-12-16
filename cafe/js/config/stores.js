/**
 * Realistic Korean Unmanned Cafe (e.g. Cafe Manwolgyeong style)
 * Configuration for 3 distinct store archetypes, menus (BOM), costs, and 3D layouts.
 * All coordinates are in meters (X: width, Z: depth), centered at (0, 0) per store.
 */

export const FINANCE_CONSTANTS = {
  VAT_RATE: 0.10,               // 10% Korean VAT included in menu price
  CARD_FEE_RATE: 0.015,         // 1.5% PG/Card merchant fee
  POWER_KRW_PER_KWH: 165,       // Commercial general electricity tariff (KRW/kWh)
  BASE_POWER_KW: 0.45,          // Base lighting, fridge, POS, router load
  SETTLEMENT_LAG_DAYS: 2,       // T+2 business day card settlement
  INITIAL_BANK_BALANCE: 14850000, // Starting operating account balance (KRW)
};

export const MENU_CATALOG = [
  {
    id: 'ice_americano',
    name: '아이스 아메리카노',
    price: 2000,
    bomCost: 430,
    prepSec: 28,
    uses: { beansG: 18, powderG: 0, cups: 1, iceKg: 0.18 },
    requiresIce: true,
    weight: 0.42,
  },
  {
    id: 'hot_americano',
    name: '핫 아메리카노',
    price: 1800,
    bomCost: 390,
    prepSec: 25,
    uses: { beansG: 18, powderG: 0, cups: 1, iceKg: 0 },
    requiresIce: false,
    weight: 0.16,
  },
  {
    id: 'ice_latte',
    name: '아이스 카페라떼',
    price: 2800,
    bomCost: 780,
    prepSec: 36,
    uses: { beansG: 18, powderG: 28, cups: 1, iceKg: 0.16 },
    requiresIce: true,
    weight: 0.18,
  },
  {
    id: 'vanilla_latte',
    name: '바닐라 라떼',
    price: 3200,
    bomCost: 890,
    prepSec: 38,
    uses: { beansG: 18, powderG: 36, cups: 1, iceKg: 0.16 },
    requiresIce: true,
    weight: 0.12,
  },
  {
    id: 'choco_ade',
    name: '초코·에이드류',
    price: 3000,
    bomCost: 820,
    prepSec: 32,
    uses: { beansG: 0, powderG: 42, cups: 1, iceKg: 0.18 },
    requiresIce: true,
    weight: 0.12,
  },
];

export const STORE_CONFIGS = [
  {
    id: 'store-1',
    code: '1호점',
    name: '강남역 오피스점',
    archetype: '오피스 역세권 · 소형 테이크아웃형',
    areaPyeong: 12,
    riskProfile: '피크타임 컵·얼음 급소진 및 키오스크 대기열 이탈',
    overviewOffset: { x: -12.5, z: 0 },
    dimensions: { width: 6.4, depth: 6.0, height: 3.0 },
    // Daily fixed cost (KRW/day): Rent 2.4M/mo + Rental 450k/mo + Security/Net 150k/mo => ~100,000/day
    dailyFixedCost: 100000,
    monthlyRent: 2400000,
    rentDueDay: 25,
    takeoutRatio: 0.82,
    unpaidLoiterProb: 0.03,
    avgStayMin: 12,
    // Hourly arrival multiplier (0..23)
    hourlyTraffic: [
      0.08, 0.05, 0.04, 0.04, 0.06, 0.15, 0.45, 1.35, 2.40, 1.85,
      1.15, 1.50, 2.55, 2.10, 1.25, 0.95, 0.80, 0.70, 0.55, 0.40,
      0.30, 0.22, 0.15, 0.10,
    ],
    inventoryMax: {
      beansG: 3600,    // ~200 shots
      powderG: 2400,
      cups: 180,
      iceKg: 26,
    },
    initialInventory: {
      beansG: 2350,
      powderG: 1620,
      cups: 94,
      iceKg: 13.5,
      trashPct: 38,
    },
    iceProductionKgPerHr: 3.2,
    hvacRatedKw: 2.2,
    layout: {
      door: { x: 0.6, z: 3.0, width: 1.4 },
      kiosk: { x: -1.6, z: 1.4 },
      counter: { x: -2.2, z: -0.9, w: 1.5, d: 3.4 },
      machines: [
        { id: 'cm-1a', label: '커피머신 A', x: -2.2, z: -1.7 },
        { id: 'cm-1b', label: '커피머신 B', x: -2.2, z: -0.4 },
      ],
      iceMaker: { id: 'ice-1', label: '제빙기', x: -2.2, z: 0.55 },
      trash: { id: 'trash-1', label: '스마트 쓰레기통', x: 2.4, z: 1.8 },
      hvac: { id: 'hvac-1', label: '천장형 냉난방기', x: 0.0, z: -0.8 },
      pickupPoint: { x: -0.9, z: -0.9 },
      queueAnchor: { x: -0.5, z: 1.4 },
      tables: [
        { type: 'bar', x: 2.55, z: -0.8, w: 0.6, d: 2.8 },
      ],
      seats: [
        { id: 's1-1', x: 2.0, z: -1.7, faceX: 2.6, faceZ: -1.7 },
        { id: 's1-2', x: 2.0, z: -0.8, faceX: 2.6, faceZ: -0.8 },
        { id: 's1-3', x: 2.0, z: 0.1, faceX: 2.6, faceZ: 0.1 },
      ],
    },
  },
  {
    id: 'store-2',
    code: '2호점',
    name: '신촌 대학가점',
    archetype: '대학가·학원가 · 중형 착석/카공형',
    areaPyeong: 24,
    riskProfile: '장기 체류, 실내 온도·CO2 급증, 냉방비 및 쓰레기통 조기 포화',
    overviewOffset: { x: 0, z: 0 },
    dimensions: { width: 9.6, depth: 7.6, height: 3.2 },
    // Rent 2.8M/mo + Rental 500k + Security/Net 180k => ~116,000/day
    dailyFixedCost: 116000,
    monthlyRent: 2800000,
    rentDueDay: 25,
    takeoutRatio: 0.26,
    unpaidLoiterProb: 0.12,
    avgStayMin: 75,
    hourlyTraffic: [
      0.30, 0.22, 0.15, 0.10, 0.08, 0.12, 0.25, 0.55, 0.90, 1.20,
      1.45, 1.65, 1.85, 2.15, 2.25, 2.30, 2.15, 1.95, 1.90, 2.05,
      1.85, 1.45, 0.95, 0.55,
    ],
    inventoryMax: {
      beansG: 4200,
      powderG: 3000,
      cups: 220,
      iceKg: 32,
    },
    initialInventory: {
      beansG: 2950,
      powderG: 2100,
      cups: 146,
      iceKg: 21.0,
      trashPct: 68,
    },
    iceProductionKgPerHr: 3.6,
    hvacRatedKw: 4.0,
    layout: {
      door: { x: -2.2, z: 3.8, width: 1.6 },
      kiosk: { x: -3.4, z: 1.6 },
      counter: { x: -3.8, z: -1.2, w: 1.5, d: 3.8 },
      machines: [
        { id: 'cm-2a', label: '커피머신 A', x: -3.8, z: -2.2 },
        { id: 'cm-2b', label: '커피머신 B', x: -3.8, z: -0.9 },
      ],
      iceMaker: { id: 'ice-2', label: '제빙기', x: -3.8, z: 0.2 },
      trash: { id: 'trash-2', label: '스마트 쓰레기통', x: -0.9, z: 2.8 },
      hvac: { id: 'hvac-2', label: '시스템 냉난방기', x: 0.8, z: -0.4 },
      pickupPoint: { x: -2.5, z: -1.1 },
      queueAnchor: { x: -2.2, z: 1.6 },
      tables: [
        // Window bar on right wall
        { type: 'bar', x: 4.15, z: -0.4, w: 0.65, d: 5.2 },
        // Two 2-person tables center-front
        { type: 'small', x: 0.4, z: 1.4, w: 0.85, d: 0.85 },
        { type: 'small', x: 2.1, z: 1.4, w: 0.85, d: 0.85 },
        // Two 2-person tables center-back
        { type: 'small', x: 0.4, z: -0.8, w: 0.85, d: 0.85 },
        { type: 'small', x: 2.1, z: -0.8, w: 0.85, d: 0.85 },
        // Group table back
        { type: 'group', x: 1.25, z: -2.7, w: 2.2, d: 1.0 },
      ],
      seats: [
        // Window bar seats (4)
        { id: 's2-b1', x: 3.55, z: -2.2, faceX: 4.2, faceZ: -2.2 },
        { id: 's2-b2', x: 3.55, z: -1.0, faceX: 4.2, faceZ: -1.0 },
        { id: 's2-b3', x: 3.55, z: 0.2, faceX: 4.2, faceZ: 0.2 },
        { id: 's2-b4', x: 3.55, z: 1.4, faceX: 4.2, faceZ: 1.4 },
        // 2-person tables (8)
        { id: 's2-t1a', x: 0.4, z: 2.1, faceX: 0.4, faceZ: 1.4 },
        { id: 's2-t1b', x: 0.4, z: 0.7, faceX: 0.4, faceZ: 1.4 },
        { id: 's2-t2a', x: 2.1, z: 2.1, faceX: 2.1, faceZ: 1.4 },
        { id: 's2-t2b', x: 2.1, z: 0.7, faceX: 2.1, faceZ: 1.4 },
        { id: 's2-t3a', x: 0.4, z: -0.1, faceX: 0.4, faceZ: -0.8 },
        { id: 's2-t3b', x: 0.4, z: -1.5, faceX: 0.4, faceZ: -0.8 },
        { id: 's2-t4a', x: 2.1, z: -0.1, faceX: 2.1, faceZ: -0.8 },
        { id: 's2-t4b', x: 2.1, z: -1.5, faceX: 2.1, faceZ: -0.8 },
        // Group table (4)
        { id: 's2-g1', x: 0.7, z: -2.0, faceX: 0.7, faceZ: -2.7 },
        { id: 's2-g2', x: 1.8, z: -2.0, faceX: 1.8, faceZ: -2.7 },
        { id: 's2-g3', x: 0.7, z: -3.4, faceX: 0.7, faceZ: -2.7 },
        { id: 's2-g4', x: 1.8, z: -3.4, faceX: 1.8, faceZ: -2.7 },
      ],
    },
  },
  {
    id: 'store-3',
    code: '3호점',
    name: '래미안 단지점',
    archetype: '아파트 단지 · 중소형 혼합형',
    areaPyeong: 16,
    riskProfile: '고정비 대비 수익 방어, 심야 비구매 체류 및 공조 전력 낭비',
    overviewOffset: { x: 13.0, z: 0 },
    dimensions: { width: 5.0, depth: 10.4, height: 3.0 },
    // Rent 1.45M/mo + Rental 320k + Security/Net 140k => ~64,000/day
    dailyFixedCost: 64000,
    monthlyRent: 1450000,
    rentDueDay: 25,
    takeoutRatio: 0.52,
    unpaidLoiterProb: 0.18,
    avgStayMin: 38,
    hourlyTraffic: [
      0.18, 0.14, 0.10, 0.08, 0.08, 0.12, 0.25, 0.55, 0.90, 1.05,
      1.10, 1.00, 0.95, 1.15, 1.25, 1.15, 0.95, 0.85, 0.75, 0.65,
      0.55, 0.45, 0.35, 0.25,
    ],
    inventoryMax: {
      beansG: 3000,
      powderG: 2000,
      cups: 150,
      iceKg: 20,
    },
    initialInventory: {
      beansG: 2420,
      powderG: 1650,
      cups: 118,
      iceKg: 16.2,
      trashPct: 29,
    },
    iceProductionKgPerHr: 2.4,
    hvacRatedKw: 2.8,
    layout: {
      door: { x: 0.0, z: 5.2, width: 1.4 },
      kiosk: { x: -1.5, z: 3.2 },
      counter: { x: -1.6, z: 0.5, w: 1.4, d: 3.2 },
      machines: [
        { id: 'cm-3a', label: '커피머신 A', x: -1.6, z: -0.2 },
      ],
      iceMaker: { id: 'ice-3', label: '제빙기', x: -1.6, z: 1.2 },
      trash: { id: 'trash-3', label: '스마트 쓰레기통', x: 1.7, z: 3.8 },
      hvac: { id: 'hvac-3', label: '천장형 냉난방기', x: 0.0, z: -1.8 },
      pickupPoint: { x: -0.4, z: 0.5 },
      queueAnchor: { x: -0.4, z: 3.2 },
      tables: [
        { type: 'small', x: 1.2, z: 0.8, w: 0.85, d: 0.85 },
        { type: 'small', x: 1.2, z: -1.8, w: 0.85, d: 0.85 },
        { type: 'small', x: -1.1, z: -3.2, w: 0.85, d: 0.85 },
        { type: 'small', x: 1.2, z: -3.8, w: 0.85, d: 0.85 },
      ],
      seats: [
        { id: 's3-1', x: 1.2, z: 1.5, faceX: 1.2, faceZ: 0.8 },
        { id: 's3-2', x: 1.2, z: 0.1, faceX: 1.2, faceZ: 0.8 },
        { id: 's3-3', x: 1.2, z: -1.1, faceX: 1.2, faceZ: -1.8 },
        { id: 's3-4', x: 1.2, z: -2.5, faceX: 1.2, faceZ: -1.8 },
        { id: 's3-5', x: -1.1, z: -2.5, faceX: -1.1, faceZ: -3.2 },
        { id: 's3-6', x: 1.2, z: -4.5, faceX: 1.2, faceZ: -3.8 },
      ],
    },
  },
];

export const SCHEDULED_OUTFLOWS = [
  { id: 'out-beans', label: '원두·파우더 정기 발주', daysFromNow: 1, amount: 1180000 },
  { id: 'out-cup', label: '일회용 컵·리드 납품', daysFromNow: 3, amount: 540000 },
  { id: 'out-power', label: '3개 지점 전기요금 자동이체', daysFromNow: 5, amount: 920000 },
  { id: 'out-rent', label: '3개 지점 월 임대료 정산', daysFromNow: 9, amount: 6650000 },
];
