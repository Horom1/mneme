// app.js — les écrans et la logique de Mnémé.
//
// Organisation :
//  1. Réglages et petits outils
//  2. Code (création, déverrouillage, verrouillage automatique)
//  3. Écrans : accueil, fiche, modification, réglages, dossiers
//  4. Actions (clics, saisie)
//  5. Anniversaires (Calendrier) et sauvegardes
'use strict';

// ============ 1. Réglages et petits outils ============
const LOCK_AFTER_MS = 60 * 1000;   // verrouillage après 1 min en arrière-plan
const BACKUP_REMINDER_DAYS = 14;   // rappel de sauvegarde
const UPCOMING_DAYS = 30;          // fenêtre des anniversaires à venir

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

const $app = document.getElementById('app');
const photoInput = document.getElementById('photoInput');
const restoreInput = document.getElementById('restoreInput');

// État de l'interface (ce qui est affiché)
const S = {
  screen: 'boot',
  stack: [],        // fiches ouvertes successivement (pour le bouton retour)
  personId: null,
  query: '',
  folder: null,
  draft: null,      // fiche en cours de modification
  modal: null,      // fenêtre ouverte (ajout rapide, choix d'un lien)
  pad: null,        // écran du code
  homeScroll: 0,
  fails: 0,
  waitUntil: 0,
  pendingBackup: null
};

const svg = (inner, size = 20, sw = 2) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
const ICON = {
  plus: svg('<path d="M12 5v14M5 12h14"/>', 20, 2.2),
  search: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', 18),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>', 22, 1.7),
  x: svg('<path d="M6 6l12 12M18 6 6 18"/>', 14, 2.2),
  del: svg('<path d="M21 5H9l-7 7 7 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z"/><path d="m16 9-6 6M10 9l6 6"/>', 28, 1.6),
  trash: svg('<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>', 20, 1.8),
  camera: svg('<path d="M3 8a2 2 0 0 1 2-2h2l2-2h6l2 2h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="3.5"/>', 28, 1.6)
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const pad2 = (n) => String(n).padStart(2, '0');
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

