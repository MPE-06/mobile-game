import * as THREE from '../vendor/three.module.min.js';
import { canvasTexture, clamp } from './utils.js';
import { SKINS } from './skins.js';

// Shared textures for skins (built once).
let TEX = null;
function textures() {
  if (TEX) return TEX;
  // Neon circuit lines, used as an emissive map so only the lines glow.
  const stripes = canvasTexture(64, 128, (g, w, h) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#fff';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(10, 0); g.lineTo(10, 40); g.lineTo(26, 56); g.lineTo(26, h);
    g.moveTo(48, 0); g.lineTo(48, 70); g.lineTo(38, 80); g.lineTo(38, h);
    g.stroke();
    g.fillStyle = '#fff';
    for (const [x, y] of [[26, 56], [38, 80], [10, 40]]) g.fillRect(x - 4, y - 4, 8, 8);
  }, { repeat: true });
  stripes.repeat.set(2, 1);
  // Nebula with stars for the galaxy skin.
  const cosmic = canvasTexture(256, 256, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#1a0f5c');
    bg.addColorStop(0.5, '#3b1d8f');
    bg.addColorStop(1, '#0d2a6b');
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    const blobs = [['255,90,216', 0.55], ['90,200,255', 0.5], ['160,90,255', 0.5], ['255,140,220', 0.4]];
    for (let i = 0; i < 9; i++) {
      const [c, a] = blobs[i % blobs.length];
      const x = Math.random() * w;
      const y = Math.random() * h;
      const r = 30 + Math.random() * 60;
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, `rgba(${c},${a})`);
      grd.addColorStop(1, `rgba(${c},0)`);
      g.fillStyle = grd;
      g.fillRect(0, 0, w, h);
    }
    for (let i = 0; i < 160; i++) {
      g.fillStyle = `rgba(255,255,255,${0.4 + Math.random() * 0.6})`;
      const s = Math.random() < 0.1 ? 2.5 : 1.2;
      g.fillRect(Math.random() * w, Math.random() * h, s, s);
    }
  }, { repeat: true });
  // Bright stars only: emissive map so the stars twinkle in the dark.
  const starMap = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      g.fillStyle = '#fff';
      const s = Math.random() < 0.15 ? 3 : 1.5;
      g.fillRect(Math.random() * w, Math.random() * h, s, s);
    }
  }, { repeat: true });
  // Soft round dot for aura particles.
  const dot = canvasTexture(32, 32, (g, w) => {
    const grd = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.4, 'rgba(255,255,255,0.5)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, w);
  });
  TEX = { stripes, cosmic, starMap, dot };
  return TEX;
}

const AURA_N = 36;

// "Zip" — the jetpack pilot model, with skins and idle/flying animation.
// Local space: upright, facing -z, jetpack on +z.
export class ZipModel {
  constructor() {
    this.group = new THREE.Group();
    const tex = textures();
    this.tex = tex;

    const std = (o) => new THREE.MeshStandardMaterial(o);
    const m = (this.m = {
      suit: std({ roughness: 0.55 }),
      suitDark: std({ roughness: 0.6 }),
      armor: std({ roughness: 0.3, metalness: 0.1 }),
      dark: std({ roughness: 0.45, metalness: 0.5 }),
      visor: std({ emissiveIntensity: 1.0, roughness: 0.08, metalness: 0.4 }),
      wing: std({ roughness: 0.35, metalness: 0.25, emissiveIntensity: 0.6 }),
      glowA: new THREE.MeshBasicMaterial(),
      glowB: new THREE.MeshBasicMaterial(),
      scarf: std({ side: THREE.DoubleSide, roughness: 0.7 }),
    });

    const b = new THREE.Group();
    this.group.add(b);
    this.body = b;
    const add = (parent, geo, mat, x = 0, y = 0, z = 0) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      parent.add(mesh);
      return mesh;
    };
    this.add = add;

    // Torso, chest plate, belt
    this.torso = add(b, new THREE.CapsuleGeometry(0.3, 0.55, 8, 20), m.suit);
    const chest = add(b, new THREE.SphereGeometry(0.27, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2), m.armor, 0, 0.12, -0.05);
    chest.scale.set(1.02, 0.75, 1.05);
    chest.rotation.x = -Math.PI / 2 + 0.15;
    add(b, new THREE.CylinderGeometry(0.315, 0.315, 0.1, 20), m.dark, 0, -0.22, 0);
    const buckle = add(b, new THREE.BoxGeometry(0.13, 0.09, 0.05), m.glowA, 0, -0.22, -0.31);
    this.buckle = buckle;
    const emblem = add(b, new THREE.CircleGeometry(0.07, 6), m.glowB, 0, 0.2, -0.3);
    emblem.rotation.y = Math.PI;

