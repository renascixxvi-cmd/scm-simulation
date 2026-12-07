// 업종별 3D 월드 테마(항만 크레인·컨테이너, 콜드체인 냉동기·온실, D2C 드론패드·직배송, B2B 클린룸 덕트)
// 및 중간 단계(도매) 바이패스에 따른 도로·트럭·건물 동적 전환을 담당합니다.

import { NODE_META } from '../config.js';
import { isNodeBypassed } from '../engine/simulation.js';

const THREE = globalThis.THREE;

const THEME_PALETTES = {
  traditional: {
    sky: 0xf1f5f9,
    plinth: 0xf8fafc,
    cargo: 0xffffff,
    cab: 0x2563eb,
    bulkCargo: 0x334155,
    bulkCab: 0xf59e0b
  },
  d2c: {
    sky: 0xeef2ff,
    plinth: 0xf5f3ff,
    cargo: 0x4f46e5,
    cab: 0x38bdf8,
    bulkCargo: 0x312e81,
    bulkCab: 0x06b6d4
  },
  coldchain: {
    sky: 0xecfeff,
    plinth: 0xf0fdfa,
    cargo: 0xe0f2fe,
    cab: 0x06b6d4,
    bulkCargo: 0xcffafe,
    bulkCab: 0x0284c7
  },
  b2b_mto: {
    sky: 0xe2e8f0,
    plinth: 0xf1f5f9,
    cargo: 0x334155,
    cab: 0xf59e0b,
    bulkCargo: 0x1e293b,
    bulkCab: 0xeab308
  },
  global_import: {
    sky: 0xe0f2fe,
    plinth: 0xf8fafc,
    cargo: 0xdc2626,
    cab: 0x0f172a,
    bulkCargo: 0x0284c7,
    bulkCab: 0xf97316
  }
};