const D = () => Store.data;
const getP = (id) => D().people.find((p) => p.id === id);
const fullName = (p) => [p.prenom, p.nom].filter(Boolean).join(' ') || 'Sans nom';
const initials = (p) => (((p.prenom || '')[0] || '') + ((p.nom || '')[0] || '')).toUpperCase() || '?';
const folderName = (id) => (D().folders.find((f) => f.id === id) || {}).name || '';
const sortKey = (p) => norm(p.nom || p.prenom) + ' ' + norm(p.prenom);
const byPerson = (a, b) => sortKey(a).localeCompare(sortKey(b), 'fr');
const byName = (a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' });

function avatar(p, url) {
  const u = url !== undefined ? url : Store.photoURL(p.id);
  return u
    ? `<span class="av" style="background-image:url('${u}')" aria-hidden="true"></span>`
    : `<span class="av" aria-hidden="true">${esc(initials(p))}</span>`;
}

function formatDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MOIS[m - 1]} ${y}`;
}

function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.setAttribute('role', 'status');
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2200);
}

// ---- Anniversaires ----
function nextBirthday(a) {
  const t = new Date(); t.setHours(0, 0, 0, 0);
  const at = (y) => (a.m === 2 && a.d === 29 && !isLeap(y)) ? new Date(y, 1, 28) : new Date(y, a.m - 1, a.d);
  let y = t.getFullYear();
  let d = at(y);
  if (d < t) { y++; d = at(y); }
  return { date: d, days: Math.round((d - t) / 864e5), turns: a.y ? y - a.y : null };
}

function ageNow(a) {
  if (!a.y) return null;
  const t = new Date();
  let age = t.getFullYear() - a.y;
  if (t.getMonth() + 1 < a.m || (t.getMonth() + 1 === a.m && t.getDate() < a.d)) age--;
  return age;
}

function whenLabel(nb) {
  if (nb.days === 0) return "Aujourd'hui";
  if (nb.days === 1) return 'Demain';
  if (nb.days < 7) return cap(JOURS[nb.date.getDay()]);
  return `dans ${nb.days} j`;
}

function upcoming() {
  return D().people
    .filter((p) => p.anniv && p.anniv.d && p.anniv.m)
    .map((p) => ({ p, nb: nextBirthday(p.anniv) }))
    .filter((x) => x.nb.days <= UPCOMING_DAYS)
    .sort((a, b) => a.nb.days - b.nb.days);
}

// ---- Recherche : chaque mot tapé doit se retrouver dans le nom ou un tag ----
function matches(p, q) {
  const words = [...norm(p.prenom).split(/\s+/), ...norm(p.nom).split(/\s+/), ...p.tags.map(norm)];
  const full = norm(fullName(p));
  return norm(q).split(/\s+/).filter(Boolean).every((tok) => full.includes(tok) || words.some((w) => w.includes(tok)));
}

// Liens dans les deux sens : si A est lié à B, B affiche aussi A
function allLinks(p) {
  const out = [];
  const seen = new Set();
  for (const l of p.liens) {
    const o = getP(l.id);
    if (o && !seen.has(o.id)) { out.push({ p: o, label: l.label }); seen.add(o.id); }
  }
  for (const o of D().people) {
    if (o.id === p.id || seen.has(o.id)) continue;
    const l = o.liens.find((x) => x.id === p.id);
    if (l) { out.push({ p: o, label: l.label }); seen.add(o.id); }
  }
  return out.sort((a, b) => byPerson(a.p, b.p));
}

function newPerson(fields = {}) {
  return Object.assign({
    id: uid(), prenom: '', nom: '', metier: '', lieu: '', anniv: null, rencontre: todayISO(),
    contexte: '', interets: '', tags: [], dossiers: [], tel: '', mail: '', reseaux: '',
    liens: [], commentaires: '', created: Date.now(), updated: Date.now()
  }, fields);
}

function addTagTo(list, raw) {
  const t = String(raw || '').replace(/^#+/, '').trim();
  if (t && !list.some((x) => norm(x) === norm(t))) list.push(t);
}

function ensureFolder(name) {
  const n = String(name || '').trim();
  if (!n) return null;
  let f = D().folders.find((x) => norm(x.name) === norm(n));
  if (!f) { f = { id: uid(), name: n }; D().folders.push(f); }
  return f.id;
}

// ============ 2. Code ============
function openPad(opts) {
  S.pad = Object.assign({ buf: '', msg: '', busy: false, cancel: null, sub: '' }, opts);
  S.screen = 'pad';
  render();
}
function padError(msg) { S.pad.buf = ''; S.pad.busy = false; S.pad.msg = msg; render(); }
function padBusy(msg) { S.pad.busy = true; S.pad.msg = ''; S.pad.sub = msg; render(); }

function padPress(k) {
  const p = S.pad;
  if (!p || p.busy) return;
  if (Date.now() < S.waitUntil) {
    p.msg = `Patiente encore ${Math.ceil((S.waitUntil - Date.now()) / 1000)} s.`;
    return render();
  }
  if (k === 'del') { p.buf = p.buf.slice(0, -1); p.msg = ''; return render(); }
  if (p.buf.length >= 6) return;
  p.buf += k; p.msg = '';
  render();
  if (p.buf.length === 6) {
    p.busy = true;
    const code = p.buf;
    setTimeout(() => p.onComplete(code), 120);
  }
}

function showUnlock() {
  openPad({
    title: 'Mnémé', sub: 'Entre ton code',
    onComplete: async (code) => {
      S.pad.sub = 'Déverrouillage…'; render();
      if (await Store.unlock(code)) { S.fails = 0; S.pad = null; goHome(); return; }
      S.pad.sub = 'Entre ton code';
      if (++S.fails >= 5) { S.fails = 0; S.waitUntil = Date.now() + 30000; padError('Trop d\u2019essais. Patiente 30 secondes.'); }
      else padError('Code incorrect');
    }
  });
}

function showSetup(msg = '') {
  openPad({
    title: 'Bienvenue dans Mnémé',
    sub: 'Choisis un code à 6 chiffres. Il protège et chiffre toutes tes fiches.',
    msg,
    onComplete: (code) => openPad({
      title: 'Confirme ton code', sub: 'Retape le même code.', cancel: () => showSetup(),
      onComplete: async (c2) => {
        if (c2 !== code) return showSetup('Les deux codes ne correspondent pas. Recommence.');
        padBusy('Création du coffre chiffré…');
        await Store.create(code);
        S.pad = null;
        goHome();
        toast('Code créé');
      }
    })
  });
}

function lockNow() {
  Store.lock();
  Object.assign(S, { draft: null, modal: null, query: '', folder: null, stack: [], personId: null, homeScroll: 0 });
  showUnlock();
}

let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (Store.isUnlocked() && hiddenAt && Date.now() - hiddenAt > LOCK_AFTER_MS) lockNow();
});

// ============ 3. Écrans ============
function render() {
  const views = { pad: viewPad, home: viewHome, person: viewPerson, edit: viewEdit, settings: viewSettings, folders: viewFolders };
  const v = views[S.screen];
  if (!v) return;
  $app.innerHTML = v() + viewModal();
  afterRender();
}

function afterRender() {
  if (S.screen === 'person') {
    const c = document.getElementById('com');
    const b = document.getElementById('comToggle');
    if (c && b && c.scrollHeight > c.clientHeight + 2) b.hidden = false;
  }
  if (S.screen === 'edit') document.querySelectorAll('textarea.inp').forEach(autosize);
}

function autosize(t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; }

function goHome() {
  S.screen = 'home'; S.stack = []; S.personId = null; S.draft = null;
  render();
  window.scrollTo(0, S.homeScroll);
}

function openPerson(id) {
  if (S.screen === 'home') { S.homeScroll = window.scrollY; S.stack = []; }
  S.stack.push(id);
  S.screen = 'person'; S.personId = id;
  render();
  window.scrollTo(0, 0);
}

function back() {
  S.stack.pop();
  const prev = S.stack[S.stack.length - 1];
  if (prev && getP(prev)) { S.screen = 'person'; S.personId = prev; render(); window.scrollTo(0, 0); }
  else goHome();
}

// ---- Écran du code ----
function viewPad() {
  const p = S.pad;
  const dots = [0, 1, 2, 3, 4, 5].map((i) => `<span class="dot ${i < p.buf.length ? 'on' : ''}"></span>`).join('');
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((k) => {
    if (!k) return '<span></span>';
    if (k === 'del') return `<button class="key fn" data-a="pad" data-k="del" aria-label="Effacer">${ICON.del}</button>`;
    return `<button class="key" data-a="pad" data-k="${k}">${k}</button>`;
  }).join('');
  return `<div class="lockscr">
    <div class="lockicon"><img src="icons/apple-touch-icon.png" alt=""></div>
    <h2>${esc(p.title)}</h2>
    <p class="locksub">${esc(p.sub)}</p>
    <div class="dots" role="img" aria-label="${p.buf.length} chiffres sur 6">${dots}</div>
    <p class="lockmsg" role="alert">${esc(p.msg)}</p>
    <div class="pad">${keys}</div>
    ${p.cancel ? '<button class="link" data-a="padCancel">Annuler</button>' : ''}
  </div>`;
}

// ---- Accueil ----
function personRow(p, right = '', withSub = true) {
  const sub = [p.dossiers.map(folderName).filter(Boolean).join(', '), p.tags.join(', ')].filter(Boolean).join(' · ');
  return `<button class="row" data-a="open" data-id="${p.id}">
    ${avatar(p)}
    <span class="grow"><span class="nm">${esc(fullName(p))}</span>${withSub && sub ? `<span class="sub" style="display:block">${esc(sub)}</span>` : ''}</span>
    ${right}
  </button>`;
}

function viewHome() {
  const folders = D().folders.slice().sort(byName);
  const count = (id) => D().people.filter((p) => p.dossiers.includes(id)).length;
  return `<div class="screen">
    <header class="top">
      <h1>Mnémé</h1>
      <div class="hbtns">
        <button class="iconbtn" data-a="settings" aria-label="Réglages">${ICON.gear}</button>
        <button class="add" data-a="quickadd" aria-label="Nouvelle fiche">${ICON.plus}</button>
      </div>
    </header>
    <label class="search">${ICON.search}
      <input id="q" type="search" enterkeyhint="search" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="Nom ou tag…" value="${esc(S.query)}" aria-label="Rechercher un nom ou un tag">
    </label>
    ${backupBanner()}
    <section class="sec">
      <p class="lbl">Dossiers</p>
      <div class="chips scroll">
        ${folders.map((f) => `<button class="chip ${S.folder === f.id ? 'on' : ''}" data-a="folder" data-id="${f.id}" aria-pressed="${S.folder === f.id}">${esc(f.name)} · ${count(f.id)}</button>`).join('')}
        <button class="chip ghost" data-a="folders">${folders.length ? 'Gérer' : '+ Créer un dossier'}</button>
      </div>
    </section>
    <div id="dyn">${viewHomeList()}</div>
  </div>`;
}

function viewHomeList() {
  const all = D().people;
  const q = S.query.trim();
  let h = '';
  if (!q && !S.folder) {
    const bd = upcoming().slice(0, 5);
    if (bd.length) {
      h += `<section class="sec"><p class="lbl">Anniversaires à venir</p><div class="card">
        ${bd.map(({ p, nb }) => personRow(p, `<span class="when">${esc(whenLabel(nb))}</span>`, false)).join('')}
      </div></section>`;
    }
  }
  let list = all;
  if (S.folder) list = list.filter((p) => p.dossiers.includes(S.folder));
  if (q) list = list.filter((p) => matches(p, q));
  list = list.slice().sort(byPerson);
  const title = q ? 'Résultats' : S.folder ? folderName(S.folder) : 'Toutes les personnes';
  h += `<section class="sec"><p class="lbl">${esc(title)} · ${list.length}</p>`;
  if (!list.length) {
    h += all.length
      ? '<p class="empty">Aucune fiche ne correspond.</p>'
      : '<p class="empty">Aucune fiche pour l\u2019instant.<br>Appuie sur + pour ajouter la première personne.</p>';
  } else h += list.map((p) => personRow(p)).join('');
  return h + '</section>';
}

function backupBanner() {
  const d = D();
  if (!d.people.length) return '';
  const days = d.lastBackup ? Math.floor((Date.now() - d.lastBackup) / 864e5) : null;
  if (days !== null && days < BACKUP_REMINDER_DAYS) return '';
  const txt = days === null ? 'Tu n\u2019as pas encore fait de sauvegarde.' : `Dernière sauvegarde il y a ${days} jours.`;
  return `<div class="banner"><span class="grow">${txt}</span><button class="link small bold" data-a="backup">Sauvegarder</button></div>`;
}

// ---- Fiche ----
function viewPerson() {
  const p = getP(S.personId);
  if (!p) { setTimeout(goHome); return ''; }
  const sub = [p.metier, p.lieu].filter(Boolean).join(' · ');
  const val = (html) => html ? `<span class="v">${html}</span>` : '<span class="v none">—</span>';

  let ann = '';
  if (p.anniv && p.anniv.d && p.anniv.m) {
    ann = `${p.anniv.d} ${MOIS[p.anniv.m - 1]}`;
    const age = ageNow(p.anniv);
    if (p.anniv.y) ann += ` ${p.anniv.y} (${age} ans)`;
    const nb = nextBirthday(p.anniv);
    if (nb.days <= UPCOMING_DAYS) ann += ` · ${nb.days === 0 ? "aujourd'hui" : nb.days === 1 ? 'demain' : 'dans ' + nb.days + ' j'}`;
    ann = esc(ann);
  }
  const telHref = (p.tel || '').replace(/[^\d+]/g, '');
  const links = allLinks(p);

  return `<div class="screen">
    <div class="nav">
      <button class="link" data-a="back">‹ ${S.stack.length > 1 ? 'Retour' : 'Mnémé'}</button>
      <button class="link" data-a="edit">Modifier</button>
    </div>
    <div class="hero">
      ${avatar(p)}
      <h2>${esc(fullName(p))}</h2>
      ${sub ? `<div class="sub">${esc(sub)}</div>` : ''}
    </div>
    ${p.tags.length ? `<div class="chips" style="justify-content:center;margin-bottom:20px">${p.tags.map((t) => `<button class="chip" data-a="searchTag" data-t="${esc(t)}">${esc(t)}</button>`).join('')}</div>` : ''}
    <div class="card">
      <div class="kv"><span class="k">Anniversaire</span>${val(ann)}</div>
      <div class="kv"><span class="k">Dossiers</span>${val(esc(p.dossiers.map(folderName).filter(Boolean).join(', ')))}</div>
      <div class="kv"><span class="k">Rencontre</span>${val(esc(formatDate(p.rencontre)))}</div>
      <div class="kv"><span class="k">Téléphone</span>${val(p.tel ? `<a href="tel:${esc(telHref)}">${esc(p.tel)}</a>` : '')}</div>
      <div class="kv"><span class="k">Mail</span>${val(p.mail ? `<a href="mailto:${esc(p.mail)}">${esc(p.mail)}</a>` : '')}</div>
      <div class="kv"><span class="k">Réseaux</span>${val(esc(p.reseaux))}</div>
    </div>
    ${p.contexte ? `<div class="block"><p class="lbl">Contexte de la rencontre</p><p class="txt">${esc(p.contexte)}</p></div>` : ''}
    ${p.interets ? `<div class="block"><p class="lbl">Centres d'intérêt</p><p class="txt">${esc(p.interets)}</p></div>` : ''}
    ${links.length ? `<div class="block"><p class="lbl">Liens</p><div class="card">${links.map((l) => personRow(l.p, l.label ? `<span class="rel">${esc(l.label)}</span>` : '', false)).join('')}</div></div>` : ''}
    ${p.commentaires ? `<div class="block"><p class="lbl">Commentaires</p><p class="txt clamp" id="com">${esc(p.commentaires)}</p><button class="link small" id="comToggle" data-a="toggleCom" hidden>Afficher la suite</button></div>` : ''}
  </div>`;
}

// ---- Modification / création ----
function startEdit(person) {
  const p = JSON.parse(JSON.stringify(person));
  p._ann = p.anniv ? { d: String(p.anniv.d || ''), m: String(p.anniv.m || ''), y: p.anniv.y ? String(p.anniv.y) : '' } : { d: '', m: '', y: '' };
  p._isNew = !getP(p.id);
  S.draft = p;
  S.screen = 'edit';
  render();
  window.scrollTo(0, 0);
}

function viewEdit() {
  const p = S.draft;
  const photo = p._photoURL !== undefined ? p._photoURL : Store.photoURL(p.id);
  const inp = (f, label, type = 'text', extra = '') =>
    `<div class="field"><label for="f_${f}">${label}</label><input class="inp" id="f_${f}" data-f="${f}" type="${type}" value="${esc(p[f])}" ${extra}></div>`;
  const ta = (f, label, ph = '', cls = '') =>
    `<div class="field"><label for="f_${f}">${label}</label><textarea class="inp ${cls}" id="f_${f}" data-f="${f}" placeholder="${esc(ph)}">${esc(p[f])}</textarea></div>`;

  // Tags déjà utilisés ailleurs, proposés en raccourci
  const used = new Map();
  for (const o of D().people) for (const t of o.tags) used.set(norm(t), { t, n: ((used.get(norm(t)) || {}).n || 0) + 1 });
  const sugg = [...used.values()].filter((x) => !p.tags.some((t) => norm(t) === norm(x.t))).sort((a, b) => b.n - a.n).slice(0, 10);

  const days = ['<option value="">Jour</option>', ...Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}" ${p._ann.d == i + 1 ? 'selected' : ''}>${i + 1}</option>`)].join('');
  const months = ['<option value="">Mois</option>', ...MOIS.map((m, i) => `<option value="${i + 1}" ${p._ann.m == i + 1 ? 'selected' : ''}>${m}</option>`)].join('');

  return `<div class="screen">
    <div class="nav">
      <button class="link" data-a="cancelEdit">Annuler</button>
      <strong>${p._isNew ? 'Nouvelle fiche' : 'Modifier'}</strong>
      <button class="link bold" data-a="saveEdit">OK</button>
    </div>

    <div class="hero">
      <button data-a="pickPhoto" aria-label="Choisir une photo">${photo ? avatar(p, photo) : `<span class="av">${ICON.camera}</span>`}</button>
      <div>
        <button class="link small" data-a="pickPhoto">${photo ? 'Changer la photo' : 'Ajouter une photo'}</button>
        ${photo ? ' · <button class="link small" data-a="removePhoto">Retirer</button>' : ''}
      </div>
    </div>

    <div class="two">${inp('prenom', 'Prénom', 'text', 'autocomplete="off" autocapitalize="words"')}${inp('nom', 'Nom', 'text', 'autocomplete="off" autocapitalize="words"')}</div>
    ${inp('metier', 'Métier / entreprise', 'text', 'autocomplete="off"')}
    ${inp('lieu', 'Lieu', 'text', 'autocomplete="off"')}

    <div class="field">
      <span class="flabel">Tags</span>
      ${p.tags.length ? `<div class="chips">${p.tags.map((t, i) => `<button class="chip" data-a="rmTag" data-i="${i}" aria-label="Retirer le tag ${esc(t)}">${esc(t)} ${ICON.x}</button>`).join('')}</div>` : ''}
      <input class="inp mt" id="tagIn" placeholder="Ajouter un tag, puis Entrée" enterkeyhint="done" autocomplete="off" autocapitalize="off" aria-label="Nouveau tag">
      ${sugg.length ? `<div class="chips mt">${sugg.map((x) => `<button class="chip ghost" data-a="addTag" data-t="${esc(x.t)}">+ ${esc(x.t)}</button>`).join('')}</div>` : ''}
    </div>

    <div class="field">
      <span class="flabel">Dossiers</span>
      ${D().folders.length ? `<div class="chips">${D().folders.slice().sort(byName).map((f) => `<button class="chip ${p.dossiers.includes(f.id) ? 'on' : ''}" data-a="togFolder" data-id="${f.id}" aria-pressed="${p.dossiers.includes(f.id)}">${esc(f.name)}</button>`).join('')}</div>` : ''}
      <input class="inp mt" id="newFolder" placeholder="Nouveau dossier, puis Entrée" enterkeyhint="done" autocomplete="off" aria-label="Nouveau dossier">
    </div>

    <p class="lbl formsec">Infos</p>
    <div class="field">
      <span class="flabel">Anniversaire</span>
      <div class="three">
        <select class="inp" data-ann="d" aria-label="Jour">${days}</select>
        <select class="inp" data-ann="m" aria-label="Mois">${months}</select>
        <input class="inp" data-ann="y" inputmode="numeric" maxlength="4" placeholder="Année" value="${esc(p._ann.y)}" aria-label="Année (facultatif)">
      </div>
    </div>
    ${inp('rencontre', 'Date de la rencontre', 'date')}
    ${inp('tel', 'Téléphone', 'tel', 'autocomplete="off"')}
    ${inp('mail', 'Mail', 'email', 'autocomplete="off" autocapitalize="off"')}
    ${inp('reseaux', 'Réseaux sociaux', 'text', 'autocomplete="off" autocapitalize="off" placeholder="@pseudo, LinkedIn…"')}

    <p class="lbl formsec">Notes</p>
    ${ta('contexte', 'Contexte de la rencontre', 'Où, quand, comment…')}
    ${ta('interets', 'Centres d\u2019intérêt', 'Sport, musique, lectures…', 'short')}

    <div class="field">
      <span class="flabel">Liens avec d'autres personnes</span>
      ${p.liens.map((l, i) => { const o = getP(l.id); return o ? `<div class="linkrow"><span class="nm">${esc(fullName(o))}</span><input class="inp" data-linklabel="${i}" value="${esc(l.label)}" placeholder="Relation (ex. collègue)" aria-label="Relation avec ${esc(fullName(o))}"><button class="iconbtn" data-a="rmLink" data-i="${i}" aria-label="Retirer le lien">${ICON.x}</button></div>` : ''; }).join('')}
      <button class="chip ghost" data-a="addLink">+ Ajouter un lien</button>
    </div>

    ${ta('commentaires', 'Commentaires', 'Tout ce que tu veux retenir…')}

    ${p._isNew ? '' : '<button class="btn danger" data-a="deletePerson">Supprimer la fiche</button>'}
  </div>`;
}

