import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GateOp, WEAPONS } from './types';
import {
  createOutlinedLabel,
  DynamicLabel,
} from './textures';

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = parts.map((g) => {
    const nonIdx = g.index ? g.toNonIndexed() : g.clone();
    if (nonIdx.attributes.uv) {
      nonIdx.deleteAttribute('uv');
    }
    nonIdx.computeVertexNormals();
    return nonIdx;
  });
  const merged = mergeGeometries(normalized, false);
  normalized.forEach((g) => g.dispose());
  parts.forEach((g) => g.dispose());
  return merged;
}

export interface SharedAssets {
  woodMat: THREE.MeshStandardMaterial;
  ironMat: THREE.MeshStandardMaterial;
  tireMat: THREE.MeshStandardMaterial;
  goldMat: THREE.MeshStandardMaterial;
  glowRingMat: THREE.MeshBasicMaterial;
  shadowMat: THREE.MeshBasicMaterial;
  bulletGeo: THREE.BufferGeometry;
  particleGeo: THREE.BufferGeometry;
}

export function createWeaponMesh(level: number): THREE.Group {
  const group = new THREE.Group();
  const cfg = WEAPONS[Math.min(Math.max(level - 1, 0), WEAPONS.length - 1)];

  const primaryColors: Record<number, number> = {
    1: 0x334155,
    2: 0xfacc15,
    3: 0x06b6d4,
    4: 0xf97316,
    5: 0x3b82f6,
    6: 0xa855f7,
  };

  const bodyMat = new THREE.MeshStandardMaterial({
    color: primaryColors[cfg.level] ?? 0xfacc15,
    metalness: 0.72,
    roughness: 0.24,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.65,
    roughness: 0.35,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: cfg.bulletColor,
    emissive: cfg.bulletColor,
    emissiveIntensity: 0.55,
    metalness: 0.4,
    roughness: 0.2,
  });

  // Main receiver
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.24, 0.16), bodyMat);
  receiver.position.set(0, 0.05, 0);
  receiver.castShadow = true;
  group.add(receiver);

  // Barrel
  const barrelLen = cfg.level === 2 ? 0.45 : cfg.level >= 4 ? 0.75 : 0.58;
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.055, barrelLen, 10),
    darkMat,
  );
  barrel.rotation.z = Math.PI / 2;
  barrel.position.set(0.45 + barrelLen * 0.45, 0.09, 0);
  barrel.castShadow = true;
  group.add(barrel);

  // Muzzle glow tip
  const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.1, 10), accentMat);
  muzzle.rotation.z = Math.PI / 2;
  muzzle.position.set(0.45 + barrelLen * 0.9, 0.09, 0);
  group.add(muzzle);

  // Pistol grip
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.32, 0.12), darkMat);
  grip.position.set(-0.22, -0.18, 0);
  grip.rotation.z = -0.26;
  group.add(grip);

  // Magazine
  const mag = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, cfg.level >= 3 ? 0.36 : 0.24, 0.1),
    cfg.level === 4 ? bodyMat : darkMat,
  );
  mag.position.set(0.14, -0.18, 0);
  mag.rotation.z = 0.2;
  group.add(mag);

  // Stock for rifles (level >= 3)
  if (cfg.level >= 3) {
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.13), darkMat);
    stock.position.set(-0.56, 0.02, 0);
    group.add(stock);
  }

  // Top scope/sight for level >= 4
  if (cfg.level >= 4) {
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.34, 10), darkMat);
    scope.rotation.z = Math.PI / 2;
    scope.position.set(0.02, 0.24, 0);
    group.add(scope);
  }

  group.scale.setScalar(1.35);
  return group;
}

export interface CrateVisual {
  group: THREE.Group;
  hpLabel: DynamicLabel;
  weaponPivot: THREE.Group | null;
  ring: THREE.Mesh;
}

