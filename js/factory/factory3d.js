// 대형 단층(1층 통합) 화장품·생활용품 OEM/ODM 스마트 공장 + 입출고 하역장 3D 디지털 트윈 (Three.js r128)
// 좌→우 직선 공정: 입고 하역장(트럭·지게차) → 원료창고 → 유화배합탱크 → ISO 22716 충진·캡핑 → AOI검사·로봇포장·관제실 → 출하 하역장(트럭·지게차)

const HALL_H = 7.8;
const PLANT_W = 64;
const PLANT_D = 26;

export class Factory3DTwin {
  constructor(container) {
    this.container = container;
    this.THREE = window.THREE;
    if (!this.THREE || !container) return;

    this.state = {
      shiftHours: 8,
      oeePct: 74,
      defectPct: 2.0,
      fillRatePct: 100,
      capacityUtilPct: 94,
      dockBays: 2,
      dockUtilPct: 68,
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
      dailyGoodCap: 510
    };

    this.viewMode = 'all'; // 'all' | 'inbound' | 'mixing' | 'filling' | 'qc_outbound'
    this.cutaway = true;
    this.clockTime = 0;
    this.disposed = false;

    // Animated & dynamic references
    this.andonLights = [];
    this.dockLights = [];
    this.spindles = [];
    this.workpieces = [];
    this.scanBars = [];
    this.scrapBoxes = [];
    this.operators = [];
    this.line3Group = null;
    this.aoiUpgradeMeshes = [];
    this.agvGroup = null;
    this.inboundForklift = null;
    this.outboundForklift = null;
    this.queueTruckIn = null;
    this.queueTruckOut = null;
    this.extraDockTrucks = [];
    this.robotArmUpper = null;
    this.robotBase = null;
    this.andonCanvas = null;
    this.andonCtx = null;
    this.andonTex = null;
    this.shellGroup = null;
    this.roofGroup = null;

    // Wide panoramic orbit camera state
    this.camTarget = new this.THREE.Vector3(0, 2.2, 0);
    this.camSpherical = { theta: 0.42, phi: 1.02, radius: 58 };
    this.desiredTarget = this.camTarget.clone();
    this.desiredSpherical = { ...this.camSpherical };
    this.isDragging = false;
    this.isPanning = false;
    this.prevMouse = { x: 0, y: 0 };

    this._initScene();
    this._buildMaterials();
    this._buildHallAndExterior();
    this._buildInboundDockAndStorage();
    this._buildMixingZone();
    this._buildFillingZone();
    this._buildQcPackagingAndControl();
    this._buildOutboundDock();
    this._applyCutaway();
    this._bindControls();
    this._resize();
    this._animate();
  }

  _initScene() {
    const THREE = this.THREE;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xeef3f9);
    this.scene.fog = new THREE.Fog(0xeef3f9, 105, 220);

