# SCM SIMULATOR 3D

5단계 공급망을 턴마다 진행하는 시뮬레이션입니다. 순서는 1차 공급자, 공장, 물류센터(DC), 도매상, 소매상입니다. 각 단계는 order-up-to(기준재고)로 발주하고, 화면에는 총비용, 충족률, 채찍효과, 공장 OEE가 나옵니다. 같은 숫자는 Three.js로 그린 3D 현장에도 반영됩니다.

GitHub Pages는 빌드 없이 이 저장소의 `main` 루트를 그대로 제공합니다.  
https://renascixxvi-cmd.github.io/scm-simulation/

## 로컬에서 실행

스크립트가 ES 모듈이라, `index.html`을 파일로 직접 열면 동작하지 않습니다. 저장소 루트에서 정적 서버를 띄웁니다.

```bash
npx serve
```

또는

```bash
python -m http.server 8000
```

브라우저에서 안내된 주소(예: http://localhost:8000)를 엽니다.

## 어디를 고치면 되는지

| 바꾸려는 것 | 파일 |
| --- | --- |
| 기본 숫자 (리드타임, 안전재고, 비용, 시나리오 진폭) | `js/config.js` |
| 소비자 수요 시나리오와 확률 수요 | `js/engine/demand.js` |
| 시드 난수 (수요 전용) | `js/engine/rng.js` |
| 발주 정책 (order-up-to, MOQ, 이탈/이월) | `js/engine/policies.js` |
| 총비용, 충족률, 채찍효과, OEE | `js/engine/kpi.js` |
| 한 턴의 입고·생산·출고 순서 | `js/engine/simulation.js` |
| 버튼, 인스펙터, 전체 요약 대시보드 | `js/ui/` |
| 꺾은선 차트 | `js/ui/charts.js` |
| 3D 건물, 컷어웨이, 트럭, 카메라 | `js/scene3d/scene.js` |
| 색, 간격, 레이아웃 | `css/style.css` |
| 화면에 있는 요소와 id | `index.html` |
| 턴이 끝난 뒤 3D와 대시보드를 같이 갱신하는 연결 | `js/main.js` |
| 다음에 넣을 기능의 스펙 | `docs/specs/` |

`js/engine`은 화면을 직접 고치지 않습니다. `advanceTurn()`이 상태만 바꾸고, `js/main.js`가 그 다음 3D 장면과 대시보드를 갱신합니다. 새 지표를 넣을 때는 엔진에서 숫자를 만들고, 그 숫자를 읽는 쪽만 `js/ui`에 추가하면 됩니다.

수요 시나리오를 추가할 때는 `js/engine/demand.js`의 분기와 `index.html`의 시나리오 선택지를 같이 맞춥니다. 시드·변동계수·분포의 기본값은 `js/config.js`에 있고, CV 0인 정규분포는 기존 결정론 수요와 같습니다.