async function saveDraft() {
  const dr = S.draft;
  const tagIn = document.getElementById('tagIn');
  if (tagIn && tagIn.value.trim()) addTagTo(dr.tags, tagIn.value);
  const nf = document.getElementById('newFolder');
  if (nf && nf.value.trim()) { const id = ensureFolder(nf.value); if (id && !dr.dossiers.includes(id)) dr.dossiers.push(id); }

  const prenom = (dr.prenom || '').trim();
  const nom = (dr.nom || '').trim();
  if (!prenom && !nom) { alert('Indique au moins un prénom ou un nom.'); return; }

  const d = parseInt(dr._ann.d, 10) || 0;
  const m = parseInt(dr._ann.m, 10) || 0;
  const y = parseInt(dr._ann.y, 10) || 0;
  const clean = {
    id: dr.id, prenom, nom,
    metier: (dr.metier || '').trim(), lieu: (dr.lieu || '').trim(),
    anniv: d && m ? { d, m, y: y > 1900 && y < 3000 ? y : null } : null,
    rencontre: dr.rencontre || '',
    contexte: (dr.contexte || '').trim(), interets: (dr.interets || '').trim(),
    tags: dr.tags, dossiers: dr.dossiers.filter((id) => folderName(id)),
    tel: (dr.tel || '').trim(), mail: (dr.mail || '').trim(), reseaux: (dr.reseaux || '').trim(),
    liens: dr.liens.filter((l) => getP(l.id)).map((l) => ({ id: l.id, label: (l.label || '').trim() })),
    commentaires: (dr.commentaires || '').trim(),
    created: dr.created || Date.now(), updated: Date.now()
  };
  const list = D().people;
  const i = list.findIndex((x) => x.id === clean.id);
  if (i >= 0) list[i] = clean; else list.push(clean);

  if (dr._photoBlob) await Store.setPhoto(clean.id, dr._photoBlob);
  else if (dr._photoURL === null) await Store.removePhoto(clean.id);
  if (dr._photoURL) URL.revokeObjectURL(dr._photoURL);
  await Store.save();

  S.draft = null;
  if (i < 0) S.stack = [];
  if (S.stack[S.stack.length - 1] !== clean.id) S.stack.push(clean.id);
  S.screen = 'person'; S.personId = clean.id;
  render();
  window.scrollTo(0, 0);
  toast('Fiche enregistrée');
}