export function createBarrelObstacle(
  hp: number,
  rewardWeaponLevel: number | null,
  assets: SharedAssets,
): CrateVisual {
  const group = new THREE.Group();

  // Lathe profile for authentic curved wooden barrel
  const points = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.86, 0),
    new THREE.Vector2(1.02, 0.45),
    new THREE.Vector2(1.08, 0.95),
    new THREE.Vector2(1.02, 1.45),
    new THREE.Vector2(0.86, 1.9),
    new THREE.Vector2(0, 1.9),
  ];
  const barrelGeo = new THREE.LatheGeometry(points, 20);
  const barrelMesh = new THREE.Mesh(barrelGeo, assets.woodMat);
  barrelMesh.castShadow = true;
  barrelMesh.receiveShadow = true;
  group.add(barrelMesh);

  // Twin iron bands
  const bandPositions = [0.36, 1.54];
  bandPositions.forEach((y) => {
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(1.01, 0.055, 8, 24),
      assets.ironMat,
    );
    band.rotation.x = Math.PI / 2;
    band.position.y = y;
    group.add(band);
  });

  // Contact shadow
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), assets.shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  group.add(shadow);

  // Glowing ring on floor
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1.18, 1.36, 28),
    assets.glowRingMat.clone(),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  ring.visible = rewardWeaponLevel !== null;
  group.add(ring);

  let weaponPivot: THREE.Group | null = null;
  if (rewardWeaponLevel !== null) {
    const topDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.75, 0.78, 0.1, 18),
      assets.goldMat,
    );
    topDisc.position.y = 1.93;
    group.add(topDisc);

    weaponPivot = new THREE.Group();
    weaponPivot.position.set(0, 2.55, 0);
    weaponPivot.add(createWeaponMesh(rewardWeaponLevel));

    const lvLabel = createOutlinedLabel(`Lv${rewardWeaponLevel}`, {
      width: 192,
      height: 96,
      fontSize: 56,
      fill: '#fde047',
      stroke: '#7c2d12',
    });
    lvLabel.sprite.position.set(0, 0.85, 0);
    lvLabel.sprite.scale.set(1.85, 0.92, 1);
    weaponPivot.add(lvLabel.sprite);

    group.add(weaponPivot);
  }

  const hpLabel = createOutlinedLabel(String(hp), {
    width: 256,
    height: 128,
    fontSize: 82,
    fill: '#ffffff',
    stroke: '#b91c1c',
  });
  hpLabel.sprite.position.set(0, 1.02, 1.18);
  hpLabel.sprite.scale.set(2.1, 1.05, 1);
  group.add(hpLabel.sprite);

  return { group, hpLabel, weaponPivot, ring };
}

export function createTireStackObstacle(
  hp: number,
  rewardWeaponLevel: number | null,
  assets: SharedAssets,
): CrateVisual {
  const group = new THREE.Group();

  const tireCount = 3;
  for (let i = 0; i < tireCount; i++) {
    const tire = new THREE.Mesh(
      new THREE.TorusGeometry(0.86, 0.34, 12, 24),
      assets.tireMat,
    );
    tire.rotation.x = Math.PI / 2;
    tire.position.y = 0.34 + i * 0.62;
    tire.castShadow = true;
    tire.receiveShadow = true;
    group.add(tire);
  }

  // Golden top rim plate
  const topPlate = new THREE.Mesh(
    new THREE.CylinderGeometry(0.95, 0.98, 0.12, 22),
    assets.goldMat,
  );
  topPlate.position.y = 1.92;
  group.add(topPlate);

  // Contact shadow
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 2.9), assets.shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  group.add(shadow);

  // Glowing ring
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1.3, 1.48, 28),
    assets.glowRingMat.clone(),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  group.add(ring);

  let weaponPivot: THREE.Group | null = null;
  if (rewardWeaponLevel !== null) {
    weaponPivot = new THREE.Group();
    weaponPivot.position.set(0, 2.6, 0);
    weaponPivot.add(createWeaponMesh(rewardWeaponLevel));

    const lvLabel = createOutlinedLabel(`Lv${rewardWeaponLevel}`, {
      width: 192,
      height: 96,
      fontSize: 56,
      fill: '#fde047',
      stroke: '#7c2d12',
    });
    lvLabel.sprite.position.set(0, 0.85, 0);
    lvLabel.sprite.scale.set(1.85, 0.92, 1);
    weaponPivot.add(lvLabel.sprite);

    group.add(weaponPivot);
  }

  const hpLabel = createOutlinedLabel(String(hp), {
    width: 256,
    height: 128,
    fontSize: 82,
    fill: '#ffffff',
    stroke: '#c2410c',
  });
  hpLabel.sprite.position.set(0, 1.05, 1.3);
  hpLabel.sprite.scale.set(2.2, 1.1, 1);
  group.add(hpLabel.sprite);

  return { group, hpLabel, weaponPivot, ring };
}

export interface GateVisual {
  group: THREE.Group;
  label: DynamicLabel;
  paneMat: THREE.MeshStandardMaterial;
}

