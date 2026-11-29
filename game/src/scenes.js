// scenes.js — preset contraptions and scene save/load for Gravity Atelier.
// A scene is a list of spawn descriptors; building one clears the world
// and spawns every part, so presets, challenges and saved scenes all go
// through the same path.

import { makeBall, makeBox, makeStaticBox, makeRope } from './physics.js';

export const PARTS = {
  ballWood:   { label: 'Wood Ball',   spawn: (w, x, y) => w.add(makeBall(x, y, 16, 'wood')) },
  ballSteel:  { label: 'Steel Ball',  spawn: (w, x, y) => w.add(makeBall(x, y, 14, 'steel')) },
  ballBouncy: { label: 'Bouncy Ball', spawn: (w, x, y) => w.add(makeBall(x, y, 15, 'rubber')) },
  ballBig:    { label: 'Wrecking Ball', spawn: (w, x, y) => w.add(makeBall(x, y, 30, 'steel')) },
  crate:      { label: 'Crate',       spawn: (w, x, y) => w.add(makeBox(x, y, 44, 44, 'wood')) },
  block:      { label: 'Stone Block', spawn: (w, x, y) => w.add(makeBox(x, y, 48, 48, 'stone')) },
  plank:      { label: 'Plank',       spawn: (w, x, y, a = 0) => w.add(makeBox(x, y, 150, 14, 'wood', a, 'plank')) },
  ramp:       { label: 'Ramp',        spawn: (w, x, y, a = -0.42) => w.add(makeStaticBox(x, y, 180, 14, 'stone', a)) },
  wall:       { label: 'Wall',        spawn: (w, x, y, a = 0) => w.add(makeStaticBox(x, y, 16, 150, 'stone', a)) },
  spring:     { label: 'Spring Pad',  spawn: (w, x, y) => { const b = w.add(makeStaticBox(x, y, 90, 16, 'rubber', 0, 'spring')); b.bouncePad = 0.9; return b; } },
  tnt:        { label: 'TNT Barrel',  spawn: (w, x, y) => w.add(makeBox(x, y, 40, 48, 'rubber', 0, 'tnt')) },
  seesaw:     { label: 'Seesaw',      spawn: (w, x, y) => {
      const beam = w.add(makeBox(x, y, 220, 14, 'wood', 0, 'plank'));
      const base = w.add(makeStaticBox(x, y + 26, 30, 40, 'stone', 0));
      // pin the beam's center: use two corner pins via a virtual center particle
      const c = { x, y, px: x, py: y, fx: 0, fy: 0, invMass: 0, vx: 0, vy: 0 };
      w.joints.push({ a: c, b: beam.parts[0], rest: 110, stiff: 1 });
      w.joints.push({ a: c, b: beam.parts[1], rest: 110, stiff: 1 });
      w.joints.push({ a: c, b: beam.parts[2], rest: 110, stiff: 1 });
      w.joints.push({ a: c, b: beam.parts[3], rest: 110, stiff: 1 });
      beam.tag = 'seesaw';
      return beam;
    } },
  fan:        { label: 'Fan',         spawn: (w, x, y) => { const f = { kind: 'fan', x, y, r: 90, dir: 1, strength: 1400, dead: false }; w.fields.push(f); return f; } },
  magnet:     { label: 'Magnet',      spawn: (w, x, y) => { const f = { kind: 'magnet', x, y, r: 170, strength: 2200, repel: false, dead: false }; w.fields.push(f); return f; } },
  well:       { label: 'Gravity Well', spawn: (w, x, y) => { const f = { kind: 'well', x, y, r: 240, strength: 2600, dead: false }; w.fields.push(f); return f; } },
};

export function spawnPart(world, key, x, y, angle) {
  const def = PARTS[key];
  if (!def) return null;
  return def.spawn(world, x, y, angle);
}

// ---- serialization ------------------------------------------------------

export function serializeScene(world) {
  const items = [];
  for (const b of world.bodies) {
    if (b.dead) continue;
    if (b.kind === 'ball') items.push({ t: 'ball', x: b.cx, y: b.cy, r: b.radius, mat: b.mat, tag: b.tag });
    else items.push({ t: b.kind, x: b.cx, y: b.cy, w: b.w, h: b.h, mat: b.mat, a: b.getAngle(), st: b.isStatic ? 1 : 0, bp: b.bouncePad || 0, tag: b.tag });
  }
  for (const f of world.fields) {
    if (!f.dead) items.push({ t: 'field', kind: f.kind, x: f.x, y: f.y, r: f.r, dir: f.dir || 1, strength: f.strength, repel: f.repel ? 1 : 0 });
  }
  return JSON.stringify({ v: 1, items });
}

