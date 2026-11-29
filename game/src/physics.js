// physics.js — a small Verlet rigid-body engine for Gravity Atelier.
// Bodies are clusters of particles held rigid by distance constraints:
// a ball is one particle with a radius, a box or plank is four corner
// particles braced by edge and diagonal constraints. Collisions are
// resolved by pushing particles out of shapes; friction damps the
// tangential part of a contact, restitution reflects the normal part.

export const MAT = {
  wood:   { density: 0.6, friction: 0.55, restitution: 0.25, color: '#b98a52', dark: '#8a6134', metal: false },
  steel:  { density: 2.2, friction: 0.35, restitution: 0.35, color: '#9fb4c4', dark: '#6d8598', metal: true },
  rubber: { density: 0.5, friction: 0.8,  restitution: 0.88, color: '#e05a4e', dark: '#a93a30', metal: false },
  stone:  { density: 1.6, friction: 0.7,  restitution: 0.12, color: '#8d8d94', dark: '#5f5f66', metal: false },
  gold:   { density: 1.2, friction: 0.4,  restitution: 0.45, color: '#f2c94c', dark: '#c79a26', metal: true },
  glass:  { density: 0.7, friction: 0.2,  restitution: 0.5,  color: '#a8d8e8', dark: '#6fa8bc', metal: false },
};

let nextId = 1;

export class Particle {
  constructor(x, y, mass) {
    this.x = x; this.y = y;
    this.px = x; this.py = y;
    this.fx = 0; this.fy = 0;
    this.invMass = mass > 0 ? 1 / mass : 0;
  }
  get vx() { return this.x - this.px; }
  get vy() { return this.y - this.py; }
  setVel(vx, vy) { this.px = this.x - vx; this.py = this.y - vy; }
  move(dx, dy) { this.x += dx; this.y += dy; }
}

export class Body {
  constructor(kind, mat) {
    this.id = nextId++;
    this.kind = kind;           // 'ball' | 'box' | 'plank' | 'wall' | 'tnt' | 'target'
    this.mat = MAT[mat] ? mat : 'wood';
    this.parts = [];            // particles
    this.links = [];            // internal distance constraints {a,b,rest}
    this.radius = 0;            // balls only
    this.w = 0; this.h = 0;     // boxes only (for drawing + spawn data)
    this.angle = 0;             // spawn angle (drawing fallback)
    this.isStatic = false;
    this.sleeping = false;
    this.sleepTimer = 0;
    this.tag = '';              // challenge bookkeeping ('orb', 'target', ...)
    this.dead = false;
    this.bouncePad = 0;         // >0: trampoline boost strength
    this.squash = 0;            // spring-pad compression 0..1 (rendering)
    this.flash = 0;             // impact flash for rendering
    this.trail = [];            // recent positions (ghost trail, rendering)
  }
  get cx() { let s = 0; for (const p of this.parts) s += p.x; return s / this.parts.length; }
  get cy() { let s = 0; for (const p of this.parts) s += p.y; return s / this.parts.length; }
  get speed() {
    let s = 0;
    for (const p of this.parts) s = Math.max(s, Math.hypot(p.vx, p.vy));
    return s;
  }
  wake() { this.sleeping = false; this.sleepTimer = 0; }
  setVel(vx, vy) { for (const p of this.parts) p.setVel(vx, vy); this.wake(); }
  applyImpulse(vx, vy) {
    for (const p of this.parts) { if (p.invMass > 0) { p.px -= vx; p.py -= vy; } }
    this.wake();
  }
  // current orientation from the first edge (for boxes/planks)
  getAngle() {
    if (this.parts.length < 2) return this.angle;
    const a = this.parts[0], b = this.parts[1];
    return Math.atan2(b.y - a.y, b.x - a.x);
  }
}

function dist(a, b) { return Math.hypot(b.x - a.x, b.y - a.y); }

function link(a, b, rest, stiff = 1, maxOnly = false) {
  return { a, b, rest: rest ?? dist(a, b), stiff, maxOnly };
}

// ---- body factory -------------------------------------------------------

export function makeBall(x, y, r, mat = 'wood') {
  const b = new Body('ball', mat);
  const m = MAT[mat].density * Math.PI * r * r * 0.01;
  b.parts = [new Particle(x, y, m)];
  b.radius = r;
  return b;
}

