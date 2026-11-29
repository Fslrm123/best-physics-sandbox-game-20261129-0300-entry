// render.js — Canvas 2D drawing for Gravity Atelier: the dark studio
// backdrop, procedural material textures, soft shadows, force fields,
// particles and impact flashes.

import { MAT } from './physics.js';

export class Particles {
  constructor() { this.list = []; }
  burst(x, y, n, color, speed, life, size, gravity = 300) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.7);
      this.list.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.3,
        life: life * (0.5 + Math.random() * 0.5), age: 0,
        size: size * (0.5 + Math.random()), color, gravity,
      });
    }
  }
  dust(x, y, strength) {
    this.burst(x, y, Math.min(10, 2 + strength), 'rgba(200,190,170,0.5)', 60, 0.5, 3, 60);
  }
  explosion(x, y) {
    this.burst(x, y, 46, '#ff9a3c', 420, 0.8, 5, 200);
    this.burst(x, y, 26, '#ffd23c', 300, 0.6, 4, 120);
    this.burst(x, y, 20, 'rgba(120,110,100,0.6)', 160, 1.4, 7, -40);
  }
  sparks(x, y) { this.burst(x, y, 8, '#ffe08a', 200, 0.35, 2, 400); }
  step(dt) {
    for (const p of this.list) {
      p.age += dt;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
    this.list = this.list.filter(p => p.age < p.life);
  }
  draw(ctx) {
    for (const p of this.list) {
      const a = 1 - p.age / p.life;
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * a + 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

function polyPath(ctx, parts) {
  ctx.beginPath();
  ctx.moveTo(parts[0].x, parts[0].y);
  for (let i = 1; i < parts.length; i++) ctx.lineTo(parts[i].x, parts[i].y);
  ctx.closePath();
}

function drawWoodGrain(ctx, b) {
  ctx.save();
  polyPath(ctx, b.parts);
  ctx.clip();
  ctx.strokeStyle = 'rgba(90,58,28,0.35)';
  ctx.lineWidth = 1.5;
  const cx = b.cx, cy = b.cy, ang = b.getAngle();
  ctx.translate(cx, cy); ctx.rotate(ang);
  const w = Math.max(b.w, b.h);
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(-w / 2, i * (b.h / 5));
    ctx.bezierCurveTo(-w / 4, i * (b.h / 5) + 3, w / 4, i * (b.h / 5) - 3, w / 2, i * (b.h / 5));
    ctx.stroke();
  }
  ctx.restore();
}

function drawMetalSheen(ctx, b) {
  ctx.save();
  polyPath(ctx, b.parts);
  ctx.clip();
  const g = ctx.createLinearGradient(b.cx - b.w / 2, b.cy - b.h / 2, b.cx + b.w / 2, b.cy + b.h / 2);
  g.addColorStop(0, 'rgba(255,255,255,0.28)');
  g.addColorStop(0.5, 'rgba(255,255,255,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.18)');
  ctx.fillStyle = g;
  ctx.fillRect(b.cx - b.w, b.cy - b.h, b.w * 2, b.h * 2);
  ctx.restore();
}

export function drawBody(ctx, b, selected) {
  const mat = MAT[b.mat];
  ctx.save();
  // soft shadow
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  if (b.kind === 'ball') {
    const p = b.parts[0];
    ctx.beginPath();
    ctx.ellipse(p.x + 4, p.y + 6, b.radius, b.radius * 0.9, 0, 0, Math.PI * 2);
    ctx.fill();
    const g = ctx.createRadialGradient(p.x - b.radius * 0.35, p.y - b.radius * 0.35, b.radius * 0.2, p.x, p.y, b.radius);
    g.addColorStop(0, mat.color);
    g.addColorStop(1, mat.dark);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(p.x, p.y, b.radius, 0, Math.PI * 2); ctx.fill();
    // rolling marker so spin reads
    const spin = (p.x / Math.max(1, b.radius)) % (Math.PI * 2);
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + Math.cos(spin) * b.radius * 0.8, p.y + Math.sin(spin) * b.radius * 0.8);
    ctx.stroke();
    if (b.tag === 'orb') {
      ctx.strokeStyle = '#ffe9a3';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(p.x, p.y, b.radius + 3, 0, Math.PI * 2); ctx.stroke();
    }
  } else {
    ctx.save();
    ctx.translate(4, 6);
    polyPath(ctx, b.parts);
    ctx.fill();
    ctx.restore();
    polyPath(ctx, b.parts);
    const g = ctx.createLinearGradient(b.cx, b.cy - b.h / 2, b.cx, b.cy + b.h / 2);
    g.addColorStop(0, mat.color);
    g.addColorStop(1, mat.dark);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    if (b.mat === 'wood') drawWoodGrain(ctx, b);
    if (mat.metal) drawMetalSheen(ctx, b);
    if (b.kind === 'tnt') {
      ctx.save();
      ctx.translate(b.cx, b.cy); ctx.rotate(b.getAngle());
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('TNT', 0, 0);
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.strokeRect(-b.w / 2 + 3, -b.h / 2 + 3, b.w - 6, b.h - 6);
      ctx.restore();
    }
    if (b.kind === 'target') {
      ctx.save();
      ctx.translate(b.cx, b.cy); ctx.rotate(b.getAngle());
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(0, 0, 4, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    if (b.kind === 'spring') {
      ctx.save();
      ctx.translate(b.cx, b.cy);
      ctx.strokeStyle = '#ffd9d4'; ctx.lineWidth = 3;
      ctx.beginPath();
      const w = b.w / 2 - 6;
      ctx.moveTo(-w, 0);
      for (let i = 1; i <= 6; i++) ctx.lineTo(-w + (2 * w * i) / 6, i % 2 ? -5 : 5);
      ctx.stroke();
      ctx.restore();
    }
    if (b.tag === 'pad') {
      ctx.strokeStyle = '#ffe9a3'; ctx.lineWidth = 2.5;
      polyPath(ctx, b.parts); ctx.stroke();
    }
  }
  if (b.flash > 0) {
    ctx.globalAlpha = b.flash * 0.5;
    ctx.fillStyle = '#fff';
    if (b.kind === 'ball') { ctx.beginPath(); ctx.arc(b.parts[0].x, b.parts[0].y, b.radius, 0, Math.PI * 2); ctx.fill(); }
    else { polyPath(ctx, b.parts); ctx.fill(); }
    ctx.globalAlpha = 1;
  }
  if (selected) {
    ctx.strokeStyle = '#5eead4';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    if (b.kind === 'ball') { ctx.beginPath(); ctx.arc(b.parts[0].x, b.parts[0].y, b.radius + 5, 0, Math.PI * 2); ctx.stroke(); }
    else { polyPath(ctx, b.parts); ctx.stroke(); }
    ctx.setLineDash([]);
  }
  ctx.restore();
}

export function drawField(ctx, f, time) {
  ctx.save();
  if (f.kind === 'fan') {
    // fan housing + wind streaks
    ctx.fillStyle = '#2dd4bf';
    ctx.beginPath(); ctx.arc(f.x, f.y, 20, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#0f2e2a';
    ctx.beginPath(); ctx.arc(f.x, f.y, 13, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#99f6e4'; ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      const a = time * 14 + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.moveTo(f.x, f.y);
      ctx.lineTo(f.x + Math.cos(a) * 11, f.y + Math.sin(a) * 11);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(153,246,228,0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const yy = f.y - 36 + i * 24;
      const off = ((time * 260 + i * 60) % 170);
      ctx.beginPath();
      ctx.moveTo(f.x + f.dir * (26 + off), yy);
      ctx.lineTo(f.x + f.dir * (66 + off), yy);
      ctx.stroke();
    }
  } else if (f.kind === 'magnet') {
    ctx.fillStyle = f.repel ? '#f472b6' : '#e879f9';
    ctx.beginPath(); ctx.arc(f.x, f.y, 17, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(f.repel ? 'N' : 'S', f.x, f.y);
    ctx.strokeStyle = 'rgba(232,121,249,0.25)';
    ctx.setLineDash([5, 7]);
    ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  } else if (f.kind === 'well') {
    const pulse = 1 + Math.sin(time * 3) * 0.08;
    const g = ctx.createRadialGradient(f.x, f.y, 2, f.x, f.y, 30 * pulse);
    g.addColorStop(0, '#c4b5fd');
    g.addColorStop(0.5, '#7c3aed');
    g.addColorStop(1, 'rgba(76,29,149,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(f.x, f.y, 30 * pulse, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(167,139,250,0.3)';
    ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(196,181,253,0.5)';
    for (let i = 0; i < 3; i++) {
      const a = time * 1.6 + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(f.x, f.y, 44 + i * 16, a, a + 1.6);
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function drawRope(ctx, rope) {
  ctx.save();
  ctx.strokeStyle = '#d6c39a';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(rope.parts[0].x, rope.parts[0].y);
  for (let i = 1; i < rope.parts.length; i++) ctx.lineTo(rope.parts[i].x, rope.parts[i].y);
  ctx.stroke();
  ctx.restore();
}

export function drawBackdrop(ctx, cam, w, h, groundY) {
  // studio wall
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#141b26');
  g.addColorStop(0.7, '#1a2432');
  g.addColorStop(1, '#10161f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);

  // blueprint grid
  const step = 80;
  const x0 = cam.x - w / cam.zoom, x1 = cam.x + w / cam.zoom;
  const y0 = cam.y - h / cam.zoom, y1 = cam.y + h / cam.zoom;
  ctx.strokeStyle = 'rgba(94,234,212,0.06)';
  ctx.lineWidth = 1 / cam.zoom;
  ctx.beginPath();
  for (let x = Math.floor(x0 / step) * step; x < x1; x += step) { ctx.moveTo(x, y0); ctx.lineTo(x, y1); }
  for (let y = Math.floor(y0 / step) * step; y < y1; y += step) { ctx.moveTo(x0, y); ctx.lineTo(x1, y); }
  ctx.stroke();

  // floor
  ctx.fillStyle = '#232f3f';
  ctx.fillRect(x0, groundY, x1 - x0, 400);
  ctx.fillStyle = '#c9a45c';
  ctx.fillRect(x0, groundY, x1 - x0, 3);
  ctx.fillStyle = 'rgba(201,164,92,0.25)';
  for (let x = Math.floor(x0 / 80) * 80; x < x1; x += 80) ctx.fillRect(x, groundY + 3, 2, 14);
  ctx.restore();
}