export function loadScene(world, json) {
  let data;
  try { data = typeof json === 'string' ? JSON.parse(json) : json; } catch { return false; }
  if (!data || !Array.isArray(data.items)) return false;
  world.clear();
  for (const it of data.items) {
    if (it.t === 'ball') {
      const b = world.add(makeBall(it.x, it.y, it.r, it.mat));
      b.tag = it.tag || '';
    } else if (it.t === 'field') {
      world.fields.push({ kind: it.kind, x: it.x, y: it.y, r: it.r, dir: it.dir, strength: it.strength, repel: !!it.repel, dead: false });
    } else {
      const b = it.st
        ? world.add(makeStaticBox(it.x, it.y, it.w, it.h, it.mat, it.a || 0, it.t))
        : world.add(makeBox(it.x, it.y, it.w, it.h, it.mat, it.a || 0, it.t));
      b.bouncePad = it.bp || 0;
      b.tag = it.tag || '';
    }
  }
  return true;
}

// ---- preset scenes ------------------------------------------------------

function tower(world, x, groundY, rows, mat = 'wood') {
  for (let r = 0; r < rows; r++) {
    const y = groundY - 23 - r * 46;
    world.add(makeBox(x - 24, y, 44, 44, mat));
    world.add(makeBox(x + 24, y, 44, 44, mat));
  }
}

export const PRESETS = {
  domino: {
    label: 'Domino Run',
    build(world) {
      const g = world.groundY;
      world.add(makeStaticBox(-420, g - 60, 300, 16, 'stone', 0.32));
      for (let i = 0; i < 14; i++) {
        world.add(makeBox(-300 + i * 52, g - 40, 14, 80, 'wood'));
      }
      world.add(makeBall(-470, g - 190, 15, 'steel'));
      world.add(makeStaticBox(430, g - 30, 120, 16, 'stone', -0.2));
      world.add(makeBall(430, g - 90, 16, 'rubber'));
    },
  },
  marble: {
    label: 'Marble Machine',
    build(world) {
      const g = world.groundY;
      world.add(makeStaticBox(-380, g - 330, 340, 14, 'stone', 0.3));
      world.add(makeStaticBox(-40, g - 240, 340, 14, 'stone', -0.3));
      world.add(makeStaticBox(300, g - 150, 340, 14, 'stone', 0.3));
      world.add(makeStaticBox(60, g - 60, 340, 14, 'stone', -0.3));
      const spring = world.add(makeStaticBox(-260, g - 8, 100, 16, 'rubber', 0, 'spring'));
      spring.bouncePad = 0.9;
      for (let i = 0; i < 5; i++) world.add(makeBall(-480 + i * 6, g - 400 - i * 34, 14, i % 2 ? 'steel' : 'rubber'));
      world.add(makeStaticBox(520, g - 40, 16, 80, 'stone', 0));
    },
  },
  collapse: {
    label: 'Tower Collapse',
    build(world) {
      const g = world.groundY;
      tower(world, 120, g, 6, 'wood');
      tower(world, 320, g, 4, 'stone');
      world.add(makeBox(120, g - 24 - 6 * 46, 120, 14, 'wood', 0, 'plank'));
      world.add(makeBox(220, g - 24, 40, 48, 'rubber', 0, 'tnt'));
      world.add(makeBall(-180, g - 320, 30, 'steel'));
      world.add(makeStaticBox(-300, g - 180, 220, 14, 'stone', 0.45));
    },
  },
  catapult: {
    label: 'Catapult',
    build(world) {
      const g = world.groundY;
      const beam = PARTS.seesaw.spawn(world, -100, g - 50);
      world.add(makeBall(-190, g - 90, 15, 'rubber'));
      world.add(makeBox(30, g - 260, 48, 48, 'stone'));
      tower(world, 420, g, 3, 'wood');
      world.add(makeBall(420, g - 24 - 3 * 46 - 20, 16, 'gold')).tag = 'orb';
    },
  },
};

export function buildPreset(world, key) {
  world.clear();
  const p = PRESETS[key];
  if (p) p.build(world);
}

// starter kit: a small set of versatile parts dropped near (cx, groundY)
// without clearing the scene — instant material for free-sandbox play
export function spawnStarter(world, cx, groundY) {
  const g = groundY;
  const spring = world.add(makeStaticBox(cx + 130, g - 8, 90, 16, 'rubber', 0, 'spring'));
  spring.bouncePad = 0.9;
  world.add(makeBox(cx - 150, g - 23, 44, 44, 'wood'));
  world.add(makeBox(cx - 150, g - 69, 44, 44, 'wood'));
  world.add(makeBox(cx - 60, g - 120, 150, 14, 'wood', -0.25, 'plank'));
  world.add(makeBall(cx - 130, g - 130, 16, 'wood'));
  world.add(makeBall(cx + 40, g - 60, 15, 'rubber'));
}