function cancelEdit() {
  const dr = S.draft;
  if (dr && dr._photoURL) URL.revokeObjectURL(dr._photoURL);
  S.draft = null;
  if (dr && !dr._isNew && getP(dr.id)) { S.screen = 'person'; S.personId = dr.id; render(); window.scrollTo(0, 0); }
  else goHome();
}

async function deletePerson() {
  const p = getP(S.draft.id);
  if (!p || !confirm(`Supprimer la fiche de ${fullName(p)} ? C'est définitif.`)) return;
  D().people = D().people.filter((x) => x.id !== p.id);
  for (const o of D().people) o.liens = o.liens.filter((l) => l.id !== p.id);
  await Store.removePhoto(p.id);
  await Store.save();
  S.draft = null;
  goHome();
  toast('Fiche supprimée');
}

// Réduit la photo (une photo d'iPhone fait plusieurs Mo) avant de la chiffrer
function resizeImage(file, max = 512) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * s);
      c.height = Math.round(img.naturalHeight * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('conversion'))), 'image/jpeg', 0.82);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image')); };
    img.src = url;
  });
}

// ---- Fenêtres : ajout rapide et choix d'un lien ----
function viewModal() {
  const m = S.modal;
  if (!m) return '';
  if (m.type === 'quick') {
    return `<div class="overlay" data-a="closeBg"><div class="sheet" role="dialog" aria-label="Ajout rapide">
      <p class="sheet-t">Nouvelle rencontre</p>
      <div class="field"><label for="qaName">Nom</label><input class="inp" id="qaName" data-qa="name" value="${esc(m.name)}" placeholder="Prénom Nom" autocomplete="off" autocapitalize="words" enterkeyhint="next"></div>
      <div class="field"><label for="qaLine">En une ligne</label><input class="inp" id="qaLine" data-qa="line" value="${esc(m.line)}" placeholder="Où, comment, un détail à retenir…" autocomplete="off" enterkeyhint="done"></div>
      <button class="btn" data-a="qaSave">Enregistrer</button>
      <button class="btn alt mt" data-a="qaMore">Compléter la fiche</button>
      <button class="link" data-a="closeModal">Annuler</button>
    </div></div>`;
  }
  if (m.type === 'pick') {
    return `<div class="overlay" data-a="closeBg"><div class="sheet" role="dialog" aria-label="Choisir une personne">
      <p class="sheet-t">Lier à…</p>
      <label class="search">${ICON.search}<input id="pickQ" type="search" placeholder="Rechercher" value="${esc(m.q)}" autocomplete="off" aria-label="Rechercher une personne"></label>
      <div id="pickList">${viewPickList()}</div>
      <button class="link" data-a="closeModal">Annuler</button>
    </div></div>`;
  }
  return '';
}

