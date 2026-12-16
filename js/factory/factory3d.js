// 3층 스마트 제조공장 3D 디지털 트윈 (Three.js r128)
// 참고 이미지 기반: 밝은 화이트 기둥·민트/그레이 에폭시 바닥·코발트블루 곡면 설비·작업자·안돈 키오스크·3층 전체 공정 시각화

const FLOOR_H = 6.4;
const PLANT_W = 34;
const PLANT_D = 20;

export class Factory3DTwin {
  constructor(container) {
    this.container = container;
    this.THREE = window.THREE;
    if (!this.THREE || !container) return;

    this.state = {
      shiftHours: 16,
      oeePct: 78,
      defectPct: 2.5,
      fillRatePct: 100,
      capacityUtilPct: 90,
      assemblyLines: 2,
      aoiUpgrade: false,
      tpmActive: false,
      crisisId: 'baseline',
      crisisName: '정상 가동',
      isOutage: false,
      isWeekend: false,
      currentDay: 1,
      isCashAlert: false,
      dailyOrder: 480,
      dailyGoodCap: 464
    };

    this.viewMode = 'all'; // 'all' | '1f' | '2f' | '3f'
    this.cutaway = true;
    this.clockTime = 0;
    this.disposed = false;

    // Animated references
    this.andonLights = [];
    this.spindles = [];
    this.workpieces = [];
    this.scanBars = [];
    this.scrapBoxes = [];
    this.operators = [];
    this.line3Group = null;
    this.aoiUpgradeMeshes = [];
    this.agvGroup = null;
    this.elevatorCar = null;
    this.robotArmUpper = null;
    this.robotBase = null;
    this.andonCanvas = null;
    this.andonCtx = null;
    this.andonTex = null;

    // Floor groups for clean per-floor cutaway
    this.floorGroups = { f1: null, f2: null, f3: null, shell: null, roof: null };

    // Orbit camera state
    this.camTarget = new this.THREE.Vector3(0, 8.2, 0);
    this.camSpherical = { theta: 0.62, phi: 1.06, radius: 39 };
    this.desiredTarget = this.camTarget.clone();
    this.desiredSpherical = { ...this.camSpherical };
    this.isDragging = false;
    this.isPanning = false;
    this.prevMouse = { x: 0, y: 0 };

    this._initScene();
    this._buildMaterials();
    this._buildPlantStructure();
    this._buildFloor1();
    this._buildFloor2();
    this._buildFloor3();
    this._buildVerticalLogistics();
    this._applyCutaway();
    this._bindControls();
    this._resize();
    this._animate();
  }

  _initScene() {
    const THREE = this.THREE;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xeef3f9);
    this.scene.fog = new THREE.Fog(0xeef3f9, 70, 140);