export function createGateMesh(op: GateOp, value: number, width: number): GateVisual {
  const group = new THREE.Group();
  const isPositive = op === 'add' || op === 'mul';

  const postColor = isPositive ? 0x1d4ed8 : 0xdc2626;
  const paneColor = isPositive ? 0x38bdf8 : 0xf43f5e;
  const emissiveColor = isPositive ? 0x0284c7 : 0xe11d48;

  const postMat = new THREE.MeshStandardMaterial({
    color: postColor,
    metalness: 0.45,
    roughness: 0.28,
  });

  const halfW = width * 0.5;
  [-halfW, halfW].forEach((px) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 2.55, 12), postMat);
    post.position.set(px, 1.275, 0);
    post.castShadow = true;
    group.add(post);

    // Ribbed rings
    [0.5, 1.2, 1.9].forEach((ry) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.045, 8, 14), postMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(px, ry, 0);
      group.add(ring);
    });

    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.25, 12, 10), postMat);
    cap.position.set(px, 2.58, 0);
    group.add(cap);
  });

  // Glowing glass pane
  const paneMat = new THREE.MeshStandardMaterial({
    color: paneColor,
    emissive: emissiveColor,
    emissiveIntensity: 0.55,
    transparent: true,
    opacity: 0.46,
    roughness: 0.15,
    metalness: 0.1,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.16, 2.25), paneMat);
  pane.position.set(0, 1.15, 0);
  pane.renderOrder = 2;
  group.add(pane);

  // Top glow bar
  const topBar = new THREE.Mesh(
    new THREE.BoxGeometry(width, 0.12, 0.14),
    new THREE.MeshBasicMaterial({ color: isPositive ? 0x7dd3fc : 0xfda4af }),
  );
  topBar.position.set(0, 2.28, 0);
  group.add(topBar);

  const text = op === 'mul' ? `X${value}` : op === 'add' ? `+${value}` : `-${value}`;
  const label = createOutlinedLabel(text, {
    width: 300,
    height: 150,
    fontSize: 96,
    fill: '#ffffff',
    stroke: isPositive ? '#0f172a' : '#7f1d1d',
  });
  label.sprite.position.set(0, 1.24, 0.18);
  label.sprite.scale.set(3.0, 1.5, 1);
  label.sprite.renderOrder = 5;
  group.add(label.sprite);

  return { group, label, paneMat };
}

export interface BossVisual {
  group: THREE.Group;
  hpLabel: DynamicLabel;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  bodyPivot: THREE.Group;
}

export interface GrenadeVisual {
  group: THREE.Group;
  grenadeMesh: THREE.Group;
  targetGroup: THREE.Group;
  fillDisc: THREE.Mesh;
  fillMat: THREE.MeshBasicMaterial;
  ringMat: THREE.MeshBasicMaterial;
}

export function createGrenadeVisual(radius: number): GrenadeVisual {
  const group = new THREE.Group();

  const grenadeMesh = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.72,
    roughness: 0.34,
  });
  const bandMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    emissive: 0x991b1b,
    emissiveIntensity: 0.45,
    roughness: 0.35,
  });
  const fuseMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
  });

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 10), bodyMat);
  body.castShadow = true;
  grenadeMesh.add(body);

  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.05, 8, 16), bandMat);
  grenadeMesh.add(belt);

  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.16, 10), bodyMat);
  cap.position.y = 0.38;
  grenadeMesh.add(cap);

  const spark = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), fuseMat);
  spark.position.y = 0.5;
  grenadeMesh.add(spark);

  group.add(grenadeMesh);

  // Ground telegraph danger ring
  const targetGroup = new THREE.Group();
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const outerRing = new THREE.Mesh(
    new THREE.RingGeometry(radius - 0.18, radius, 32),
    ringMat,
  );
  outerRing.rotation.x = -Math.PI / 2;
  outerRing.position.y = 0.04;
  targetGroup.add(outerRing);

  const fillMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const fillDisc = new THREE.Mesh(new THREE.CircleGeometry(radius - 0.16, 32), fillMat);
  fillDisc.rotation.x = -Math.PI / 2;
  fillDisc.position.y = 0.035;
  fillDisc.scale.setScalar(0.05);
  targetGroup.add(fillDisc);

  group.add(targetGroup);

  return { group, grenadeMesh, targetGroup, fillDisc, fillMat, ringMat };
}