function viewPickList() {
  const dr = S.draft;
  const taken = new Set(dr.liens.map((l) => l.id));
  let list = D().people.filter((p) => p.id !== dr.id && !taken.has(p.id));
  if (S.modal.q.trim()) list = list.filter((p) => matches(p, S.modal.q));
  list.sort(byPerson);
  if (!list.length) return '<p class="empty">Personne à lier.</p>';
  return list.map((p) => `<button class="row" data-a="pick" data-id="${p.id}">${avatar(p)}<span class="grow"><span class="nm">${esc(fullName(p))}</span></span></button>`).join('');
}

function splitName(s) {
  const parts = String(s || '').trim().split(/\s+/).filter(Boolean);
  return { prenom: parts.shift() || '', nom: parts.join(' ') };
}

async function quickSave(more) {
  const m = S.modal;
  const n = splitName(m.name);
  if (!n.prenom) { alert('Indique au moins un prénom.'); return; }
  const p = newPerson({ ...n, contexte: (m.line || '').trim() });
  S.modal = null;
  if (more) { S.homeScroll = window.scrollY; S.stack = []; startEdit(p); return; }
  D().people.push(p);
  await Store.save();
  render();
  toast(`${fullName(p)} ajouté·e`);
}

// ---- Réglages ----
function viewSettings() {
  const d = D();
  const last = d.lastBackup ? new Date(d.lastBackup).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : 'jamais';
  return `<div class="screen">
    <div class="nav"><button class="link" data-a="home">‹ Mnémé</button><strong>Réglages</strong><span style="width:70px"></span></div>

    <p class="lbl">Organisation</p>
    <div class="card"><button class="setrow" data-a="folders">Dossiers<span class="muted">${d.folders.length} ›</span></button></div>
    <p class="hint">Crée, renomme ou supprime tes dossiers. Supprimer un dossier ne supprime pas les fiches.</p>

    <p class="lbl">Anniversaires</p>
    <div class="card"><button class="setrow" data-a="exportIcs">Exporter vers Calendrier<span class="muted">›</span></button></div>
    <p class="hint">Crée un fichier avec tous les anniversaires (rappel le jour même à 9 h). Choisis « Enregistrer dans Fichiers », puis touche le fichier dans l'app Fichiers pour l'ajouter au Calendrier. Refais-le quand tu ajoutes des personnes. Ce fichier n'est pas chiffré.</p>

    <p class="lbl">Sauvegarde</p>
    <div class="card">
      <button class="setrow" data-a="backup">Sauvegarder maintenant<span class="muted">${esc(last)}</span></button>
      <button class="setrow" data-a="restore">Restaurer une sauvegarde<span class="muted">›</span></button>
    </div>
    <p class="hint">La sauvegarde contient tout (photos comprises) et reste chiffrée. Enregistre-la dans Fichiers › iCloud Drive. Pour la restaurer, il faudra le code que tu avais au moment de la sauvegarde.</p>

    <p class="lbl">Sécurité</p>
    <div class="card">
      <button class="setrow" data-a="changeCode">Changer le code<span class="muted">›</span></button>
      <button class="setrow" data-a="lockNow">Verrouiller maintenant</button>
    </div>
    <p class="hint">Mnémé se verrouille seule après 1 minute en arrière-plan. Si tu oublies ton code, personne ne peut récupérer tes fiches : garde une sauvegarde à jour.</p>

    <p class="hint center">Mnémé · ${d.people.length} fiche${d.people.length > 1 ? 's' : ''} · données uniquement sur cet appareil</p>
  </div>`;
}