    // Head / helmet
    const head = new THREE.Group();
    head.position.y = 0.7;
    b.add(head);
    this.head = head;
    add(head, new THREE.SphereGeometry(0.29, 26, 18), m.armor);
    const visor = add(
      head,
      new THREE.SphereGeometry(0.298, 26, 14, Math.PI * 1.5 - 0.95, 1.9, Math.PI / 2 - 0.5, 0.85),
      m.visor,
    );
    visor.position.y = 0.02;
    this.fin = add(head, new THREE.BoxGeometry(0.06, 0.12, 0.42), m.suit, 0, 0.27, 0.02);
    this.fin.rotation.x = 0.1;
    add(head, new THREE.SphereGeometry(0.05, 10, 8), m.glowB, 0, 0.18, 0.25);
    // Ear pods with glowing rings
    for (const s of [-1, 1]) {
      const pod = add(head, new THREE.CylinderGeometry(0.09, 0.09, 0.08, 16), m.dark, 0.28 * s, 0.0, 0.02);
      pod.rotation.z = Math.PI / 2;
      const ring = add(head, new THREE.TorusGeometry(0.075, 0.015, 6, 16), m.glowA, 0.325 * s, 0.0, 0.02);
      ring.rotation.y = Math.PI / 2;
    }

    // Arms reaching forward in a "V" (superhero pose)
    this.arms = [];
    for (const s of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(0.3 * s, 0.38, -0.02);
      arm.rotation.z = -0.38 * s;
      b.add(arm);
      add(arm, new THREE.SphereGeometry(0.13, 14, 10), m.armor, 0, 0.02, 0).scale.set(1, 0.85, 1);
      add(arm, new THREE.CapsuleGeometry(0.09, 0.42, 6, 12), m.suit, 0, 0.27, 0);
      add(arm, new THREE.CylinderGeometry(0.1, 0.105, 0.12, 14), m.armor, 0, 0.44, 0);
      add(arm, new THREE.SphereGeometry(0.11, 14, 10), m.armor, 0, 0.57, 0);
      add(arm, new THREE.TorusGeometry(0.1, 0.015, 6, 16), m.glowA, 0, 0.5, 0).rotation.x = Math.PI / 2;
      this.arms.push(arm);
    }

    // Legs (pivot at the hip so they can kick)
    this.legs = [];
    for (const s of [-1, 1]) {
      const leg = new THREE.Group();
      leg.position.set(0.14 * s, -0.38, 0);
      b.add(leg);
      add(leg, new THREE.CapsuleGeometry(0.11, 0.42, 6, 12), m.suitDark, 0, -0.3, 0);
      add(leg, new THREE.SphereGeometry(0.1, 12, 8), m.armor, 0, -0.33, -0.06).scale.set(1, 1, 0.7);
      const boot = add(leg, new THREE.CapsuleGeometry(0.12, 0.14, 6, 12), m.armor, 0, -0.62, 0.03);
      boot.rotation.x = 0.4;
      const sole = add(leg, new THREE.BoxGeometry(0.2, 0.03, 0.2), m.glowA, 0, -0.74, 0.1);
      sole.rotation.x = 0.4;
      this.legs.push(leg);
    }

    // Jetpack on the back (+z faces the camera in flight)
    const pack = new THREE.Group();
    pack.position.set(0, 0.06, 0.33);
    b.add(pack);
    this.pack = pack;
    add(pack, new THREE.BoxGeometry(0.54, 0.64, 0.26), m.armor);
    add(pack, new THREE.BoxGeometry(0.58, 0.1, 0.3), m.dark, 0, -0.22, 0);
    add(pack, new THREE.BoxGeometry(0.08, 0.5, 0.02), m.glowA, 0, 0, 0.135);
    add(pack, new THREE.BoxGeometry(0.4, 0.06, 0.28), m.dark, 0, 0.28, 0);
    for (const s of [-1, 1]) {
      add(pack, new THREE.BoxGeometry(0.04, 0.3, 0.02), m.glowB, 0.18 * s, 0.05, 0.135);
    }

