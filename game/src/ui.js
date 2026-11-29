// ui.js — DOM interface for Gravity Atelier: the top bar (transport,
// gravity, wind), the parts toolbox, the scene bar, and the challenge
// panel with timer, stars and win banner.

import { PARTS, PRESETS } from './scenes.js';
import { CHALLENGES } from './challenges.js';
import { sfxClick } from './audio.js';

const TOOL_GROUPS = [
  { name: 'Bodies', keys: ['ballWood', 'ballSteel', 'ballBouncy', 'ballBig', 'crate', 'block'] },
  { name: 'Build', keys: ['plank', 'ramp', 'wall', 'spring', 'seesaw'] },
  { name: 'Forces', keys: ['fan', 'magnet', 'well', 'tnt'] },
  { name: 'Tools', keys: ['grab', 'launch', 'rope', 'erase', 'pan'] },
];

const TOOL_LABELS = {
  grab: 'Grab', launch: 'Launch', rope: 'Rope', erase: 'Erase', pan: 'Pan',
};

export function buildUI(game) {
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  };

  // ---- top bar ----
  const top = document.getElementById('topbar');
  const brand = el('div', 'brand');
  brand.innerHTML = '<span class="brand-mark">◆</span> GRAVITY ATELIER <span class="brand-sub">physics construction studio</span>';
  top.appendChild(brand);

  // build / simulate mode switch
  const modeGroup = el('div', 'group mode-switch');
  const buildBtn = el('button', 'btn', '🔨 Build');
  buildBtn.id = 'btn-mode-build';
  buildBtn.title = 'Build mode: freeze physics, drag / rotate / scale / delete parts';
  buildBtn.onclick = () => { game.setMode('build'); sfxClick(); };
  const simBtn = el('button', 'btn', '▶ Simulate');
  simBtn.id = 'btn-mode-sim';
  simBtn.title = 'Simulate mode: run the physics; Reset restores the starting layout';
  simBtn.onclick = () => { game.setMode('sim'); sfxClick(); };
  modeGroup.append(buildBtn, simBtn);
  top.appendChild(modeGroup);

  const transport = el('div', 'group');
  const playBtn = el('button', 'btn primary', '▶ Play');
  playBtn.id = 'btn-play';
  playBtn.onclick = () => { game.togglePlay(); sfxClick(); };
  const stepBtn = el('button', 'btn', 'Step');
  stepBtn.onclick = () => { game.stepOnce(); sfxClick(); };
  const slowBtn = el('button', 'btn', 'Slow-mo');
  slowBtn.id = 'btn-slow';
  slowBtn.onclick = () => { game.toggleSlow(); sfxClick(); };
  const resetBtn = el('button', 'btn', '↺ Reset');
  resetBtn.id = 'btn-reset';
  resetBtn.title = 'Return every part to its starting layout';
  resetBtn.onclick = () => { game.resetScene(); sfxClick(); };
  const snapBtn = el('button', 'btn', 'Snap: Off');
  snapBtn.id = 'btn-snap';
  snapBtn.title = 'Snap placement and build moves to a 20px grid (G)';
  snapBtn.onclick = () => { game.toggleSnap(); sfxClick(); };
  transport.append(playBtn, stepBtn, slowBtn, resetBtn, snapBtn);
  top.appendChild(transport);

  const gravGroup = el('div', 'group sliders');
  const gravLabel = el('label', 'slider-label', 'Gravity');
  const gravSel = document.createElement('select');
  gravSel.id = 'gravity-select';
  for (const [name, val] of [['Moon', 160], ['Mars', 340], ['Earth', 900], ['Jupiter', 2200], ['Zero-G', 0]]) {
    const o = el('option', '', name); o.value = val; if (val === 900) o.selected = true;
    gravSel.appendChild(o);
  }
  gravSel.onchange = () => { game.world.gravity = Number(gravSel.value); game.wakeAll(); };
  const windLabel = el('label', 'slider-label', 'Wind');
  const wind = document.createElement('input');
  wind.type = 'range'; wind.min = -500; wind.max = 500; wind.value = 0; wind.id = 'wind-slider';
  wind.oninput = () => { game.world.wind = Number(wind.value); game.wakeAll(); };
  gravGroup.append(gravLabel, gravSel, windLabel, wind);
  top.appendChild(gravGroup);

  const muteBtn = el('button', 'btn', 'Sound: On');
  muteBtn.id = 'btn-mute';
  muteBtn.onclick = () => { game.toggleMute(); };
  top.appendChild(muteBtn);

  // ---- toolbox (left): two-column grids so every part fits on screen ----
  const box = document.getElementById('toolbox');
  box.appendChild(el('div', 'panel-title', 'Toolbox'));
  for (const group of TOOL_GROUPS) {
    box.appendChild(el('div', 'tool-group', group.name));
    const grid = el('div', 'tool-grid');
    for (const key of group.keys) {
      const label = PARTS[key] ? PARTS[key].label : TOOL_LABELS[key];
      const b = el('button', 'tool-btn', label);
      b.dataset.tool = key;
      b.onclick = () => { game.setTool(key); sfxClick(); };
      grid.appendChild(b);
    }
    box.appendChild(grid);
  }
  const hint = el('div', 'hint', 'Click to place · Q/E rotate · G snap · right-click erases · wheel zooms · Ctrl+D clones · Ctrl+Z undoes. In Build mode: drag to move, ⟳ handle rotates, corner handle scales.');
  box.appendChild(hint);

  // ---- bottom bar: Presets | Edit | File, clearly separated ----
  const bottom = document.getElementById('bottombar');
  const presetGroup = el('div', 'group');
  presetGroup.appendChild(el('span', 'bar-label', 'Presets'));
  for (const [key, preset] of Object.entries(PRESETS)) {
    const b = el('button', 'btn', preset.label);
    b.onclick = () => { game.loadPreset(key); sfxClick(); };
    presetGroup.appendChild(b);
  }
  const kitBtn = el('button', 'btn', '+ Starter Kit');
  kitBtn.title = 'Drop a few versatile parts on the floor without clearing the scene';
  kitBtn.onclick = () => { game.addStarterKit(); sfxClick(); };
  presetGroup.appendChild(kitBtn);
  bottom.appendChild(presetGroup);
  bottom.appendChild(el('div', 'bar-sep'));

  const editGroup = el('div', 'group');
  editGroup.appendChild(el('span', 'bar-label', 'Edit'));
  const undoBtn = el('button', 'btn', 'Undo');
  undoBtn.onclick = () => { game.tools.undo(); sfxClick(); };
  const clearBtn = el('button', 'btn danger', 'Clear');
  clearBtn.onclick = () => { game.clearScene(); sfxClick(); };
  editGroup.append(undoBtn, clearBtn);
  bottom.appendChild(editGroup);
  bottom.appendChild(el('div', 'bar-sep'));

  const saveGroup = el('div', 'group');
  saveGroup.appendChild(el('span', 'bar-label', 'File'));
  const saveBtn = el('button', 'btn', 'Save');
  saveBtn.onclick = () => { game.saveScene(); sfxClick(); };
  const loadBtn = el('button', 'btn', 'Load');
  loadBtn.onclick = () => { game.loadSavedScene(); sfxClick(); };
  const exportBtn = el('button', 'btn', 'Export JSON');
  exportBtn.onclick = () => { game.exportScene(); sfxClick(); };
  const importBtn = el('button', 'btn', 'Import');
  importBtn.onclick = () => { game.importScene(); sfxClick(); };
  saveGroup.append(saveBtn, loadBtn, exportBtn, importBtn);
  bottom.appendChild(saveGroup);

  const status = el('div', 'status-line', '');
  status.id = 'status-line';
  bottom.appendChild(status);

  // ---- challenge panel (right) ----
  const panel = document.getElementById('challenge-panel');
  panel.appendChild(el('div', 'panel-title', 'Challenges'));
  const list = el('div', 'challenge-list');
  for (const ch of CHALLENGES) {
    const b = el('button', 'challenge-btn', ch.title);
    b.dataset.challenge = ch.id;
    b.onclick = () => { game.startChallenge(ch.id); sfxClick(); };
    list.appendChild(b);
  }
  panel.appendChild(list);
  const brief = el('div', 'challenge-brief', 'Pick a challenge, or build freely in the sandbox. Parts you place during a challenge count against your star rating.');
  brief.id = 'challenge-brief';
  panel.appendChild(brief);
  const parLine = el('div', 'challenge-par', '★ finish · ★★ beat the par time · ★★★ stay under the par parts');
  parLine.id = 'ch-par';
  panel.appendChild(parLine);
  const stats = el('div', 'challenge-stats');
  stats.innerHTML = '<div>Time <b id="ch-time">0.0s</b></div><div>Parts <b id="ch-parts">0</b></div><div>Stars <b id="ch-stars">—</b></div>';
  panel.appendChild(stats);
  const progress = el('div', 'progress-wrap');
  progress.innerHTML = '<div id="ch-progress"></div>';
  panel.appendChild(progress);
  const sandboxBtn = el('button', 'btn wide', 'Free Sandbox');
  sandboxBtn.onclick = () => { game.toSandbox(); sfxClick(); };
  panel.appendChild(sandboxBtn);

  // ---- win banner: summary + Retry / Next Challenge / Keep Building ----
  const banner = document.getElementById('win-banner');
  banner.innerHTML =
    '<div class="win-title">Challenge complete!</div>' +
    '<div class="win-stars">★★★</div>' +
    '<div class="win-sub"></div>' +
    '<div class="win-actions">' +
    '<button class="btn" id="win-retry">↺ Retry</button>' +
    '<button class="btn primary" id="win-next">Next Challenge →</button>' +
    '<button class="btn" id="win-keep">Keep Building</button>' +
    '</div>';
  banner.querySelector('#win-retry').onclick = () => { banner.classList.remove('show'); game.retryChallenge(); sfxClick(); };
  banner.querySelector('#win-next').onclick = () => { banner.classList.remove('show'); game.nextChallenge(); sfxClick(); };
  banner.querySelector('#win-keep').onclick = () => { banner.classList.remove('show'); sfxClick(); };

  // ---- toast (file-operation confirmations) ----
  const toast = el('div', '', '');
  toast.id = 'toast';
  document.body.appendChild(toast);

  refreshToolButtons(game);
}

