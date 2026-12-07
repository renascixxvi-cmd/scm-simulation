// 5단계 + 원자재 터미널 컷어웨이 내부 구조 및 동적 재고 풀
import { NODE_META } from '../config.js';
const THREE = globalThis.THREE;

export const interiorMethods = {
  buildAllInteriors() {
          this.buildRawTerminalInterior();
          this.buildSupplierInterior();
          this.buildFactoryInterior();
          this.buildDcInterior();
          this.buildWholesalerInterior();
          this.buildRetailerInterior();
          this.initInteriorStockPools();
          this.cutawayIds.forEach((id) => {
            if (this.interiors[id]) this.interiors[id].visible = false;
          });
  },

        // Pre-allocate all interior stock meshes once with shared geometries (eliminates GPU leak & GC spikes)
  initInteriorStockPools() {
          const supYardGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.42, 8);
          for (let i = 0; i < 18; i++) {
            const m = new THREE.Mesh(supYardGeo, this.mats.metal);
            m.position.set(-2.5 + (i % 3) * 0.55, 0.45 + Math.floor(i / 6) * 0.44, -1.6 + Math.floor((i % 6) / 3) * 0.65);
            m.visible = false;
            this.anim.supYardGroup.add(m);
            this.stockPools.supYard.push(m);
          }

          const supDockGeo = new THREE.BoxGeometry(0.45, 0.35, 0.45);
          for (let i = 0; i < 8; i++) {
            const b = new THREE.Mesh(supDockGeo, this.mats.kraft);
            b.position.set(2.0 + (i % 2) * 0.55, 0.42 + Math.floor(i / 4) * 0.38, 0.4 + Math.floor((i % 4) / 2) * 0.55);
            b.visible = false;
            this.anim.supDockGroup.add(b);
            this.stockPools.supDock.push(b);
          }

          const facWipGeo = new THREE.BoxGeometry(0.32, 0.24, 0.32);
          for (let i = 0; i < 12; i++) {
            const b = new THREE.Mesh(facWipGeo, this.mats.amber);
            b.position.set(-1.5 + (i % 3) * 0.36, 0.36 + Math.floor(i / 3) * 0.26, 1.35);
            b.visible = false;
            this.anim.facWipGroup.add(b);
            this.stockPools.facWip.push(b);
          }

          const dcRackGeo = new THREE.BoxGeometry(0.38, 0.28, 0.38);
          for (let i = 0; i < 20; i++) {
            const b = new THREE.Mesh(dcRackGeo, this.mats.kraft);
            const col = i % 2 === 0 ? -2.3 : -1.1;
            b.position.set(col, 0.5 + Math.floor(i / 6) * 0.42, -1.5 + (Math.floor(i / 2) % 3) * 1.1);
            b.visible = false;
            this.anim.dcRackStockGroup.add(b);
            this.stockPools.dcRack.push(b);
          }

          const whPalletGeo = new THREE.BoxGeometry(0.55, 0.36, 0.55);
          for (let i = 0; i < 16; i++) {
            const b = new THREE.Mesh(whPalletGeo, this.mats.kraft);
            b.position.set(-2.5 + (i % 3) * 0.7, 0.42 + Math.floor(i / 6) * 0.38, -1.2 + Math.floor((i % 6) / 3) * 0.8);
            b.visible = false;
            this.anim.whPalletGroup.add(b);
            this.stockPools.whPallet.push(b);
          }

          const retShelfGeo = new THREE.BoxGeometry(0.24, 0.22, 0.28);
          const aisles = [-0.4, 0.65, 1.7];
          for (let i = 0; i < 18; i++) {
            const b = new THREE.Mesh(retShelfGeo, this.mats.green);
            b.position.set(aisles[i % 3], 0.55 + (Math.floor(i / 9) * 0.35), -1.2 + (Math.floor(i / 3) % 3) * 0.85);
            b.visible = false;
            this.anim.retShelfStockGroup.add(b);
            this.stockPools.retShelf.push(b);
          }

          // Factory D-station defect/reject boxes (driven by Quality Q)
          const rejectGeo = new THREE.BoxGeometry(0.28, 0.22, 0.28);
          for (let i = 0; i < 8; i++) {
            const b = new THREE.Mesh(rejectGeo, this.mats.red);
            b.position.set(1.0 + (i % 2) * 0.34, 0.35 + Math.floor(i / 4) * 0.24, 1.45 + Math.floor((i % 4) / 2) * 0.34);
            b.visible = false;
            this.anim.facRejectGroup.add(b);
            this.stockPools.facReject.push(b);
          }

          // Wholesaler Review-Period R accumulated order boxes on packing table
          const accumGeo = new THREE.BoxGeometry(0.30, 0.24, 0.30);
          for (let i = 0; i < 8; i++) {
            const b = new THREE.Mesh(accumGeo, this.mats.amber);
            b.position.set(1.75 + (i % 2) * 0.45, 1.02 + Math.floor(i / 4) * 0.26, -0.75 + Math.floor((i % 4) / 2) * 0.55);
            b.visible = false;
            this.anim.whAccumGroup.add(b);
            this.stockPools.whAccum.push(b);
          }

          // Retailer online-picking parcel boxes (driven by onlineShare)
          const onlineBoxGeo = new THREE.BoxGeometry(0.34, 0.26, 0.34);
          for (let i = 0; i < 9; i++) {
            const b = new THREE.Mesh(onlineBoxGeo, this.mats.blue);
            b.position.set(-2.65 + (i % 3) * 0.42, 0.37 + Math.floor(i / 3) * 0.28, -1.6 + (i % 2) * 0.45);
            b.visible = false;
            this.anim.retOnlineGroup.add(b);
            this.stockPools.retOnline.push(b);
          }

          // Raw Material Terminal bulk staging buffer cylinders (driven by RAW_IN & supplier replenishment)
          const rawBufGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.46, 10);
          for (let i = 0; i < 12; i++) {
            const m = new THREE.Mesh(rawBufGeo, this.mats.metal);
            m.position.set(-2.45 + (i % 3) * 0.56, 0.47 + Math.floor(i / 6) * 0.48, 0.85 + Math.floor((i % 6) / 3) * 0.62);
            m.visible = false;
            this.anim.rawBufferGroup.add(m);
            this.stockPools.rawBuffer.push(m);
          }
  },

  createInteriorBase(id) {
          const pos = id === 'RAW_TERMINAL' ? this.rawTerminalPos : NODE_META[id].pos;
          const g = new THREE.Group();
          g.position.set(pos.x, 0, pos.z);
          const floor = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.12, 5.4), this.mats.floor);
          floor.position.y = 0.18; floor.receiveShadow = true;

          // 4 cutaway walls for camera-angle smart wall culling
          const wallN = new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.2, 0.14), this.mats.white);
          wallN.position.set(0, 1.3, -2.65); this.addEdges(wallN, 0.2);

          const wallS = new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.2, 0.14), this.mats.white);
          wallS.position.set(0, 1.3, 2.65); this.addEdges(wallS, 0.2);
          wallS.visible = false;

          const wallW = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.2, 5.4), this.mats.white);
          wallW.position.set(-3.55, 1.3, 0); this.addEdges(wallW, 0.2);

          const wallE = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.2, 5.4), this.mats.white);
          wallE.position.set(3.55, 1.3, 0); this.addEdges(wallE, 0.2);
          wallE.visible = false;

          g.add(floor, wallN, wallS, wallW, wallE);
          this.scene.add(g);
          this.interiors[id] = g;
          this.interiorWalls[id] = { wallN, wallS, wallW, wallE };
          return g;
  },

  buildRawTerminalInterior() {
          const g = this.createInteriorBase('RAW_TERMINAL');

          // 1. Center Truck Weighbridge & Automated Gate Barrier (northbound toward Supplier)
          const weighPad = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.08, 3.8), this.mats.slate);
          weighPad.position.set(0.0, 0.26, 0.1);
          this.addEdges(weighPad, 0.3);
          const weighStripeL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 3.6), this.mats.amber);
          weighStripeL.position.set(-0.72, 0.31, 0.1);
          const weighStripeR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 3.6), this.mats.amber);
          weighStripeR.position.set(0.72, 0.31, 0.1);
          g.add(weighPad, weighStripeL, weighStripeR);

          // Automated Barrier Post + Pivoting Gate Arm
          const gatePost = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.85, 0.24), this.mats.slate);
          gatePost.position.set(0.95, 0.66, -1.75);
          const armPivot = new THREE.Group();
          armPivot.position.set(0.95, 0.96, -1.75);
          const armBar = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.10, 0.10), this.mats.red);
          armBar.position.set(-0.95, 0, 0);
          armPivot.add(armBar);
          g.add(gatePost, armPivot);
          this.anim.rawGateArm = armPivot;

          // Disruption warning beacon beside gate
          const warnMat = new THREE.MeshStandardMaterial({
            color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.0, roughness: 0.25
          });
          const warnBulb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), warnMat);
          warnBulb.position.set(0.95, 1.32, -1.75);
          warnBulb.visible = false;
          g.add(warnBulb);
          this.anim.rawWarnBulb = { mesh: warnBulb, mat: warnMat };

          // Mini bulk truck passing over weighbridge
          const miniTruck = new THREE.Group();
          const mCargo = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.56, 1.25), this.mats.slate);
          mCargo.position.set(0, 0.44, 0.22); this.addEdges(mCargo, 0.3);
          const mCab = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.48, 0.44), this.mats.amber);
          mCab.position.set(0, 0.40, -0.68);
          miniTruck.add(mCargo, mCab);
          miniTruck.position.set(0, 0.30, 0.6);
          g.add(miniTruck);
          this.anim.rawTruck = miniTruck;

          // 2. Left Silo Discharge Hoppers & Bulk Conveyor Belt
          [-1.25, -0.05].forEach((sz) => {
            const hopper = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.28, 1.25, 12), this.mats.metal);
            hopper.position.set(-2.3, 1.25, sz); this.addEdges(hopper, 0.25);
            const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.12, 12), this.mats.slate);
            leg.position.set(-2.3, 1.88, sz);
            g.add(hopper, leg);
          });
          const belt = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.18, 2.7), this.mats.darkSlate);
          belt.position.set(-1.38, 0.48, -0.65);
          g.add(belt);
          const beltItemGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.24, 8);
          for (let i = 0; i < 5; i++) {
            const item = new THREE.Mesh(beltItemGeo, this.mats.kraft);
            item.position.set(-1.38, 0.68, -1.8 + (i / 5) * 2.4);
            g.add(item);
            this.anim.rawBeltItems.push({ mesh: item, phase: i / 5 });
          }

          // 3. Right Inspection & Customs Control Office
          const desk = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.64, 1.9), this.mats.white);
          desk.position.set(2.35, 0.56, 0.55); this.addEdges(desk, 0.25);
          const monitor = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.34, 0.56), this.mats.blue);
          monitor.position.set(2.15, 1.06, 0.55);
          const glassPart = new THREE.Mesh(
            new THREE.BoxGeometry(0.08, 1.25, 2.3),
            new THREE.MeshStandardMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.45, roughness: 0.15 })
          );
          glassPart.position.set(1.52, 0.88, 0.55);
          const inspector = this.createWorkerMesh(0x2563eb);
          inspector.position.set(2.85, 0.24, 0.55);
          inspector.rotation.y = -Math.PI / 2;
          g.add(desk, monitor, glassPart, inspector);

          g.add(this.anim.rawBufferGroup);
          this.stationAnchors.RAW_TERMINAL = {
            WEIGH:  { label: '차량 계근대 & 게이트', pos: new THREE.Vector3(0.0, 1.75, -0.5) },
            SILO:   { label: '사일로 하역 컨베이어', pos: new THREE.Vector3(-2.1, 2.2, -0.6) },
            OFFICE: { label: '입고 검수 사무실', pos: new THREE.Vector3(2.35, 1.65, 0.55) }
          };
  },

  buildSupplierInterior() {
          const g = this.createInteriorBase('SUPPLIER');
          const crane = new THREE.Group();
          const beam = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 4.4), this.mats.amber);
          beam.position.set(0, 2.35, 0);
          const hook = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.9, 8), this.mats.slate);
          hook.position.set(0, 1.8, 0);
          // Carried raw-material coil under crane hook
          const loadCoil = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.44, 10), this.mats.metal);
          loadCoil.position.set(0, -0.58, 0);
          hook.add(loadCoil);
          crane.add(beam, hook);
          g.add(crane);
          this.anim.supCrane = { group: crane, hook, loadCoil };

          // Disruption warning beacon at bulk loading dock
          const warnMat = new THREE.MeshStandardMaterial({
            color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.0, roughness: 0.25
          });
          const warnBulb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), warnMat);
          warnBulb.position.set(2.6, 1.85, 1.2);
          warnBulb.visible = false;
          g.add(warnBulb);
          this.anim.supWarnBulb = { mesh: warnBulb, mat: warnMat };

          g.add(this.anim.supYardGroup, this.anim.supDockGroup);
          this.stationAnchors.SUPPLIER = {
            YARD: { label: '원자재 야적장', pos: new THREE.Vector3(-2.1, 1.5, -1.0) },
            CRANE: { label: '갠트리 크레인 (MOQ)', pos: new THREE.Vector3(0.2, 2.6, 0.0) },
            DOCK: { label: '벌크 상차 도크', pos: new THREE.Vector3(2.3, 1.5, 0.8) }
          };
  },

  buildFactoryInterior() {
          const g = this.createInteriorBase('FACTORY');
          const conv = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.22, 0.72), this.mats.slate);
          conv.position.set(0, 0.52, 0.2);
          g.add(conv);

          const xs = [-2.4, -1.2, 0.0, 1.2, 2.4];
          xs.forEach((sx, idx) => {
            const st = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.05, 0.95), idx === 1 ? this.mats.amber : this.mats.white);
            st.position.set(sx, 0.78, -1.1); this.addEdges(st, 0.28);
            g.add(st);
            if (idx === 0 || idx === 2) {
              const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.65, 0.14), this.mats.blue);
              arm.position.set(sx, 1.55, -0.75);
              g.add(arm);
              this.anim.facRobotArms.push(arm);
            }
          });

          // Station B setup/bottleneck warning light
          const warnBulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
          warnBulb.position.set(-1.2, 1.65, -1.1);
          const warnLight = new THREE.PointLight(0xef4444, 0.6, 6.5, 1.6);
          warnLight.position.set(-1.2, 1.85, -1.1);
          g.add(warnBulb, warnLight);
          this.anim.facWarnLight = { bulb: warnBulb, light: warnLight };

          // Material starvation warning beacon at Station A intake
          const starveMat = new THREE.MeshStandardMaterial({
            color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.0, roughness: 0.25
          });
          const starveBulb = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 10), starveMat);
          starveBulb.position.set(-2.4, 1.72, -1.1);
          starveBulb.visible = false;
          g.add(starveBulb);
          this.anim.facStarveBulb = { mesh: starveBulb, mat: starveMat };

          // Overtime overhead work-light bar + 2 extra floor technicians
          const otLampMat = new THREE.MeshStandardMaterial({
            color: 0xe0f2fe, emissive: 0x38bdf8, emissiveIntensity: 0.0, roughness: 0.2
          });
          const otLamp = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.09, 0.22), otLampMat);
          otLamp.position.set(0, 2.38, -0.2);
          otLamp.visible = false;
          g.add(otLamp);
          this.anim.facOvertimeLamp = { mesh: otLamp, mat: otLampMat };

          [[-0.6, 1.15], [1.65, 1.15]].forEach(([wx, wz], idx) => {
            const worker = this.createWorkerMesh(idx === 0 ? 0xf59e0b : 0x2563eb);
            worker.position.set(wx, 0.24, wz);
            worker.rotation.y = Math.PI;
            worker.visible = false;
            g.add(worker);
            this.anim.facOvertimeWorkers.push(worker);
          });

          const boxGeo = new THREE.BoxGeometry(0.36, 0.28, 0.36);
          for (let i = 0; i < 6; i++) {
            const b = new THREE.Mesh(boxGeo, this.mats.kraft);
            b.position.set(-2.6 + i * 1.0, 0.78, 0.2);
            g.add(b);
            this.anim.facConveyorBoxes.push({ mesh: b, phase: i / 6 });
          }

          g.add(this.anim.facWipGroup, this.anim.facRejectGroup);
          this.anim.facStationXs = [-2.4, -1.2, 0.0, 1.2, 2.4];
          this.stationAnchors.FACTORY = {
            INPUT: { label: '투입', pos: new THREE.Vector3(-2.4, 1.8, -1.1) },
            MACHINE: { label: '가공', pos: new THREE.Vector3(-1.2, 2.0, -1.1) },
            ASSEMBLY: { label: '조립', pos: new THREE.Vector3(0.0, 1.8, -1.1) },
            INSPECT: { label: '검사', pos: new THREE.Vector3(1.2, 1.8, -1.1) },
            PACK: { label: '포장', pos: new THREE.Vector3(2.4, 1.8, -1.1) }
          };
  },

  buildDcInterior() {
          const g = this.createInteriorBase('DISTRIBUTOR');
          [-2.3, -1.1].forEach((rx) => {
            const rack = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.9, 3.6), this.mats.metal);
            rack.position.set(rx, 1.2, -0.3); this.addEdges(rack, 0.3);
            g.add(rack);
          });
          g.add(this.anim.dcRackStockGroup);

          // AS/RS Stacker Crane running between the two automated racks (x = -1.7)
          const stacker = new THREE.Group();
          const mast = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.05, 0.14), this.mats.amber);
          mast.position.set(0, 1.26, 0);
          const carriage = new THREE.Group();
          const platform = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.10, 0.48), this.mats.slate);
          const stackBox = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.32), this.mats.kraft);
          stackBox.position.y = 0.17;
          carriage.add(platform, stackBox);
          carriage.position.set(0, 0.85, 0);
          stacker.add(mast, carriage);
          stacker.position.set(-1.7, 0, -0.3);
          g.add(stacker);
          this.anim.dcStacker = { group: stacker, carriage, box: stackBox };

          const sorter = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.26, 4.2), this.mats.slate);
          sorter.position.set(1.6, 0.52, 0.0);
          g.add(sorter);
          const sorterBoxGeo = new THREE.BoxGeometry(0.32, 0.24, 0.32);
          for (let i = 0; i < 12; i++) {
            const b = new THREE.Mesh(sorterBoxGeo, this.mats.kraft);
            b.position.set(1.6, 0.76, -1.8 + (i / 12) * 3.6);
            g.add(b);
            this.anim.dcSorterBoxes.push({ mesh: b, phase: i / 12 });
          }

          // AGVs carrying cargo parcels
          for (let i = 0; i < 2; i++) {
            const agv = new THREE.Group();
            const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, 0.65), this.mats.blue);
            const parcel = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.26, 0.34), this.mats.kraft);
            parcel.position.y = 0.24;
            agv.add(body, parcel);
            agv.position.set(0.2, 0.36, -1.2 + i * 2.4);
            g.add(agv);
            this.anim.dcAgvs.push({ mesh: agv, parcel, phase: i * 0.5 });
          }

          this.stationAnchors.DISTRIBUTOR = {
            ASRS:   { label: 'AS/RS 자동화 랙', pos: new THREE.Vector3(-1.7, 2.3, -0.3) },
            SORTER: { label: '고속 분류기 (Cross-Dock)', pos: new THREE.Vector3(1.6, 1.4, 0.0) }
          };
  },

  buildWholesalerInterior() {
          const g = this.createInteriorBase('WHOLESALER');
          g.add(this.anim.whPalletGroup, this.anim.whAccumGroup);

          const tbl = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.65, 2.4), this.mats.white);
          tbl.position.set(2.0, 0.56, -0.2); this.addEdges(tbl, 0.25);
          g.add(tbl);

          // Packing technician beside sorting table
          const packer = this.createWorkerMesh(0xf59e0b);
          packer.position.set(2.95, 0.24, -0.2);
          packer.rotation.y = -Math.PI / 2;
          g.add(packer);

          // 2 Forklifts shuttling along X between Pallet Zone (left) and Packing Table (right)
          for (let i = 0; i < 2; i++) {
            const fk = new THREE.Group();
            const body = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.45, 0.55), this.mats.amber);
            body.position.y = 0.28;
            const mast = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.72, 0.38), this.mats.slate);
            mast.position.set(0.40, 0.42, 0);
            const fork = new THREE.Group();
            const prongs = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.06, 0.36), this.mats.slate);
            const cargo = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.30, 0.36), this.mats.kraft);
            cargo.position.set(0.05, 0.18, 0);
            fork.add(prongs, cargo);
            fork.position.set(0.58, 0.14, 0);
            fk.add(body, mast, fork);
            const laneZ = i === 0 ? -0.75 : 0.75;
            fk.position.set(-0.2, 0.24, laneZ);
            g.add(fk);
            this.anim.whForklifts.push({ group: fk, fork, cargo, phase: i * 0.5, laneZ });
          }

          this.stationAnchors.WHOLESALER = {
            PALLET: { label: '팔레트 적재 존 (배치 입고)', pos: new THREE.Vector3(-1.9, 1.8, -0.4) },
            PACK:   { label: '소분 · 피킹 작업대 (R주기)', pos: new THREE.Vector3(2.0, 1.4, -0.2) }
          };
  },

  buildRetailerInterior() {
          const g = this.createInteriorBase('RETAILER');
          [-0.4, 0.65, 1.7].forEach((sx) => {
            const gondola = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.15, 2.7), this.mats.white);
            gondola.position.set(sx, 0.82, -0.35);
            gondola.castShadow = true;
            this.addEdges(gondola, 0.25);
            g.add(gondola);

            // Stockout alert strip on top of each gondola (visible when OH === 0)
            const strip = new THREE.Mesh(
              new THREE.BoxGeometry(0.36, 0.08, 2.74),
              new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.85 })
            );
            strip.position.set(sx, 1.44, -0.35);
            strip.visible = false;
            g.add(strip);
            this.anim.retStockoutStrips.push(strip);
          });

          const posDesk = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.78, 1.6), this.mats.green);
          posDesk.position.set(2.55, 0.63, 0.35);
          g.add(posDesk);

          // POS Cashier & Scanner glow
          const cashier = this.createWorkerMesh(0x10b981);
          cashier.position.set(3.0, 0.24, 0.35);
          cashier.rotation.y = -Math.PI / 2;
          g.add(cashier);

          const scanMat = new THREE.MeshStandardMaterial({
            color: 0x34d399, emissive: 0x10b981, emissiveIntensity: 0.4, roughness: 0.2
          });
          const scanner = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.32), scanMat);
          scanner.position.set(2.55, 1.06, 0.35);
          g.add(scanner);
          this.anim.retPosScanner = { mesh: scanner, mat: scanMat };

          // POS Data Sharing rising pulses (emitted when posSharing === true)
          const posPulseGeo = new THREE.SphereGeometry(0.11, 8, 8);
          for (let i = 0; i < 3; i++) {
            const pMat = new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.85 });
            const pMesh = new THREE.Mesh(posPulseGeo, pMat);
            pMesh.position.set(2.55, 1.2, 0.35);
            pMesh.visible = false;
            g.add(pMesh);
            this.anim.retPosPulses.push({ mesh: pMesh, mat: pMat, phase: i / 3 });
          }

          // Online Picking Zone mat on back-left floor
          const onlineMat = new THREE.Mesh(
            new THREE.BoxGeometry(1.7, 0.03, 1.5),
            new THREE.MeshBasicMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.35 })
          );
          onlineMat.position.set(-2.25, 0.255, -1.35);
          g.add(onlineMat);

          const entL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.55, 0.14), this.mats.slate);
          entL.position.set(-0.15, 1.02, 2.38);
          const entR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.55, 0.14), this.mats.slate);
          entR.position.set(1.45, 1.02, 2.38);
          const entTop = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.16, 0.18), this.mats.blue);
          entTop.position.set(0.65, 1.78, 2.38);
          const entMat = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.03, 0.55), this.mats.slate);
          entMat.position.set(0.65, 0.255, 2.22);
          g.add(entL, entR, entTop, entMat);

          g.add(this.anim.retShelfStockGroup, this.anim.retOnlineGroup);

          [
            { aisleX: 0.12, phase: 0.00, coat: 0x10b981 },
            { aisleX: 1.18, phase: 0.28, coat: 0x2563eb },
            { aisleX: 0.12, phase: 0.56, coat: 0xf59e0b },
            { aisleX: 1.18, phase: 0.82, coat: 0x7c3aed }
          ].forEach((cfg) => {
            const shopper = this.createWorkerMesh(cfg.coat);
            const bag = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.20, 0.11), this.mats.kraft);
            bag.position.set(-0.18, 0.34, 0.06);
            bag.visible = false;
            shopper.add(bag);
            shopper.position.set(0.65, 0.24, 2.4);
            g.add(shopper);
            this.anim.retShoppers.push({ mesh: shopper, bag, aisleX: cfg.aisleX, phase: cfg.phase });
          });

          this.stationAnchors.RETAILER = {
            SHELF:  { label: '매장 진열대', pos: new THREE.Vector3(0.65, 1.8, -0.5) },
            ONLINE: { label: '온라인 피킹 존', pos: new THREE.Vector3(-2.25, 1.4, -1.35) },
            POS:    { label: 'POS 결제 카운터', pos: new THREE.Vector3(2.55, 1.6, 0.35) },
            DOOR:   { label: '고객 출입구', pos: new THREE.Vector3(0.65, 2.0, 2.35) }
          };
  },

  syncDynamicInteriorStocks(state) {
          const setPoolCount = (pool, count) => {
            for (let i = 0; i < pool.length; i++) {
              pool[i].visible = i < count;
            }
          };

          const supBoxes = Math.min(18, Math.max(2, Math.round(state.nodes.SUPPLIER.oh / 14)));
          setPoolCount(this.stockPools.supYard, supBoxes);

          const dockBoxes = Math.min(8, Math.max(1, Math.round((state.supMetrics.moq + state.supMetrics.lastBatchSurge) / 25)));
          setPoolCount(this.stockPools.supDock, dockBoxes);

          const wipCount = Math.min(12, Math.max(1, Math.round(state.facMetrics.wip / 8)));
          setPoolCount(this.stockPools.facWip, wipCount);

          const cdFactor = Math.max(0.2, 1 - state.dcMetrics.crossDockRate / 120);
          const rackCount = Math.min(20, Math.max(2, Math.round((state.nodes.DISTRIBUTOR.oh / 10) * cdFactor)));
          setPoolCount(this.stockPools.dcRack, rackCount);

          const whCount = Math.min(16, Math.max(2, Math.round(state.nodes.WHOLESALER.oh / 10)));
          setPoolCount(this.stockPools.whPallet, whCount);

          const retCount = Math.min(18, Math.max(0, Math.round(state.nodes.RETAILER.oh / 7)));
          setPoolCount(this.stockPools.retShelf, retCount);

          // Factory Quality Q defect boxes (higher defect rate -> more red reject boxes)
          const openInspect = state.facMetrics.processOpen
            ? (state.facMetrics.stages || []).find((stage) => stage.hasDefect)
            : null;
          const defectRate = openInspect
            ? Math.round((openInspect.defectRate || 0) * 100)
            : Math.max(0, 100 - state.facMetrics.baseQ);
          const rejectCount = defectRate <= 1 ? 0 : Math.min(8, Math.max(1, Math.round(defectRate / 3.5)));
          setPoolCount(this.stockPools.facReject, rejectCount);

          // Factory overtime technicians & overhead work light
          const isOT = Boolean(state.facMetrics.overtime);
          this.anim.facOvertimeWorkers.forEach((w) => { w.visible = isOT; });
          if (this.anim.facOvertimeLamp) {
            this.anim.facOvertimeLamp.mesh.visible = isOT;
            this.anim.facOvertimeLamp.mat.emissiveIntensity = isOT ? 1.6 : 0.0;
          }
          if (typeof this.syncFactoryVisualState === 'function') {
            this.syncFactoryVisualState(state);
          }

          // Wholesaler Review Period R accumulated demand boxes
          const accumCount = state.whMetrics.reviewPeriod > 1
            ? Math.min(8, Math.round(state.whMetrics.accumDemand / 18))
            : 0;
          setPoolCount(this.stockPools.whAccum, accumCount);

          // Retailer Online Picking Zone boxes & shelf stockout alert strips
          const onlineBoxes = Math.min(9, Math.round((state.retMetrics.onlineShare / 80) * 9));
          setPoolCount(this.stockPools.retOnline, onlineBoxes);

          const isRetEmpty = state.nodes.RETAILER.oh <= 0;
          this.anim.retStockoutStrips.forEach((s) => { s.visible = isRetEmpty; });

          // Raw Material Terminal staging buffer (driven by pendingQueue + RAW_IN pipeline)
          const rtm = state.rawMetrics || { pendingQueue: 0 };
          const rawQty = rtm.pendingQueue * 1.5 + getPipeSum('RAW_IN');
          const rawBufCount = Math.min(12, Math.max(2, Math.round(rawQty / 14)));
          setPoolCount(this.stockPools.rawBuffer, rawBufCount);
  },

        // Cache per-route simulation metrics once per turn (eliminates 60fps getPipeSum & getNodeBWE)
};