function viewFolders() {
  const fs = D().folders.slice().sort(byName);
  const count = (id) => D().people.filter((p) => p.dossiers.includes(id)).length;
  return `<div class="screen">
    <div class="nav"><button class="link" data-a="foldersBack">‹ Retour</button><strong>Dossiers</strong><span style="width:70px"></span></div>
    ${fs.length ? `<div class="card">${fs.map((f) => `<div class="frow">
      <input class="inp" data-fname="${f.id}" value="${esc(f.name)}" aria-label="Nom du dossier" enterkeyhint="done">
      <span class="count">${count(f.id)}</span>
      <button class="del" data-a="delFolder" data-id="${f.id}" aria-label="Supprimer le dossier ${esc(f.name)}">${ICON.trash}</button>
    </div>`).join('')}</div>
    <p class="hint">Touche un nom pour le modifier.</p>` : '<p class="empty">Aucun dossier pour l\u2019instant.</p>'}
    <div class="field" style="margin-top:8px"><label for="newFolderMgr">Nouveau dossier</label><input class="inp" id="newFolderMgr" placeholder="Ex. Prépa, Course à pied…" enterkeyhint="done" autocomplete="off"></div>
    <button class="btn" data-a="addFolderMgr">Ajouter</button>
  </div>`;
}

