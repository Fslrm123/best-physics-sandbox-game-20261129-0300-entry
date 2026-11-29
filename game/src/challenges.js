// challenges.js — five scored construction challenges for Gravity Atelier.
// Each challenge builds its own stage, then watches the world every frame
// for its win condition. Stars reward speed and frugal building.

import { makeBall, makeBox, makeStaticBox } from './physics.js';
import { spawnPart } from './scenes.js';

export const CHALLENGES = [
  {
    id: 'delivery',
    title: 'Golden Delivery',
    brief: 'Guide the golden orb into the brass basket. Ramps, springs and fans are your friends — the orb must come to rest inside the basket.',
    par: { time: 45, parts: 6 },
    zone: { x: 440, y: -46, w: 120, h: 92 }, // brass basket interior, y relative to ground
    build(world) {
      const g = world.groundY;
      world.add(makeStaticBox(-380, g - 300, 320, 14, 'stone', 0.28));
      const orb = world.add(makeBall(-500, g - 380, 16, 'gold'));
      orb.tag = 'orb';
      // basket: two walls + floor on the right
      world.add(makeStaticBox(380, g - 46, 14, 92, 'steel'));
      world.add(makeStaticBox(500, g - 46, 14, 92, 'steel'));
      world.add(makeStaticBox(440, g - 7, 134, 14, 'steel'));
      world.add(makeStaticBox(120, g - 120, 200, 14, 'stone', -0.15));
    },
    check(world, state) {
      const orb = world.bodies.find(b => b.tag === 'orb');
      if (!orb) return false;
      const inBasket = orb.cx > 390 && orb.cx < 490 && orb.cy > world.groundY - 90;
      state.inZone = inBasket;
      if (inBasket && orb.speed < 1.2) { state.hold = (state.hold || 0) + 1 / 60; } else state.hold = 0;
      state.progress = Math.min(1, (state.hold || 0) / 1);
      return state.hold > 1;
    },
  },
  {
    id: 'demolition',
    title: 'Demolition Crew',
    brief: 'Knock every red target crate off its tower and onto the ground. Anything goes — wrecking balls, TNT, gravity wells.',
    par: { time: 40, parts: 4 },
    build(world) {
      const g = world.groundY;
      for (let r = 0; r < 4; r++) {
        world.add(makeBox(280, g - 23 - r * 46, 44, 44, 'wood'));
        world.add(makeBox(328, g - 23 - r * 46, 44, 44, 'wood'));
      }
      world.add(makeBox(304, g - 24 - 4 * 46, 140, 14, 'wood', 0, 'plank'));
      const t1 = world.add(makeBox(264, g - 24 - 4 * 46 - 30, 40, 40, 'rubber', 0, 'target'));
      const t2 = world.add(makeBox(344, g - 24 - 4 * 46 - 30, 40, 40, 'rubber', 0, 'target'));
      const t3 = world.add(makeBox(304, g - 24 - 4 * 46 - 76, 40, 40, 'rubber', 0, 'target'));
      t1.tag = t2.tag = t3.tag = 'target';
      world.add(makeStaticBox(-320, g - 160, 260, 14, 'stone', 0.4));
    },
    check(world, state) {
      const targets = world.bodies.filter(b => b.tag === 'target');
      if (targets.length === 0) return false;
      const down = targets.filter(t => t.cy > world.groundY - 60).length;
      state.progress = down / targets.length;
      return down === targets.length;
    },
  },
  {
    id: 'bridge',
    title: 'Bridge the Gap',
    brief: 'The steel ball must roll from the left cliff to the golden pad on the right. Build a bridge across the chasm — mind the pit below.',
    par: { time: 60, parts: 8 },
    build(world) {
      const g = world.groundY;
      world.add(makeStaticBox(-420, g - 90, 360, 180, 'stone'));
      world.add(makeStaticBox(420, g - 90, 360, 180, 'stone'));
      world.add(makeStaticBox(-420, g - 196, 300, 14, 'stone', 0.12));
      const ball = world.add(makeBall(-520, g - 260, 15, 'steel'));
      ball.tag = 'orb';
      const pad = world.add(makeStaticBox(430, g - 187, 110, 14, 'gold'));
      pad.tag = 'pad';
    },
    check(world, state) {
      const orb = world.bodies.find(b => b.tag === 'orb');
      if (!orb) return false;
      const onPad = orb.cx > 380 && orb.cx < 480 && orb.cy < world.groundY - 170;
      state.inZone = onPad;
      if (onPad && orb.speed < 2) { state.hold = (state.hold || 0) + 1 / 60; } else state.hold = 0;
      state.progress = Math.min(1, (state.hold || 0) / 0.8);
      return state.hold > 0.8;
    },
  },
  {
    id: 'ring',
    title: 'Through the Ring',
    brief: 'Launch any ball cleanly through the floating brass ring. Springs, seesaws and fans make excellent launchers.',
    par: { time: 45, parts: 5 },
    build(world) {
      const g = world.groundY;
      world.add(makeStaticBox(-420, g - 40, 200, 14, 'stone', 0.1));
      world.add(makeBall(-460, g - 90, 15, 'rubber'));
      world.add(makeBall(-420, g - 90, 15, 'wood'));
      world.add(makeBall(-380, g - 90, 15, 'steel'));
    },
    ring: { x: 160, y: -330, r: 46 },
    check(world, state) {
      const ring = this.ring;
      const ry = world.groundY + ring.y;
      for (const b of world.bodies) {
        if (b.kind !== 'ball' || b.dead) continue;
        const prev = state['prev_' + b.id];
        const crossed = prev && prev.x < ring.x && b.cx >= ring.x && Math.abs(b.cy - ry) < ring.r - 6;
        state['prev_' + b.id] = { x: b.cx, y: b.cy };
        if (crossed) return true;
      }
      return false;
    },
  },
  {
    id: 'balance',
    title: 'Balance Act',
    brief: 'Keep the great beam level — within 6 degrees — for five full seconds. Add or remove weights until it settles.',
    par: { time: 60, parts: 4 },
    build(world) {
      const g = world.groundY;
      const beam = spawnPart(world, 'seesaw', 0, g - 60);
      beam.tag = 'beam';
      world.add(makeBox(-90, g - 110, 44, 44, 'wood'));
      world.add(makeBox(-90, g - 156, 44, 44, 'wood'));
      world.add(makeBox(95, g - 110, 48, 48, 'stone'));
    },
    check(world, state) {
      const beam = world.bodies.find(b => b.tag === 'beam');
      if (!beam) return false;
      const ang = Math.abs(beam.getAngle());
      if (ang < 0.105 && beam.speed < 1.5) { state.hold = (state.hold || 0) + 1 / 60; } else state.hold = 0;
      state.progress = Math.min(1, (state.hold || 0) / 5);
      return state.hold >= 5;
    },
  },
];

export function starsFor(challenge, seconds, partsUsed) {
  let stars = 1;
  if (seconds <= challenge.par.time) stars++;
  if (partsUsed <= challenge.par.parts) stars++;
  return stars;
}