    const w = Math.max(320, this.container.clientWidth || 860);
    const h = Math.max(300, this.container.clientHeight || 460);
    this.camera = new THREE.PerspectiveCamera(40, w / h, 0.5, 220);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputEncoding = THREE.sRGBEncoding;
    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);

    // Crisp balanced industrial daylight (high contrast without overexposure)
    this.hemiLight = new THREE.HemisphereLight(0xf8fafc, 0x94a3b8, 0.62);
    this.hemiLight.position.set(0, 35, 0);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xffffff, 0.72);
    this.dirLight.position.set(22, 36, 26);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.dirLight.shadow.camera.left = -26;
    this.dirLight.shadow.camera.right = 26;
    this.dirLight.shadow.camera.top = 26;
    this.dirLight.shadow.camera.bottom = -26;
    this.scene.add(this.dirLight);

    const fillLight = new THREE.DirectionalLight(0xc7d2fe, 0.24);
    fillLight.position.set(-22, 16, -14);
    this.scene.add(fillLight);

    // Subtle ground plane outside factory
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(160, 160),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.95 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.15;
    ground.receiveShadow = true;
    this.scene.add(ground);
  }

  _buildMaterials() {
    const THREE = this.THREE;
    this.mat = {
      floorEpoxy: new THREE.MeshStandardMaterial({ color: 0xc4d4cf, roughness: 0.55, metalness: 0.06 }),
      slabEdge: new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.6 }),
      columnWhite: new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5 }),
      wallWhite: new THREE.MeshStandardMaterial({ color: 0xdbe4ef, roughness: 0.7 }),
      glass: new THREE.MeshPhysicalMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.22, roughness: 0.12, metalness: 0.1 }),
      darkGlass: new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2, metalness: 0.55 }),
      machineBody: new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.42, metalness: 0.18 }),
      machineBlue: new THREE.MeshStandardMaterial({ color: 0x255a99, roughness: 0.34, metalness: 0.32 }),
      machineBlueDark: new THREE.MeshStandardMaterial({ color: 0x1d4375, roughness: 0.35, metalness: 0.35 }),
      steel: new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.35, metalness: 0.65 }),
      conveyorBelt: new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.75 }),
      safetyYellow: new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 }),
      rackBlue: new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.5 }),
      rackOrange: new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.5 }),
      crateBrown: new THREE.MeshStandardMaterial({ color: 0xd9a066, roughness: 0.8 }),
      pcbGreen: new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.4 }),
      scrapRed: new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.5 }),
      deskTop: new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45 }),
      chairBlue: new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.6 }),
      smockBlue: new THREE.MeshStandardMaterial({ color: 0x93c5fd, roughness: 0.7 }),
      skin: new THREE.MeshStandardMaterial({ color: 0xf6d0b1, roughness: 0.7 }),
      ledStrip: new THREE.MeshBasicMaterial({ color: 0xffffff }),
      cyanBeam: new THREE.MeshBasicMaterial({ color: 0x06b6d4, transparent: true, opacity: 0.75 }),
      robotOrange: new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.35, metalness: 0.3 })
    };

    // Live Andon KPI Monitor CanvasTexture (foreground kiosk like reference photo)
    this.andonCanvas = document.createElement('canvas');
    this.andonCanvas.width = 256;
    this.andonCanvas.height = 160;
    this.andonCtx = this.andonCanvas.getContext('2d');
    this.andonTex = new THREE.CanvasTexture(this.andonCanvas);
    this._redrawAndonCanvas();
  }

  _redrawAndonCanvas() {
    const ctx = this.andonCtx;
    if (!ctx) return;
    const s = this.state;
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, 256, 160);
    ctx.fillStyle = s.isOutage ? '#dc2626' : s.isWeekend ? '#475569' : s.isCashAlert ? '#d97706' : '#1d4ed8';
    ctx.fillRect(0, 0, 256, 28);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 12.5px sans-serif';
    ctx.fillText(`COSMETICS OEM · DAY ${s.currentDay || 1} · ${s.shiftHours}H`, 10, 19);

    // Mini production trend chart
    ctx.strokeStyle = '#cbd5e1';
    ctx.strokeRect(12, 38, 165, 86);
    ctx.strokeStyle = s.isOutage ? '#ef4444' : '#2563eb';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const x = 18 + i * 21;
      const y = s.isOutage ? 112 : 110 - (s.oeePct / 100) * 58 - Math.sin(i * 0.9) * 6;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // 3 status circles on right (matching reference image foreground monitor!)
    const lamps = [
      { y: 54, active: s.isOutage, color: '#ef4444' },
      { y: 84, active: !s.isOutage && (s.capacityUtilPct > 95 || s.isCashAlert), color: '#f59e0b' },
      { y: 114, active: !s.isOutage && s.capacityUtilPct <= 95 && !s.isCashAlert, color: '#22c55e' }
    ];
    lamps.forEach((l) => {
      ctx.beginPath();
      ctx.arc(214, l.y, 13, 0, Math.PI * 2);
      ctx.fillStyle = l.active ? l.color : '#cbd5e1';
      ctx.fill();
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    });

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText(`OEE ${s.oeePct}%  |  충족 ${s.fillRatePct}%`, 12, 146);

    if (this.andonTex) this.andonTex.needsUpdate = true;
  }

  _makeFloorLabelTexture(text, bg = '#1d4ed8') {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 34);
    return new this.THREE.CanvasTexture(c);
  }

  _buildPlantStructure() {
    const THREE = this.THREE;
    this.floorGroups.f1 = new THREE.Group();
    this.floorGroups.f2 = new THREE.Group();
    this.floorGroups.f3 = new THREE.Group();
    this.floorGroups.shell = new THREE.Group();
    this.floorGroups.roof = new THREE.Group();

    this.scene.add(this.floorGroups.f1);
    this.scene.add(this.floorGroups.f2);
    this.scene.add(this.floorGroups.f3);
    this.scene.add(this.floorGroups.shell);
    this.scene.add(this.floorGroups.roof);

    const floorDefs = [
      { group: this.floorGroups.f1, y: 0, label: '1F 원료·유화배합', badgeBg: '#1e40af' },
      { group: this.floorGroups.f2, y: FLOOR_H, label: '2F 충진·캡핑라인', badgeBg: '#047857' },
      { group: this.floorGroups.f3, y: FLOOR_H * 2, label: '3F AOI·포장·관제', badgeBg: '#4338ca' }
    ];

    floorDefs.forEach(({ group, y, label, badgeBg }) => {
      // Floor slab
      const slab = new THREE.Mesh(new THREE.BoxGeometry(PLANT_W, 0.36, PLANT_D), this.mat.slabEdge);
      slab.position.set(0, y - 0.18, 0);
      slab.receiveShadow = true;
      group.add(slab);

      // Clean mint-grey epoxy top surface
      const epoxy = new THREE.Mesh(new THREE.PlaneGeometry(PLANT_W - 0.6, PLANT_D - 0.6), this.mat.floorEpoxy);
      epoxy.rotation.x = -Math.PI / 2;
      epoxy.position.set(0, y + 0.01, 0);
      epoxy.receiveShadow = true;
      group.add(epoxy);

      // Safety aisle stripe markings
      const stripeGeo = new THREE.PlaneGeometry(PLANT_W - 4, 0.16);
      [-4.2, 4.2].forEach((zPos) => {
        const stripe = new THREE.Mesh(stripeGeo, this.mat.columnWhite);
        stripe.rotation.x = -Math.PI / 2;
        stripe.position.set(-1, y + 0.02, zPos);
        group.add(stripe);
      });

      // Back wall & left wall (open front & right for crystal-clear cutaway view)
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(PLANT_W, FLOOR_H - 0.36, 0.3), this.mat.wallWhite);
      backWall.position.set(0, y + (FLOOR_H - 0.36) / 2, -PLANT_D / 2 + 0.15);
      backWall.receiveShadow = true;
      group.add(backWall);

      const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.3, FLOOR_H - 0.36, PLANT_D), this.mat.wallWhite);
      leftWall.position.set(-PLANT_W / 2 + 0.15, y + (FLOOR_H - 0.36) / 2, 0);
      leftWall.receiveShadow = true;
      group.add(leftWall);

      // Structural bright white columns (reference image iconic white pillars)
      const colXs = [-14, -5, 4, 13];
      const colZs = [-8.5, 0, 8.5];
      colXs.forEach((cx) => {
        colZs.forEach((cz) => {
          if (cz === 0 && (cx === -5 || cx === 4)) return; // keep central production aisle open
          const col = new THREE.Mesh(new THREE.BoxGeometry(0.75, FLOOR_H - 0.36, 0.75), this.mat.columnWhite);
          col.position.set(cx, y + (FLOOR_H - 0.36) / 2, cz);
          col.castShadow = true;
          col.receiveShadow = true;
          group.add(col);
        });
      });

      // Overhead ceiling LED light strips
      [-5.5, 0, 5.5].forEach((lz) => {
        const led = new THREE.Mesh(new THREE.BoxGeometry(PLANT_W - 6, 0.08, 0.25), this.mat.ledStrip);
        led.position.set(-1, y + FLOOR_H - 0.45, lz);
        group.add(led);
      });

      // Floor indicator signboard on left front edge
      const signTex = this._makeFloorLabelTexture(label, badgeBg);
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(4.4, 1.1),
        new THREE.MeshBasicMaterial({ map: signTex })
      );
      sign.position.set(-PLANT_W / 2 + 2.6, y + 1.1, PLANT_D / 2 + 0.08);
      group.add(sign);
    });

    // Translucent glass facade shell (toggled by cutaway button)
    const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(PLANT_W, FLOOR_H * 3, 0.12), this.mat.glass);
    frontGlass.position.set(0, FLOOR_H * 1.5, PLANT_D / 2);
    this.floorGroups.shell.add(frontGlass);

    // Roof cap with skylights
    const roofSlab = new THREE.Mesh(new THREE.BoxGeometry(PLANT_W + 0.6, 0.4, PLANT_D + 0.6), this.mat.slabEdge);
    roofSlab.position.set(0, FLOOR_H * 3, 0);
    this.floorGroups.roof.add(roofSlab);
  }

  /**
   * 3색 안돈 타워(초록/주황/빨강) 생성 헬퍼
   */
  _createAndonTower(height = 1.1) {
    const THREE = this.THREE;
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, height, 8), this.mat.steel);
    pole.position.y = height / 2;
    g.add(pole);

    const lampMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x22c55e,
      emissiveIntensity: 0.75,
      roughness: 0.3
    });
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.38, 10), lampMat);
    lamp.position.y = height + 0.18;
    g.add(lamp);
    this.andonLights.push(lampMat);
    return g;
  }

  /**
   * 참고 이미지 스타일의 코발트블루 곡면 후드 정밀 설비 모듈
   */
  _createBlueMachine(w = 3.2, h = 2.0, d = 2.2, withFeeder = true) {
    const THREE = this.THREE;
    const g = new THREE.Group();

    // Off-white steel lower chassis
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.56, d), this.mat.machineBody);
    base.position.y = h * 0.28;
    base.castShadow = true;
    base.receiveShadow = true;
    g.add(base);

    // Signature cobalt-blue curved upper hood (beveled look via box + cylinder ridge)
    const hood = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, h * 0.36, d * 0.86), this.mat.machineBlue);
    hood.position.y = h * 0.72;
    hood.castShadow = true;
    g.add(hood);

    const ridge = new THREE.Mesh(new THREE.CylinderGeometry(d * 0.42, d * 0.42, w * 0.9, 14, 1, false, 0, Math.PI), this.mat.machineBlue);
    ridge.rotation.z = Math.PI / 2;
    ridge.rotation.x = -Math.PI / 2;
    ridge.position.y = h * 0.88;
    g.add(ridge);

    // Dark tinted inspection window on front
    const win = new THREE.Mesh(new THREE.BoxGeometry(w * 0.58, h * 0.28, 0.08), this.mat.darkGlass);
    win.position.set(0, h * 0.72, d * 0.44);
    g.add(win);

    // Feeder reel bank on front/side (matching reference photo's SMT feeders!)
    if (withFeeder) {
      const feeder = new THREE.Mesh(new THREE.BoxGeometry(w * 0.75, h * 0.26, 0.48), this.mat.steel);
      feeder.position.set(0, h * 0.4, d * 0.5 + 0.22);
      g.add(feeder);
    }

    // Operator mini LCD monitor arm
    const mon = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.38, 0.06), this.mat.darkGlass);
    mon.position.set(w * 0.35, h * 0.86, d * 0.5 + 0.16);
    g.add(mon);

    // Andon stack light
    const andon = this._createAndonTower(0.65);
    andon.position.set(-w * 0.4, h * 0.92, -d * 0.34);
    g.add(andon);

    return g;
  }

  /**
   * 푸른 작업복(클린룸 가운) 작업자 생성
   */
  _createOperator(x, y, z, rotY = 0) {
    const THREE = this.THREE;
    const g = new THREE.Group();
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 1.05, 10), this.mat.smockBlue);
    torso.position.y = 1.05;
    torso.castShadow = true;
    g.add(torso);

    const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.18, 0.55, 8), this.mat.conveyorBelt);
    legs.position.y = 0.28;
    g.add(legs);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), this.mat.skin);
    head.position.y = 1.76;
    g.add(head);

    g.position.set(x, y, z);
    g.rotation.y = rotY;
    this.operators.push(g);
    return g;
  }

  /**
   * 1층: 원재료 입고 랙 + CNC/프레스 중장비 6대 + AGV 무인운반차
   */
  _buildFloor1() {
    const THREE = this.THREE;
    const f1 = this.floorGroups.f1;

    // Raw material pallet racks on left side
    [-5.5, 2.5].forEach((rz) => {
      const rack = new THREE.Group();
      for (let lvl = 0; lvl < 3; lvl += 1) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.12, 1.8), this.mat.rackOrange);
        beam.position.set(0, 0.9 + lvl * 1.4, 0);
        rack.add(beam);
        // Stocked raw material pallets
        for (let b = -1; b <= 1; b += 2) {
          const crate = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.82, 1.3), this.mat.crateBrown);
          crate.position.set(b * 0.78, 1.38 + lvl * 1.4, 0);
          crate.castShadow = true;
          rack.add(crate);
        }
      }
      // Vertical rack posts
      [-1.65, 1.65].forEach((px) => {
        [-0.85, 0.85].forEach((pz) => {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 4.4, 0.12), this.mat.rackBlue);
          post.position.set(px, 2.2, pz);
          rack.add(post);
        });
      });
      rack.position.set(-13.8, 0, rz);
      f1.add(rack);
    });

    // 6 Stainless Vacuum Homo-Mixer Emulsifying Tanks (화장품 진공 유화·배합 탱크 6기)
    const cols = [-7.2, -1.2, 4.8];
    const rows = [-5.8, 5.2];
    rows.forEach((rz) => {
      cols.forEach((cx) => {
        const tankGroup = new THREE.Group();
        // Stainless mixing vessel cylinder
        const vessel = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.35, 2.7, 18), this.mat.machineBody);
        vessel.position.y = 1.65;
        vessel.castShadow = true;
        vessel.receiveShadow = true;
        tankGroup.add(vessel);

        // Cobalt-blue top collar & motor housing
        const collar = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.42, 0.42, 18), this.mat.machineBlue);
        collar.position.y = 3.05;
        tankGroup.add(collar);

        const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 0.8, 12), this.mat.machineBlueDark);
        motor.position.y = 3.65;
        tankGroup.add(motor);

        // Support legs
        for (let a = 0; a < 4; a += 1) {
          const ang = (a * Math.PI) / 2 + Math.PI / 4;
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.6, 8), this.mat.steel);
          leg.position.set(Math.cos(ang) * 1.0, 0.3, Math.sin(ang) * 1.0);
          tankGroup.add(leg);
        }

        // Control panel pedestal
        const panel = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.5, 0.45), this.mat.machineBody);
        panel.position.set(1.75, 0.75, 0);
        tankGroup.add(panel);
        const screen = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.34, 0.06), this.mat.darkGlass);
        screen.position.set(1.75, 1.2, 0.24);
        tankGroup.add(screen);

        // Andon stack light
        const andon = this._createAndonTower(0.55);
        andon.position.set(1.75, 1.5, 0);
        tankGroup.add(andon);

        tankGroup.position.set(cx, 0, rz);
        f1.add(tankGroup);

        // Animated agitator/mixer indicator on top of tank
        const agitator = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.14, 0.22), this.mat.safetyYellow);
        agitator.position.set(cx, 4.1, rz);
        f1.add(agitator);
        this.spindles.push({ mesh: agitator, baseY: 4.1, phase: cx + rz, isRotor: true });
      });
    });

    // Operators on 1F
    f1.add(this._createOperator(-5.0, 0, -3.2, Math.PI));
    f1.add(this._createOperator(2.5, 0, 2.6, 0));

    // Animated AGV Cart moving down central aisle to freight elevator
    this.agvGroup = new THREE.Group();
    const agvBody = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.45, 1.3), this.mat.safetyYellow);
    agvBody.position.y = 0.3;
    agvBody.castShadow = true;
    this.agvGroup.add(agvBody);
    const agvCrate = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.85, 1.0), this.mat.crateBrown);
    agvCrate.position.y = 0.95;
    this.agvGroup.add(agvCrate);
    this.agvGroup.position.set(-8, 0, 0);
    f1.add(this.agvGroup);
  }

  /**
   * 2층: 참고 이미지 핵심 재현 — 코발트블루 정밀 조립/SMT 병렬 라인 + 중앙 작업대 + 안돈 키오스크
   */
  _buildFloor2() {
    const THREE = this.THREE;
    const f2 = this.floorGroups.f2;
    const y = FLOOR_H;

    const buildAssemblyLine = (zPos, parentGroup) => {
      // Continuous conveyor rail
      const rail = new THREE.Mesh(new THREE.BoxGeometry(22.5, 0.16, 1.1), this.mat.conveyorBelt);
      rail.position.set(-2.2, y + 0.95, zPos);
      parentGroup.add(rail);

      // 4 linked blue-hooded precision machines
      [-10.2, -4.8, 0.6, 6.0].forEach((mx) => {
        const m = this._createBlueMachine(3.4, 2.1, 2.2, true);
        m.position.set(mx, y, zPos);
        parentGroup.add(m);
      });

      // Moving workpieces along conveyor
      for (let i = 0; i < 6; i += 1) {
        const wp = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, 0.55), this.mat.pcbGreen);
        wp.position.set(-12 + i * 3.8, y + 1.1, zPos);
        parentGroup.add(wp);
        this.workpieces.push({ mesh: wp, minX: -12.5, maxX: 8.6, speed: 2.1 });
      }
    };

    // Baseline 2 parallel assembly lines
    buildAssemblyLine(-5.6, f2);
    buildAssemblyLine(5.8, f2);

    // Expandable 3rd parallel line (visible when Factory Architect applies 3-line expansion!)
    this.line3Group = new THREE.Group();
    buildAssemblyLine(0.3, this.line3Group);
    this.line3Group.visible = false;
    f2.add(this.line3Group);

    // Central operator workstations island (desks, monitors, blue chairs — matching reference photo!)
    [-7.5, -1.5, 4.5].forEach((dx) => {
      const desk = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.12, 1.6), this.mat.deskTop);
      desk.position.set(dx, y + 0.9, 0.2);
      desk.castShadow = true;
      f2.add(desk);

      // Desk legs
      [-1.7, 1.7].forEach((lx) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.9, 1.4), this.mat.steel);
        leg.position.set(dx + lx, y + 0.45, 0.2);
        f2.add(leg);
      });

      // Dual monitors
      [-0.7, 0.7].forEach((mx) => {
        const mon = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.42, 0.06), this.mat.darkGlass);
        mon.position.set(dx + mx, y + 1.24, 0.2);
        f2.add(mon);
      });

      // Blue swivel chair
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.1, 0.55), this.mat.chairBlue);
      seat.position.set(dx, y + 0.55, 1.35);
      f2.add(seat);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.1), this.mat.chairBlue);
      back.position.set(dx, y + 0.85, 1.6);
      f2.add(back);
    });

    // Standing Foreground KPI Andon Display Kiosk (just like the reference image!)
    const kioskPole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 2.2, 10), this.mat.steel);
    kioskPole.position.set(-10.5, y + 1.1, 2.8);
    f2.add(kioskPole);

    const kioskFrame = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.6, 0.14), this.mat.columnWhite);
    kioskFrame.position.set(-10.5, y + 2.35, 2.8);
    kioskFrame.rotation.y = 0.45;
    f2.add(kioskFrame);

    const kioskScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(2.32, 1.42),
      new THREE.MeshBasicMaterial({ map: this.andonTex })
    );
    kioskScreen.position.set(-10.45, y + 2.35, 2.88);
    kioskScreen.rotation.y = 0.45;
    f2.add(kioskScreen);

    // Operators in blue lab coats on 2F
    f2.add(this._createOperator(-8.5, y, -3.1, Math.PI));
    f2.add(this._createOperator(-1.8, y, -3.1, Math.PI));
    f2.add(this._createOperator(4.2, y, 3.2, 0));
    f2.add(this._createOperator(-5.2, y, 3.2, 0));
  }

  /**
   * 3층: AOI 광학검사 터널 + 불량/폐기 존 + 6축 팔레타이징 로봇 + 완제품 출하 + 유리 관제실
   */
  _buildFloor3() {
    const THREE = this.THREE;
    const f3 = this.floorGroups.f3;
    const y = FLOOR_H * 2;

    // 2 AOI Optical Inspection Tunnels
    [-4.5, 2.5].forEach((az) => {
      const belt = new THREE.Mesh(new THREE.BoxGeometry(16, 0.16, 1.1), this.mat.conveyorBelt);
      belt.position.set(-4.5, y + 0.95, az);
      f3.add(belt);

      const tunnel = this._createBlueMachine(4.4, 2.2, 2.3, false);
      tunnel.position.set(-6.5, y, az);
      f3.add(tunnel);

      // Animated cyan optical laser scan bar
      const scan = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.9, 1.6), this.mat.cyanBeam);
      scan.position.set(-6.5, y + 1.5, az);
      f3.add(scan);
      this.scanBars.push({ mesh: scan, baseX: -6.5, phase: az });

      // Extra AOI dual-beam upgrade module (activated by Factory Architect defense)
      const upg = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.2, 1.8), this.mat.machineBlueDark);
      upg.position.set(-2.6, y + 1.4, az);
      upg.visible = false;
      f3.add(upg);
      this.aoiUpgradeMeshes.push(upg);

      // Moving cartons to packaging
      for (let i = 0; i < 4; i += 1) {
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.48, 0.62), this.mat.crateBrown);
        box.position.set(-11 + i * 3.6, y + 1.26, az);
        f3.add(box);
        this.workpieces.push({ mesh: box, minX: -12, maxX: 3.2, speed: 1.6 });
      }
    });

    // Red Defect / Scrap Bin Zone (scales dynamically with defectPct!)
    const scrapBin = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.7, 1.8), this.mat.steel);
    scrapBin.position.set(-12.5, y + 0.35, 6.8);
    f3.add(scrapBin);
    for (let i = 0; i < 6; i += 1) {
      const sb = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.45, 0.55), this.mat.scrapRed);
      sb.position.set(-13.2 + (i % 3) * 0.7, y + 0.92 + Math.floor(i / 3) * 0.48, 6.8);
      sb.visible = i < 2;
      f3.add(sb);
      this.scrapBoxes.push(sb);
    }

    // 6-Axis Articulated Palletizing Robot Arm
    this.robotBase = new THREE.Group();
    this.robotBase.position.set(5.2, y, -0.8);
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.9, 1.1, 12), this.mat.steel);
    ped.position.y = 0.55;
    this.robotBase.add(ped);

    const turret = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.85, 0.9), this.mat.robotOrange);
    turret.position.y = 1.45;
    this.robotBase.add(turret);

    this.robotArmUpper = new THREE.Group();
    this.robotArmUpper.position.set(0, 1.85, 0);
    const arm1 = new THREE.Mesh(new THREE.BoxGeometry(0.36, 2.1, 0.36), this.mat.robotOrange);
    arm1.position.set(0.4, 0.95, 0);
    arm1.rotation.z = -0.35;
    this.robotArmUpper.add(arm1);

    const arm2 = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.3, 0.3), this.mat.columnWhite);
    arm2.position.set(1.55, 1.8, 0);
    this.robotArmUpper.add(arm2);

    const gripper = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.5, 0.65), this.mat.crateBrown);
    gripper.position.set(2.4, 1.45, 0);
    this.robotArmUpper.add(gripper);

    this.robotBase.add(this.robotArmUpper);
    f3.add(this.robotBase);

    // Finished goods pallet stack next to robot
    [2.6, 5.2].forEach((pz) => {
      const pal = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.2, 1.8), this.mat.crateBrown);
      pal.position.set(7.4, y + 0.6, pz);
      pal.castShadow = true;
      f3.add(pal);
    });

    // Glass-Walled Plant Control Room (관제실) on back-right of 3F
    const ctrlGlass = new THREE.Mesh(new THREE.BoxGeometry(7.0, 3.6, 4.4), this.mat.glass);
    ctrlGlass.position.set(8.2, y + 1.8, -6.6);
    f3.add(ctrlGlass);

    const ctrlDesk = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.85, 1.1), this.mat.deskTop);
    ctrlDesk.position.set(8.2, y + 0.42, -6.5);
    f3.add(ctrlDesk);

    const wallMonitor = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.7), new THREE.MeshBasicMaterial({ map: this.andonTex }));
    wallMonitor.position.set(8.2, y + 2.3, -8.5);
    f3.add(wallMonitor);

    f3.add(this._createOperator(8.2, y, -5.6, Math.PI));
    f3.add(this._createOperator(-6.5, y, 5.2, Math.PI));
  }

  /**
   * 1F → 2F → 3F 수직 화물 엘리베이터 & 산업용 계단
   */
  _buildVerticalLogistics() {
    const THREE = this.THREE;
    const totalH = FLOOR_H * 3;
    const g = new THREE.Group();

    // Vertical glass elevator shaft on far right
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(3.2, totalH, 3.4), this.mat.glass);
    shaft.position.set(14.2, totalH / 2, -0.5);
    g.add(shaft);

    // Steel corner rails
    [-1.55, 1.55].forEach((ox) => {
      [-1.65, 1.65].forEach((oz) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, totalH, 0.14), this.mat.rackBlue);
        rail.position.set(14.2 + ox, totalH / 2, -0.5 + oz);
        g.add(rail);
      });
    });

    // Animated freight elevator platform
    this.elevatorCar = new THREE.Group();
    const plat = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.24, 2.8), this.mat.safetyYellow);
    this.elevatorCar.add(plat);
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.1, 1.5), this.mat.crateBrown);
    cargo.position.y = 0.68;
    this.elevatorCar.add(cargo);
    this.elevatorCar.position.set(14.2, 0.2, -0.5);
    g.add(this.elevatorCar);

    // Industrial steel staircase connecting 1F -> 2F -> 3F
    for (let fl = 0; fl < 2; fl += 1) {
      const ramp = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.22, 8.2), this.mat.steel);
      ramp.position.set(14.2, fl * FLOOR_H + FLOOR_H / 2, 5.4);
      ramp.rotation.x = -0.68;
      g.add(ramp);
    }

    this.scene.add(g);
  }

  _bindControls() {
    const dom = this.renderer.domElement;
    dom.style.cursor = 'grab';

    dom.addEventListener('pointerdown', (e) => {
      this.isDragging = true;
      this.isPanning = e.button === 2 || e.shiftKey;
      this.prevMouse = { x: e.clientX, y: e.clientY };
      dom.style.cursor = 'grabbing';
    });

    window.addEventListener('pointerup', () => {
      this.isDragging = false;
      this.isPanning = false;
      if (dom) dom.style.cursor = 'grab';
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.isDragging) return;
      const dx = e.clientX - this.prevMouse.x;
      const dy = e.clientY - this.prevMouse.y;
      this.prevMouse = { x: e.clientX, y: e.clientY };

      if (this.isPanning) {
        this.desiredTarget.x -= dx * 0.04;
        this.desiredTarget.y += dy * 0.04;
      } else {
        this.desiredSpherical.theta -= dx * 0.0065;
        this.desiredSpherical.phi = Math.max(0.28, Math.min(1.42, this.desiredSpherical.phi - dy * 0.0065));
      }
    });

    dom.addEventListener('contextmenu', (e) => e.preventDefault());

    dom.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.desiredSpherical.radius = Math.max(14, Math.min(68, this.desiredSpherical.radius + e.deltaY * 0.025));
    }, { passive: false });

    this._onResize = () => this._resize();
    window.addEventListener('resize', this._onResize);
  }

  _resize() {
    if (!this.renderer || !this.container) return;
    const w = Math.max(320, this.container.clientWidth || 860);
    const h = Math.max(300, this.container.clientHeight || 460);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  setViewMode(mode) {
    this.viewMode = mode;
    if (mode === 'all') {
      this.desiredTarget.set(0, 8.2, 0);
      this.desiredSpherical = { theta: 0.62, phi: 1.06, radius: 39 };
      this.floorGroups.f1.visible = true;
      this.floorGroups.f2.visible = true;
      this.floorGroups.f3.visible = true;
    } else if (mode === '1f') {
      this.desiredTarget.set(-1, 1.8, 0);
      this.desiredSpherical = { theta: 0.52, phi: 1.02, radius: 24 };
      this.floorGroups.f1.visible = true;
      this.floorGroups.f2.visible = false;
      this.floorGroups.f3.visible = false;
    } else if (mode === '2f') {
      this.desiredTarget.set(-1.5, FLOOR_H + 1.8, 0.5);
      this.desiredSpherical = { theta: 0.58, phi: 1.08, radius: 22 };
      this.floorGroups.f1.visible = true;
      this.floorGroups.f2.visible = true;
      this.floorGroups.f3.visible = false;
    } else if (mode === '3f') {
      this.desiredTarget.set(0, FLOOR_H * 2 + 1.8, 0);
      this.desiredSpherical = { theta: 0.52, phi: 1.02, radius: 24 };
      this.floorGroups.f1.visible = true;
      this.floorGroups.f2.visible = true;
      this.floorGroups.f3.visible = true;
    }
    this._applyCutaway();
  }

  setCutaway(enabled) {
    this.cutaway = Boolean(enabled);
    this._applyCutaway();
  }

  _applyCutaway() {
    if (!this.floorGroups.shell || !this.floorGroups.roof) return;
    const hideShell = this.cutaway || this.viewMode !== 'all';
    this.floorGroups.shell.visible = !hideShell;
    this.floorGroups.roof.visible = !hideShell;
  }

  updateState(nextState = {}) {
    this.state = { ...this.state, ...nextState };

    // 2F 3rd assembly line toggle
    if (this.line3Group) {
      this.line3Group.visible = Number(this.state.assemblyLines) === 3;
    }

    // 3F AOI upgrade modules
    this.aoiUpgradeMeshes.forEach((m) => {
      m.visible = Boolean(this.state.aoiUpgrade);
    });

    // Shift-based active operators (8h -> 50%, 16h -> 75%, 24h -> 100%)
    const activeRatio = this.state.shiftHours >= 24 ? 1.0 : this.state.shiftHours >= 16 ? 0.78 : 0.5;
    this.operators.forEach((op, idx) => {
      op.visible = !this.state.isOutage && idx < Math.max(2, Math.ceil(this.operators.length * activeRatio));
    });

    // Scrap boxes scale with defectPct
    const scrapCount = Math.min(this.scrapBoxes.length, Math.max(1, Math.round(this.state.defectPct * 0.75)));
    this.scrapBoxes.forEach((sb, idx) => {
      sb.visible = idx < scrapCount;
    });

    // Shift lighting tint (24h night shift slightly cooler crisp LED)
    if (this.hemiLight) {
      this.hemiLight.intensity = this.state.shiftHours === 24 ? 0.56 : 0.64;
    }

    this._redrawAndonCanvas();
  }

  _animate() {
    if (this.disposed) return;
    requestAnimationFrame(() => this._animate());

    const dt = 0.016;
    this.clockTime += dt;

    // Smooth camera lerp
    this.camTarget.lerp(this.desiredTarget, 0.1);
    this.camSpherical.theta += (this.desiredSpherical.theta - this.camSpherical.theta) * 0.1;
    this.camSpherical.phi += (this.desiredSpherical.phi - this.camSpherical.phi) * 0.1;
    this.camSpherical.radius += (this.desiredSpherical.radius - this.camSpherical.radius) * 0.1;

    const { theta, phi, radius } = this.camSpherical;
    this.camera.position.set(
      this.camTarget.x + radius * Math.sin(phi) * Math.sin(theta),
      this.camTarget.y + radius * Math.cos(phi),
      this.camTarget.z + radius * Math.sin(phi) * Math.cos(theta)
    );
    this.camera.lookAt(this.camTarget);

    // Speed multiplier from OEE, outage, and weekend standby
    const speedFactor = (this.state.isOutage || this.state.isWeekend)
      ? 0
      : Math.max(0.25, (this.state.oeePct / 80) * (this.state.shiftHours >= 16 ? 1.15 : 0.9));

    // Andon stack light colors
    const isDanger = this.state.isOutage || this.state.oeePct < 60;
    const isWarn = !isDanger && !this.state.isWeekend && (this.state.capacityUtilPct > 95 || this.state.isCashAlert || this.state.defectPct >= 5);
    const pulse = 0.55 + 0.45 * Math.sin(this.clockTime * 6);
    this.andonLights.forEach((mat) => {
      if (isDanger) {
        mat.color.setHex(0xef4444);
        mat.emissive.setHex(0xef4444);
        mat.emissiveIntensity = pulse;
      } else if (this.state.isWeekend) {
        mat.color.setHex(0x64748b);
        mat.emissive.setHex(0x334155);
        mat.emissiveIntensity = 0.25;
      } else if (isWarn) {
        mat.color.setHex(0xf59e0b);
        mat.emissive.setHex(0xf59e0b);
        mat.emissiveIntensity = 0.65;
      } else {
        mat.color.setHex(0x22c55e);
        mat.emissive.setHex(0x22c55e);
        mat.emissiveIntensity = 0.55;
      }
    });

    if (speedFactor > 0) {
      // 1F Vacuum Homo-Mixer agitator rotors
      this.spindles.forEach((s) => {
        if (s.isRotor) {
          s.mesh.rotation.y = this.clockTime * 4.2 * speedFactor + s.phase;
        } else {
          s.mesh.position.y = s.baseY + Math.sin(this.clockTime * 4.5 * speedFactor + s.phase) * 0.28;
        }
      });

      // 1F AGV cart shuttling along aisle
      if (this.agvGroup) {
        this.agvGroup.position.x = -1 + Math.sin(this.clockTime * 0.55 * speedFactor) * 10.5;
      }

      // 2F & 3F conveyor workpieces
      this.workpieces.forEach((wp) => {
        wp.mesh.position.x += dt * wp.speed * speedFactor;
        if (wp.mesh.position.x > wp.maxX) wp.mesh.position.x = wp.minX;
      });

      // 3F AOI laser scan bars
      this.scanBars.forEach((sb) => {
        sb.mesh.position.x = sb.baseX + Math.sin(this.clockTime * 3.2 * speedFactor + sb.phase) * 1.4;
      });

      // 3F palletizing robot arm
      if (this.robotBase && this.robotArmUpper) {
        this.robotBase.rotation.y = Math.sin(this.clockTime * 1.1 * speedFactor) * 0.85;
        this.robotArmUpper.rotation.z = Math.sin(this.clockTime * 2.2 * speedFactor) * 0.14;
      }

      // Vertical freight elevator cycling smoothly 1F -> 2F -> 3F
      if (this.elevatorCar) {
        const liftCycle = (Math.sin(this.clockTime * 0.45 * speedFactor) + 1) * 0.5; // 0..1
        this.elevatorCar.position.y = 0.25 + liftCycle * (FLOOR_H * 2);
      }
    }

    this.renderer.render(this.scene, this.camera);
  }
}
