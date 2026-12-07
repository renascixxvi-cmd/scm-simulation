// 업종별 공장 내부 전용 3D 설비 세트 및 고유 메커니즘 애니메이션
// - global_import: 컨테이너 호이스트 / X-Ray 통관 터널 / 라벨 어플리케이터 / 세관 차단바 / 회전 래핑 턴테이블
// - coldchain:     워터 샤워 세척터널 / 광학 에어젯 선별 / 위생 커팅 테이블 / 적외선 냉기 팬 / 아이스팩 보냉실러
// - b2b_mto:       FOUP 웨이퍼 로드포트 / EUV 자외선 노광 챔버 / 2축 갠트리 픽앤플레이스 / 프로브 핀 / 진공 돔 챔버
// - d2c:           수직 자동창고(VLM) / 듀얼 고속 사출 / 델타 피킹 로봇 / 360° 바코드 스캔큐브 / 자동 송장·출고슈트

const THREE = globalThis.THREE;

const STAGE_XS = [-2.4, -1.2, 0.0, 1.2, 2.4];

export function buildIndustryMachineSets(parentGroup, addEdges) {
  const sets = {
    global_import: new THREE.Group(),
    coldchain: new THREE.Group(),
    b2b_mto: new THREE.Group(),
    d2c: new THREE.Group()
  };
  const animRefs = {
    global_import: {},
    coldchain: {},
    b2b_mto: {},
    d2c: {}
  };

  Object.values(sets).forEach((grp) => {
    grp.visible = false;
    parentGroup.add(grp);
  });

  const steelMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.65, roughness: 0.3 });
  const silverMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.72, roughness: 0.22 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.3 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.38 });

  // =========================================================================
  // 1. GLOBAL IMPORT — 보세·통관 X-Ray 허브
  // =========================================================================
  {
    const g = sets.global_import;
    const a = animRefs.global_import;

    // 01 하역입고: 컨테이너 도크 프레임 + 왕복 오버헤드 미니 호이스트 크레인
    const x0 = STAGE_XS[0];
    const dockMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 });
    [-0.45, 0.45].forEach((ox) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.10, 1.35, 0.10), dockMat);
      post.position.set(x0 + ox, 0.92, -1.15);
      g.add(post);
    });
    const beam = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.12, 1.65), dockMat);
    beam.position.set(x0, 1.58, -0.45);
    const hoist = new THREE.Group();
    hoist.position.set(x0, 1.44, -0.45);
    const hBox = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.32), darkMat);
    const hCable = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.48, 0.04), steelMat);
    hCable.position.y = -0.26;
    const hCrate = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.24, 0.34),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.5 })
    );
    hCrate.position.y = -0.56;
    hoist.add(hBox, hCable, hCrate);
    g.add(beam, hoist);
    a.hoist = hoist;

    // 02 X-Ray통관: 납차폐 어두운 X-Ray 터널 + 내부 청록 스캔 링 + 모니터 콘솔
    const x1 = STAGE_XS[1];
    const tunnel = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.96, 1.02), darkMat);
    tunnel.position.set(x1, 0.96, 0.22);
    addEdges(tunnel, 0.35);
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.98, 0.10, 1.04),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 })
    );
    stripe.position.set(x1, 1.42, 0.22);
    const xrayBeamMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee, transparent: true, opacity: 0.55, side: THREE.DoubleSide
    });
    const xrayRing = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.72), xrayBeamMat);
    xrayRing.rotation.y = Math.PI / 2;
    xrayRing.position.set(x1, 0.92, 0.22);
    // Operator X-Ray monitor console behind tunnel
    const consoleBody = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.84, 0.55), whiteMat);
    consoleBody.position.set(x1, 0.66, -1.18);
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.56, 0.34),
      new THREE.MeshBasicMaterial({ color: 0x06b6d4 })
    );
    screen.position.set(x1, 1.15, -0.92);
    screen.rotation.x = -0.35;
    g.add(tunnel, stripe, xrayRing, consoleBody, screen);
    a.xrayRing = xrayRing;
    a.xrayBeamMat = xrayBeamMat;

    // 03 라벨·분류: 고속 자동 라벨 프린터 브릿지 + 상하 스탬핑 어플리케이터
    const x2 = STAGE_XS[2];
    const lblBase = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.88, 0.68), new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.4 }));
    lblBase.position.set(x2, 0.68, -1.15);
    addEdges(lblBase, 0.3);
    const lblArm = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 1.38), steelMat);
    lblArm.position.set(x2, 1.24, -0.45);
    const stampHead = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.32, 0.26),
      new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.35 })
    );
    stampHead.position.set(x2, 1.04, 0.22);
    g.add(lblBase, lblArm, stampHead);
    a.stampHead = stampHead;

    // 04 세관검수: 세관 부스 + 상하 개폐식 차단바(Barrier Arm) + 리젝트 슈트
    const x3 = STAGE_XS[3];
    const booth = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.12, 0.68), whiteMat);
    booth.position.set(x3, 0.80, -1.15);
    addEdges(booth, 0.3);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.12, 0.76), new THREE.MeshStandardMaterial({ color: 0x1d4ed8 }));
    roof.position.set(x3, 1.40, -1.15);
    const gatePivot = new THREE.Group();
    gatePivot.position.set(x3, 0.72, -0.25);
    const barrier = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.08, 0.92),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35 })
    );
    barrier.position.z = 0.46;
    gatePivot.add(barrier);
    g.add(booth, roof, gatePivot);
    a.gatePivot = gatePivot;

    // 05 국내출고: 회전 래핑 턴테이블 + 회전 래핑 암
    const x4 = STAGE_XS[4];
    const turnBase = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.58, 0.16, 16), darkMat);
    turnBase.position.set(x4, 0.32, -1.05);
    const turntable = new THREE.Group();
    turntable.position.set(x4, 0.44, -1.05);
    const palLoad = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.54, 0.62), new THREE.MeshStandardMaterial({ color: 0xd6b07c, roughness: 0.7 }));
    palLoad.position.y = 0.27;
    const wrapRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.46, 0.03, 8, 20),
      new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.75 })
    );
    wrapRing.rotation.x = Math.PI / 2;
    wrapRing.position.y = 0.32;
    turntable.add(palLoad, wrapRing);
    g.add(turnBase, turntable);
    a.turntable = turntable;
  }

  // =========================================================================
  // 2. COLDCHAIN — 신선·콜드체인 세척·선별·보냉 라인
  // =========================================================================
  {
    const g = sets.coldchain;
    const a = animRefs.coldchain;

    // 01 원물세척: 스테인리스 워터 샤워 터널 + 반투명 워터 커튼
    const x0 = STAGE_XS[0];
    const washArch = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.92, 0.96), silverMat);
    washArch.position.set(x0, 0.94, 0.22);
    addEdges(washArch, 0.28);
    const waterMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8, transparent: true, opacity: 0.45, side: THREE.DoubleSide
    });
    const waterCurtain = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.48), waterMat);
    waterCurtain.position.set(x0, 0.80, 0.66);
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.95, 14), new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.3 }));
    tank.position.set(x0, 0.72, -1.15);
    g.add(washArch, waterCurtain, tank);
    a.waterMat = waterMat;

    // 02 신선선별: 광학 컬러 선별 브릿지 + 고속 좌우 에어젯 푸셔
    const x1 = STAGE_XS[1];
    const sortBody = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.95, 0.74), new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.38 }));
    sortBody.position.set(x1, 0.72, -1.15);
    addEdges(sortBody, 0.28);
    const pusher = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.14, 0.68), new THREE.MeshStandardMaterial({ color: 0x38bdf8 }));
    pusher.position.set(x1, 0.78, -0.35);
    g.add(sortBody, pusher);
    a.pusher = pusher;

    // 03 소분가공: 위생 스테인리스 커팅 브릿지 + 상하 커팅 블레이드
    const x2 = STAGE_XS[2];
    const cutTable = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.72, 0.78), silverMat);
    cutTable.position.set(x2, 0.60, -1.15);
    addEdges(cutTable, 0.25);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.08, 0.14), new THREE.MeshStandardMaterial({ color: 0x06b6d4, metalness: 0.7, roughness: 0.2 }));
    blade.position.set(x2, 1.02, 0.22);
    g.add(cutTable, blade);
    a.blade = blade;

    // 04 콜드체크: 적외선 온도 아치 + 회전하는 대형 냉기 블로워 팬 2기
    const x3 = STAGE_XS[3];
    const coldArch = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.15, 1.12), new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.3 }));
    coldArch.position.set(x3, 0.85, 0.22);
    const fanUnit = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.72, 0.56), whiteMat);
    fanUnit.position.set(x3, 0.84, -1.18);
    addEdges(fanUnit, 0.28);
    const fans = [];
    [-0.24, 0.24].forEach((ox) => {
      const f = new THREE.Group();
      f.position.set(x3 + ox, 0.88, -0.88);
      const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 0.04), steelMat);
      const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.32, 0.04), steelMat);
      f.add(b1, b2);
      g.add(f);
      fans.push(f);
    });
    g.add(coldArch, fanUnit);
    a.fans = fans;

    // 05 보냉포장: 아이스팩 투입 호퍼 + 화이트 스티로폼 보냉박스 실러
    const x4 = STAGE_XS[4];
    const coolerTunnel = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.88, 0.96), new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.4 }));
    coolerTunnel.position.set(x4, 0.90, 0.22);
    addEdges(coolerTunnel, 0.28);
    const iceDrop = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.28), new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.35 }));
    iceDrop.position.set(x4, 1.48, 0.22);
    g.add(coolerTunnel, iceDrop);
    a.iceDrop = iceDrop;
  }

  // =========================================================================
  // 3. B2B MTO — 반도체 클린룸 팹 (Wafer Fab)
  // =========================================================================
  {
    const g = sets.b2b_mto;
    const a = animRefs.b2b_mto;

    // 01 웨이퍼: FOUP 카세트 로드포트 + 수평 슬라이드 트랜스퍼 암
    const x0 = STAGE_XS[0];
    const foup = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.05, 0.72), whiteMat);
    foup.position.set(x0, 0.76, -1.15);
    addEdges(foup, 0.3);
    const waferSlide = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.04, 16), new THREE.MeshStandardMaterial({ color: 0x6366f1, metalness: 0.85, roughness: 0.15 }));
    waferSlide.position.set(x0, 0.78, -0.35);
    g.add(foup, waferSlide);
    a.waferSlide = waferSlide;

    // 02 노광·식각: 대형 실버 EUV 노광 챔버 + 내부 자외선(보라) 레이저 펄스 링
    const x1 = STAGE_XS[1];
    const euvBody = new THREE.Mesh(new THREE.BoxGeometry(0.96, 1.38, 1.02), silverMat);
    euvBody.position.set(x1, 0.93, -1.10);
    addEdges(euvBody, 0.35);
    const euvLens = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.55, 16), darkMat);
    euvLens.position.set(x1, 1.24, 0.22);
    const uvMat = new THREE.MeshBasicMaterial({ color: 0xa855f7, transparent: true, opacity: 0.65, side: THREE.DoubleSide });
    const uvRing = new THREE.Mesh(new THREE.RingGeometry(0.10, 0.28, 20), uvMat);
    uvRing.rotation.x = -Math.PI / 2;
    uvRing.position.set(x1, 0.76, 0.22);
    g.add(euvBody, euvLens, uvRing);
    a.uvRing = uvRing;
    a.uvMat = uvMat;

    // 03 패키징: 초정밀 2축 갠트리 픽앤플레이스 헤드
    const x2 = STAGE_XS[2];
    const gantryFrame = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.12, 1.55), silverMat);
    gantryFrame.position.set(x2, 1.42, -0.45);
    const pnpHead = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.42, 0.24), new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.5, roughness: 0.3 }));
    pnpHead.position.set(x2, 1.15, 0.22);
    g.add(gantryFrame, pnpHead);
    a.pnpHead = pnpHead;

    // 04 프로브: 웨이퍼 프로브 테스트 스테이션 + 상하 정밀 핀 헤드
    const x3 = STAGE_XS[3];
    const probeCab = new THREE.Mesh(new THREE.BoxGeometry(0.84, 1.08, 0.74), whiteMat);
    probeCab.position.set(x3, 0.78, -1.15);
    addEdges(probeCab, 0.3);
    const probePin = new THREE.Mesh(new THREE.ConeGeometry(0.20, 0.42, 12), new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.7, roughness: 0.2 }));
    probePin.rotation.x = Math.PI;
    probePin.position.set(x3, 1.12, 0.22);
    g.add(probeCab, probePin);
    a.probePin = probePin;

    // 05 진공실링: 상하 개폐 반투명 진공 유리 돔 챔버
    const x4 = STAGE_XS[4];
    const vacBase = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.48, 0.32, 16), darkMat);
    vacBase.position.set(x4, 0.40, -1.05);
    const vacDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.55, roughness: 0.15 })
    );
    vacDome.position.set(x4, 0.56, -1.05);
    g.add(vacBase, vacDome);
    a.vacDome = vacDome;
  }

  // =========================================================================
  // 4. D2C — 고속 자동화 풀필먼트 제작·패킹 라인
  // =========================================================================
  {
    const g = sets.d2c;
    const a = animRefs.d2c;

    // 01 원부자재: 수직 자동창고(VLM) 타워 + 고속 엘리베이터 셔틀
    const x0 = STAGE_XS[0];
    const tower = new THREE.Mesh(new THREE.BoxGeometry(0.84, 1.65, 0.76), new THREE.MeshStandardMaterial({ color: 0x312e81, roughness: 0.4 }));
    tower.position.set(x0, 1.06, -1.18);
    addEdges(tower, 0.3);
    const shuttle = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.14, 0.36), new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 0.4 }));
    shuttle.position.set(x0, 0.90, -0.62);
    g.add(tower, shuttle);
    a.shuttle = shuttle;

    // 02 고속성형: 듀얼 고속 사출/성형 유닛
    const x1 = STAGE_XS[1];
    const moldBase = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.96, 0.84), new THREE.MeshStandardMaterial({ color: 0x4f46e5, roughness: 0.38 }));
    moldBase.position.set(x1, 0.72, -1.15);
    addEdges(moldBase, 0.3);
    const moldSlide = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.42), new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.3 }));
    moldSlide.position.set(x1, 1.02, 0.22);
    g.add(moldBase, moldSlide);
    a.moldSlide = moldSlide;

    // 03 모듈조립: 천장형 고속 델타(Delta) 병렬 로봇
    const x2 = STAGE_XS[2];
    const deltaTop = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.14, 12), darkMat);
    deltaTop.position.set(x2, 1.56, 0.22);
    const deltaHead = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.10, 0.24, 10), new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.35 }));
    deltaHead.position.set(x2, 0.96, 0.22);
    g.add(deltaTop, deltaHead);
    a.deltaHead = deltaHead;

    // 04 자동검수: 360° 멀티앵글 바코드/비전 스캔 큐브
    const x3 = STAGE_XS[3];
    const cubeFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.76, 0.76, 0.88),
      new THREE.MeshStandardMaterial({ color: 0x6366f1, transparent: true, opacity: 0.35, roughness: 0.2 })
    );
    cubeFrame.position.set(x3, 0.96, 0.22);
    addEdges(cubeFrame, 0.65);
    const scanRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.03, 8, 20), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    scanRing.position.set(x3, 0.96, 0.22);
    g.add(cubeFrame, scanRing);
    a.scanRing = scanRing;

    // 05 택배포장: 자동 택배 실러 + 고속 출고 패킹 데크
    const x4 = STAGE_XS[4];
    const parcelBox = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.88, 0.92), new THREE.MeshStandardMaterial({ color: 0x4f46e5, roughness: 0.38 }));
    parcelBox.position.set(x4, 0.90, 0.22);
    addEdges(parcelBox, 0.3);
    const labelBar = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.08, 0.12), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    labelBar.position.set(x4, 1.40, 0.22);
    g.add(parcelBox, labelBar);
    a.labelBar = labelBar;
  }

  return { sets, animRefs };
}