export function makeBox(x, y, w, h, mat = 'wood', angle = 0, kind = 'box') {
  const b = new Body(kind, mat);
  const m = MAT[mat].density * w * h * 0.01 / 4;
  const c = Math.cos(angle), s = Math.sin(angle);
  const corners = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
  b.parts = corners.map(([dx, dy]) => new Particle(x + dx * c - dy * s, y + dx * s + dy * c, m));
  const p = b.parts;
  b.links = [
    link(p[0], p[1]), link(p[1], p[2]), link(p[2], p[3]), link(p[3], p[0]),
    link(p[0], p[2]), link(p[1], p[3]),
  ];
  b.w = w; b.h = h; b.angle = angle;
  return b;
}

export function makeStaticBox(x, y, w, h, mat = 'stone', angle = 0, kind = 'wall') {
  const b = makeBox(x, y, w, h, mat, angle, kind);
  b.isStatic = true;
  for (const p of b.parts) p.invMass = 0;
  return b;
}

// ---- constraints --------------------------------------------------------

export function makeRope(world, ax, ay, bx, by, segments = 8) {
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    pts.push(new Particle(ax + (bx - ax) * t, ay + (by - ay) * t, 0.4));
  }
  const cons = [];
  for (let i = 0; i < segments; i++) cons.push(link(pts[i], pts[i + 1], undefined, 1, true));
  const rope = { kind: 'rope', parts: pts, cons, dead: false, id: nextId++ };
  world.ropes.push(rope);
  return rope;
}

// ---- the world ----------------------------------------------------------

export class World {
  constructor() {
    this.bodies = [];
    this.ropes = [];
    this.joints = [];      // {a:Particle, b:Particle, rest, stiff, maxOnly}
    this.pins = [];        // {p:Particle, x, y} world pins (seesaw pivots)
    this.fields = [];      // {kind:'fan'|'magnet'|'well', x,y,r,dir,strength,dead}
    this.gravity = 900;    // px/s^2
    this.wind = 0;         // px/s^2 horizontal
    this.groundY = 0;
    this.bounds = { left: -1600, right: 1600, top: -2400, bottom: 400 };
    this.onImpact = null;  // (body, strength, x, y) => {}
    this.onExplode = null; // (x, y, power) => {}
    this.time = 0;
  }

  add(body) { this.bodies.push(body); return body; }
  remove(body) { body.dead = true; }
  clear() {
    this.bodies = []; this.ropes = []; this.joints = []; this.pins = []; this.fields = [];
  }

  explode(x, y, power, radius) {
    for (const b of this.bodies) {
      if (b.isStatic) continue;
      for (const p of b.parts) {
        const dx = p.x - x, dy = p.y - y;
        const d = Math.max(24, Math.hypot(dx, dy));
        if (d < radius) {
          const f = power * (1 - d / radius) / d;
          p.px -= dx * f * 0.016; p.py -= dy * f * 0.016;
          b.wake();
        }
      }
    }
    if (this.onExplode) this.onExplode(x, y, power);
  }

  step(dt) {
    this.time += dt;
    const sub = 2;
    const sdt = dt / sub;
    for (let s = 0; s < sub; s++) this.substep(sdt);
  }

  substep(dt) {
    const g = this.gravity * dt * dt;
    const w = this.wind * dt * dt;

    // integrate
    for (const b of this.bodies) {
      if (b.isStatic || b.sleeping || b.dead) continue;
      for (const p of b.parts) {
        if (p.invMass === 0) continue;
        const vx = (p.x - p.px) * 0.999;
        const vy = (p.y - p.py) * 0.999;
        p.px = p.x; p.py = p.y;
        p.x += vx + w + p.fx * dt * dt;
        p.y += vy + g + p.fy * dt * dt;
        p.fx = 0; p.fy = 0;
      }
    }
    for (const r of this.ropes) {
      for (const p of r.parts) {
        if (p.invMass === 0) continue;
        const vx = (p.x - p.px) * 0.998, vy = (p.y - p.py) * 0.998;
        p.px = p.x; p.py = p.y;
        p.x += vx + w; p.y += vy + g;
      }
    }

    this.applyFields(dt);

    // constraints (rigid links, ropes, joints, pins) — a few iterations
    for (let it = 0; it < 3; it++) {
      for (const b of this.bodies) {
        if (b.isStatic || b.sleeping || b.dead) continue;
        for (const l of b.links) solveLink(l);
      }
      for (const r of this.ropes) for (const l of r.cons) solveLink(l);
      for (const j of this.joints) solveLink(j);
      for (const pin of this.pins) { pin.p.x = pin.x; pin.p.y = pin.y; }
    }

    // collisions
    const list = this.bodies.filter(b => !b.dead);
    for (let i = 0; i < list.length; i++) {
      collideWorld(this, list[i]);
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        if (a.isStatic && b.isStatic) continue;
        if (a.sleeping && b.sleeping) continue;
        collideBodies(this, a, b);
      }
    }
    for (const r of this.ropes) {
      for (const p of r.parts) collidePointWorld(this, p, 3);
      for (const b of list) {
        if (b.kind !== 'ball') continue;
        for (const p of r.parts) collidePointCircle(p, 3, b.parts[0], b.radius, b);
      }
    }