// ============ 4. Actions ============
const actions = {
  pad: (el) => padPress(el.dataset.k),
  padCancel: () => { const c = S.pad.cancel; S.pad = null; c(); },

  home: () => goHome(),
  settings: () => { S.homeScroll = window.scrollY; S.screen = 'settings'; render(); window.scrollTo(0, 0); },
  folders: () => { S.foldersFrom = S.screen; S.screen = 'folders'; render(); window.scrollTo(0, 0); },
  foldersBack: () => { if (S.foldersFrom === 'settings') { S.screen = 'settings'; render(); } else goHome(); },
  folder: (el) => { S.folder = S.folder === el.dataset.id ? null : el.dataset.id; render(); },
  open: (el) => openPerson(el.dataset.id),
  back: () => back(),
  searchTag: (el) => { S.query = el.dataset.t; S.folder = null; S.homeScroll = 0; goHome(); },
  toggleCom: (el) => {
    const c = document.getElementById('com');
    const open = c.classList.toggle('open');
    el.textContent = open ? 'Réduire' : 'Afficher la suite';
  },

  quickadd: () => {
    S.modal = { type: 'quick', name: '', line: '' };
    render();
    document.getElementById('qaName').focus();
  },
  qaSave: () => quickSave(false),
  qaMore: () => quickSave(true),
  closeModal: () => { S.modal = null; render(); },
  closeBg: (el, e) => { if (e.target === el) { S.modal = null; render(); } },

  edit: () => startEdit(getP(S.personId)),
  saveEdit: () => saveDraft(),
  cancelEdit: () => cancelEdit(),
  deletePerson: () => deletePerson(),
  pickPhoto: () => photoInput.click(),
  removePhoto: () => { if (S.draft._photoURL) URL.revokeObjectURL(S.draft._photoURL); S.draft._photoBlob = null; S.draft._photoURL = null; render(); },
  rmTag: (el) => { S.draft.tags.splice(+el.dataset.i, 1); render(); },
  addTag: (el) => { addTagTo(S.draft.tags, el.dataset.t); render(); },
  togFolder: (el) => {
    const ds = S.draft.dossiers;
    const i = ds.indexOf(el.dataset.id);
    if (i >= 0) ds.splice(i, 1); else ds.push(el.dataset.id);
    render();
  },
  addLink: () => { S.modal = { type: 'pick', q: '' }; render(); },
  pick: (el) => { S.draft.liens.push({ id: el.dataset.id, label: '' }); S.modal = null; render(); },
  rmLink: (el) => { S.draft.liens.splice(+el.dataset.i, 1); render(); },

  delFolder: async (el) => {
    const id = el.dataset.id;
    if (!confirm(`Supprimer le dossier « ${folderName(id)} » ? Les fiches ne sont pas supprimées.`)) return;
    D().folders = D().folders.filter((f) => f.id !== id);
    for (const p of D().people) p.dossiers = p.dossiers.filter((x) => x !== id);
    if (S.folder === id) S.folder = null;
    await Store.save();
    render();
  },
  addFolderMgr: () => addFolderFromManager(),

  exportIcs: () => exportIcs(),
  backup: () => doBackup(),
  restore: () => restoreInput.click(),
  changeCode: () => changeCode(),
  lockNow: () => lockNow()
};

$app.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (!el || !$app.contains(el)) return;
  const fn = actions[el.dataset.a];
  if (fn) fn(el, e);
});

$app.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'q') { S.query = t.value; document.getElementById('dyn').innerHTML = viewHomeList(); return; }
  if (t.id === 'pickQ') { S.modal.q = t.value; document.getElementById('pickList').innerHTML = viewPickList(); return; }
  if (t.dataset.qa && S.modal) { S.modal[t.dataset.qa] = t.value; return; }
  if (!S.draft) return;
  if (t.dataset.f) S.draft[t.dataset.f] = t.value;
  if (t.dataset.ann) S.draft._ann[t.dataset.ann] = t.value;
  if (t.dataset.linklabel !== undefined) S.draft.liens[+t.dataset.linklabel].label = t.value;
  if (t.tagName === 'TEXTAREA') autosize(t);
});

$app.addEventListener('change', async (e) => {
  const t = e.target;
  if (t.dataset.fname) {
    const f = D().folders.find((x) => x.id === t.dataset.fname);
    const v = t.value.trim();
    if (f && v && v !== f.name) { f.name = v; await Store.save(); toast('Dossier renommé'); }
    else if (f) t.value = f.name;
  }
});

$app.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  const t = e.target;
  if (t.id === 'tagIn') {
    e.preventDefault();
    addTagTo(S.draft.tags, t.value);
    render();
    document.getElementById('tagIn').focus();
  } else if (t.id === 'newFolder') {
    e.preventDefault();
    const id = ensureFolder(t.value);
    if (id && !S.draft.dossiers.includes(id)) S.draft.dossiers.push(id);
    render();
  } else if (t.id === 'newFolderMgr') {
    e.preventDefault();
    addFolderFromManager();
  } else if (t.id === 'qaName') {
    e.preventDefault();
    document.getElementById('qaLine').focus();
  } else if (t.id === 'qaLine') {
    e.preventDefault();
    quickSave(false);
  } else if (t.id === 'q' || t.dataset.fname) {
    t.blur();
  }
});

// Clavier physique (pratique pour tester sur Mac)
document.addEventListener('keydown', (e) => {
  if (S.screen !== 'pad') return;
  if (/^\d$/.test(e.key)) padPress(e.key);
  else if (e.key === 'Backspace') padPress('del');
});

