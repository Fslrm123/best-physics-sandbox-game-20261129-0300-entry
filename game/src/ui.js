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
  { name: 'Tools', keys: ['grab', 'rope', 'erase', 'pan'] },
];

const TOOL_LABELS = {
  grab: 'Grab', rope: 'Rope', erase: 'Erase', pan: 'Pan',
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

  const transport = el('div', 'group');
  const playBtn = el('button', 'btn primary', '▶ Play');
  playBtn.id = 'btn-play';
  playBtn.onclick = () => { game.togglePlay(); sfxClick(); };
  const stepBtn = el('button', 'btn', 'Step');
  stepBtn.onclick = () => { game.stepOnce(); sfxClick(); };
  const slowBtn = el('button', 'btn', 'Slow-mo');
  slowBtn.id = 'btn-slow';
  slowBtn.onclick = () => { game.toggleSlow(); sfxClick(); };
  const undoBtn = el('button', 'btn', 'Undo');
  undoBtn.onclick = () => { game.tools.undo(); sfxClick(); };
  transport.append(playBtn, stepBtn, slowBtn, undoBtn);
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

  // ---- toolbox (left) ----
  const box = document.getElementById('toolbox');
  box.appendChild(el('div', 'panel-title', 'Toolbox'));
  for (const group of TOOL_GROUPS) {
    box.appendChild(el('div', 'tool-group', group.name));
    for (const key of group.keys) {
      const label = PARTS[key] ? PARTS[key].label : TOOL_LABELS[key];
      const b = el('button', 'tool-btn', label);
      b.dataset.tool = key;
      b.onclick = () => { game.setTool(key); sfxClick(); };
      box.appendChild(b);
    }
  }
  const hint = el('div', 'hint', 'Click to place · Q/E rotate · right-click erases · wheel zooms · Ctrl+D clones · Ctrl+Z undoes');
  box.appendChild(hint);

  // ---- bottom bar ----
  const bottom = document.getElementById('bottombar');
  const presetGroup = el('div', 'group');
  presetGroup.appendChild(el('span', 'bar-label', 'Scenes'));
  for (const [key, preset] of Object.entries(PRESETS)) {
    const b = el('button', 'btn', preset.label);
    b.onclick = () => { game.loadPreset(key); sfxClick(); };
    presetGroup.appendChild(b);
  }
  const clearBtn = el('button', 'btn danger', 'Clear');
  clearBtn.onclick = () => { game.clearScene(); sfxClick(); };
  presetGroup.appendChild(clearBtn);
  bottom.appendChild(presetGroup);

  const saveGroup = el('div', 'group');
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
  const stats = el('div', 'challenge-stats');
  stats.innerHTML = '<div>Time <b id="ch-time">0.0s</b></div><div>Parts <b id="ch-parts">0</b></div><div>Stars <b id="ch-stars">—</b></div>';
  panel.appendChild(stats);
  const progress = el('div', 'progress-wrap');
  progress.innerHTML = '<div id="ch-progress"></div>';
  panel.appendChild(progress);
  const sandboxBtn = el('button', 'btn wide', 'Free Sandbox');
  sandboxBtn.onclick = () => { game.toSandbox(); sfxClick(); };
  panel.appendChild(sandboxBtn);

  // ---- win banner ----
  const banner = document.getElementById('win-banner');
  banner.querySelector('button').onclick = () => { banner.classList.remove('show'); sfxClick(); };

  refreshToolButtons(game);
}

export function refreshToolButtons(game) {
  document.querySelectorAll('.tool-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.tool === game.tools.mode);
  });
  document.querySelectorAll('.challenge-btn').forEach(b => {
    b.classList.toggle('active', game.challenge && b.dataset.challenge === game.challenge.def.id);
  });
  const playBtn = document.getElementById('btn-play');
  if (playBtn) playBtn.textContent = game.playing ? '❚❚ Pause' : '▶ Play';
  const slowBtn = document.getElementById('btn-slow');
  if (slowBtn) slowBtn.classList.toggle('active', game.slowMo);
  const muteBtn = document.getElementById('btn-mute');
  if (muteBtn) muteBtn.textContent = game.muted ? 'Sound: Off' : 'Sound: On';
}

export function setStatus(text) {
  const s = document.getElementById('status-line');
  if (s) s.textContent = text;
}

export function showWin(title, stars, seconds) {
  const banner = document.getElementById('win-banner');
  banner.querySelector('.win-title').textContent = title + ' complete!';
  banner.querySelector('.win-stars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
  banner.querySelector('.win-sub').textContent = `Finished in ${seconds.toFixed(1)}s — the studio applauds your engineering.`;
  banner.classList.add('show');
}