    // pins again after collisions so seesaws stay anchored
    for (const pin of this.pins) { pin.p.x = pin.x; pin.p.y = pin.y; }

    // sleep bookkeeping
    for (const b of this.bodies) {
      if (b.dead) continue;
      // spring pads are static but their squash animation still decays
      if (b.squash > 0) b.squash = Math.max(0, b.squash - dt * 5);
      if (b.isStatic) continue;
      if (b.speed < 0.35) {
        b.sleepTimer += dt;
        if (b.sleepTimer > 0.6) { b.sleeping = true; for (const p of b.parts) { p.px = p.x; p.py = p.y; } }
      } else b.sleepTimer = 0;
      if (b.flash > 0) b.flash = Math.max(0, b.flash - dt * 3);
    }
  }

  applyFields(dt) {
    for (const f of this.fields) {
      if (f.dead) continue;
      for (const b of this.bodies) {
        if (b.isStatic || b.dead) continue;
        if (f.kind === 'magnet' && !MAT[b.mat].metal) continue;
        for (const p of b.parts) {
          const dx = p.x - f.x, dy = p.y - f.y;
          const d2 = dx * dx + dy * dy;
          if (f.kind === 'fan') {
            // rectangular blast zone in front of the fan
            const inZone = Math.abs(dy) < f.r * 0.55 && dx * f.dir > 0 && Math.abs(dx) < f.r * 2.2;
            if (inZone) { p.fx += f.dir * f.strength; b.wake(); }
          } else if (d2 < f.r * f.r && d2 > 1) {
            const d = Math.sqrt(d2);
            const pull = f.kind === 'well' ? f.strength * (1 - d / f.r) : f.strength * (1 - d / f.r);
            const sgn = f.kind === 'magnet' && f.repel ? 1 : -1;
            p.fx += sgn * (dx / d) * pull;
            p.fy += sgn * (dy / d) * pull;
            b.wake();
          }
        }
      }
    }
  }
}

function solveLink(l) {
  const { a, b } = l;
  const dx = b.x - a.x, dy = b.y - a.y;
  const d = Math.hypot(dx, dy) || 0.0001;
  if (l.maxOnly && d <= l.rest) return;
  const diff = ((d - l.rest) / d) * l.stiff;
  const total = a.invMass + b.invMass;
  if (total === 0) return;
  const sa = a.invMass / total, sb = b.invMass / total;
  a.x += dx * diff * sa; a.y += dy * diff * sa;
  b.x -= dx * diff * sb; b.y -= dy * diff * sb;
}

// ---- collision helpers --------------------------------------------------

function pushOut(p, nx, ny, depth, friction, restitution) {
  if (p.invMass === 0) return;
  p.x += nx * depth; p.y += ny * depth;
  // velocity response in Verlet terms: adjust previous position.
  // friction is scaled per-contact so rolling stays lively at 120 Hz.
  const vx = p.x - p.px, vy = p.y - p.py;
  const vn = vx * nx + vy * ny;
  const tx = vx - vn * nx, ty = vy - vn * ny;
  const keepN = vn < 0 ? -vn * restitution : vn;
  const keepT = 1 - friction * 0.1;
  p.px = p.x - (nx * keepN + tx * keepT);
  p.py = p.y - (ny * keepN + ty * keepT);
}

function collideWorld(world, b) {
  const gy = world.groundY;
  const mat = MAT[b.mat];
  for (const p of b.parts) {
    const r = b.kind === 'ball' ? b.radius : 2;
    if (p.y + r > gy) {
      const impact = p.vy;
      pushOut(p, 0, -1, p.y + r - gy, mat.friction, mat.restitution);
      if (impact > 4 && world.onImpact) world.onImpact(b, impact, p.x, gy);
      if (b.kind === 'tnt' && impact > 9) detonate(world, b);
    }
    const bd = world.bounds;
    if (p.x - r < bd.left) pushOut(p, 1, 0, bd.left - (p.x - r), mat.friction, mat.restitution);
    if (p.x + r > bd.right) pushOut(p, -1, 0, (p.x + r) - bd.right, mat.friction, mat.restitution);
    if (p.y + r > bd.bottom) pushOut(p, 0, -1, p.y + r - bd.bottom, mat.friction, mat.restitution);
  }
}