async function addFolderFromManager() {
  const inp = document.getElementById('newFolderMgr');
  if (!inp || !inp.value.trim()) return;
  ensureFolder(inp.value);
  render();
  toast('Dossier ajouté');
  await Store.save();
}

photoInput.addEventListener('change', async () => {
  const f = photoInput.files[0];
  photoInput.value = '';
  if (!f || !S.draft) return;
  try {
    const blob = await resizeImage(f);
    if (S.draft._photoURL) URL.revokeObjectURL(S.draft._photoURL);
    S.draft._photoBlob = blob;
    S.draft._photoURL = URL.createObjectURL(blob);
    render();
  } catch (err) {
    alert('Impossible de lire cette image.');
  }
});

// ============ 5. Anniversaires (Calendrier) et sauvegardes ============
async function shareFile(name, type, content) {
  const file = new File([content], name, { type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; }
    catch (err) { if (err.name === 'AbortError') return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  return true;
}

function buildIcs() {
  const icsEsc = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  const ymd = (dt) => `${dt.getUTCFullYear()}${pad2(dt.getUTCMonth() + 1)}${pad2(dt.getUTCDate())}`;
  const now = new Date();
  const stamp = `${ymd(now)}T${pad2(now.getUTCHours())}${pad2(now.getUTCMinutes())}${pad2(now.getUTCSeconds())}Z`;
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mnemé//FR', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Anniversaires Mnémé'];
  let n = 0;
  for (const p of D().people) {
    const a = p.anniv;
    if (!a || !a.d || !a.m) continue;
    const leapDay = a.m === 2 && a.d === 29;
    const y = leapDay ? 2000 : (a.y || 2000);
    const start = new Date(Date.UTC(y, a.m - 1, a.d));
    const end = new Date(start.getTime() + 864e5);
    const title = `Anniversaire de ${fullName(p)}`;
    L.push('BEGIN:VEVENT', `UID:${p.id}@mneme`, `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${ymd(start)}`, `DTEND;VALUE=DATE:${ymd(end)}`,
      leapDay ? 'RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=-1' : 'RRULE:FREQ=YEARLY',
      `SUMMARY:${icsEsc(title)}`, 'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEsc(title)}`, 'TRIGGER:PT9H', 'END:VALARM',
      'END:VEVENT');
    n++;
  }
  L.push('END:VCALENDAR');
  return { text: L.join('\r\n') + '\r\n', n };
}

async function exportIcs() {
  const { text, n } = buildIcs();
  if (!n) { alert('Aucune fiche n\u2019a encore de date d\u2019anniversaire.'); return; }
  await shareFile('anniversaires-mneme.ics', 'text/calendar', text);
}

async function doBackup() {
  const content = await Store.makeBackup();
  const ok = await shareFile(`mneme-sauvegarde-${todayISO()}.json`, 'application/json', content);
  if (!ok) return;
  D().lastBackup = Date.now();
  await Store.save();
  render();
  toast('Sauvegarde créée');
}

restoreInput.addEventListener('change', async () => {
  const f = restoreInput.files[0];
  restoreInput.value = '';
  if (!f) return;
  let obj;
  try { obj = JSON.parse(await f.text()); } catch (err) { obj = null; }
  if (!obj || obj.app !== 'mneme') { alert('Ce fichier n\u2019est pas une sauvegarde Mnémé.'); return; }
  const toSettings = () => { S.pad = null; S.screen = 'settings'; render(); };
  openPad({
    title: 'Code de la sauvegarde',
    sub: 'Le code que tu avais au moment de la sauvegarde.',
    cancel: toSettings,
    onComplete: async (code) => {
      padBusy('Déchiffrement…');
      const payload = await Store.openBackup(obj, code);
      if (!payload) { S.pad.sub = 'Le code que tu avais au moment de la sauvegarde.'; return padError('Code incorrect'); }
      const n = (payload.db.people || []).length;
      if (!confirm(`Remplacer tes ${D().people.length} fiches actuelles par les ${n} fiches de la sauvegarde ?`)) return toSettings();
      await Store.applyBackup(payload);
      S.pad = null; S.query = ''; S.folder = null; S.homeScroll = 0;
      goHome();
      toast('Sauvegarde restaurée');
    }
  });
});

function changeCode() {
  const toSettings = () => { S.pad = null; S.screen = 'settings'; render(); };
  openPad({
    title: 'Code actuel', sub: 'Entre ton code actuel.', cancel: toSettings,
    onComplete: async (c) => {
      padBusy('Vérification…');
      if (!(await Store.checkCode(c))) { S.pad.sub = 'Entre ton code actuel.'; return padError('Code incorrect'); }
      const askNew = (msg = '') => openPad({
        title: 'Nouveau code', sub: 'Choisis 6 chiffres.', msg, cancel: toSettings,
        onComplete: (n1) => openPad({
          title: 'Confirme le nouveau code', sub: 'Retape le même code.', cancel: toSettings,
          onComplete: async (n2) => {
            if (n1 !== n2) return askNew('Les deux codes ne correspondent pas.');
            padBusy('Rechiffrement des fiches…');
            await Store.changeCode(n2);
            toSettings();
            toast('Code modifié');
          }
        })
      });
      askNew();
    }
  });
}

// ============ Démarrage ============
async function boot() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if (!window.crypto || !crypto.subtle || !window.indexedDB) {
    $app.innerHTML = '<div class="screen"><p class="empty">Ce navigateur ne permet pas de faire fonctionner Mnémé. Ouvre-la depuis son adresse https dans Safari.</p></div>';
    return;
  }
  (await Store.hasVault()) ? showUnlock() : showSetup();
}
boot();