export function createGiantBoss(maxHp: number, shadowMat: THREE.MeshBasicMaterial): BossVisual {
  const group = new THREE.Group();
  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xfdba74, roughness: 0.56 });
  const redShortsMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.52 });
  const helmetMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    roughness: 0.22,
    metalness: 0.16,
  });
  const ropeMat = new THREE.MeshStandardMaterial({ color: 0xca8a04, roughness: 0.82 });
  const maceMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.72 });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    metalness: 0.78,
    roughness: 0.28,
  });

  // Articulated Muscular Legs + Red Combat Boots (hip-pivoted for walking animation)
  const buildBossLeg = (lx: number): THREE.Group => {
    const legPivot = new THREE.Group();
    legPivot.position.set(lx, 1.85, 0);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.48, 0.72, 6, 12), skinMat);
    thigh.position.set(0, -0.47, 0.05);
    thigh.castShadow = true;
    legPivot.add(thigh);

    const calf = new THREE.Mesh(new THREE.CapsuleGeometry(0.4, 0.65, 6, 12), skinMat);
    calf.position.set(0, -1.13, -0.05);
    calf.castShadow = true;
    legPivot.add(calf);

    const boot = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.48, 6, 10), redShortsMat);
    boot.rotation.x = Math.PI / 2;
    boot.position.set(0, -1.59, 0.22);
    boot.castShadow = true;
    legPivot.add(boot);

    return legPivot;
  };

  const leftLeg = buildBossLeg(-0.95);
  const rightLeg = buildBossLeg(0.95);
  bodyPivot.add(leftLeg);
  bodyPivot.add(rightLeg);

  // Tattered Red Shorts + Hem Rings
  const shorts = new THREE.Mesh(new THREE.CylinderGeometry(1.52, 1.78, 1.38, 18), redShortsMat);
  shorts.position.y = 2.12;
  shorts.castShadow = true;
  bodyPivot.add(shorts);

  // Knotted Rope Belt + Dangling Ends
  const belt = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.14, 10, 24), ropeMat);
  belt.rotation.x = Math.PI / 2;
  belt.position.y = 2.75;
  bodyPivot.add(belt);

  const beltKnot = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), ropeMat);
  beltKnot.position.set(0.15, 2.74, 1.56);
  bodyPivot.add(beltKnot);

  [-0.14, 0.18].forEach((rx, idx) => {
    const ropeTail = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.06, 0.75, 8), ropeMat);
    ropeTail.position.set(0.15 + rx, 2.38, 1.58);
    ropeTail.rotation.z = idx === 0 ? 0.22 : -0.25;
    bodyPivot.add(ropeTail);
  });

  // Sculpted Muscular Torso + Pec Domes + Broad Shoulders
  const torsoProfile = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(1.48, 0),
    new THREE.Vector2(1.58, 0.75),
    new THREE.Vector2(1.96, 1.75),
    new THREE.Vector2(1.75, 2.45),
    new THREE.Vector2(0.75, 2.7),
    new THREE.Vector2(0.01, 2.72),
  ];
  const torsoGeo = new THREE.LatheGeometry(torsoProfile, 22);
  torsoGeo.scale(1.08, 1.0, 0.78);
  const torso = new THREE.Mesh(torsoGeo, skinMat);
  torso.position.y = 2.72;
  torso.castShadow = true;
  bodyPivot.add(torso);

  [-0.68, 0.68].forEach((px) => {
    const pec = new THREE.Mesh(new THREE.SphereGeometry(0.84, 14, 12), skinMat);
    pec.scale.set(1.05, 0.78, 0.62);
    pec.position.set(px, 4.48, 1.08);
    bodyPivot.add(pec);
  });

  // Head + Fierce Brow + Eyes
  const head = new THREE.Mesh(new THREE.SphereGeometry(1.12, 18, 14), skinMat);
  head.position.set(0, 6.18, 0.16);
  head.castShadow = true;
  bodyPivot.add(head);

  const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
  const browMat = new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.7 });
  [-0.36, 0.36].forEach((ex, idx) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), eyeWhiteMat);
    eye.position.set(ex, 6.15, 1.15);
    bodyPivot.add(eye);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), pupilMat);
    pupil.position.set(ex, 6.13, 1.34);
    bodyPivot.add(pupil);

    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.14, 0.2), browMat);
    brow.position.set(ex, 6.38, 1.18);
    brow.rotation.z = idx === 0 ? -0.25 : 0.25;
    bodyPivot.add(brow);
  });

  // Giant Glossy Red Helmet + Wide Curved Brim
  const helmetDome = new THREE.Mesh(
    new THREE.SphereGeometry(1.36, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
    helmetMat,
  );
  helmetDome.position.set(0, 6.42, 0.12);
  helmetDome.castShadow = true;
  bodyPivot.add(helmetDome);

  const helmetBrim = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.2, 10, 26), helmetMat);
  helmetBrim.rotation.x = Math.PI / 2;
  helmetBrim.position.set(0, 6.42, 0.12);
  bodyPivot.add(helmetBrim);

  // Left Arm + Red Wrist Wraps
  const leftArm = new THREE.Group();
  leftArm.position.set(-2.18, 4.95, 0);
  const lShoulder = new THREE.Mesh(new THREE.SphereGeometry(0.62, 12, 10), skinMat);
  leftArm.add(lShoulder);
  const lUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.46, 1.65, 6, 12), skinMat);
  lUpper.position.set(-0.22, -0.95, 0.28);
  lUpper.rotation.z = -0.22;
  lUpper.rotation.x = -0.35;
  lUpper.castShadow = true;
  leftArm.add(lUpper);
  const lWrap = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.46, 0.36, 14), redShortsMat);
  lWrap.position.set(-0.36, -1.62, 0.55);
  lWrap.rotation.x = -0.35;
  leftArm.add(lWrap);
  bodyPivot.add(leftArm);

  // Right Arm + Wrist Wraps + Spiked Mace
  const rightArm = new THREE.Group();
  rightArm.position.set(2.18, 4.95, 0);
  const rShoulder = new THREE.Mesh(new THREE.SphereGeometry(0.62, 12, 10), skinMat);
  rightArm.add(rShoulder);
  const rUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.46, 1.65, 6, 12), skinMat);
  rUpper.position.set(0.22, -0.95, 0.38);
  rUpper.rotation.z = 0.2;
  rUpper.rotation.x = -0.48;
  rUpper.castShadow = true;
  rightArm.add(rUpper);
  const rWrap = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.46, 0.36, 14), redShortsMat);
  rWrap.position.set(0.36, -1.62, 0.72);
  rWrap.rotation.x = -0.48;
  rightArm.add(rWrap);

  const maceGroup = new THREE.Group();
  maceGroup.position.set(0.46, -1.85, 0.98);
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 2.0, 10), maceMat);
  handle.rotation.x = Math.PI / 2;
  handle.position.z = 0.52;
  maceGroup.add(handle);

  const maceHead = new THREE.Mesh(new THREE.SphereGeometry(0.58, 14, 12), maceMat);
  maceHead.position.z = 1.5;
  maceGroup.add(maceHead);

  const spikeDirs = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0.7, 0.7, 0],
    [-0.7, 0.7, 0],
    [0.7, -0.7, 0],
    [-0.7, -0.7, 0],
  ];
  spikeDirs.forEach(([dx, dy, dz]) => {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.48, 6), ironMat);
    spike.position.set(dx * 0.56, dy * 0.56, 1.5 + dz * 0.56);
    spike.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(dx, dy, dz).normalize(),
    );
    maceGroup.add(spike);
  });

  rightArm.add(maceGroup);
  bodyPivot.add(rightArm);

  // Ground contact shadow
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 6.8), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  group.add(shadow);

  // Orange Pill HP Sprite
  const hpLabel = createOutlinedLabel(String(maxHp), {
    width: 320,
    height: 112,
    fontSize: 64,
    fill: '#ffffff',
    stroke: '#7c2d12',
    pillBg: '#f97316',
    pillStroke: '#7c2d12',
  });
  hpLabel.sprite.position.set(0, 8.25, 0.6);
  hpLabel.sprite.scale.set(4.1, 1.45, 1);
  hpLabel.sprite.renderOrder = 6;
  group.add(hpLabel.sprite);

  return { group, hpLabel, leftArm, rightArm, leftLeg, rightLeg, bodyPivot };
}

