// shots.js — deterministic screenshot staging for Gravity Atelier.
// With ?shot=<name> the game builds a rich scene, simulates a fixed
// number of steps so everything is mid-motion, then holds still for
// the camera. Without the parameter the game starts normally.

import { buildPreset, spawnPart } from './scenes.js';
import { makeBall, makeBox, makeStaticBox } from './physics.js';
import { refreshToolButtons } from './ui.js';

const FIXED = 1 / 60;

function runSteps(game, n) {
  for (let i = 0; i < n; i++) game.simulate(FIXED);
}

export function applyShot(game) {
  const params = new URLSearchParams(location.search);
  const shot = params.get('shot');
  if (!shot) return;
  const world = game.world;
  const g = world.groundY;

  if (shot === 'cover') {
    // marble machine in full flow + a tower and fan for richness
    buildPreset(world, 'marble');
    spawnPart(world, 'fan', -620, g - 120);
    for (let r = 0; r < 3; r++) {
      world.add(makeBox(-540, g - 23 - r * 46, 44, 44, 'wood'));
      world.add(makeBox(-492, g - 23 - r * 46, 44, 44, 'wood'));
    }
    world.add(makeBall(-516, g - 24 - 3 * 46 - 18, 16, 'gold')).tag = 'orb';
    game.cam.x = -60; game.cam.y = -200; game.cam.zoom = 0.76;
    runSteps(game, 200);
  } else if (shot === 'challenge') {
    game.startChallenge('delivery');
    // a player-built ramp guiding the orb toward the basket
    spawnPart(world, 'ramp', -60, g - 190, -0.35);
    spawnPart(world, 'spring', 190, g - 10);
    spawnPart(world, 'fan', -640, g - 330);
    game.cam.x = 40; game.cam.y = -180; game.cam.zoom = 0.82;
    runSteps(game, 95);
  } else if (shot === 'collapse') {
    buildPreset(world, 'collapse');
    game.cam.x = 60; game.cam.y = -190; game.cam.zoom = 0.9;
    runSteps(game, 105);
    // detonate the TNT mid-shot for a dramatic frame
    const tnt = world.bodies.find(b => b.kind === 'tnt');
    if (tnt) { world.explode(tnt.cx, tnt.cy, 2600, 260); tnt.dead = true; game.particles.explosion(tnt.cx, tnt.cy); }
    runSteps(game, 14);
  } else if (shot === 'build') {
    world.clear();
    // a half-built contraption: seesaw catapult + rope + magnet + well
    spawnPart(world, 'seesaw', -260, g - 60);
    world.add(makeBall(-350, g - 100, 15, 'rubber'));
    world.add(makeBox(-175, g - 150, 48, 48, 'stone'));
    spawnPart(world, 'magnet', 120, g - 300);
    world.add(makeBall(120, g - 180, 14, 'steel'));
    world.add(makeBall(170, g - 140, 14, 'steel'));
    spawnPart(world, 'well', 360, g - 260);
    world.add(makeBall(300, g - 200, 14, 'wood'));
    world.add(makeBall(430, g - 320, 14, 'rubber'));
    const plank = spawnPart(world, 'plank', 40, g - 90, -0.3);
    spawnPart(world, 'tnt', 560, g - 24);
    world.add(makeBox(560, g - 72, 44, 44, 'wood'));
    world.add(makeBox(560, g - 118, 44, 44, 'wood'));
    game.cam.x = 40; game.cam.y = -190; game.cam.zoom = 0.88;
    runSteps(game, 45);
    // stage the shot in build mode with the plank selected: gizmo visible
    game.mode = 'build';
    game.tools.mode = 'grab';
    game.tools.selected = plank;
    game.tools.snap = true;
    refreshToolButtons(game);
  }
  game.playing = false;
  game.shotMode = true;
  game.render();
}