export const modelTheme3dMethods = {
  buildModelThemes() {
    this.modelThemeGroups = {
      traditional: new THREE.Group(),
      d2c: new THREE.Group(),
      coldchain: new THREE.Group(),
      b2b_mto: new THREE.Group(),
      global_import: new THREE.Group()
    };
    this.themeAnim = {
      coldFans: [],
      portTrolley: null,
      d2cPadRing: null
    };

    Object.entries(this.modelThemeGroups).forEach(([id, group]) => {
      group.visible = id === 'traditional';
      this.scene.add(group);
    });

    this._buildD2cThemeProps(this.modelThemeGroups.d2c);
    this._buildColdchainThemeProps(this.modelThemeGroups.coldchain);
    this._buildB2bThemeProps(this.modelThemeGroups.b2b_mto);
    this._buildGlobalImportThemeProps(this.modelThemeGroups.global_import);
    this._buildIndustryInteriorOverlays();
  },

  _buildIndustryInteriorOverlays() {
    this.interiorOverlays = {
      SUPPLIER: {},
      DISTRIBUTOR: {},
      RETAILER: {}
    };
    this.dcDirectLaneOverlay = null;

    const addOverlay = (nodeId, modelId) => {
      const parent = this.interiors && this.interiors[nodeId];
      if (!parent) return null;
      const grp = new THREE.Group();
      grp.visible = false;
      parent.add(grp);
      this.interiorOverlays[nodeId][modelId] = grp;
      return grp;
    };

    // 1. SUPPLIER interior overlays
    const supCold = addOverlay('SUPPLIER', 'coldchain');
    if (supCold) {
      const crateColors = [0x22c55e, 0xf97316, 0x84cc16];
      const cGeo = new THREE.BoxGeometry(0.42, 0.28, 0.36);
      for (let i = 0; i < 6; i += 1) {
        const m = new THREE.Mesh(cGeo, new THREE.MeshStandardMaterial({ color: crateColors[i % 3], roughness: 0.5 }));
        m.position.set(-2.2 + (i % 3) * 0.52, 0.42 + Math.floor(i / 3) * 0.30, 1.15);
        supCold.add(m);
      }
      const frostWall = new THREE.Mesh(
        new THREE.BoxGeometry(5.6, 0.14, 0.14),
        new THREE.MeshStandardMaterial({ color: 0x06b6d4, emissive: 0x06b6d4, emissiveIntensity: 0.6 })
      );
      frostWall.position.set(0, 1.85, -1.9);
      supCold.add(frostWall);
    }

    const supB2b = addOverlay('SUPPLIER', 'b2b_mto');
    if (supB2b) {
      const canMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.8, roughness: 0.2 });
      const canGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.85, 12);
      for (let i = 0; i < 4; i += 1) {
        const can = new THREE.Mesh(canGeo, canMat);
        can.position.set(-1.6 + i * 0.55, 0.68, 1.15);
        supB2b.add(can);
      }
    }

    const supImport = addOverlay('SUPPLIER', 'global_import');
    if (supImport) {
      const cols = [0xdc2626, 0x0284c7, 0xea580c];
      const boxGeo = new THREE.BoxGeometry(0.85, 0.58, 0.48);
      cols.forEach((hex, idx) => {
        const c = new THREE.Mesh(boxGeo, new THREE.MeshStandardMaterial({ color: hex, roughness: 0.5 }));
        c.position.set(-1.6 + idx * 1.1, 0.55, 1.25);
        this.addEdges(c, 0.25);
        supImport.add(c);
      });
    }

    // 2. DISTRIBUTOR (DC) interior overlays + Direct Bypass Express Lane
    const dcCold = addOverlay('DISTRIBUTOR', 'coldchain');
    if (dcCold) {
      const curtain = new THREE.Mesh(
        new THREE.PlaneGeometry(0.12, 1.9),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.35, side: THREE.DoubleSide })
      );
      curtain.scale.x = 34;
      curtain.rotation.y = Math.PI / 2;
      curtain.position.set(-0.2, 1.2, 0);
      dcCold.add(curtain);
    }

    const dcD2c = addOverlay('DISTRIBUTOR', 'd2c');
    if (dcD2c) {
      const trackMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      [-0.5, 0.6, 1.7].forEach((tx) => {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 3.6), trackMat);
        strip.position.set(tx, 0.26, 0);
        dcD2c.add(strip);
      });
    }

    if (this.interiors && this.interiors.DISTRIBUTOR) {
      const expressLane = new THREE.Group();
      const laneStrip = new THREE.Mesh(
        new THREE.PlaneGeometry(0.65, 3.8),
        new THREE.MeshBasicMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.32, side: THREE.DoubleSide })
      );
      laneStrip.rotation.x = -Math.PI / 2;
      laneStrip.position.set(2.15, 0.255, 0);
      const beacon = new THREE.Mesh(
        new THREE.BoxGeometry(0.7, 0.14, 0.14),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 0.9 })
      );
      beacon.position.set(2.15, 1.65, 1.85);
      expressLane.add(laneStrip, beacon);
      expressLane.visible = false;
      this.interiors.DISTRIBUTOR.add(expressLane);
      this.dcDirectLaneOverlay = expressLane;
    }

    // 3. RETAILER interior overlays
    const retD2c = addOverlay('RETAILER', 'd2c');
    if (retD2c) {
      // Dark Store online packing stations + courier totes
      const deskMat = new THREE.MeshStandardMaterial({ color: 0x312e81, roughness: 0.45 });
      const toteMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.4 });
      [-0.6, 0.8].forEach((dx) => {
        const desk = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.58, 0.62), deskMat);
        desk.position.set(dx, 0.54, 1.15);
        const tote = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.24, 0.34), toteMat);
        tote.position.set(dx, 0.95, 1.15);
        retD2c.add(desk, tote);
      });
    }

    const retCold = addOverlay('RETAILER', 'coldchain');
    if (retCold) {
      // Glass-front chilled display cases
      const glassMat = new THREE.MeshStandardMaterial({
        color: 0xbae6fd, transparent: true, opacity: 0.45, roughness: 0.15
      });
      [-0.4, 1.4].forEach((cx) => {
        const glass = new THREE.Mesh(new THREE.BoxGeometry(0.10, 1.25, 2.5), glassMat);
        glass.position.set(cx, 0.92, -0.45);
        retCold.add(glass);
      });
    }

    const retB2b = addOverlay('RETAILER', 'b2b_mto');
    if (retB2b) {
      // B2B Pallet Receiving & QC Inspection Desk
      const desk = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 0.72, 0.75),
        new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45 })
      );
      desk.position.set(0.4, 0.60, 1.25);
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(2.22, 0.08, 0.77),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4 })
      );
      stripe.position.set(0.4, 0.98, 1.25);
      retB2b.add(desk, stripe);
    }
  },

  _buildD2cThemeProps(g) {
    const dcPos = NODE_META.DISTRIBUTOR.pos;
    const retPos = NODE_META.RETAILER.pos;

    // 1. Automated Fulfillment Center Rooftop Drone Launchpad + Antenna
    const padBase = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 1.6, 0.12, 20),
      new THREE.MeshStandardMaterial({ color: 0x1e1b4b, roughness: 0.4 })
    );
    padBase.position.set(dcPos.x, 3.65, dcPos.z);
    const padRingMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85, side: THREE.DoubleSide });
    const padRing = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.25, 24), padRingMat);
    padRing.rotation.x = -Math.PI / 2;
    padRing.position.set(dcPos.x, 3.73, dcPos.z);
    this.themeAnim.d2cPadRing = { mesh: padRing, mat: padRingMat };

    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.14, 2.0, 8),
      new THREE.MeshStandardMaterial({ color: 0x6366f1, metalness: 0.5, roughness: 0.3 })
    );
    mast.position.set(dcPos.x + 2.4, 4.4, dcPos.z - 1.4);
    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    beacon.position.set(dcPos.x + 2.4, 5.45, dcPos.z - 1.4);
    g.add(padBase, padRing, mast, beacon);

    // 2. D2C Online Storefront Neon Arch at Retailer
    const archMat = new THREE.MeshStandardMaterial({
      color: 0x4f46e5, emissive: 0x38bdf8, emissiveIntensity: 0.65, roughness: 0.25
    });
    const archTop = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.24, 0.24), archMat);
    archTop.position.set(retPos.x, 3.3, retPos.z + 2.1);
    const archL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.2, 0.22), archMat);
    archL.position.set(retPos.x - 2.7, 1.6, retPos.z + 2.1);
    const archR = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.2, 0.22), archMat);
    archR.position.set(retPos.x + 2.7, 1.6, retPos.z + 2.1);
    g.add(archTop, archL, archR);

    // 3. Express Direct Highway Glow Markers (DC -> RETAILER)
    const markerMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    [[24.5, -5.0], [24.8, -1.0], [24.0, 3.0]].forEach(([mx, mz]) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.55, 0.18), markerMat);
      m.position.set(mx + 1.35, 0.30, mz);
      g.add(m);
    });
  },

  _buildColdchainThemeProps(g) {
    // 1. Agricultural Glass Greenhouses next to Supplier (01 산지·원물)
    const supPos = NODE_META.SUPPLIER.pos;
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xa7f3d0, transparent: true, opacity: 0.58, roughness: 0.15, metalness: 0.1
    });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x059669, roughness: 0.5 });
    [-1.4, 1.4].forEach((oz) => {
      const dome = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 4.4, 12, 1, false, 0, Math.PI), glassMat);
      dome.rotation.z = Math.PI / 2;
      dome.position.set(supPos.x - 5.4, 0.15, supPos.z + oz);
      const base = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.24, 2.25), frameMat);
      base.position.set(supPos.x - 5.4, 0.12, supPos.z + oz);
      g.add(dome, base);
    });

    // 2. Rooftop Chiller / Refrigeration HVAC Units with spinning fans on FAC, DC, WH, RET
    const chillBodyMat = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.35 });
    const frostTrimMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4, emissive: 0x06b6d4, emissiveIntensity: 0.55, roughness: 0.2
    });
    const fanBladeMat = new THREE.MeshStandardMaterial({ color: 0x0e7490, metalness: 0.5, roughness: 0.3 });

    ['FACTORY', 'DISTRIBUTOR', 'WHOLESALER', 'RETAILER'].forEach((id) => {
      const p = NODE_META[id].pos;
      const yBase = id === 'DISTRIBUTOR' ? 3.62 : (id === 'FACTORY' ? 3.42 : 2.95);
      // Frost cyan roof trim bar
      const trim = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.14, 0.18), frostTrimMat);
      trim.position.set(p.x, yBase - 0.12, p.z + 2.05);
      g.add(trim);

      // Dual chiller units with spinning fans
      [-1.1, 1.1].forEach((ox) => {
        const box = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.62, 1.1), chillBodyMat);
        box.position.set(p.x + ox, yBase + 0.31, p.z - 0.4);
        this.addEdges(box, 0.25);

        const fanGroup = new THREE.Group();
        fanGroup.position.set(p.x + ox, yBase + 0.64, p.z - 0.4);
        const blade1 = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.04, 0.14), fanBladeMat);
        const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.82), fanBladeMat);
        fanGroup.add(blade1, blade2);
        this.themeAnim.coldFans.push(fanGroup);

        g.add(box, fanGroup);
      });
    });
  },

  _buildB2bThemeProps(g) {
    // Semiconductor Cleanroom Air-Scrubber Ducts & Exhaust Stacks on Factory & Supplier
    const ductMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.72, roughness: 0.25 });
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.45, roughness: 0.3
    });

    ['FACTORY', 'SUPPLIER'].forEach((id) => {
      const p = NODE_META[id].pos;
      const yBase = 3.45;
      // Overhead metallic scrubber pipes
      [-1.4, 0, 1.4].forEach((ox) => {
        const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 1.5, 12), ductMat);
        stack.position.set(p.x + ox, yBase + 0.75, p.z - 0.8);
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.14, 12), accentMat);
        ring.position.set(p.x + ox, yBase + 1.25, p.z - 0.8);
        g.add(stack, ring);
      });
      const manifold = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.45, 0.75), ductMat);
      manifold.position.set(p.x, yBase + 0.24, p.z + 0.6);
      this.addEdges(manifold, 0.3);
      g.add(manifold);
    });
  },

  _buildGlobalImportThemeProps(g) {
    // 1. Maritime Port Harbor Basin along the west edge (x: -35..-30)
    const water = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, 0.16, 40),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.18, metalness: 0.25, transparent: true, opacity: 0.85 })
    );
    water.position.set(-33.4, 0.06, 0);
    const quay = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.42, 40),
      new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.8 })
    );
    quay.position.set(-29.7, 0.21, 0);
    g.add(water, quay);

    // 2. Container Cargo Ship docked at Harbor
    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(3.6, 1.15, 15.5),
      new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.5 })
    );
    hull.position.set(-33.2, 0.65, -1.0);
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 0.25, 14.8),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 })
    );
    deck.position.set(-33.2, 1.30, -1.0);
    const bridge = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 2.2, 2.0),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 })
    );
    bridge.position.set(-33.2, 2.45, -7.2);
    g.add(hull, deck, bridge);

    // Stacked colorful 40ft containers on ship & port yard
    const containerColors = [0xdc2626, 0x0284c7, 0x059669, 0xea580c, 0x2563eb];
    const contGeo = new THREE.BoxGeometry(0.95, 0.72, 2.4);
    for (let r = 0; r < 3; r += 1) {
      for (let c = 0; c < 3; c += 1) {
        for (let h = 0; h < 2; h += 1) {
          const mat = new THREE.MeshStandardMaterial({
            color: containerColors[(r * 3 + c + h) % containerColors.length],
            roughness: 0.55
          });
          const box = new THREE.Mesh(contGeo, mat);
          box.position.set(-34.2 + c * 1.0, 1.78 + h * 0.74, -4.0 + r * 2.7);
          this.addEdges(box, 0.22);
          g.add(box);
        }
      }
    }

    // 3. Tall Red & White Ship-to-Shore (STS) Port Gantry Crane
    const craneMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.4, metalness: 0.3 });
    const legGeo = new THREE.BoxGeometry(0.32, 6.2, 0.32);
    [[-29.2, -3.5], [-29.2, 0.5], [-26.8, -3.5], [-26.8, 0.5]].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(legGeo, craneMat);
      leg.position.set(lx, 3.1, lz);
      g.add(leg);
    });
    const boom = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.45, 0.55), craneMat);
    boom.position.set(-30.2, 6.2, -1.5);
    g.add(boom);

    const trolleyGroup = new THREE.Group();
    trolleyGroup.position.set(-31.0, 5.85, -1.5);
    const trolley = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.35, 0.9), new THREE.MeshStandardMaterial({ color: 0xf8fafc }));
    const cable = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.0, 0.06), new THREE.MeshStandardMaterial({ color: 0x1e293b }));
    cable.position.y = -1.0;
    const liftedBox = new THREE.Mesh(contGeo, new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.5 }));
    liftedBox.position.y = -2.25;
    trolleyGroup.add(trolley, cable, liftedBox);
    g.add(trolleyGroup);
    this.themeAnim.portTrolley = trolleyGroup;

    // 4. Customs Inspection Archway at Factory (02 보세·검수)
    const facPos = NODE_META.FACTORY.pos;
    const gateMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35 });
    const gateTop = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.35, 0.45), gateMat);
    gateTop.position.set(facPos.x, 3.85, facPos.z + 2.2);
    g.add(gateTop);
  },

  applyModelTheme3D(state) {
    const modelId = state.modelId || 'traditional';
    const palette = THEME_PALETTES[modelId] || THEME_PALETTES.traditional;
    const isFocused = Boolean(state.focusedInteriorId);

    // 1. Show only active industry 3D theme props (hidden when inside interior cutaway)
    if (this.modelThemeGroups) {
      Object.entries(this.modelThemeGroups).forEach(([id, group]) => {
        group.visible = !isFocused && id === modelId;
      });
    }

    // 2. Day-mode sky/fog & plinth tint per industry
    if (!state.nightMode) {
      this.scene.background.setHex(palette.sky);
      this.scene.fog.color.setHex(palette.sky);
      if (this.plinthMat) this.plinthMat.color.setHex(palette.plinth);
    }

    // 3. Repaint truck fleet materials per industry
    if (this.truckThemeMats) {
      this.truckThemeMats.cargo.color.setHex(palette.cargo);
      this.truckThemeMats.cab.color.setHex(palette.cab);
      this.truckThemeMats.bulkCargo.color.setHex(palette.bulkCargo);
      this.truckThemeMats.bulkCab.color.setHex(palette.bulkCab);
    }

    // 4. Dynamic road & apron topology for WHOLESALER bypass (D2C or manual toggle)
    const whBypassed = isNodeBypassed('WHOLESALER');
    if (this.routeGroups) {
      if (this.routeGroups.DC_TO_WH) this.routeGroups.DC_TO_WH.visible = !whBypassed;
      if (this.routeGroups.WH_TO_RET) this.routeGroups.WH_TO_RET.visible = !whBypassed;
      if (this.routeGroups.DC_TO_RET_DIRECT) this.routeGroups.DC_TO_RET_DIRECT.visible = whBypassed;
    }
    if (this.whApronGroup) {
      this.whApronGroup.visible = !whBypassed;
    }

    // 5. Dynamic industry interior overlays (Supplier, DC, Retailer) & DC direct express lane
    if (this.interiorOverlays) {
      Object.values(this.interiorOverlays).forEach((byModel) => {
        Object.entries(byModel).forEach(([mId, grp]) => {
          grp.visible = mId === modelId;
        });
      });
    }
    if (this.dcDirectLaneOverlay) {
      this.dcDirectLaneOverlay.visible = whBypassed;
    }
    if (this.anim && this.anim.retShoppers) {
      const hideShoppers = modelId === 'b2b_mto';
      this.anim.retShoppers.forEach((s, idx) => {
        const d2cLimit = modelId === 'd2c' ? idx === 0 : true;
        s.mesh.visible = !hideShoppers && d2cLimit;
      });
    }
  },

  animateModelTheme(state, timeSec, dt, runMult) {
    if (!this.themeAnim || state.focusedInteriorId) return;
    const modelId = state.modelId || 'traditional';
    const rate = Math.max(0.4, runMult);

    if (modelId === 'coldchain' && this.themeAnim.coldFans.length) {
      this.themeAnim.coldFans.forEach((fan, idx) => {
        fan.rotation.y += dt * (4.5 + (idx % 2) * 1.2) * rate;
      });
    } else if (modelId === 'global_import' && this.themeAnim.portTrolley) {
      const cyc = (Math.sin(timeSec * 0.75 * rate) + 1) * 0.5;
      this.themeAnim.portTrolley.position.x = -33.2 + cyc * 5.2;
    } else if (modelId === 'd2c' && this.themeAnim.d2cPadRing) {
      const p = (timeSec * 0.9 * rate) % 1;
      this.themeAnim.d2cPadRing.mesh.scale.setScalar(0.85 + p * 0.45);
      this.themeAnim.d2cPadRing.mat.opacity = Math.max(0.15, 0.9 - p * 0.75);
    }
  }
};