function collidePointWorld(world, p, r) {
  if (p.y + r > world.groundY) pushOut(p, 0, -1, p.y + r - world.groundY, 0.4, 0.2);
}

function collidePointCircle(p, pr, c, cr, body) {
  const dx = p.x - c.x, dy = p.y - c.y;
  const d = Math.hypot(dx, dy);
  const min = pr + cr;
  if (d < min && d > 0.001) {
    const nx = dx / d, ny = dy / d;
    const total = p.invMass + c.invMass;
    if (total === 0) return;
    const depth = min - d;
    p.x += nx * depth * (p.invMass / total);
    p.y += ny * depth * (p.invMass / total);
    c.x -= nx * depth * (c.invMass / total);
    c.y -= ny * depth * (c.invMass / total);
    body.wake();
  }
}

function detonate(world, b) {
  if (b.dead) return;
  b.dead = true;
  world.explode(b.cx, b.cy, 2600, 260);
}

function collideBodies(world, a, b) {
  // broad phase by centers
  const ra = a.kind === 'ball' ? a.radius : Math.hypot(a.w, a.h) / 2;
  const rb = b.kind === 'ball' ? b.radius : Math.hypot(b.w, b.h) / 2;
  const dx = b.cx - a.cx, dy = b.cy - a.cy;
  if (dx * dx + dy * dy > (ra + rb) * (ra + rb)) return;

  const fric = Math.min(MAT[a.mat].friction, MAT[b.mat].friction);
  const rest = Math.max(MAT[a.mat].restitution, MAT[b.mat].restitution);

  if (a.kind === 'ball' && b.kind === 'ball') {
    collideCircles(world, a, b, fric, rest);
  } else if (a.kind === 'ball') {
    collideCircleBox(world, a, b, fric, rest);
  } else if (b.kind === 'ball') {
    collideCircleBox(world, b, a, fric, rest);
  } else {
    collideBoxBox(world, a, b, fric, rest);
  }
}

function collideCircles(world, a, b, fric, rest) {
  const pa = a.parts[0], pb = b.parts[0];
  const dx = pb.x - pa.x, dy = pb.y - pa.y;
  const d = Math.hypot(dx, dy);
  const min = a.radius + b.radius;
  if (d >= min || d === 0) return;
  const nx = dx / d, ny = dy / d;
  const depth = min - d;
  const total = pa.invMass + pb.invMass;
  if (total === 0) return;
  const rel = (pb.vx - pa.vx) * nx + (pb.vy - pa.vy) * ny;
  pa.x -= nx * depth * (pa.invMass / total); pa.y -= ny * depth * (pa.invMass / total);
  pb.x += nx * depth * (pb.invMass / total); pb.y += ny * depth * (pb.invMass / total);
  applyPairResponse(pa, pb, nx, ny, fric, rest);
  a.wake(); b.wake();
  if (rel < -4 && world.onImpact) world.onImpact(b, -rel, pb.x, pb.y);
  if (a.kind === 'tnt' && rel < -9) detonate(world, a);
  if (b.kind === 'tnt' && rel < -9) detonate(world, b);
}

function applyPairResponse(pa, pb, nx, ny, fric, rest) {
  for (const [p, sgn] of [[pa, -1], [pb, 1]]) {
    if (p.invMass === 0) continue;
    const vx = p.x - p.px, vy = p.y - p.py;
    const vn = vx * nx + vy * ny;
    const tx = vx - vn * nx, ty = vy - vn * ny;
    const approaching = sgn < 0 ? vn > 0 : vn < 0;
    const keepN = approaching ? -vn * rest : vn;
    p.px = p.x - (nx * keepN + tx * (1 - fric * 0.5));
    p.py = p.y - (ny * keepN + ty * (1 - fric * 0.5));
  }
}

// closest point on segment, returns [cx, cy, t]
function closestOnSegment(px, py, ax, ay, bx, by) {
  const abx = bx - ax, aby = by - ay;
  const len2 = abx * abx + aby * aby || 0.0001;
  let t = ((px - ax) * abx + (py - ay) * aby) / len2;
  t = Math.max(0, Math.min(1, t));
  return [ax + abx * t, ay + aby * t, t];
}