    // Wings with glowing tips and stripes
    this.wings = [];
    for (const s of [-1, 1]) {
      const wing = new THREE.Group();
      wing.position.set(0.26 * s, 0.12, 0.02);
      pack.add(wing);
      const w = add(wing, new THREE.BoxGeometry(0.62, 0.04, 0.22), m.wing, 0.31 * s, 0, 0);
      w.rotation.y = 0.35 * s;
      const stripe = add(wing, new THREE.BoxGeometry(0.46, 0.045, 0.035), s < 0 ? m.glowB : m.glowA, 0.3 * s, 0, 0.07);
      stripe.rotation.y = 0.35 * s;
      add(wing, new THREE.SphereGeometry(0.06, 10, 8), s < 0 ? m.glowB : m.glowA, 0.6 * s, 0, 0.1);
      this.wings.push(wing);
    }

    // Thrusters + flames
    this.flames = [];
    this.flameOuter = new THREE.MeshBasicMaterial({
      transparent: true, opacity: 0.85, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    this.flameInner = new THREE.MeshBasicMaterial({
      transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const flameGeo = new THREE.ConeGeometry(0.11, 0.7, 14, 1, true);
    flameGeo.rotateX(Math.PI); // tip points down (-y), base at the nozzle
    flameGeo.translate(0, -0.35, 0);
    this.thrusterAnchors = [];
    for (const s of [-1, 1]) {
      const t = new THREE.Group();
      t.position.set(0.17 * s, -0.3, 0.08);
      pack.add(t);
      add(t, new THREE.CylinderGeometry(0.09, 0.12, 0.34, 16), m.dark);
      add(t, new THREE.TorusGeometry(0.1, 0.025, 6, 16), m.glowB, 0, -0.17, 0).rotation.x = Math.PI / 2;
      const flame = new THREE.Group();
      flame.position.y = -0.18;
      t.add(flame);
      add(flame, flameGeo, this.flameOuter);
      add(flame, flameGeo, this.flameInner).scale.set(0.55, 0.65, 0.55);
      this.flames.push(flame);
      const anchor = new THREE.Object3D();
      anchor.position.y = -0.55;
      t.add(anchor);
      this.thrusterAnchors.push(anchor);
    }

    // Scarf ribbon trailing from the neck
    const scarfGeo = new THREE.PlaneGeometry(0.17, 1.25, 1, 14);
    scarfGeo.translate(0, -0.62, 0);
    this.scarfBase = Float32Array.from(scarfGeo.attributes.position.array);
    this.scarf = add(b, scarfGeo, m.scarf, 0.08, 0.45, 0.3);
    this.collar = add(b, new THREE.TorusGeometry(0.2, 0.06, 8, 20), m.scarf, 0, 0.44, 0);
    this.collar.rotation.x = Math.PI / 2;

    this.buildExtras();
    this.buildAura();
    this.skin = null;
    this.applySkin(SKINS[0]);
  }

  // Skin-specific pieces, hidden unless that skin is worn.
  buildExtras() {
    const m = this.m;
    const add = this.add;
    this.extras = {};

    // Cyber Pilot: shoulder pauldrons, helmet crest, back fins and antenna.
    const cyber = new THREE.Group();
    for (const s of [-1, 1]) {
      const p = add(cyber, new THREE.BoxGeometry(0.26, 0.1, 0.3), m.armor, 0.36 * s, 0.5, 0);
      p.rotation.z = -0.35 * s;
      add(cyber, new THREE.BoxGeometry(0.2, 0.025, 0.04), m.glowA, 0.37 * s, 0.53, -0.15).rotation.z = -0.35 * s;
      const finB = add(cyber, new THREE.BoxGeometry(0.03, 0.34, 0.2), m.dark, 0.2 * s, 0.32, 0.5);
      finB.rotation.z = 0.35 * s;
    }
    const crest = add(cyber, new THREE.BoxGeometry(0.05, 0.08, 0.5), m.glowA, 0, 1.0, 0.02);
    crest.rotation.x = 0.1;
    const ant = add(cyber, new THREE.CylinderGeometry(0.012, 0.012, 0.35, 6), m.dark, 0.18, 1.02, 0.12);
    ant.rotation.z = -0.3;
    add(cyber, new THREE.SphereGeometry(0.03, 8, 6), m.glowA, 0.23, 1.18, 0.12);
    this.body.add(cyber);
    this.extras.cyber = cyber;

    // Golden Flyer: a little crown-like halo of gold spikes on the helmet.
    const gold = new THREE.Group();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const spike = add(gold, new THREE.ConeGeometry(0.035, 0.12, 6), m.glowB, Math.cos(a) * 0.18, 0.98, Math.sin(a) * 0.18);
      spike.rotation.z = -Math.cos(a) * 0.3;
      spike.rotation.x = Math.sin(a) * 0.3;
    }
    this.body.add(gold);
    this.extras.gold = gold;

    // Galaxy Explorer: a tilted orbit ring with two small planets.
    const galaxy = new THREE.Group();
    galaxy.position.y = 0.15;
    galaxy.rotation.set(0.5, 0, 0.35);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    galaxy.add(new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.008, 4, 64), ringMat));
    this.planets = [];
    for (const [r, c, size] of [[0.85, 0xff8af0, 0.07], [0.85, 0x7ad8ff, 0.05]]) {
      const p = add(galaxy, new THREE.SphereGeometry(size, 12, 10), new THREE.MeshBasicMaterial({ color: c }));
      p.userData.r = r;
      this.planets.push(p);
    }
    this.body.add(galaxy);
    this.extras.galaxy = galaxy;
  }