    const w = Math.max(320, this.container.clientWidth || 920);
    const h = Math.max(300, this.container.clientHeight || 460);
    this.camera = new THREE.PerspectiveCamera(38, w / h, 0.5, 300);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputEncoding = THREE.sRGBEncoding;
    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);

    // Crisp balanced industrial daylight
    this.hemiLight = new THREE.HemisphereLight(0xf8fafc, 0x94a3b8, 0.64);
    this.hemiLight.position.set(0, 45, 0);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xffffff, 0.74);
    this.dirLight.position.set(28, 48, 34);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.dirLight.shadow.camera.left = -46;
    this.dirLight.shadow.camera.right = 46;
    this.dirLight.shadow.camera.top = 34;
    this.dirLight.shadow.camera.bottom = -34;
    this.scene.add(this.dirLight);

    const fillLight = new THREE.DirectionalLight(0xc7d2fe, 0.25);
    fillLight.position.set(-30, 22, -20);
    this.scene.add(fillLight);

    // Outer site concrete ground
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(240, 160),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.95 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.35;
    ground.receiveShadow = true;
    this.scene.add(ground);
  }

  _buildMaterials() {
    const THREE = this.THREE;
    this.mat = {
      floorEpoxy: new THREE.MeshStandardMaterial({ color: 0xc6d6d1, roughness: 0.55, metalness: 0.06 }),
      asphalt: new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.9 }),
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
      robotOrange: new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.35, metalness: 0.3 }),
      truckCabWhite: new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 }),
      truckWingBlue: new THREE.MeshStandardMaterial({ color: 0x1e40af, roughness: 0.4 }),
      tireBlack: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 })
    };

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
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(`COSMETICS OEM 1F · DAY ${s.currentDay || 1}`, 10, 19);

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

    const lamps = [
      { y: 54, active: s.isOutage, color: '#ef4444' },
      { y: 84, active: !s.isOutage && (s.capacityUtilPct > 95 || s.dockUtilPct > 100 || s.isCashAlert), color: '#f59e0b' },
      { y: 114, active: !s.isOutage && s.capacityUtilPct <= 95 && s.dockUtilPct <= 100 && !s.isCashAlert, color: '#22c55e' }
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
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(`OEE ${s.oeePct}% | 도크 ${s.dockUtilPct}%`, 12, 146);

    if (this.andonTex) this.andonTex.needsUpdate = true;
  }

  _makeZoneSign(text, bg = '#1e40af') {
    const c = document.createElement('canvas');
    c.width = 320;
    c.height = 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 320, 64);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 160, 34);
    const tex = new this.THREE.CanvasTexture(c);
    return new this.THREE.Mesh(
      new this.THREE.PlaneGeometry(6.8, 1.35),
      new this.THREE.MeshBasicMaterial({ map: tex })
    );
  }

  _buildHallAndExterior() {
    const THREE = this.THREE;

    // Raised 1F factory foundation slab (dock height = 0.55 above yard asphalt)
    const slab = new THREE.Mesh(new THREE.BoxGeometry(PLANT_W, 0.55, PLANT_D), this.mat.slabEdge);
    slab.position.set(0, -0.08, 0);
    slab.receiveShadow = true;
    this.scene.add(slab);

    // Clean wide epoxy factory floor
    const epoxy = new THREE.Mesh(new THREE.PlaneGeometry(PLANT_W - 0.6, PLANT_D - 0.6), this.mat.floorEpoxy);
    epoxy.rotation.x = -Math.PI / 2;
    epoxy.position.set(0, 0.21, 0);
    epoxy.receiveShadow = true;
    this.scene.add(epoxy);

    // Left (Inbound) & Right (Outbound) Asphalt Logistics Yards
    [-PLANT_W / 2 - 9, PLANT_W / 2 + 9].forEach((ax) => {
      const apron = new THREE.Mesh(new THREE.PlaneGeometry(18, PLANT_D + 6), this.mat.asphalt);
      apron.rotation.x = -Math.PI / 2;
      apron.position.set(ax, -0.32, 0);
      apron.receiveShadow = true;
      this.scene.add(apron);

      // Yellow parking bay lines
      [-7.5, -2.5, 2.5, 7.5].forEach((lz) => {
        const line = new THREE.Mesh(new THREE.PlaneGeometry(12, 0.18), this.mat.safetyYellow);
        line.rotation.x = -Math.PI / 2;
        line.position.set(ax, -0.3, lz);
        this.scene.add(line);
      });
    });

    // Zone floor divider stripes (white & safety yellow)
    [-21.5, -9.2, 12.2, 23.2].forEach((zx) => {
      const div = new THREE.Mesh(new THREE.PlaneGeometry(0.18, PLANT_D - 2.4), this.mat.safetyYellow);
      div.rotation.x = -Math.PI / 2;
      div.position.set(zx, 0.22, 0);
      this.scene.add(div);
    });

    // Main central walkway / AGV lane stripes
    [-5.8, 5.8].forEach((zPos) => {
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(PLANT_W - 4, 0.16), this.mat.columnWhite);
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(0, 0.22, zPos);
      this.scene.add(stripe);
    });

    // Back structural wall
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(PLANT_W, HALL_H, 0.35), this.mat.wallWhite);
    backWall.position.set(0, HALL_H / 2 + 0.2, -PLANT_D / 2 + 0.18);
    backWall.receiveShadow = true;
    this.scene.add(backWall);

    // Bright white structural columns along perimeter & central bays
    const colXs = [-31, -21.5, -9.2, 1.5, 12.2, 23.2, 31];
    colXs.forEach((cx) => {
      [-12.4, 12.4].forEach((cz) => {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.8, HALL_H, 0.8), this.mat.columnWhite);
        col.position.set(cx, HALL_H / 2 + 0.2, cz);
        col.castShadow = true;
        this.scene.add(col);
      });
    });

    // Overhead ceiling trusses & glowing LED strip lights
    [-7.5, 0, 7.5].forEach((lz) => {
      const led = new THREE.Mesh(new THREE.BoxGeometry(PLANT_W - 4, 0.1, 0.28), this.mat.ledStrip);
      led.position.set(0, HALL_H - 0.15, lz);
      this.scene.add(led);
    });

    // Overhead Zone Signboards along the front edge
    const zoneSigns = [
      { x: -26.5, text: '① 입고 하역·창고', bg: '#0369a1' },
      { x: -15.5, text: '② 원료·유화배합', bg: '#1e40af' },
      { x: 1.5, text: '③ ISO 22716 충진·캡핑', bg: '#047857' },
      { x: 17.5, text: '④ AOI검사·로봇포장', bg: '#4338ca' },
      { x: 27.5, text: '⑤ 출하 상차 하역장', bg: '#b45309' }
    ];
    zoneSigns.forEach((zs) => {
      const sign = this._makeZoneSign(zs.text, zs.bg);
      sign.position.set(zs.x, HALL_H - 0.8, -PLANT_D / 2 + 0.42);
      this.scene.add(sign);
    });

    // Optional front glass facade & roof (toggled by cutaway)
    this.shellGroup = new THREE.Group();
    const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(PLANT_W, HALL_H, 0.14), this.mat.glass);
    frontGlass.position.set(0, HALL_H / 2 + 0.2, PLANT_D / 2);
    this.shellGroup.add(frontGlass);
    this.scene.add(this.shellGroup);

    this.roofGroup = new THREE.Group();
    const roof = new THREE.Mesh(new THREE.BoxGeometry(PLANT_W + 0.8, 0.4, PLANT_D + 0.8), this.mat.slabEdge);
    roof.position.set(0, HALL_H + 0.4, 0);
    this.roofGroup.add(roof);
    this.scene.add(this.roofGroup);
  }

  _createAndonTower(height = 1.0, isDock = false) {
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
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.38, 10), lampMat);
    lamp.position.y = height + 0.18;
    g.add(lamp);
    if (isDock) this.dockLights.push(lampMat);
    else this.andonLights.push(lampMat);
    return g;
  }

  /**
   * 5톤 윙바디 화물 트럭 생성 (입고/출하 하역장)
   */
  _createWingTruck(facingRight = true) {
    const THREE = this.THREE;
    const g = new THREE.Group();

    // Cargo box
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.0, 2.5), this.mat.truckWingBlue);
    cargo.position.set(-1.1, 2.15, 0);
    cargo.castShadow = true;
    g.add(cargo);

    // White stripe on cargo side
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(6.85, 0.32, 2.54), this.mat.truckCabWhite);
    stripe.position.set(-1.1, 2.2, 0);
    g.add(stripe);

    // Cab
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.4, 2.35), this.mat.truckCabWhite);
    cab.position.set(3.45, 1.85, 0);
    cab.castShadow = true;
    g.add(cab);

    // Windshield
    const wind = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.95, 2.05), this.mat.darkGlass);
    wind.position.set(4.52, 2.25, 0);
    g.add(wind);

    // Chassis & wheels
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.35, 2.2), this.mat.steel);
    chassis.position.set(0.2, 0.65, 0);
    g.add(chassis);

    [-3.1, -1.6, 3.3].forEach((wx) => {
      [-1.18, 1.18].forEach((wz) => {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.32, 12), this.mat.tireBlack);
        wheel.rotation.x = Math.PI / 2;
        wheel.position.set(wx, 0.52, wz);
        g.add(wheel);
      });
    });

    if (!facingRight) g.rotation.y = Math.PI;
    return g;
  }

  /**
   * 전동 지게차 (입고/출하 하역용)
   */
  _createForklift(facingRight = true) {
    const THREE = this.THREE;
    const g = new THREE.Group();

    const body = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.85, 1.1), this.mat.safetyYellow);
    body.position.set(-0.2, 0.68, 0);
    body.castShadow = true;
    g.add(body);

    // Overhead guard cage
    const cage = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.15, 0.98), this.mat.darkGlass);
    cage.position.set(-0.2, 1.55, 0);
    g.add(cage);

    // Mast & forks
    const mast = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.4, 0.95), this.mat.steel);
    mast.position.set(0.75, 1.4, 0);
    g.add(mast);

    [-0.28, 0.28].forEach((fz) => {
      const fork = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.14), this.mat.steel);
      fork.position.set(1.3, 0.45, fz);
      g.add(fork);
    });

    // Pallet cargo carried on forks
    const pallet = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.78, 0.95), this.mat.crateBrown);
    pallet.position.set(1.3, 0.92, 0);
    pallet.castShadow = true;
    g.add(pallet);

    if (!facingRight) g.rotation.y = Math.PI;
    return g;
  }

  _createDockBay(xPos, zPos, side = 'left') {
    const THREE = this.THREE;
    const g = new THREE.Group();
    const dir = side === 'left' ? -1 : 1;

    // Dock shutter portal frame
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.8, 3.6), this.mat.steel);
    frame.position.set(xPos, 2.1, zPos);
    g.add(frame);

    // Open dark loading doorway
    const opening = new THREE.Mesh(new THREE.BoxGeometry(0.5, 3.2, 2.9), this.mat.darkGlass);
    opening.position.set(xPos, 1.85, zPos);
    g.add(opening);

    // Dock leveler steel bridge plate
    const leveler = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.12, 2.6), this.mat.safetyYellow);
    leveler.position.set(xPos + dir * 0.5, 0.26, zPos);
    g.add(leveler);

    // Dock status traffic light
    const light = this._createAndonTower(0.5, true);
    light.position.set(xPos, 3.9, zPos + 1.5);
    g.add(light);

    return g;
  }

  _createBlueMachine(w = 3.4, h = 2.1, d = 2.2, withFeeder = true) {
    const THREE = this.THREE;
    const g = new THREE.Group();

    const base = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.56, d), this.mat.machineBody);
    base.position.y = h * 0.28;
    base.castShadow = true;
    base.receiveShadow = true;
    g.add(base);

    const hood = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, h * 0.36, d * 0.86), this.mat.machineBlue);
    hood.position.y = h * 0.72;
    hood.castShadow = true;
    g.add(hood);

    const ridge = new THREE.Mesh(new THREE.CylinderGeometry(d * 0.42, d * 0.42, w * 0.9, 14, 1, false, 0, Math.PI), this.mat.machineBlue);
    ridge.rotation.z = Math.PI / 2;
    ridge.rotation.x = -Math.PI / 2;
    ridge.position.y = h * 0.88;
    g.add(ridge);

    const win = new THREE.Mesh(new THREE.BoxGeometry(w * 0.58, h * 0.28, 0.08), this.mat.darkGlass);
    win.position.set(0, h * 0.72, d * 0.44);
    g.add(win);

    if (withFeeder) {
      const feeder = new THREE.Mesh(new THREE.BoxGeometry(w * 0.75, h * 0.26, 0.48), this.mat.steel);
      feeder.position.set(0, h * 0.4, d * 0.5 + 0.22);
      g.add(feeder);
    }

    const mon = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.38, 0.06), this.mat.darkGlass);
    mon.position.set(w * 0.35, h * 0.86, d * 0.5 + 0.16);
    g.add(mon);

    const andon = this._createAndonTower(0.65, false);
    andon.position.set(-w * 0.4, h * 0.92, -d * 0.34);
    g.add(andon);

    return g;
  }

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
   * ZONE 1: 좌측 입고 하역장 (윙바디 트럭 2~3대 + 도크 레벨러 + 입고 지게차 + 원료·용기 랙)
   */
  _buildInboundDockAndStorage() {
    const THREE = this.THREE;
    const leftEdge = -PLANT_W / 2;

    // 2 primary inbound dock bays + trucks backed in
    [-5.0, 5.0].forEach((dz) => {
      this.scene.add(this._createDockBay(leftEdge, dz, 'left'));
      const truck = this._createWingTruck(false); // cab faces away from building (-X)
      truck.position.set(leftEdge - 4.7, -0.32, dz);
      this.scene.add(truck);
    });

    // Extra waiting inbound truck (appears when dock congestion or supply delay happens)
    this.queueTruckIn = this._createWingTruck(false);
    this.queueTruckIn.position.set(leftEdge - 14.5, -0.32, 0);
    this.queueTruckIn.visible = false;
    this.scene.add(this.queueTruckIn);

    // 3-tier Raw Material & Bottle/Pump Pallet Racks
    [-8.5, 8.5].forEach((rz) => {
      const rack = new THREE.Group();
      for (let lvl = 0; lvl < 3; lvl += 1) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.14, 2.0), this.mat.rackOrange);
        beam.position.set(0, 1.0 + lvl * 1.5, 0);
        rack.add(beam);
        for (let b = -1; b <= 1; b += 1) {
          const crate = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.9, 1.4), this.mat.crateBrown);
          crate.position.set(b * 1.7, 1.52 + lvl * 1.5, 0);
          crate.castShadow = true;
          rack.add(crate);
        }
      }
      [-2.7, 0, 2.7].forEach((px) => {
        [-0.95, 0.95].forEach((pz) => {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 4.8, 0.14), this.mat.rackBlue);
          post.position.set(px, 2.4, pz);
          rack.add(post);
        });
      });
      rack.position.set(-25.8, 0.2, rz);
      this.scene.add(rack);
    });

    // Animated Inbound Forklift shuttling pallets from dock to storage
    this.inboundForklift = this._createForklift(true);
    this.inboundForklift.position.set(-28.5, 0.2, 0);
    this.scene.add(this.inboundForklift);

    this.scene.add(this._createOperator(-28.5, 0.2, -3.5, Math.PI / 2));
  }

  /**
   * ZONE 2: 원료 칭량 · 진공 유화·배합 탱크 6기 + AGV
   */
  _buildMixingZone() {
    const THREE = this.THREE;
    const cols = [-19.2, -15.2, -11.2];
    const rows = [-6.8, 6.8];

    rows.forEach((rz) => {
      cols.forEach((cx) => {
        const tankGroup = new THREE.Group();
        const vessel = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.35, 2.8, 18), this.mat.machineBody);
        vessel.position.y = 1.7;
        vessel.castShadow = true;
        tankGroup.add(vessel);

        const collar = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.42, 0.42, 18), this.mat.machineBlue);
        collar.position.y = 3.15;
        tankGroup.add(collar);

        const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 0.8, 12), this.mat.machineBlueDark);
        motor.position.y = 3.75;
        tankGroup.add(motor);

        const panel = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.5, 0.45), this.mat.machineBody);
        panel.position.set(1.65, 0.75, 0);
        tankGroup.add(panel);

        const andon = this._createAndonTower(0.55, false);
        andon.position.set(1.65, 1.5, 0);
        tankGroup.add(andon);

        tankGroup.position.set(cx, 0.2, rz);
        this.scene.add(tankGroup);

        const agitator = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.14, 0.22), this.mat.safetyYellow);
        agitator.position.set(cx, 4.4, rz);
        this.scene.add(agitator);
        this.spindles.push({ mesh: agitator, baseY: 4.4, phase: cx + rz, isRotor: true });
      });
    });

    // Animated AGV transporting bulk cosmetic drums to filling lines
    this.agvGroup = new THREE.Group();
    const agvBody = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.45, 1.3), this.mat.safetyYellow);
    agvBody.position.y = 0.28;
    agvBody.castShadow = true;
    this.agvGroup.add(agvBody);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 1.05, 14), this.mat.machineBlue);
    drum.position.y = 1.0;
    this.agvGroup.add(drum);
    this.agvGroup.position.set(-15, 0.2, 0);
    this.scene.add(this.agvGroup);

    this.scene.add(this._createOperator(-15.5, 0.2, -3.5, Math.PI));
  }

  /**
   * ZONE 3: ISO 22716 자동 충진·캡핑·라벨링 병렬 라인 (참고 이미지 스타일 핵심)
   */
  _buildFillingZone() {
    const THREE = this.THREE;
    const y = 0.2;

    const buildLine = (zPos, parent) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(19.5, 0.16, 1.15), this.mat.conveyorBelt);
      rail.position.set(1.5, y + 0.95, zPos);
      parent.add(rail);

      [-5.6, -0.8, 4.0, 8.8].forEach((mx) => {
        const m = this._createBlueMachine(3.2, 2.15, 2.25, true);
        m.position.set(mx, y, zPos);
        parent.add(m);
      });

      for (let i = 0; i < 6; i += 1) {
        const bottleTray = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.22, 0.58), this.mat.pcbGreen);
        bottleTray.position.set(-7.5 + i * 3.1, y + 1.14, zPos);
        parent.add(bottleTray);
        this.workpieces.push({ mesh: bottleTray, minX: -7.8, maxX: 11.0, speed: 2.2 });
      }
    };

    buildLine(-7.4, this.scene);
    buildLine(7.4, this.scene);

    // Expandable 3rd parallel filling line
    this.line3Group = new THREE.Group();
    buildLine(0.0, this.line3Group);
    this.line3Group.visible = false;
    this.scene.add(this.line3Group);

    // Central operator workstations island (reference photo desks, dual monitors, blue chairs)
    [-3.5, 2.0, 7.5].forEach((dx) => {
      const desk = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.12, 1.6), this.mat.deskTop);
      desk.position.set(dx, y + 0.9, 2.4);
      desk.castShadow = true;
      this.scene.add(desk);

      [-0.7, 0.7].forEach((mx) => {
        const mon = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.42, 0.06), this.mat.darkGlass);
        mon.position.set(dx + mx, y + 1.24, 2.4);
        this.scene.add(mon);
      });

      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.1, 0.55), this.mat.chairBlue);
      seat.position.set(dx, y + 0.55, 3.5);
      this.scene.add(seat);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.1), this.mat.chairBlue);
      back.position.set(dx, y + 0.85, 3.75);
      this.scene.add(back);
    });

    // Foreground Standing KPI Andon Display Kiosk
    const kioskPole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 2.2, 10), this.mat.steel);
    kioskPole.position.set(-6.8, y + 1.1, 3.2);
    this.scene.add(kioskPole);

    const kioskFrame = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.65, 0.14), this.mat.columnWhite);
    kioskFrame.position.set(-6.8, y + 2.38, 3.2);
    kioskFrame.rotation.y = 0.4;
    this.scene.add(kioskFrame);

    const kioskScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(2.4, 1.45),
      new THREE.MeshBasicMaterial({ map: this.andonTex })
    );
    kioskScreen.position.set(-6.74, y + 2.38, 3.28);
    kioskScreen.rotation.y = 0.4;
    this.scene.add(kioskScreen);

    // Blue-smocked cleanroom operators
    this.scene.add(this._createOperator(-4.2, y, -4.6, Math.PI));
    this.scene.add(this._createOperator(3.6, y, -4.6, Math.PI));
    this.scene.add(this._createOperator(-0.5, y, 4.6, 0));
    this.scene.add(this._createOperator(6.8, y, 4.6, 0));
  }

  /**
   * ZONE 4: AOI 광학검사 + 불량 폐기 존 + 6축 팔레타이징 로봇 + 유리 관제실
   */
  _buildQcPackagingAndControl() {
    const THREE = this.THREE;
    const y = 0.2;

    [-4.6, 4.6].forEach((az) => {
      const belt = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.16, 1.1), this.mat.conveyorBelt);
      belt.position.set(16.8, y + 0.95, az);
      this.scene.add(belt);

      const tunnel = this._createBlueMachine(3.6, 2.1, 2.2, false);
      tunnel.position.set(15.2, y, az);
      this.scene.add(tunnel);

      const scan = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.9, 1.6), this.mat.cyanBeam);
      scan.position.set(15.2, y + 1.5, az);
      this.scene.add(scan);
      this.scanBars.push({ mesh: scan, baseX: 15.2, phase: az });

      const upg = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.2, 1.8), this.mat.machineBlueDark);
      upg.position.set(18.2, y + 1.4, az);
      upg.visible = false;
      this.scene.add(upg);
      this.aoiUpgradeMeshes.push(upg);

      for (let i = 0; i < 3; i += 1) {
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.48, 0.62), this.mat.crateBrown);
        box.position.set(13.0 + i * 2.8, y + 1.26, az);
        this.scene.add(box);
        this.workpieces.push({ mesh: box, minX: 12.6, maxX: 21.0, speed: 1.6 });
      }
    });

    // Red Defect / Scrap Bin Zone
    const scrapBin = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.7, 1.8), this.mat.steel);
    scrapBin.position.set(15.0, y + 0.35, 9.6);
    this.scene.add(scrapBin);
    for (let i = 0; i < 6; i += 1) {
      const sb = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.45, 0.55), this.mat.scrapRed);
      sb.position.set(14.3 + (i % 3) * 0.7, y + 0.92 + Math.floor(i / 3) * 0.48, 9.6);
      sb.visible = i < 2;
      this.scene.add(sb);
      this.scrapBoxes.push(sb);
    }

    // 6-Axis Articulated Palletizing Robot Arm
    this.robotBase = new THREE.Group();
    this.robotBase.position.set(21.4, y, 0);
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.9, 1.1, 12), this.mat.steel);
    ped.position.y = 0.55;
    this.robotBase.add(ped);

    const turret = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.85, 0.9), this.mat.robotOrange);
    turret.position.y = 1.45;
    this.robotBase.add(turret);

    this.robotArmUpper = new THREE.Group();
    this.robotArmUpper.position.set(0, 1.85, 0);
    const arm1 = new THREE.Mesh(new THREE.BoxGeometry(0.36, 2.2, 0.36), this.mat.robotOrange);
    arm1.position.set(0.4, 1.0, 0);
    arm1.rotation.z = -0.35;
    this.robotArmUpper.add(arm1);

    const arm2 = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.3, 0.3), this.mat.columnWhite);
    arm2.position.set(1.55, 1.85, 0);
    this.robotArmUpper.add(arm2);

    const gripper = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.5, 0.65), this.mat.crateBrown);
    gripper.position.set(2.4, 1.5, 0);
    this.robotArmUpper.add(gripper);

    this.robotBase.add(this.robotArmUpper);
    this.scene.add(this.robotBase);

    // Glass-Walled Plant Control Room on back-right
    const ctrlGlass = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.6, 3.8), this.mat.glass);
    ctrlGlass.position.set(17.8, y + 1.8, -10.2);
    this.scene.add(ctrlGlass);

    const wallMon = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.7), new THREE.MeshBasicMaterial({ map: this.andonTex }));
    wallMon.position.set(17.8, y + 2.3, -11.9);
    this.scene.add(wallMon);

    this.scene.add(this._createOperator(17.8, y, -9.2, Math.PI));
  }

  /**
   * ZONE 5: 우측 완제품 출하 하역장 (출하 팔레트 대기 + 출하 지게차 + 도크 레벨러 + 출하 윙바디 트럭)
   */
  _buildOutboundDock() {
    const THREE = this.THREE;
    const rightEdge = PLANT_W / 2;

    // Staging finished goods pallets
    [-7.5, 7.5].forEach((pz) => {
      for (let i = 0; i < 2; i += 1) {
        const pal = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.25, 1.7), this.mat.crateBrown);
        pal.position.set(25.6 + i * 2.3, 0.84, pz);
        pal.castShadow = true;
        this.scene.add(pal);
      }
    });

    // 2 primary outbound dock bays + trucks backed in
    [-5.0, 5.0].forEach((dz) => {
      this.scene.add(this._createDockBay(rightEdge, dz, 'right'));
      const truck = this._createWingTruck(true); // cab faces away from building (+X)
      truck.position.set(rightEdge + 4.7, -0.32, dz);
      this.scene.add(truck);
    });

    // Optional 3rd outbound dock bay + truck (visible when dockBays >= 3)
    const bay3 = this._createDockBay(rightEdge, 0, 'right');
    const truck3 = this._createWingTruck(true);
    truck3.position.set(rightEdge + 4.7, -0.32, 0);
    const extraGroup = new THREE.Group();
    extraGroup.add(bay3);
    extraGroup.add(truck3);
    extraGroup.visible = false;
    this.scene.add(extraGroup);
    this.extraDockTrucks.push(extraGroup);

    // Waiting outbound truck (visible when dock utilization > 100% / demurrage alert!)
    this.queueTruckOut = this._createWingTruck(true);
    this.queueTruckOut.position.set(rightEdge + 14.5, -0.32, 0);
    this.queueTruckOut.visible = false;
    this.scene.add(this.queueTruckOut);

    // Animated Outbound Forklift loading pallets into shipping dock
    this.outboundForklift = this._createForklift(true);
    this.outboundForklift.position.set(26.5, 0.2, 0);
    this.scene.add(this.outboundForklift);

    this.scene.add(this._createOperator(28.5, 0.2, -3.5, -Math.PI / 2));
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
        this.desiredTarget.x -= dx * 0.06;
        this.desiredTarget.z -= dy * 0.06;
      } else {
        this.desiredSpherical.theta -= dx * 0.0065;
        this.desiredSpherical.phi = Math.max(0.25, Math.min(1.42, this.desiredSpherical.phi - dy * 0.0065));
      }
    });

    dom.addEventListener('contextmenu', (e) => e.preventDefault());

    dom.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.desiredSpherical.radius = Math.max(16, Math.min(95, this.desiredSpherical.radius + e.deltaY * 0.035));
    }, { passive: false });

    this._onResize = () => this._resize();
    window.addEventListener('resize', this._onResize);
  }

  _resize() {
    if (!this.renderer || !this.container) return;
    const w = Math.max(320, this.container.clientWidth || 920);
    const h = Math.max(300, this.container.clientHeight || 460);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  setViewMode(mode) {
    this.viewMode = mode;
    if (mode === 'all') {
      this.desiredTarget.set(0, 2.2, 0);
      this.desiredSpherical = { theta: 0.42, phi: 1.02, radius: 58 };
    } else if (mode === 'inbound') {
      this.desiredTarget.set(-30, 1.8, 0);
      this.desiredSpherical = { theta: -0.45, phi: 1.02, radius: 28 };
    } else if (mode === 'mixing') {
      this.desiredTarget.set(-15, 2.0, 0);
      this.desiredSpherical = { theta: 0.35, phi: 1.02, radius: 24 };
    } else if (mode === 'filling') {
      this.desiredTarget.set(1.5, 1.8, 0.5);
      this.desiredSpherical = { theta: 0.48, phi: 1.06, radius: 25 };
    } else if (mode === 'qc_outbound') {
      this.desiredTarget.set(25, 1.8, 0);
      this.desiredSpherical = { theta: 0.55, phi: 1.02, radius: 29 };
    }
    this._applyCutaway();
  }

  setCutaway(enabled) {
    this.cutaway = Boolean(enabled);
    this._applyCutaway();
  }

  _applyCutaway() {
    if (!this.shellGroup || !this.roofGroup) return;
    const hide = this.cutaway || this.viewMode !== 'all';
    this.shellGroup.visible = !hide;
    this.roofGroup.visible = !hide;
  }

  updateState(nextState = {}) {
    this.state = { ...this.state, ...nextState };

    if (this.line3Group) {
      this.line3Group.visible = Number(this.state.assemblyLines) === 3;
    }

    this.aoiUpgradeMeshes.forEach((m) => {
      m.visible = Boolean(this.state.aoiUpgrade);
    });

    this.extraDockTrucks.forEach((g) => {
      g.visible = Number(this.state.dockBays) >= 3;
    });

    // Queued waiting trucks appear when dock capacity overflows or inbound outage occurs
    if (this.queueTruckIn) {
      this.queueTruckIn.visible = Boolean(this.state.isOutage || this.state.dockUtilPct > 100);
    }
    if (this.queueTruckOut) {
      this.queueTruckOut.visible = Boolean(this.state.dockUtilPct > 100);
    }

    const activeRatio = this.state.shiftHours >= 24 ? 1.0 : this.state.shiftHours >= 16 ? 0.78 : 0.55;
    this.operators.forEach((op, idx) => {
      op.visible = !this.state.isOutage && !this.state.isWeekend && idx < Math.max(2, Math.ceil(this.operators.length * activeRatio));
    });

    const scrapCount = Math.min(this.scrapBoxes.length, Math.max(1, Math.round(this.state.defectPct * 0.75)));
    this.scrapBoxes.forEach((sb, idx) => {
      sb.visible = idx < scrapCount;
    });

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

    const speedFactor = (this.state.isOutage || this.state.isWeekend)
      ? 0
      : Math.max(0.25, (this.state.oeePct / 80) * (this.state.shiftHours >= 16 ? 1.15 : 0.9));

    // Production Andon lights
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

    // Dock traffic lights (red on outage, amber on dock congestion > 100%, green normal)
    const dockBusy = this.state.dockUtilPct > 100;
    this.dockLights.forEach((mat) => {
      if (this.state.isOutage) {
        mat.color.setHex(0xef4444);
        mat.emissive.setHex(0xef4444);
        mat.emissiveIntensity = pulse;
      } else if (dockBusy) {
        mat.color.setHex(0xf59e0b);
        mat.emissive.setHex(0xf59e0b);
        mat.emissiveIntensity = pulse;
      } else if (this.state.isWeekend) {
        mat.color.setHex(0x64748b);
        mat.emissive.setHex(0x334155);
        mat.emissiveIntensity = 0.2;
      } else {
        mat.color.setHex(0x22c55e);
        mat.emissive.setHex(0x22c55e);
        mat.emissiveIntensity = 0.6;
      }
    });

    if (speedFactor > 0) {
      // Mixing tank rotors
      this.spindles.forEach((s) => {
        s.mesh.rotation.y = this.clockTime * 4.2 * speedFactor + s.phase;
      });

      // Inbound forklift shuttling between dock doors & storage racks
      if (this.inboundForklift) {
        this.inboundForklift.position.x = -27.5 + Math.sin(this.clockTime * 0.9 * speedFactor) * 2.8;
        this.inboundForklift.position.z = Math.cos(this.clockTime * 0.45 * speedFactor) * 4.2;
      }

      // AGV carrying bulk drums from mixing to filling
      if (this.agvGroup) {
        this.agvGroup.position.x = -14.5 + Math.sin(this.clockTime * 0.7 * speedFactor) * 5.2;
      }

      // Filling & AOI conveyor workpieces
      this.workpieces.forEach((wp) => {
        wp.mesh.position.x += dt * wp.speed * speedFactor;
        if (wp.mesh.position.x > wp.maxX) wp.mesh.position.x = wp.minX;
      });

      // AOI laser scan bars
      this.scanBars.forEach((sb) => {
        sb.mesh.position.x = sb.baseX + Math.sin(this.clockTime * 3.2 * speedFactor + sb.phase) * 1.2;
      });

      // 6-axis palletizing robot arm
      if (this.robotBase && this.robotArmUpper) {
        this.robotBase.rotation.y = Math.sin(this.clockTime * 1.1 * speedFactor) * 0.85;
        this.robotArmUpper.rotation.z = Math.sin(this.clockTime * 2.2 * speedFactor) * 0.14;
      }

      // Outbound forklift loading pallets into outbound shipping docks
      if (this.outboundForklift) {
        this.outboundForklift.position.x = 27.2 + Math.sin(this.clockTime * 0.85 * speedFactor + 1.2) * 2.6;
        this.outboundForklift.position.z = Math.cos(this.clockTime * 0.45 * speedFactor + 1.0) * 4.2;
      }
    }

    this.renderer.render(this.scene, this.camera);
  }
}