function pointInPoly(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y, xj = poly[j].x, yj = poly[j].y;
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function collideCircleBox(world, ball, box, fric, rest) {
  const c = ball.parts[0];
  const poly = box.parts;
  // find closest edge point
  let best = null;
  for (let i = 0; i < 4; i++) {
    const A = poly[i], B = poly[(i + 1) % 4];
    const [cx, cy, t] = closestOnSegment(c.x, c.y, A.x, A.y, B.x, B.y);
    const d = Math.hypot(c.x - cx, c.y - cy);
    if (!best || d < best.d) best = { d, cx, cy, A, B, t };
  }
  const inside = pointInPoly(c.x, c.y, poly);
  if (!inside && best.d >= ball.radius) return;

  let nx, ny, depth;
  if (inside) {
    // push out through the closest edge, away from box center
    const dx = best.cx - box.cx, dy = best.cy - box.cy;
    const d = Math.hypot(dx, dy) || 0.001;
    nx = dx / d; ny = dy / d;
    depth = best.d + ball.radius;
  } else {
    const dx = c.x - best.cx, dy = c.y - best.cy;
    const d = Math.hypot(dx, dy) || 0.001;
    nx = dx / d; ny = dy / d;
    depth = ball.radius - best.d;
  }

  // trampoline boost
  let useRest = rest;
  if (box.bouncePad > 0 && ny < -0.3) {
    useRest = Math.min(1.6, rest + box.bouncePad);
    box.squash = 1; // visible spring compression
  }

  const rel = c.vx * nx + c.vy * ny;
  const total = c.invMass + best.A.invMass + best.B.invMass;
  if (total === 0) return;
  c.x += nx * depth * (c.invMass / total);
  c.y += ny * depth * (c.invMass / total);
  const wA = (1 - best.t) * best.A.invMass / total;
  const wB = best.t * best.B.invMass / total;
  best.A.x -= nx * depth * wA; best.A.y -= ny * depth * wA;
  best.B.x -= nx * depth * wB; best.B.y -= ny * depth * wB;

  if (c.invMass > 0) {
    const vx = c.x - c.px, vy = c.y - c.py;
    const vn = vx * nx + vy * ny;
    const tx = vx - vn * nx, ty = vy - vn * ny;
    const keepN = vn < 0 ? -vn * useRest : vn;
    c.px = c.x - (nx * keepN + tx * (1 - fric * 0.1));
    c.py = c.y - (ny * keepN + ty * (1 - fric * 0.1));
    if (box.bouncePad > 0 && ny < -0.3) {
      // extra upward kick
      c.py = c.y - Math.max(c.y - c.py, 6 + box.bouncePad * 6);
    }
  }
  ball.wake(); box.wake();
  if (rel < -4 && world.onImpact) world.onImpact(ball, -rel, best.cx, best.cy);
  if (ball.kind === 'tnt' && rel < -9) detonate(world, ball);
  if (box.kind === 'tnt' && rel < -9) detonate(world, box);
}

function collideBoxBox(world, a, b, fric, rest) {
  // push each corner of A out of B and vice versa
  pushCornersOut(world, a, b, fric, rest);
  pushCornersOut(world, b, a, fric, rest);
}

function pushCornersOut(world, src, dst, fric, rest) {
  const poly = dst.parts;
  for (const p of src.parts) {
    if (!pointInPoly(p.x, p.y, poly)) continue;
    // find closest edge and push out along its outward normal
    let best = null;
    for (let i = 0; i < 4; i++) {
      const A = poly[i], B = poly[(i + 1) % 4];
      const [cx, cy, t] = closestOnSegment(p.x, p.y, A.x, A.y, B.x, B.y);
      const d = Math.hypot(p.x - cx, p.y - cy);
      if (!best || d < best.d) best = { d, cx, cy, A, B, t };
    }
    const dx = best.cx - dst.cx, dy = best.cy - dst.cy;
    const d = Math.hypot(dx, dy) || 0.001;
    const nx = dx / d, ny = dy / d;
    const depth = best.d + 0.5;
    if (dst.bouncePad > 0) dst.squash = 1; // box landing on a spring pad
    const total = p.invMass + best.A.invMass + best.B.invMass;
    if (total === 0) continue;
    p.x += nx * depth * (p.invMass / total);
    p.y += ny * depth * (p.invMass / total);
    const wA = (1 - best.t) * best.A.invMass / total;
    const wB = best.t * best.B.invMass / total;
    best.A.x -= nx * depth * wA; best.A.y -= ny * depth * wA;
    best.B.x -= nx * depth * wB; best.B.y -= ny * depth * wB;
    if (p.invMass > 0) {
      const vx = p.x - p.px, vy = p.y - p.py;
      const vn = vx * nx + vy * ny;
      const tx = vx - vn * nx, ty = vy - vn * ny;
      const keepN = vn < 0 ? -vn * rest : vn;
      p.px = p.x - (nx * keepN + tx * (1 - fric * 0.1));
      p.py = p.y - (ny * keepN + ty * (1 - fric * 0.1));
    }
    src.wake(); dst.wake();
  }
}