export class InstancedCrowdRenderer {
  public readonly maxCount: number;
  private isEnemy: boolean;
  private helmetMesh: THREE.InstancedMesh;
  private headMesh: THREE.InstancedMesh;
  private torsoMesh: THREE.InstancedMesh;
  private trimMesh: THREE.InstancedMesh;
  private armLMesh: THREE.InstancedMesh;
  private armRMesh: THREE.InstancedMesh;
  private legLMesh: THREE.InstancedMesh;
  private legRMesh: THREE.InstancedMesh;
  private gunBodyMesh: THREE.InstancedMesh;
  private gunAccentMesh: THREE.InstancedMesh;
  private shadowMesh: THREE.InstancedMesh;

  private dummyPos = new THREE.Vector3();
  private dummyQuat = new THREE.Quaternion();
  private dummyScale = new THREE.Vector3(1, 1, 1);
  private dummyEuler = new THREE.Euler();
  private dummyMat = new THREE.Matrix4();

  constructor(
    scene: THREE.Scene,
    maxCount: number,
    isEnemy: boolean,
    shadowMat: THREE.MeshBasicMaterial,
  ) {
    this.maxCount = maxCount;
    this.isEnemy = isEnemy;

    const primaryColor = isEnemy ? 0xef4444 : 0x1d8cf8;
    const pantsColor = isEnemy ? 0xdc2626 : 0x1d4ed8;
    const shirtColor = isEnemy ? 0xdad1cb : 0xf1f5f9;
    const armColor = isEnemy ? 0xdad1cb : 0xfdb57f; // Blue squad has bare muscular skin arms!

    // 1. Brimmed Combat Helmet (dome + wide flared brim)
    const dome = new THREE.SphereGeometry(0.325, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56);
    const brim = new THREE.TorusGeometry(0.328, 0.055, 8, 18);
    brim.rotateX(Math.PI / 2);
    const helmetGeo = mergeParts([dome, brim]);
    const helmetMat = new THREE.MeshStandardMaterial({
      color: primaryColor,
      roughness: 0.22,
      metalness: 0.16,
    });

    // 2. Sculpted Head + Neck
    const skull = new THREE.SphereGeometry(0.24, 12, 10);
    const neck = new THREE.CylinderGeometry(0.11, 0.13, 0.18, 10);
    neck.translate(0, -0.22, 0);
    const nose = new THREE.SphereGeometry(0.055, 8, 6);
    nose.translate(0, -0.02, -0.23);
    const headGeo = mergeParts([skull, neck, nose]);
    const headMat = new THREE.MeshStandardMaterial({
      color: 0xfdb57f,
      roughness: 0.62,
    });

    // 3. Athletic Muscular V-Tapered Torso
    const torsoProfile = [
      new THREE.Vector2(0.01, -0.28),
      new THREE.Vector2(0.22, -0.28),
      new THREE.Vector2(0.24, -0.08),
      new THREE.Vector2(0.3, 0.14),
      new THREE.Vector2(0.27, 0.27),
      new THREE.Vector2(0.13, 0.31),
      new THREE.Vector2(0.01, 0.31),
    ];
    const torsoGeo = new THREE.LatheGeometry(torsoProfile, 14);
    torsoGeo.scale(1.12, 1.0, 0.78);
    const torsoMat = new THREE.MeshStandardMaterial({
      color: shirtColor,
      roughness: 0.76,
    });

    // 4. Belt + Collar/Vest Trim
    const belt = new THREE.TorusGeometry(0.225, 0.036, 6, 14);
    belt.rotateX(Math.PI / 2);
    belt.scale(1.12, 1.0, 0.8);
    belt.translate(0, -0.24, 0);
    const trimParts: THREE.BufferGeometry[] = [belt];
    if (!isEnemy) {
      // Blue shoulder straps / tank-top trim like photos 1, 3, 5, 6
      [-0.19, 0.19].forEach((sx) => {
        const strap = new THREE.BoxGeometry(0.07, 0.12, 0.24);
        strap.translate(sx, 0.26, 0);
        trimParts.push(strap);
      });
    }
    const trimGeo = mergeParts(trimParts);
    const trimMat = new THREE.MeshStandardMaterial({
      color: isEnemy ? 0x1e293b : 0x1d4ed8,
      roughness: 0.55,
    });

    // 5. Articulated Bent Arms (origin at shoulder)
    const buildArm = (side: -1 | 1): THREE.BufferGeometry => {
      const shoulder = new THREE.SphereGeometry(0.105, 8, 8);
      const upper = new THREE.CylinderGeometry(0.085, 0.075, 0.26, 8);
      upper.rotateZ(side * -0.18);
      upper.rotateX(isEnemy ? -0.35 : -0.55);
      upper.translate(side * 0.03, -0.13, isEnemy ? -0.06 : -0.1);

      const forearm = new THREE.CylinderGeometry(0.072, 0.062, 0.25, 8);
      forearm.rotateX(-1.15);
      forearm.rotateY(side * (isEnemy ? 0.1 : -0.35));
      forearm.translate(
        side * (isEnemy ? 0.04 : -0.05),
        -0.25,
        isEnemy ? -0.2 : -0.28,
      );

      const hand = new THREE.SphereGeometry(0.068, 8, 6);
      hand.translate(
        side * (isEnemy ? 0.04 : -0.1),
        -0.29,
        isEnemy ? -0.31 : -0.4,
      );

      return mergeParts([shoulder, upper, forearm, hand]);
    };

    const armLGeo = buildArm(-1);
    const armRGeo = buildArm(1);
    const armMat = new THREE.MeshStandardMaterial({
      color: armColor,
      roughness: 0.62,
    });

    // 6. Articulated Leg + Sneaker/Boot (origin at hip y=0, extends down to -0.54)
    const buildLeg = (): THREE.BufferGeometry => {
      const thigh = new THREE.CapsuleGeometry(0.115, 0.16, 4, 8);
      thigh.rotateX(0.16);
      thigh.translate(0, -0.15, -0.03);

      const calf = new THREE.CapsuleGeometry(0.092, 0.18, 4, 8);
      calf.rotateX(-0.14);
      calf.translate(0, -0.38, -0.01);

      const shoe = new THREE.CapsuleGeometry(0.095, 0.14, 4, 8);
      shoe.rotateX(Math.PI / 2);
      shoe.translate(0, -0.51, -0.07);

      return mergeParts([thigh, calf, shoe]);
    };

    const legGeo = buildLeg();
    const legMat = new THREE.MeshStandardMaterial({
      color: pantsColor,
      roughness: 0.56,
    });

    // 7. Two-Tone Squad Rifle (White/Silver Body + Dark Gunmetal Barrel & Drum Mag)
    const receiver = new THREE.BoxGeometry(0.1, 0.13, 0.42);
    const stock = new THREE.BoxGeometry(0.085, 0.14, 0.22);
    stock.translate(0, -0.02, 0.26);
    const gunBodyGeo = mergeParts([receiver, stock]);
    const gunBodyMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.45,
      roughness: 0.3,
    });

    const barrel = new THREE.CylinderGeometry(0.028, 0.032, 0.38, 8);
    barrel.rotateX(Math.PI / 2);
    barrel.translate(0, 0.02, -0.38);
    const grip = new THREE.BoxGeometry(0.06, 0.14, 0.08);
    grip.rotateX(0.25);
    grip.translate(0, -0.1, 0.1);
    const drumMag = new THREE.CylinderGeometry(0.1, 0.1, 0.08, 12);
    drumMag.rotateZ(Math.PI / 2);
    drumMag.translate(0, -0.12, -0.08);
    const gunAccentGeo = mergeParts([barrel, grip, drumMag]);
    const gunAccentMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.78,
      roughness: 0.26,
    });

    const shadowGeo = new THREE.PlaneGeometry(1.22, 1.22);
    shadowGeo.rotateX(-Math.PI / 2);

    this.helmetMesh = new THREE.InstancedMesh(helmetGeo, helmetMat, maxCount);
    this.headMesh = new THREE.InstancedMesh(headGeo, headMat, maxCount);
    this.torsoMesh = new THREE.InstancedMesh(torsoGeo, torsoMat, maxCount);
    this.trimMesh = new THREE.InstancedMesh(trimGeo, trimMat, maxCount);
    this.armLMesh = new THREE.InstancedMesh(armLGeo, armMat, maxCount);
    this.armRMesh = new THREE.InstancedMesh(armRGeo, armMat, maxCount);
    this.legLMesh = new THREE.InstancedMesh(legGeo, legMat, maxCount);
    this.legRMesh = new THREE.InstancedMesh(legGeo, legMat, maxCount);
    this.gunBodyMesh = new THREE.InstancedMesh(gunBodyGeo, gunBodyMat, maxCount);
    this.gunAccentMesh = new THREE.InstancedMesh(gunAccentGeo, gunAccentMat, maxCount);
    this.shadowMesh = new THREE.InstancedMesh(shadowGeo, shadowMat, maxCount);

    const all = [
      this.helmetMesh,
      this.headMesh,
      this.torsoMesh,
      this.trimMesh,
      this.armLMesh,
      this.armRMesh,
      this.legLMesh,
      this.legRMesh,
      this.gunBodyMesh,
      this.gunAccentMesh,
      this.shadowMesh,
    ];

    all.forEach((m, idx) => {
      m.count = 0;
      m.frustumCulled = false;
      m.castShadow = idx < 10;
      m.receiveShadow = false;
      scene.add(m);
    });
  }

  public update(
    units: { x: number; z: number; phase: number; scale?: number }[],
    facingZ: number,
    showGun: boolean,
    time: number,
  ): void {
    const count = Math.min(units.length, this.maxCount);
    this.helmetMesh.count = count;
    this.headMesh.count = count;
    this.torsoMesh.count = count;
    this.trimMesh.count = count;
    this.armLMesh.count = count;
    this.armRMesh.count = count;
    this.legLMesh.count = count;
    this.legRMesh.count = count;
    this.gunBodyMesh.count = showGun ? count : 0;
    this.gunAccentMesh.count = showGun ? count : 0;
    this.shadowMesh.count = count;

    const yaw = facingZ < 0 ? 0 : Math.PI;
    const dirSign = facingZ < 0 ? -1 : 1;

    for (let i = 0; i < count; i++) {
      const u = units[i];
      const sc = u.scale ?? 1;
      const runCycle = time * 14 + u.phase;
      const bob = Math.abs(Math.sin(runCycle)) * 0.085 * sc;
      const stride = Math.sin(runCycle) * 0.62;
      const lean = 0.1 * dirSign;

      // Ground contact shadow
      this.dummyPos.set(u.x, 0.02, u.z);
      this.dummyQuat.identity();
      this.dummyScale.setScalar(sc);
      this.dummyMat.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
      this.shadowMesh.setMatrixAt(i, this.dummyMat);

      // Torso + Trim
      this.dummyPos.set(u.x, 0.85 * sc + bob, u.z);
      this.dummyEuler.set(lean, yaw, Math.sin(runCycle) * 0.045);
      this.dummyQuat.setFromEuler(this.dummyEuler);
      this.dummyMat.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
      this.torsoMesh.setMatrixAt(i, this.dummyMat);
      this.trimMesh.setMatrixAt(i, this.dummyMat);

      // Head
      this.dummyPos.set(u.x, 1.33 * sc + bob, u.z + 0.03 * dirSign * sc);
      this.dummyEuler.set(lean * 0.4, yaw, 0);
      this.dummyQuat.setFromEuler(this.dummyEuler);
      this.dummyMat.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
      this.headMesh.setMatrixAt(i, this.dummyMat);

      // Brimmed Helmet
      this.dummyPos.set(u.x, 1.4 * sc + bob, u.z + 0.02 * dirSign * sc);
      this.dummyMat.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
      this.helmetMesh.setMatrixAt(i, this.dummyMat);

      // Left & Right Arms
      const armSwing = this.isEnemy ? stride * 0.85 : Math.sin(runCycle) * 0.06;
      this.dummyPos.set(u.x - 0.31 * dirSign * -1 * sc, 1.07 * sc + bob, u.z);
      this.dummyEuler.set(armSwing, yaw, 0);
      this.dummyQuat.setFromEuler(this.dummyEuler);
      this.dummyMat.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
      this.armLMesh.setMatrixAt(i, this.dummyMat);

      this.dummyPos.set(u.x + 0.31 * dirSign * -1 * sc, 1.07 * sc + bob, u.z);
      this.dummyEuler.set(-armSwing, yaw, 0);
      this.dummyQuat.setFromEuler(this.dummyEuler);
      this.dummyMat.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
      this.armRMesh.setMatrixAt(i, this.dummyMat);

      // Left & Right Articulated Legs (hip pivot at y=0.58)
      this.dummyPos.set(u.x - 0.15 * sc, 0.58 * sc + bob * 0.5, u.z);
      this.dummyEuler.set(stride * dirSign, yaw, 0);
      this.dummyQuat.setFromEuler(this.dummyEuler);
      this.dummyMat.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
      this.legLMesh.setMatrixAt(i, this.dummyMat);

      this.dummyPos.set(u.x + 0.15 * sc, 0.58 * sc + bob * 0.5, u.z);
      this.dummyEuler.set(-stride * dirSign, yaw, 0);
      this.dummyQuat.setFromEuler(this.dummyEuler);
      this.dummyMat.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
      this.legRMesh.setMatrixAt(i, this.dummyMat);

      // Two-Tone Drum-Mag Rifle
      if (showGun) {
        this.dummyPos.set(u.x + 0.14 * sc, 0.83 * sc + bob, u.z - 0.36 * sc);
        this.dummyEuler.set(0.04, yaw + 0.16, 0);
        this.dummyQuat.setFromEuler(this.dummyEuler);
        this.dummyMat.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        this.gunBodyMesh.setMatrixAt(i, this.dummyMat);
        this.gunAccentMesh.setMatrixAt(i, this.dummyMat);
      }
    }

    this.helmetMesh.instanceMatrix.needsUpdate = true;
    this.headMesh.instanceMatrix.needsUpdate = true;
    this.torsoMesh.instanceMatrix.needsUpdate = true;
    this.trimMesh.instanceMatrix.needsUpdate = true;
    this.armLMesh.instanceMatrix.needsUpdate = true;
    this.armRMesh.instanceMatrix.needsUpdate = true;
    this.legLMesh.instanceMatrix.needsUpdate = true;
    this.legRMesh.instanceMatrix.needsUpdate = true;
    if (showGun) {
      this.gunBodyMesh.instanceMatrix.needsUpdate = true;
      this.gunAccentMesh.instanceMatrix.needsUpdate = true;
    }
    this.shadowMesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    [
      this.helmetMesh,
      this.headMesh,
      this.torsoMesh,
      this.trimMesh,
      this.armLMesh,
      this.armRMesh,
      this.legLMesh,
      this.legRMesh,
      this.gunBodyMesh,
      this.gunAccentMesh,
      this.shadowMesh,
    ].forEach((m) => {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    });
  }
}

