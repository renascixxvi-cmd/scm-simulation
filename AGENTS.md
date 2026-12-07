# AGENTS.md — SCM SIMULATOR 3D 협업 가이드

이 문서는 `scm-simulation` 저장소에서 AI 에이전트와 개발자가 일관된 방식으로 협업하기 위한 기준을 정의합니다.

---

## 1. 프로젝트 개요 및 핵심 도메인

**SCM SIMULATOR 3D**는 5단계 공급망(Supply Chain)을 턴 단위로 시뮬레이션하고, Three.js 기반 3D 현장 및 KPI 대시보드로 시각화하는 웹 애플리케이션입니다.

### 5단계 공급망 구조
1. **01. 1차 공급자 (`SUPPLIER`)**: 외부 원자재(`RAW_IN`) 조달, MOQ 및 대량 구매 할인, 원자재 교란(통관 지연·일일 능력 제한·긴급 발송)
2. **02. 공장 (`FACTORY`)**: 원자재(`rmStock`) → 재공(`wip`) → 완제품 생산, OEE(가용률·성능·품질), 로트 크기/셋업 손실, 특근, **공정 오픈 모드(투입→가공→조립→검사→포장 5공정 라인)**
3. **03. 물류센터 DC (`DISTRIBUTOR`)**: 보관·분류, 크로스도킹(`crossDockRate`)
4. **04. 도매상 (`WHOLESALER`)**: 주기적 검토(`reviewPeriod`), 소분·배송
5. **05. 소매상 (`RETAILER`)**: 최종 소비자 수요(결정론/정규/포아송 분포, 시드 기반 난수), 결품 시 이탈(`lostSalesRate`) vs 이월(Backlog), POS 공유

### 핵심 아키텍처 원칙
- **`js/engine/`은 DOM과 Three.js에 의존하지 않는 순수 시뮬레이션 로직**을 유지합니다.
- 턴 진행 순서: `입고 → 소매 수요 발생 → 하류(소매)부터 상류(공급자) 순으로 출고·발주 → 비용 집계 → 이력 기록`
- `js/main.js`가 `advanceTurn()` 호출 후 3D 씬(`sceneRef.current.syncTurnState`)과 대시보드(`syncAllUI`)를 갱신합니다.

---

## 2. 기술 스택

- **언어 / 런타임**: Vanilla JavaScript (ES Modules), HTML5, CSS3
- **3D 렌더링**: Three.js `r128` (로컬 벤더 `vendor/three.r128.min.js`)
- **배포**: GitHub Pages (`main` 브랜치 루트 그대로 정적 서빙, 별도 빌드/번들러 없음)
- **검증 환경**: Node.js (회귀 검증 스크립트 실행용), Python 또는 `npx serve` (로컬 정적 서버)

---

## 3. 폴더 구조