  // A small cloud of effect particles around the character (premium skins).
  buildAura() {
    const pos = new Float32Array(AURA_N * 3);
    const col = new Float32Array(AURA_N * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.auraMat = new THREE.PointsMaterial({
      size: 0.16, map: this.tex.dot, vertexColors: true, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, sizeAttenuation: true,
    });
    this.aura = new THREE.Points(geo, this.auraMat);
    this.aura.frustumCulled = false;
    this.body.add(this.aura);
    this.auraP = Array.from({ length: AURA_N }, (_, i) => ({ seed: Math.random() * 100, life: (i / AURA_N), x: 0, y: 0, z: 0 }));
    this.cA = new THREE.Color();
    this.cB = new THREE.Color();
  }

  applySkin(skin) {
    this.skin = skin;
    const m = this.m;
    const tex = this.tex;
    const set = (mat, color, emissive = 0x000000, ei = 1) => {
      mat.color.set(color);
      if (mat.emissive) {
        mat.emissive.set(emissive);
        mat.emissiveIntensity = ei;
      }
    };
    const metal = skin.metal;
    const rough = skin.rough;
    set(m.suit, skin.suit);
    set(m.suitDark, skin.suitDark);
    set(m.armor, skin.armor);
    set(m.dark, skin.dark);
    set(m.visor, skin.visor, skin.visorGlow, skin.fx === 'shadow' ? 1.6 : 1.0);
    set(m.wing, skin.wing, skin.wingGlow, skin.fx === 'neon' ? 1.4 : 0.6);
    m.glowA.color.set(skin.glowA);
    m.glowB.color.set(skin.glowB);
    for (const k of ['suit', 'suitDark']) {
      m[k].metalness = metal * 0.8;
      m[k].roughness = Math.max(0.15, rough + 0.05);
      m[k].map = null;
      m[k].emissiveMap = null;
    }
    m.armor.metalness = Math.min(1, metal + 0.1);
    m.armor.roughness = Math.max(0.12, rough - 0.1);
    m.armor.emissiveMap = null;
    m.armor.map = null;

    // Neon: circuit lines glow on the suit.
    if (skin.fx === 'neon') {
      for (const k of ['suit', 'suitDark']) {
        m[k].emissive.set(skin.stripes);
        m[k].emissiveMap = tex.stripes;
        m[k].emissiveIntensity = 1.6;
      }
    }
    // Galaxy: cosmic nebula suit with twinkling stars.
    if (skin.cosmic) {
      for (const k of ['suit', 'suitDark']) {
        m[k].map = tex.cosmic;
        m[k].emissive.set(0xffffff);
        m[k].emissiveMap = tex.starMap;
        m[k].emissiveIntensity = 0.9;
      }
      m.armor.map = tex.cosmic;
      m.armor.emissive.set(0xffffff);
      m.armor.emissiveMap = tex.starMap;
      m.armor.emissiveIntensity = 0.6;
    }
    // Shadow: faint violet glow from within.
    if (skin.fx === 'shadow') {
      m.suit.emissive.set(0x2a0a50);
      m.suit.emissiveIntensity = 0.5;
      m.armor.emissive.set(0x1a0638);
      m.armor.emissiveIntensity = 0.6;
    }
    for (const k of Object.keys(m)) m[k].needsUpdate = true;

    // Scarf: hidden for the Cyber Pilot; glowing for neon; cosmic for galaxy.
    const hasScarf = skin.scarf !== null && skin.scarf !== undefined;
    this.scarf.visible = hasScarf;
    this.collar.visible = hasScarf;
    if (hasScarf) {
      set(m.scarf, skin.scarf, skin.scarfGlow || 0x000000, skin.scarfGlow ? 1.2 : 1);
      m.scarf.map = skin.cosmic ? tex.cosmic : null;
      m.scarf.metalness = skin.fx === 'gold' ? 0.3 : 0;
      m.scarf.needsUpdate = true;
    }

    this.flameOuter.color.set(skin.flame[0]);
    this.flameInner.color.set(skin.flame[1]);
    for (const [id, g] of Object.entries(this.extras)) g.visible = skin.fx === id;

    // Aura particles
    this.auraMode = { gold: 'sparkle', shadow: 'wisp', galaxy: 'orbit', neon: 'spark' }[skin.fx] || null;
    this.aura.visible = !!this.auraMode;
    this.auraMat.blending = THREE.AdditiveBlending;
    this.auraMat.size = this.auraMode === 'wisp' ? 0.42 : this.auraMode === 'orbit' ? 0.12 : 0.16;
    this.cA.set(skin.glowA);
    this.cB.set(skin.glowB);
    if (this.auraMode === 'wisp') {
      this.cA.set(0x8a4ae8);
      this.cB.set(0x4a1aa8);
    }
  }

  // Flying animation. o: { speed, vx, vy, boost, idle }
  animate(dt, t, o = {}) {
    const vx = o.vx || 0;
    const vy = o.vy || 0;
    const boost = o.boost ? 1 : 0;
    const speed = o.speed || 16;
    const tilt = clamp(vy * 0.045, -0.45, 0.45);

    // Breathing, limb flutter, arms lean into turns, legs trail more at speed.
    const breathe = 1 + Math.sin(t * 2.4) * 0.015;
    this.torso.scale.set(breathe, 1, breathe);
    const kick = 0.18 + clamp((speed - 20) * 0.004, 0, 0.12);
    this.legs[0].rotation.x = Math.sin(t * 9) * kick + 0.15 + boost * 0.15;
    this.legs[1].rotation.x = Math.sin(t * 9 + Math.PI) * kick + 0.15 + boost * 0.15;
    this.legs[0].rotation.z = clamp(vx * 0.02, -0.25, 0.25);
    this.legs[1].rotation.z = clamp(vx * 0.02, -0.25, 0.25);
    const lean = clamp(vx * 0.035, -0.3, 0.3);
    this.arms[0].rotation.x = Math.sin(t * 3) * 0.08 - tilt * 0.4;
    this.arms[1].rotation.x = Math.sin(t * 3 + 1) * 0.08 - tilt * 0.4;
    this.arms[0].rotation.z = 0.38 + lean;
    this.arms[1].rotation.z = -0.38 + lean;
    const flap = Math.sin(t * 7) * (0.08 + boost * 0.04);
    this.wings[0].rotation.z = -0.12 + flap + clamp(vy * 0.01, -0.12, 0.12);
    this.wings[1].rotation.z = 0.12 - flap - clamp(vy * 0.01, -0.12, 0.12);
    this.head.rotation.x = -tilt * 0.5 + (o.idle ? 0.1 : 0.35);
    this.head.rotation.y = clamp(-vx * 0.03, -0.35, 0.35);

    // Flames flicker; much bigger while boosting.
    for (const f of this.flames) {
      const s = (0.85 + Math.random() * 0.35) * (1 + boost * 1.4) * (1 + Math.max(0, vy) * 0.04);
      f.scale.set(1 + boost * 0.4, s, 1 + boost * 0.4);
    }

    // Scarf waves in the wind.
    if (this.scarf.visible) {
      const pos = this.scarf.geometry.attributes.position;
      const base = this.scarfBase;
      const wind = 10 + speed * 0.25;
      for (let i = 0; i < pos.count; i++) {
        const by = base[i * 3 + 1];
        const k = -by / 1.25; // 0 at the neck, 1 at the tip
        pos.array[i * 3] = base[i * 3] + Math.sin(t * wind * 0.7 - k * 5) * 0.08 * k + vx * 0.01 * k;
        pos.array[i * 3 + 2] = base[i * 3 + 2] + Math.sin(t * wind - k * 7) * 0.14 * k + k * 0.15;
      }
      pos.needsUpdate = true;
    }

    // Skin effects
    const fx = this.skin.fx;
    if (fx === 'neon') {
      const p = 1.3 + Math.sin(t * 4) * 0.5;
      this.m.suit.emissiveIntensity = p;
      this.m.suitDark.emissiveIntensity = p;
    } else if (fx === 'galaxy') {
      this.tex.cosmic.offset.x = (t * 0.02) % 1;
      this.tex.starMap.offset.x = (t * 0.02) % 1;
      this.m.suit.emissiveIntensity = 0.7 + Math.sin(t * 3) * 0.3;
      this.planets[0].position.set(Math.cos(t * 1.6) * 0.85, Math.sin(t * 1.6) * 0.85, 0);
      this.planets[1].position.set(Math.cos(t * 1.6 + 2.6) * 0.85, Math.sin(t * 1.6 + 2.6) * 0.85, 0);
      this.extras.galaxy.rotation.y = t * 0.3;
    } else if (fx === 'cyber') {
      this.m.glowA.color.setHex(this.skin.glowA).multiplyScalar(0.7 + Math.sin(t * 6) * 0.3);
    } else if (fx === 'gold') {
      this.extras.gold.rotation.y = t * 0.8;
    }
    if (this.auraMode) this.updateAura(dt, t, speed);
  }

  updateAura(dt, t, speed) {
    const geo = this.aura.geometry;
    const pos = geo.attributes.position.array;
    const col = geo.attributes.color.array;
    const mode = this.auraMode;
    const c = this.cA;
    const c2 = this.cB;
    for (let i = 0; i < AURA_N; i++) {
      const p = this.auraP[i];
      const o = i * 3;
      let a = 1;
      let mix = (Math.sin(p.seed * 7) + 1) / 2;
      if (mode === 'sparkle') {
        // Gold glints that pop in and out around the body.
        p.life += dt * (0.8 + (p.seed % 1) * 0.6);
        if (p.life > 1) {
          p.life -= 1;
          p.seed = Math.random() * 100;
          const ang = Math.random() * Math.PI * 2;
          const r = 0.35 + Math.random() * 0.35;
          p.x = Math.cos(ang) * r;
          p.y = -0.6 + Math.random() * 1.6;
          p.z = Math.sin(ang) * r;
        }
        a = Math.sin(p.life * Math.PI) ** 3;
      } else if (mode === 'wisp') {
        // Violet smoke drifting back from the body.
        p.life += dt * (0.7 + (p.seed % 1) * 0.5);
        if (p.life > 1) {
          p.life -= 1;
          p.seed = Math.random() * 100;
          p.x = (Math.random() - 0.5) * 0.5;
          p.y = -0.5 + Math.random() * 1.2;
          p.z = (Math.random() - 0.5) * 0.4;
        }
        p.y -= dt * (0.9 + speed * 0.03); // body space -y trails behind in flight
        p.x += Math.sin(t * 3 + p.seed) * dt * 0.3;
        p.z += dt * 0.25;
        a = Math.sin(p.life * Math.PI) * 0.8;
      } else if (mode === 'orbit') {
        // Stardust circling the pilot.
        const ang = t * (0.8 + (p.seed % 1)) + p.seed;
        const r = 0.55 + (p.seed % 0.4);
        p.x = Math.cos(ang) * r;
        p.z = Math.sin(ang) * r;
        p.y = Math.sin(ang * 0.7 + p.seed) * 0.7;
        a = 0.5 + 0.5 * Math.sin(t * 5 + p.seed * 3);
      } else if (mode === 'spark') {
        // Tiny neon sparks streaming off the wings and pack.
        p.life += dt * 1.6;
        if (p.life > 1) {
          p.life -= 1;
          p.seed = Math.random() * 100;
          const side = Math.random() < 0.5 ? -1 : 1;
          p.x = side * (0.3 + Math.random() * 0.5);
          p.y = Math.random() * 0.4;
          p.z = 0.35;
        }
        p.y -= dt * (1.2 + speed * 0.04);
        a = 1 - p.life;
        mix = p.seed % 1 > 0.5 ? 1 : 0;
      }
      pos[o] = p.x; pos[o + 1] = p.y; pos[o + 2] = p.z;
      col[o] = (c.r + (c2.r - c.r) * mix) * a;
      col[o + 1] = (c.g + (c2.g - c.g) * mix) * a;
      col[o + 2] = (c.b + (c2.b - c.b) * mix) * a;
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
  }

  thrusterWorld(i, out) {
    return this.thrusterAnchors[i].getWorldPosition(out);
  }

  // Release GPU resources owned by this model (geometries and materials).
  dispose() {
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
    for (const mat of Object.values(this.m)) mat.dispose();
    this.flameOuter.dispose();
    this.flameInner.dispose();
    this.auraMat.dispose();
  }
}
