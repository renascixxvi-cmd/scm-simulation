/**
 * Articulated Architectural Humanoid Avatar Renderer
 * Smooth client-side interpolation of anonymous vision/LiDAR sensor coordinates.
 * Features:
 * - Articulated torso, head, arms, legs with walking gait & seated posture
 * - Translucent iced coffee cup with lid & straw when holding a drink
 * - Digital Twin Floor Tracking Ring (Green: Paid Seated, Blue: Ordering/Waiting, Red: Unpaid Long-Stay)
 * - Subtle vertical anomaly beacon for unpaid long-stay alerts
 */

const THREE = window.THREE;

const COLOR_PAID = 0x16a34a;
const COLOR_ORDERING = 0x2563eb;
const COLOR_UNPAID = 0xdc2626;
const COLOR_NEUTRAL = 0x64748b;

const OUTFIT_PALETTE = [
  0x334155, // charcoal
  0x1e3a5f, // navy
  0x57534e, // warm stone
  0x3f4f44, // muted olive
  0x475569, // slate
  0x78716c, // taupe
];

function hashId(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export class AvatarRenderer {
  constructor(parentGroup, storeId) {
    this.storeId = storeId;
    this.container = new THREE.Group();
    parentGroup.add(this.container);
    this.avatars = new Map();
  }

  createAvatarMesh(customerId) {
    const root = new THREE.Group();
    const rig = new THREE.Group(); // rotated to face direction
    root.add(rig);

    const h = hashId(customerId);
    const jacketColor = OUTFIT_PALETTE[h % OUTFIT_PALETTE.length];
    const jacketMat = new THREE.MeshStandardMaterial({ color: jacketColor, roughness: 0.68 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.78 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xe5d5c5, roughness: 0.55 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.75 });

    const tag = (mesh) => {
      mesh.userData = { storeId: this.storeId, kind: 'customer', id: customerId, label: `익명 객체 ${customerId}` };
      return mesh;
    };

    // Upper body pivot (lowers when seated)
    const upperBody = new THREE.Group();
    upperBody.position.y = 0.76;
    rig.add(upperBody);

    // Torso
    const torso = tag(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.52, 12), jacketMat));
    torso.scale.set(1.15, 1, 0.75);
    torso.position.y = 0.26;
    torso.castShadow = true;
    upperBody.add(torso);

    // Head + subtle hair cap
    const head = tag(new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 12), skinMat));
    head.position.y = 0.65;
    head.castShadow = true;
    upperBody.add(head);

    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(0.132, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
      hairMat
    );
    hair.position.set(0, 0.665, -0.015);
    upperBody.add(hair);

    // Arms (pivoted at shoulder)
    const armGeo = new THREE.CylinderGeometry(0.042, 0.036, 0.44, 8);
    const leftArm = new THREE.Group();
    leftArm.position.set(-0.21, 0.48, 0);
    const lArmMesh = new THREE.Mesh(armGeo, jacketMat);
    lArmMesh.position.y = -0.20;
    lArmMesh.castShadow = true;
    leftArm.add(lArmMesh);
    upperBody.add(leftArm);

    const rightArm = new THREE.Group();
    rightArm.position.set(0.21, 0.48, 0);
    const rArmMesh = new THREE.Mesh(armGeo, jacketMat);
    rArmMesh.position.y = -0.20;
    rArmMesh.castShadow = true;
    rightArm.add(rArmMesh);
    upperBody.add(rightArm);

    // Translucent iced coffee cup with lid & straw attached to right hand
    const cupGroup = new THREE.Group();
    cupGroup.position.set(0, -0.40, 0.10);
    const cupBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.032, 0.13, 10),
      new THREE.MeshPhysicalMaterial({ color: 0x78350f, transparent: true, opacity: 0.78, roughness: 0.15 })
    );
    cupGroup.add(cupBody);
    const cupLid = new THREE.Mesh(
      new THREE.CylinderGeometry(0.044, 0.044, 0.012, 10),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 })
    );
    cupLid.position.y = 0.068;
    cupGroup.add(cupLid);
    const straw = new THREE.Mesh(
      new THREE.CylinderGeometry(0.004, 0.004, 0.09, 6),
      new THREE.MeshBasicMaterial({ color: 0x16a34a })
    );
    straw.position.set(0.01, 0.10, 0);
    straw.rotation.z = -0.15;
    cupGroup.add(straw);
    cupGroup.visible = false;
    rightArm.add(cupGroup);

    // Legs (pivoted at hip)
    const legGeo = new THREE.CylinderGeometry(0.055, 0.044, 0.72, 8);
    const leftLeg = new THREE.Group();
    leftLeg.position.set(-0.085, 0.74, 0);
    const lLegMesh = new THREE.Mesh(legGeo, pantsMat);
    lLegMesh.position.y = -0.36;
    lLegMesh.castShadow = true;
    leftLeg.add(lLegMesh);
    rig.add(leftLeg);

    const rightLeg = new THREE.Group();
    rightLeg.position.set(0.085, 0.74, 0);
    const rLegMesh = new THREE.Mesh(legGeo, pantsMat);
    rLegMesh.position.y = -0.36;
    rLegMesh.castShadow = true;
    rightLeg.add(rLegMesh);
    rig.add(rightLeg);

    // Digital Twin Floor Tracking Ring (outer crisp ring + soft inner halo)
    const ringMat = new THREE.MeshBasicMaterial({
      color: COLOR_NEUTRAL,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    const ringMesh = tag(new THREE.Mesh(new THREE.RingGeometry(0.30, 0.37, 28), ringMat));
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = 0.038;
    root.add(ringMesh);

    // Unpaid long-stay subtle vertical alert beacon
    const beaconMat = new THREE.MeshBasicMaterial({
      color: COLOR_UNPAID,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.24, 1.85, 16, 1, true), beaconMat);
    beacon.position.y = 0.92;
    root.add(beacon);

    this.container.add(root);
    return {
      root,
      rig,
      upperBody,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      torso,
      head,
      ringMesh,
      ringMat,
      beaconMat,
      cupGroup,
      jacketMat,
      baseJacketColor: jacketColor,
      walkPhase: Math.random() * Math.PI * 2,
    };
  }

  getClickables() {
    const list = [];
    this.avatars.forEach((a) => {
      list.push(a.torso, a.head, a.ringMesh);
    });
    return list;
  }

  update(customers, dtRealSec, elapsedSec) {
    const activeIds = new Set();
    const lerpAlpha = Math.min(1, dtRealSec * 8.5);

    customers.forEach((c) => {
      activeIds.add(c.id);
      let entry = this.avatars.get(c.id);
      if (!entry) {
        entry = this.createAvatarMesh(c.id);
        entry.root.position.set(c.x, 0, c.z);
        entry.rig.rotation.y = c.facing || 0;
        this.avatars.set(c.id, entry);
      }

      const prevX = entry.root.position.x;
      const prevZ = entry.root.position.z;

      // Smooth interpolation of sensor coordinates
      entry.root.position.x += (c.x - entry.root.position.x) * lerpAlpha;
      entry.root.position.z += (c.z - entry.root.position.z) * lerpAlpha;

      const moveDist = Math.hypot(entry.root.position.x - prevX, entry.root.position.z - prevZ);
      const speed = moveDist / Math.max(0.008, dtRealSec);

      // Smooth yaw rotation
      if (typeof c.facing === 'number') {
        let diff = c.facing - entry.rig.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        entry.rig.rotation.y += diff * Math.min(1, dtRealSec * 10);
      }

      // Seated vs Walking / Standing Articulation
      const isSeated = c.state === 'seated';
      const targetHipY = isSeated ? 0.50 : 0.76;
      entry.upperBody.position.y += (targetHipY - entry.upperBody.position.y) * lerpAlpha;
      entry.leftLeg.position.y += ((targetHipY - 0.02) - entry.leftLeg.position.y) * lerpAlpha;
      entry.rightLeg.position.y += ((targetHipY - 0.02) - entry.rightLeg.position.y) * lerpAlpha;

      const hasDrink = Boolean(c.hasDrink || (c.paid && isSeated));
      entry.cupGroup.visible = hasDrink;

      if (isSeated) {
        entry.leftLeg.rotation.x += (-1.25 - entry.leftLeg.rotation.x) * lerpAlpha;
        entry.rightLeg.rotation.x += (-1.25 - entry.rightLeg.rotation.x) * lerpAlpha;
        entry.leftArm.rotation.x += (-0.55 - entry.leftArm.rotation.x) * lerpAlpha;
        entry.rightArm.rotation.x += ((hasDrink ? -0.82 : -0.55) - entry.rightArm.rotation.x) * lerpAlpha;
      } else if (speed > 0.12) {
        entry.walkPhase += dtRealSec * Math.min(12, 5 + speed * 4.5);
        const swing = Math.sin(entry.walkPhase) * 0.45;
        entry.leftLeg.rotation.x = swing;
        entry.rightLeg.rotation.x = -swing;
        entry.leftArm.rotation.x = -swing * 0.7;
        entry.rightArm.rotation.x = hasDrink ? -0.75 : swing * 0.7;
      } else {
        entry.leftLeg.rotation.x *= 0.85;
        entry.rightLeg.rotation.x *= 0.85;
        entry.leftArm.rotation.x *= 0.85;
        entry.rightArm.rotation.x += ((hasDrink ? -0.75 : 0) - entry.rightArm.rotation.x) * lerpAlpha;
      }

      // Status Ring & Anomaly Beacon
      if (c.unpaidLongStay) {
        entry.ringMat.color.setHex(COLOR_UNPAID);
        entry.ringMat.opacity = 0.6 + 0.35 * Math.abs(Math.sin(elapsedSec * 4));
        entry.beaconMat.opacity = 0.14 + 0.10 * Math.abs(Math.sin(elapsedSec * 3.5));
        entry.jacketMat.color.setHex(0x991b1b);
      } else if (c.paid && isSeated) {
        entry.ringMat.color.setHex(COLOR_PAID);
        entry.ringMat.opacity = 0.82;
        entry.beaconMat.opacity = 0;
        entry.jacketMat.color.setHex(entry.baseJacketColor);
      } else if (c.state === 'ordering' || c.state === 'waiting_pickup') {
        entry.ringMat.color.setHex(COLOR_ORDERING);
        entry.ringMat.opacity = 0.88;
        entry.beaconMat.opacity = 0;
        entry.jacketMat.color.setHex(entry.baseJacketColor);
      } else {
        entry.ringMat.color.setHex(COLOR_NEUTRAL);
        entry.ringMat.opacity = 0.62;
        entry.beaconMat.opacity = 0;
        entry.jacketMat.color.setHex(entry.baseJacketColor);
      }
    });

    for (const [id, entry] of this.avatars.entries()) {
      if (!activeIds.has(id)) {
        this.container.remove(entry.root);
        this.avatars.delete(id);
      }
    }
  }
}