export function refreshToolButtons(game) {
  document.querySelectorAll('.tool-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.tool === game.tools.mode);
  });
  document.querySelectorAll('.challenge-btn').forEach(b => {
    b.classList.toggle('active', game.challenge && b.dataset.challenge === game.challenge.def.id);
    const def = CHALLENGES.find(c => c.id === b.dataset.challenge);
    const earned = game.stars ? (game.stars[b.dataset.challenge] || 0) : 0;
    b.textContent = def.title + (earned ? '  ' + '★'.repeat(earned) + '☆'.repeat(3 - earned) : '');
  });
  const buildBtn = document.getElementById('btn-mode-build');
  if (buildBtn) buildBtn.classList.toggle('active', game.mode === 'build');
  const simBtn = document.getElementById('btn-mode-sim');
  if (simBtn) simBtn.classList.toggle('active', game.mode === 'sim');
  const playBtn = document.getElementById('btn-play');
  if (playBtn) playBtn.textContent = game.mode === 'build' ? '▶ Simulate' : (game.playing ? '❚❚ Pause' : '▶ Play');
  const slowBtn = document.getElementById('btn-slow');
  if (slowBtn) slowBtn.classList.toggle('active', game.slowMo);
  const snapBtn = document.getElementById('btn-snap');
  if (snapBtn) { snapBtn.textContent = game.tools.snap ? 'Snap: On' : 'Snap: Off'; snapBtn.classList.toggle('active', game.tools.snap); }
  const muteBtn = document.getElementById('btn-mute');
  if (muteBtn) muteBtn.textContent = game.muted ? 'Sound: Off' : 'Sound: On';
}