```text
scm-simulation/
├── index.html                      # 메인 HTML, UI 레이아웃 및 Three.js CDN 로드
├── README.md                       # 프로젝트 소개 및 기본 실행 가이드
├── AGENTS.md                       # 협업 가이드 (현재 문서)
├── css/
│   └── style.css                   # 전체 스타일, 다크/야간 모드, 레이아웃
├── js/
│   ├── main.js                     # 진입점: 애니메이션 루프, 엔진-3D-UI 연결
│   ├── config.js                   # 모든 기본 상수, 노드 메타, 초기 메트릭, 파라미터
│   ├── engine/                     # 순수 시뮬레이션 엔진 (DOM/Three.js 비의존)
│   │   ├── simulation.js           # 전역 상태(simState), 초기화(initSim), 턴 진행(advanceTurn)
│   │   ├── demand.js               # 수요 시나리오(stable/step/seasonal/spike) 및 확률 분포
│   │   ├── rng.js                  # 시드 기반 PRNG (Mulberry32) 및 공정용 시드 파생
│   │   ├── policies.js             # 발주 정책(order-up-to, MOQ, 결품 이탈/이월 분기)
│   │   ├── kpi.js                  # 총비용, 충족률, 채찍효과(BWE), 공장 OEE 계산
│   │   └── process.js              # 공장 공정 오픈 모드 (5공정 라인, 고장/수리, 불량)
│   ├── scene3d/                    # Three.js 3D 씬 (모듈 분리)
│   │   ├── scene.js                # SupplyChain3D 오케스트레이터, 운송/렌더 루프
│   │   ├── materials.js            # 재질, 절차적 텍스처, 조명, 공통 메쉬 헬퍼
│   │   ├── siteAndExteriors.js     # 부지, 도로, 조경, 건물 외관, 원자재 터미널/온라인 허브
│   │   ├── interiors.js            # 컷어웨이 내부 구조 및 동적 재고 풀
│   │   └── labelsAndControls.js    # 플로팅 라벨, 야간 모드, 카메라 및 포인터 제어
│   └── ui/                         # DOM 제어 및 대시보드
│       ├── controls.js             # 헤더/인스펙터/슬라이더 이벤트 바인딩
│       ├── dashboard.js            # 전체 요약(CT) 대시보드, 인스펙터, 내부 카드 갱신
│       ├── charts.js               # Canvas 기반 꺾은선 차트 렌더링
│       ├── processPanel.js         # 공장 공정 오픈 모드 설정/상태 UI
│       ├── snapshots.js            # KPI 스냅샷 저장·비교 및 턴 이력 CSV 내보내기
│       ├── dom.js                  # DOM 헬퍼 및 토스트 메시지
│       └── sceneRef.js             # 3D 씬 인스턴스 공유 참조
├── vendor/
│   └── three.r128.min.js           # Three.js r128 로컬 번들 (오프라인/CDN 장애 대비)
├── tests/
│   └── engine.test.mjs             # Node 내장 테스트(node:test) 기반 엔진·스냅샷 단위 테스트
├── .github/workflows/
│   └── ci.yml                      # GitHub Actions CI (단위 테스트 + 회귀 검증)
├── scripts/
│   └── compare-process-off.mjs     # 공정 오픈 OFF 기준 19개 시나리오(80턴) 회귀 검증 스크립트
└── docs/
    └── specs/                      # 기능 설계 스펙 문서 (예: 01-확률적수요.md)
```

---

## 4. 설치 / 실행 / 빌드 / 테스트 명령어

### 설치
- 별도 npm 패키지 설치가 필요 없는 노빌드(No-build) 정적 웹 프로젝트입니다.

### 로컬 실행
ES 모듈을 사용하므로 `index.html`을 파일로 직접 열지 말고 로컬 정적 서버로 실행합니다.
```bash
# 방법 1: Python 내장 서버
python -m http.server 8000

# 방법 2: Node.js (npx)
npx serve
```
실행 후 브라우저에서 `http://localhost:8000` (또는 안내된 포트)에 접속합니다.

### 빌드
- 별도 빌드 단계가 없습니다. `main` 브랜치의 정적 파일이 그대로 GitHub Pages에 배포됩니다.

### 테스트 / 회귀 검증
엔진·스냅샷 단위 테스트와 19개 시나리오(80턴) 회귀 검증을 실행합니다.
```bash
# 1. 단위 테스트 (Node 내장 테스트 러너)
node --test tests/*.test.mjs

# 2. 기준 스냅샷 생성 및 비교 (diff_cases 0 확인)
node scripts/compare-process-off.mjs --write /tmp/golden.json
node scripts/compare-process-off.mjs --compare /tmp/golden.json
```
> **참고**: Node.js v22 이상에서는 `--experimental-default-type=module` 플래그 없이 `node scripts/compare-process-off.mjs`로 바로 실행해야 합니다.

---

## 5. 협업 규칙

1. **브랜치 전략**:
   - 모든 수정은 `main` 브랜치에 직접 커밋하지 않습니다.
   - 반드시 목적에 맞는 기능별 브랜치를 생성해 작업합니다. (예: `feat/...`, `fix/...`, `refactor/...`, `chore/...`)
2. **검증 필수**:
   - 코드 수정 후 반드시 빌드(정적 서빙 및 콘솔 에러 여부)와 테스트(시뮬레이션 회귀 스크립트 및 추가 테스트) 통과를 확인합니다.
3. **작업 결과 보고**:
   - 작업 완료 시 **변경 사항 요약**과 **테스트/검증 결과**를 반드시 **한국어**로 보고합니다.
4. **아키텍처 경계 준수**:
   - `js/engine/` 내부에는 DOM API(`document`, `window`)나 `THREE` 객체를 직접 참조하지 않습니다.
   - 새로운 기본값이나 튜닝 상수는 `js/config.js`에 집중 관리합니다.