export function createBridgeSegment(
  segmentLen: number,
  roadWidth: number,
  roadMat: THREE.MeshStandardMaterial,
  withTower: boolean,
): THREE.Group {
  const group = new THREE.Group();

  // Main concrete road deck
  const deck = new THREE.Mesh(new THREE.BoxGeometry(roadWidth, 0.8, segmentLen), roadMat);
  deck.position.y = -0.4;
  deck.receiveShadow = true;
  group.add(deck);

  const curbMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.72 });
  const railMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    metalness: 0.25,
    roughness: 0.45,
  });

  const edgeX = roadWidth * 0.5 + 0.35;
  [-edgeX, edgeX].forEach((sx) => {
    // Raised curb
    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.7, segmentLen), curbMat);
    curb.position.set(sx, 0.25, 0);
    curb.receiveShadow = true;
    curb.castShadow = true;
    group.add(curb);

    // Top guardrail beam
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, segmentLen), railMat);
    topRail.position.set(sx, 1.35, 0);
    group.add(topRail);

    // Rail posts
    for (let pz = -segmentLen * 0.375; pz <= segmentLen * 0.375; pz += segmentLen * 0.25) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.9, 0.18), railMat);
      post.position.set(sx, 0.9, pz);
      group.add(post);
    }
  });

  if (withTower) {
    const towerMat = new THREE.MeshStandardMaterial({
      color: 0xe6dfd3,
      roughness: 0.55,
      metalness: 0.1,
    });
    const cableMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      metalness: 0.4,
      roughness: 0.3,
    });

    const towerX = edgeX + 0.55;
    [-towerX, towerX].forEach((tx) => {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.85, 22, 1.15), towerMat);
      pillar.position.set(tx, 7.5, 0);
      pillar.castShadow = true;
      group.add(pillar);

      // Diagonal suspension cables stretching forward and back
      [-1, 1].forEach((dir) => {
        const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 17, 6), cableMat);
        cable.position.set(tx - Math.sign(tx) * 0.25, 8.2, dir * 6.5);
        cable.rotation.x = dir * 0.78;
        group.add(cable);
      });
    });

    // Overhead bridge cross-beam
    const beam = new THREE.Mesh(new THREE.BoxGeometry(towerX * 2 + 1, 0.9, 0.9), towerMat);
    beam.position.set(0, 17.5, 0);
    group.add(beam);
  }

  return group;
}