export function setStatus(text) {
  const s = document.getElementById('status-line');
  if (s) s.textContent = text;
}

let toastTimer = null;
export function showToast(text, ok = true) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = text;
  t.className = ok ? 'show' : 'show error';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = ''; }, 2600);
}

export function showWin(title, stars, seconds, partsUsed = 0, def = null) {
  const banner = document.getElementById('win-banner');
  banner.querySelector('.win-title').textContent = title + ' complete!';
  banner.querySelector('.win-stars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
  let sub = `Finished in ${seconds.toFixed(1)}s with ${partsUsed} part${partsUsed === 1 ? '' : 's'} placed.`;
  if (def && stars < 3) {
    const hints = [];
    if (seconds > def.par.time) hints.push(`beat ${def.par.time}s`);
    if (partsUsed > def.par.parts) hints.push(`use ≤ ${def.par.parts} parts`);
    if (hints.length) sub += ` For another star: ${hints.join(' · ')}.`;
  } else if (stars === 3) {
    sub += ' A flawless build — the studio applauds your engineering.';
  }
  banner.querySelector('.win-sub').textContent = sub;
  const nextBtn = banner.querySelector('#win-next');
  if (nextBtn && def) {
    const i = CHALLENGES.findIndex(c => c.id === def.id);
    nextBtn.style.display = i >= 0 && i < CHALLENGES.length - 1 ? '' : 'none';
  }
  banner.classList.add('show');
}