export function animateIndustryMachineSet(modelId, animRefs, timeSec, dt, stageSpeed) {
  const a = animRefs[modelId];
  if (!a) return;

  if (modelId === 'global_import') {
    if (a.hoist) a.hoist.position.z = -0.55 + Math.sin(timeSec * 2.2 * stageSpeed(0)) * 0.42;
    if (a.xrayRing) {
      a.xrayRing.position.x = STAGE_XS[1] + Math.sin(timeSec * 3.8 * stageSpeed(1)) * 0.36;
      a.xrayBeamMat.opacity = stageSpeed(1) > 0 ? (0.35 + 0.3 * Math.sin(timeSec * 10)) : 0.08;
    }
    if (a.stampHead) {
      const s = Math.pow(0.5 + 0.5 * Math.sin(timeSec * 6.0 * stageSpeed(2)), 4);
      a.stampHead.position.y = 1.06 - s * 0.24;
    }
    if (a.gatePivot) {
      const open = stageSpeed(3) > 0 ? (0.45 + 0.45 * Math.sin(timeSec * 2.4 * stageSpeed(3))) : 0;
      a.gatePivot.rotation.x = -open * 1.1;
    }
    if (a.turntable) {
      a.turntable.rotation.y += dt * 2.6 * stageSpeed(4);
    }
  } else if (modelId === 'coldchain') {
    if (a.waterMat) a.waterMat.opacity = stageSpeed(0) > 0 ? (0.28 + 0.26 * Math.sin(timeSec * 11)) : 0.06;
    if (a.pusher) a.pusher.position.z = -0.35 + Math.pow(0.5 + 0.5 * Math.sin(timeSec * 5.0 * stageSpeed(1)), 3) * 0.38;
    if (a.blade) a.blade.position.y = 1.06 - Math.abs(Math.sin(timeSec * 4.6 * stageSpeed(2))) * 0.26;
    if (a.fans) a.fans.forEach((f, idx) => { f.rotation.z += dt * (7.0 + idx * 1.5) * stageSpeed(3); });
    if (a.iceDrop) a.iceDrop.position.y = 1.48 - ((timeSec * 1.4 * stageSpeed(4)) % 1) * 0.45;
  } else if (modelId === 'b2b_mto') {
    if (a.waferSlide) a.waferSlide.position.z = -0.45 + Math.sin(timeSec * 2.6 * stageSpeed(0)) * 0.38;
    if (a.uvRing && a.uvMat) {
      const p = (timeSec * 2.4 * stageSpeed(1)) % 1;
      a.uvRing.scale.setScalar(0.6 + p * 0.9);
      a.uvMat.opacity = stageSpeed(1) > 0 ? (0.85 * (1 - p)) : 0.05;
    }
    if (a.pnpHead) {
      a.pnpHead.position.x = STAGE_XS[2] + Math.sin(timeSec * 4.5 * stageSpeed(2)) * 0.28;
      a.pnpHead.position.y = 1.15 - Math.abs(Math.cos(timeSec * 4.5 * stageSpeed(2))) * 0.22;
    }
    if (a.probePin) a.probePin.position.y = 1.16 - Math.pow(0.5 + 0.5 * Math.sin(timeSec * 5.2 * stageSpeed(3)), 3) * 0.28;
    if (a.vacDome) a.vacDome.position.y = 0.56 + (0.5 + 0.5 * Math.sin(timeSec * 2.0 * stageSpeed(4))) * 0.26;
  } else if (modelId === 'd2c') {
    if (a.shuttle) a.shuttle.position.y = 0.52 + (0.5 + 0.5 * Math.sin(timeSec * 3.6 * stageSpeed(0))) * 0.92;
    if (a.moldSlide) a.moldSlide.position.y = 1.08 - Math.abs(Math.sin(timeSec * 6.0 * stageSpeed(1))) * 0.24;
    if (a.deltaHead) {
      const ang = timeSec * 6.5 * stageSpeed(2);
      a.deltaHead.position.x = STAGE_XS[2] + Math.cos(ang) * 0.24;
      a.deltaHead.position.z = 0.22 + Math.sin(ang) * 0.16;
      a.deltaHead.position.y = 0.94 + Math.sin(ang * 2) * 0.12;
    }
    if (a.scanRing) a.scanRing.rotation.y += dt * 5.5 * stageSpeed(3);
    if (a.labelBar) a.labelBar.position.x = STAGE_XS[4] + Math.sin(timeSec * 5.0 * stageSpeed(4)) * 0.18;
  }
}
