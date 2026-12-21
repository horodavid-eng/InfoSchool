'use strict';
/* InfoSchool — js/main.js (version « supabase-api »).
   Les ÉTABLISSEMENTS viennent de Supabase (voir js/supabase.js). Comptes, profils,
   annonces et demandes d’inscription restent SIMULÉS (données locales) pour l’instant.
   ATTENTION : la connexion et les droits ci-dessous SIMULENT un vrai système.
   Tout contrôle fait en JavaScript/localStorage peut être contourné : la vraie
   sécurité devra être faite côté serveur (authentification + autorisations). */

/* ========== 1. UTILITAIRES ========== */
const CATS = ['Informations générales', 'Examens et évaluations', 'Inscriptions', 'Emploi du temps', 'Événements', 'Résultats', 'Communiqués importants'];
const TYPES = ['École primaire', 'Collège', 'Lycée', 'Université', 'Institut'];
const LEVELS = ['Tous', 'CM2', '3ème', 'Tle A', 'Tle C', 'Tle D', 'L1 RSI', 'L2 RSI'];

// Crée un élément DOM. Les textes passent par append() => jamais interprétés comme du HTML (anti-XSS).
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  kids.flat().forEach(c => { if (c !== null && c !== undefined && c !== false) e.append(c); });
  return e;
}
const fmt = d => new Date(d).toLocaleDateString('fr-FR');
const newId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const initials = n => n.split(' ').filter(w => w.length > 2).slice(0, 2).map(w => w[0].toUpperCase()).join('') || 'IS';
const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

function toast(msg) {
  const t = h('div', { class: 'toast', role: 'status' }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), 2600);
}
function openModal(title, body, buttons) {
  const d = h('dialog', { class: 'modal' }, h('h2', {}, title), body, h('div', { class: 'row', style: 'margin-top:14px' }, buttons));
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
  return d;
}
function confirmBox(title, text, onYes) {
  const d = openModal(title, h('p', {}, text), [
    h('button', { class: 'btn', onclick: () => { d.close(); onYes(); } }, 'Confirmer'),
    h('button', { class: 'btn alt', onclick: () => d.close() }, 'Annuler')
  ]);
}

/* ========== 2. STOCKAGE (localStorage) ========== */
const KEY = 'infoschool_demo_v2';
const SEED = {
  session: null,
  schools: [
    { id: 's1', name: 'Université Horizon d’Abidjan', type: 'Université', city: 'Abidjan', commune: 'Cocody', desc: 'Université pluridisciplinaire avec une filière Réseaux et Sécurité Informatique (RSI).' },
    { id: 's2', name: 'Lycée Moderne de Cocody-Angré', type: 'Lycée', city: 'Abidjan', commune: 'Cocody', desc: 'Lycée général de la seconde à la terminale, séries A, C et D.' },
    { id: 's3', name: 'Collège Les Lauréats d’Abobo', type: 'Collège', city: 'Abidjan', commune: 'Abobo', desc: 'Collège de la 6ème à la 3ème, tourné vers la réussite au BEPC.' },
    { id: 's4', name: 'École Primaire Les Pionniers', type: 'École primaire', city: 'Abidjan', commune: 'Marcory', desc: 'École primaire du CP1 au CM2, avec éveil au numérique.' },
    { id: 's5', name: 'Institut Numérique de Bouaké', type: 'Institut', city: 'Bouaké', desc: 'Centre de formation aux métiers du numérique : réseaux, développement et cybersécurité.' },
    { id: 's6', name: 'Collège Moderne de San-Pédro', type: 'Collège', city: 'San-Pédro', desc: 'Collège public de la région du Bas-Sassandra.' }
  ],
  users: [
    { id: 'u1', name: 'Admin Démo', role: 'admin', schoolId: null, level: null, active: true },
    { id: 'u2', name: 'Mme Koné Aminata (enseignante)', role: 'teacher', schoolId: 's1', level: null, active: true },
    { id: 'u3', name: 'M. Kouassi Yao (enseignant)', role: 'teacher', schoolId: 's2', level: null, active: true },
    { id: 'u4', name: 'Aya Kouadio (étudiante L1 RSI)', role: 'student', schoolId: 's1', level: 'L1 RSI', active: true },
    { id: 'u5', name: 'Serge Kouamé (élève de Tle D)', role: 'student', schoolId: 's2', level: 'Tle D', active: true }
  ],
  posts: [
    { id: 'p1', schoolId: 's1', title: 'Inscriptions ouvertes pour la rentrée 2027', content: 'Les inscriptions en Licence 1 sont ouvertes jusqu’au 30 juin. Pièces à fournir : relevé de notes du BAC, extrait d’acte de naissance et 4 photos d’identité. Frais d’inscription : 50 000 FCFA.', cat: 'Inscriptions', vis: 'public', target: 'Tous', authorId: 'u2', date: '2026-12-10', archived: false },
    { id: 'p2', schoolId: 's1', title: 'Examen de réseaux — salle A12', content: 'L’examen de réseaux du semestre 1 aura lieu en salle A12 à 8 h. Présentez-vous avec votre carte d’étudiant.', cat: 'Examens et évaluations', vis: 'reserved', target: 'L1 RSI', authorId: 'u2', date: '2026-12-05', archived: false },
    { id: 'p3', schoolId: 's1', title: 'Journée portes ouvertes', content: 'Venez découvrir les filières et les laboratoires, et rencontrer les enseignants, samedi à partir de 9 h.', cat: 'Événements', vis: 'public', target: 'Tous', authorId: 'u2', date: '2026-12-08', archived: false },
    { id: 'p4', schoolId: 's1', title: 'Fermeture exceptionnelle de la bibliothèque', content: 'La bibliothèque sera fermée vendredi pour travaux. Réouverture lundi à 8 h.', cat: 'Communiqués importants', vis: 'reserved', target: 'Tous', authorId: 'u2', date: '2026-12-10', archived: false },
    { id: 'p5', schoolId: 's2', title: 'Compositions du 1er trimestre', content: 'Les compositions du 1er trimestre auront lieu du 15 au 19 décembre. Les listes de salles sont affichées dans la cour.', cat: 'Examens et évaluations', vis: 'reserved', target: 'Tle D', authorId: 'u3', date: '2026-12-02', archived: false },
    { id: 'p6', schoolId: 's2', title: 'Rencontre parents-professeurs', content: 'La rencontre trimestrielle avec les parents d’élèves se tiendra samedi de 8 h 30 à 12 h dans la cour du lycée.', cat: 'Événements', vis: 'public', target: 'Tous', authorId: 'u3', date: '2026-11-28', archived: false },
    { id: 'p7', schoolId: 's3', title: 'Dépôt des dossiers du BEPC', content: 'Les élèves de 3ème doivent déposer leur dossier d’inscription au BEPC avant le 20 janvier auprès du secrétariat. Frais : 5 000 FCFA.', cat: 'Inscriptions', vis: 'public', target: '3ème', authorId: 'u3', date: '2026-12-01', archived: false },
    { id: 'p8', schoolId: 's4', title: 'Inscriptions au CEPE', content: 'Les parents des élèves de CM2 sont invités à fournir l’extrait de naissance de leur enfant avant le 15 janvier.', cat: 'Inscriptions', vis: 'public', target: 'CM2', authorId: 'u3', date: '2026-12-03', archived: false },
    { id: 'p9', schoolId: 's4', title: 'Fête de fin de trimestre et remise des bulletins', content: 'Les parents sont conviés à la cérémonie de fin de trimestre, suivie de la remise des bulletins, vendredi à 10 h.', cat: 'Événements', vis: 'public', target: 'Tous', authorId: 'u3', date: '2026-12-05', archived: false },
    { id: 'p10', schoolId: 's5', title: 'Emploi du temps du trimestre', content: 'Le nouvel emploi du temps est disponible au secrétariat et sur le tableau d’affichage.', cat: 'Emploi du temps', vis: 'public', target: 'Tous', authorId: 'u3', date: '2026-11-25', archived: false },
    { id: 'p11', schoolId: 's6', title: 'Résultats du concours d’entrée en 6ème', content: 'La liste des admis est affichée à l’entrée du collège. Les inscriptions des admis ouvrent lundi.', cat: 'Résultats', vis: 'public', target: 'Tous', authorId: 'u3', date: '2026-12-09', archived: false }
  ],
  requests: [
    { id: 'r1', name: 'Lycée Moderne de Korhogo', type: 'Lycée', city: 'Korhogo' },
    { id: 'r2', name: 'École Primaire Publique Le Baobab', type: 'École primaire', city: 'San-Pédro' }
  ],
  log: [{ d: '2026-12-10T09:00:00Z', t: 'Plateforme initialisée avec des données de démonstration' }]
};
const Store = {
  data: null,
  load() {
    try { this.data = JSON.parse(localStorage.getItem(KEY)); } catch (e) { this.data = null; }
    if (!this.data || !Array.isArray(this.data.schools)) this.data = JSON.parse(JSON.stringify(SEED));
  },
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (e) { /* stockage indisponible */ } },
  reset() { try { localStorage.removeItem(KEY); } catch (e) { /* ignoré */ } this.load(); },
  log(text) { this.data.log.unshift({ d: new Date().toISOString(), t: text }); this.data.log = this.data.log.slice(0, 30); }
};

/* ========== 3. UTILISATEURS (simulation de connexion) ========== */
const Auth = {
  user() { return Store.data.users.find(u => u.id === Store.data.session && u.active) || null; },
  login(id) {
    const u = Store.data.users.find(x => x.id === id);
    if (!u || !u.active) return false;
    Store.data.session = id; Store.log(u.name + ' s’est connecté(e) (démo)'); Store.save(); return true;
  },
  logout() { Store.data.session = null; Store.save(); }
};
const ROLE_LABEL = { admin: 'Super administrateur', teacher: 'Enseignant autorisé', student: 'Élève / étudiant' };

/* ========== 4. ÉTABLISSEMENTS ========== */
const Schools = {
  get: id => Store.data.schools.find(s => s.id === id)
};

/* ========== 5. ANNONCES ========== */
const Posts = {
  // Règle de visibilité (SIMULÉE côté navigateur — à refaire côté serveur plus tard)
  canSee(p, u) {
    if (p.archived) return !!u && (u.role === 'admin' || u.id === p.authorId);
    if (p.vis === 'public') return true;
    if (!u) return false;
    if (u.role === 'admin') return true;
    if (u.schoolId !== p.schoolId) return false;
    return u.role === 'teacher' || p.target === 'Tous' || p.target === u.level;
  },
  list({ schoolId, cat, q } = {}) {
    const u = Auth.user();
    return Store.data.posts
      .filter(p => Posts.canSee(p, u) && (!schoolId || p.schoolId === schoolId) && (!cat || p.cat === cat) && (!q || norm(p.title + ' ' + p.content).includes(norm(q))))
      .sort((a, b) => b.date.localeCompare(a.date));
  },
  validate(f) {
    const errors = [];
    if (f.title.trim().length < 3) errors.push('Le titre doit contenir au moins 3 caractères.');
    if (f.title.length > 100) errors.push('Le titre est limité à 100 caractères.');
    if (f.content.trim().length < 10) errors.push('Le contenu doit contenir au moins 10 caractères.');
    if (!CATS.includes(f.cat)) errors.push('Catégorie invalide.');
    if (!['public', 'reserved'].includes(f.vis)) errors.push('Visibilité invalide.');
    if (!LEVELS.includes(f.target)) errors.push('Public cible invalide.');
    return errors;
  },
  save(f, editId) {
    const u = Auth.user();
    if (!u || u.role !== 'teacher') return; // un enseignant publie TOUJOURS dans son établissement
    if (editId) {
      const p = Store.data.posts.find(x => x.id === editId);
      if (!p || p.authorId !== u.id) return; // seulement ses propres annonces
      Object.assign(p, { title: f.title.trim(), content: f.content.trim(), cat: f.cat, vis: f.vis, target: f.target });
      Store.log(u.name + ' a modifié « ' + p.title + ' »');
    } else {
      Store.data.posts.push({ id: newId('p'), schoolId: u.schoolId, title: f.title.trim(), content: f.content.trim(), cat: f.cat, vis: f.vis, target: f.target, authorId: u.id, date: new Date().toISOString().slice(0, 10), archived: false });
      Store.log(u.name + ' a publié « ' + f.title.trim() + ' »');
    }
    Store.save();
  },
  archive(id) {
    const u = Auth.user();
    const p = Store.data.posts.find(x => x.id === id);
    if (!u || !p || p.authorId !== u.id) return;
    p.archived = true; Store.log(u.name + ' a archivé « ' + p.title + ' »'); Store.save();
  }
};

/* ========== 6. AFFICHAGE : composants ========== */
/* ========== 6a. ÉTABLISSEMENTS : données réelles (Supabase) ========== */
// Les établissements des pages publiques viennent UNIQUEMENT de la table « schools ».
// Si la connexion échoue, on affiche une erreur claire : jamais de données fictives de remplacement.
const SchoolsStore = { status: 'idle', items: [], error: null, loadedAt: 0, promise: null, listeners: new Set() };
function notifySchools() { SchoolsStore.listeners.forEach(fn => { try { fn(); } catch (e) { console.error(e); } }); }
function normalizeSchool(row) {
  return {
    id: String(row.id), name: String(row.name || 'Établissement sans nom'), sigle: row.sigle ? String(row.sigle) : '',
    type: row.type ? String(row.type) : 'Établissement', location: row.location ? String(row.location) : '',
    description: row.description ? String(row.description) : '', createdAt: row.created_at || ''
  };
}
// Charge (ou recharge) la liste. Les vues s’abonnent avec SchoolsStore.listeners pour se redessiner.
function loadSchools(force) {
  const S = SchoolsStore;
  if (S.promise) return S.promise;
  if (!force && S.status === 'ready' && Date.now() - S.loadedAt < 60000) return Promise.resolve();
  if (S.status !== 'ready') { S.status = 'loading'; S.error = null; notifySchools(); }
  const api = window.InfoSchoolAPI;
  const request = api ? api.listSchools() : Promise.reject(new Error('Le fichier js/supabase.js n’a pas été chargé.'));
  S.promise = request
    .then(rows => { S.items = rows.map(normalizeSchool); S.status = 'ready'; S.error = null; S.loadedAt = Date.now(); })
    .catch(err => { console.error('Supabase :', err); if (S.status !== 'ready') { S.status = 'error'; S.error = err; } })
    .then(() => { S.promise = null; notifySchools(); });
  return S.promise;
}
function friendlyError(err) {
  const msg = err && err.message ? String(err.message) : String(err || '');
  const code = err && err.code ? String(err.code) : '';
  if ((err && err.name === 'AbortError') || /abort/i.test(msg)) return 'Le serveur met trop de temps à répondre. Vérifiez votre connexion puis réessayez.';
  if (!navigator.onLine) return 'Vous semblez hors ligne. Vérifiez votre connexion Internet puis réessayez.';
  if (code === '42501' || /permission denied|row-level security/i.test(msg)) return 'La lecture de la table « schools » est refusée : il faut autoriser la lecture publique (politique RLS) dans Supabase.';
  if (code === 'PGRST205' || /could not find the table|does not exist/i.test(msg)) return 'La table « schools » est introuvable dans Supabase.';
  if (/invalid api key|apikey/i.test(msg)) return 'La clé publique Supabase est refusée. Vérifiez-la dans js/supabase.js.';
  if (/failed to fetch|network|load failed|bibliothèque|supabase\.js/i.test(msg)) return 'Impossible de joindre Supabase. Vérifiez votre connexion puis réessayez.';
  return 'Une erreur est survenue pendant la lecture des établissements.';
}
// Un établissement peut venir de Supabase (location, description) ou de la démo locale (commune, city, desc).
function schoolInfo(s) {
  return {
    name: s.name, sigle: s.sigle || '', type: s.type || 'Établissement',
    location: s.location !== undefined ? s.location : [s.commune, s.city].filter(Boolean).join(', '),
    description: s.description !== undefined ? s.description : (s.desc || '')
  };
}
function loadingCard() {
  return h('div', { class: 'card state', role: 'status', 'aria-live': 'polite' }, h('div', { class: 'spinner', 'aria-hidden': 'true' }),
    h('h3', {}, 'Chargement des établissements…'), h('p', { class: 'meta' }, 'Connexion à la base de données en cours.'));
}
function errorCard() {
  const err = SchoolsStore.error;
  return h('div', { class: 'card state error', role: 'alert' }, h('h3', {}, 'Impossible de charger les établissements'),
    h('p', {}, friendlyError(err)), err && err.message ? h('p', { class: 'detail' }, 'Détail technique : ' + err.message) : null,
    h('button', { class: 'btn sm', onclick: () => loadSchools(true) }, 'Réessayer'));
}
function emptyCard() {
  return h('div', { class: 'card state' }, h('h3', {}, 'Aucun établissement pour le moment'),
    h('p', {}, 'Les établissements apparaîtront ici dès qu’ils seront enregistrés.'),
    h('p', { class: 'detail' }, 'Info développeur : si la table « schools » contient déjà des lignes, vérifiez qu’une politique de lecture publique (RLS) existe dans Supabase.'));
}
// Contenu d’une liste d’établissements selon l’état du chargement (chargement, erreur, vide ou cartes).
function schoolsContent(items) {
  const S = SchoolsStore;
  if (S.status === 'error') return [errorCard()];
  if (S.status !== 'ready') return [loadingCard()];
  return items.length ? items.map(schoolCard) : [emptyCard()];
}

const State = { q: '', type: '', city: '' /* localisation */, cat: '', pq: '' };

function postCard(p, actions) {
  const s = Schools.get(p.schoolId);
  return h('article', { class: 'card post' + (p.vis === 'reserved' ? ' res' : '') + (p.cat === 'Communiqués importants' ? ' important' : '') },
    h('div', { class: 'row' },
      h('span', { class: 'badge ' + (p.vis === 'public' ? 'pub' : 'res') }, p.vis === 'public' ? '🌍 Publique' : '🔒 Réservée' + (p.target !== 'Tous' ? ' · ' + p.target : '')),
      h('span', { class: 'badge' }, p.cat), p.cat === 'Communiqués importants' ? h('span', { class: 'badge imp' }, '⚠️ Important') : null, p.archived ? h('span', { class: 'badge' }, 'Archivée') : null, !p.archived && Date.now() - new Date(p.date) < 7 * 864e5 ? h('span', { class: 'badge new' }, '🆕 Nouveau') : null),
    h('h3', {}, p.title),
    h('p', {}, p.content),
    h('p', { class: 'meta' }, (s ? s.name : '?') + ' · ' + fmt(p.date)),
    h('div', { class: 'row' }, actions, p.vis === 'public' && !p.archived ? h('a', { class: 'btn sm alt', target: '_blank', rel: 'noopener', href: 'https://wa.me/?text=' + encodeURIComponent(p.title + ' — ' + (s ? s.name : '') + ' ' + location.href.split('#')[0]) }, '📲 WhatsApp') : null));
}
function schoolCard(s) {
  const i = schoolInfo(s);
  return h('article', { class: 'card' },
    h('div', { class: 'row', style: 'flex-wrap:nowrap' },
      h('div', { class: 'avatar', 'aria-hidden': 'true' }, initials(i.name)),
      h('div', {}, h('h3', {}, i.name), h('div', { class: 'row', style: 'gap:6px;margin-top:4px' }, h('span', { class: 'badge' }, i.type), i.sigle ? h('span', { class: 'badge' }, i.sigle) : null))),
    i.location ? h('p', { class: 'meta' }, '📍 ' + i.location) : null,
    h('p', { class: 'meta', style: 'flex:1' }, i.description),
    h('a', { class: 'btn sm', href: '#etab-' + encodeURIComponent(s.id) }, 'Consulter l’espace'));
}
function searchBox(value, placeholder, onInput) {
  const i = h('input', { type: 'search', placeholder, value, 'aria-label': placeholder, class: 'search' });
  i.addEventListener('input', () => onInput(i.value));
  return i;
}
function chips(options, current, onPick, allLabel) {
  return h('div', { class: 'chips' }, ['', ...options].map(o =>
    h('button', { class: 'chip' + (o === current ? ' on' : ''), onclick: () => onPick(o) }, o || allLabel)));
}
// Zone liste rafraîchie à chaque frappe sans perdre le focus du champ de recherche
function liveList(container, build) { container.replaceChildren(...build()); }

/* ========== 7. VUES (pages) ========== */
function pageHead(title, sub) { return h('section', { class: 'pagehead' }, h('h1', {}, title), h('p', {}, sub)); }
const Views = {
  home() {
    const S = SchoolsStore, latestZone = h('div', { class: 'grid' }), statSchools = h('b', {}, '…');
    const paint = () => { statSchools.textContent = S.status === 'ready' ? String(S.items.length) : '—'; latestZone.replaceChildren(...schoolsContent(S.items.slice(0, 3))); };
    const pub = Store.data.posts.filter(p => p.vis === 'public' && !p.archived).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
    const box = searchBox('', 'Rechercher un établissement…', v => { State.q = v; });
    box.addEventListener('keydown', e => { if (e.key === 'Enter') location.hash = '#etablissements'; });
    S.listeners.add(paint); paint(); loadSchools();
    return h('div', {},
      h('section', { class: 'hero' }, h('div', { class: 'hero-grid' },
        h('div', {},
          h('span', { class: 'tag' }, 'Plateforme éducative de Côte d’Ivoire 🇨🇮'),
          h('h1', {}, 'Restez informé de toute l’actualité de votre établissement.'),
          h('p', {}, 'InfoSchool réunit les annonces des écoles, collèges, lycées, universités et instituts de Côte d’Ivoire. Les enseignants autorisés publient, les élèves consultent une information fiable, sans rien manquer.'),
          h('div', { class: 'hero-search' }, box, h('a', { class: 'btn warn', href: '#etablissements' }, 'Rechercher'))),
        h('div', { class: 'hero-card' }, h('h3', {}, 'La plateforme en un coup d’œil'),
          h('div', { class: 'mini' }, [[statSchools, 'Établissements actifs'], [Store.data.posts.filter(p => !p.archived).length, 'Annonces publiées'], ['2', 'Niveaux de visibilité'], ['3', 'Espaces : admin, prof, élève']].map(([n, l]) => h('div', {}, n instanceof Node ? n : h('b', {}, String(n)), h('span', {}, l))))))),
      h('h2', {}, 'Derniers établissements ajoutés'), latestZone,
      h('h2', {}, 'Dernières annonces publiques'), h('div', { class: 'grid' }, pub.map(p => postCard(p))),
      h('h2', {}, 'Pourquoi InfoSchool ?'),
      h('div', { class: 'grid' },
        [['📌', 'Un seul endroit', 'Toutes les annonces centralisées.'], ['🔒', 'Visibilité maîtrisée', 'Annonces publiques ou réservées à un public ciblé.'], ['📱', 'Pensé mobile', 'Lisible sur téléphone, tablette et ordinateur.']]
          .map(([i, t, d]) => h('div', { class: 'card' }, h('h3', {}, i + ' ' + t), h('p', {}, d)))));
  },
  schools() {
    const S = SchoolsStore;
    const list = h('div', { class: 'grid' }), chipZone = h('div');
    const sel = h('select', { 'aria-label': 'Filtrer par localisation' });
    const typesPresent = () => { const p = [...new Set(S.items.map(s => s.type))]; return [...TYPES.filter(t => p.includes(t)), ...p.filter(t => !TYPES.includes(t)).sort((a, b) => a.localeCompare(b, 'fr'))]; };
    const showResults = () => {
      const q = norm(State.q.trim());
      const r = S.items.filter(s => (!State.type || s.type === State.type) && (!State.city || s.location === State.city) && (!q || norm([s.name, s.sigle, s.location].join(' ')).includes(q)))
        .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
      list.replaceChildren(...(r.length ? r.map(schoolCard) : [h('p', {}, 'Aucun établissement trouvé.')]));
    };
    const paint = () => {
      if (S.status !== 'ready' || !S.items.length) { list.replaceChildren(...schoolsContent(S.items)); chipZone.replaceChildren(); sel.hidden = true; return; }
      const places = [...new Set(S.items.map(s => s.location).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
      if (State.city && !places.includes(State.city)) State.city = '';
      if (State.type && !typesPresent().includes(State.type)) State.type = '';
      sel.replaceChildren(h('option', { value: '' }, 'Toutes les localisations'), ...places.map(c => h('option', { value: c }, c)));
      sel.value = State.city; sel.hidden = places.length < 2;
      chipZone.replaceChildren(chips(typesPresent(), State.type, t => { State.type = t; paint(); }, 'Tous'));
      showResults();
    };
    sel.addEventListener('change', () => { State.city = sel.value; showResults(); });
    S.listeners.add(paint); paint(); loadSchools();
    return h('div', {}, pageHead('Établissements', 'Trouvez votre école, collège, lycée, université ou institut en Côte d’Ivoire.'),
      h('div', { class: 'row' }, searchBox(State.q, 'Nom, sigle ou localisation…', v => { State.q = v; if (S.status === 'ready' && S.items.length) showResults(); }), sel), chipZone, list);
  },
  school(rawId) {
    let id = rawId; try { id = decodeURIComponent(rawId); } catch (e) { /* identifiant utilisé tel quel */ }
    const S = SchoolsStore, box = h('div');
    const paint = () => {
      const demo = Schools.get(id); // établissements de démonstration (annonces fictives, pas encore connectées)
      const s = demo || S.items.find(x => x.id === id);
      if (!s) {
        box.replaceChildren(...(S.status === 'ready' ? [h('div', { class: 'card state' }, h('h3', {}, 'Établissement introuvable'), h('p', {}, 'Cet établissement n’existe pas ou n’est plus disponible.'), h('a', { class: 'btn sm', href: '#etablissements' }, 'Retour aux établissements'))] : schoolsContent([])));
        return;
      }
      const i = schoolInfo(s), list = h('div', { class: 'grid' }), chipZone = h('div');
      const refresh = () => {
        liveList(list, () => { const r = Posts.list({ schoolId: id, cat: State.cat, q: State.pq }); return r.length ? r.map(p => postCard(p)) : [h('p', {}, demo ? 'Aucune annonce visible.' : 'Les annonces de cet établissement seront bientôt disponibles.')]; });
        chipZone.replaceChildren(chips(CATS, State.cat, c => { State.cat = c; refresh(); }, 'Toutes'));
      };
      refresh();
      box.replaceChildren(...[
        h('div', { class: 'row' }, h('div', { class: 'avatar' }, initials(i.name)), h('div', {}, h('h1', { style: 'margin:0' }, i.name), h('p', { class: 'meta', style: 'margin:0' }, i.type + (i.location ? ' · 📍 ' + i.location : '')))),
        h('p', {}, i.description),
        !Auth.user() ? h('p', { class: 'notice' }, 'Vous voyez uniquement les annonces publiques. ', h('a', { href: '#connexion' }, 'Connectez-vous'), ' pour les annonces réservées.') : null,
        searchBox(State.pq, 'Rechercher une annonce…', v => { State.pq = v; refresh(); }), chipZone, list].filter(Boolean));
    };
    S.listeners.add(paint); paint(); loadSchools();
    return box;
  },
  announcements() {
    const list = h('div', { class: 'grid' }), chipZone = h('div');
    const refresh = () => {
      liveList(list, () => { const r = Posts.list({ cat: State.cat, q: State.pq }); return r.length ? r.map(p => postCard(p)) : [h('p', {}, 'Aucune annonce visible.')]; });
      chipZone.replaceChildren(chips(CATS, State.cat, c => { State.cat = c; refresh(); }, 'Toutes'));
    };
    refresh();
    return h('div', {}, pageHead('Annonces', 'Toutes les annonces auxquelles vous avez accès.'), searchBox(State.pq, 'Rechercher une annonce…', v => { State.pq = v; refresh(); }), chipZone, list);
  },
  about() {
    return h('div', {}, pageHead('À propos', 'Toute l’information de votre établissement, au même endroit.'),
      h('p', {}, 'InfoSchool est une plateforme conçue pour simplifier la communication entre les établissements et leurs apprenants en Côte d’Ivoire : primaire (CEPE), collège (BEPC), lycée (BAC), universités et instituts.'),
      h('p', {}, 'Une question, une suggestion ou un établissement à référencer ? Écrivez-nous à : ', h('a', { href: 'mailto:contact.infoschool.support@gmail.com' }, 'contact.infoschool.support@gmail.com'), '.'),
      h('p', { class: 'notice' }, 'Espace de démonstration : la connexion et les annonces locales sont actuellement simulées dans votre navigateur en attendant la mise en ligne complète de l’authentification.'),
      h('button', { class: 'btn alt', onclick: () => confirmBox('Réinitialiser', 'Remettre les données locales à zéro ?', () => { Store.reset(); toast('Données réinitialisées'); render(); }) }, 'Réinitialiser les données locales'));
  },
  login() {
    return h('div', {}, pageHead('Connexion de démonstration', 'Choisissez un compte fictif pour tester chaque espace.'),
      h('p', { class: 'notice' }, '⚠️ Aucun mot de passe : choisissez simplement un compte fictif. Ce n’est PAS une authentification sécurisée.'),
      h('div', { class: 'grid' }, Store.data.users.map(u => h('div', { class: 'card' },
        h('h3', {}, u.name), h('p', { class: 'meta' }, ROLE_LABEL[u.role] + (u.schoolId ? ' · ' + Schools.get(u.schoolId).name : '')),
        u.active ? h('button', { class: 'btn sm', onclick: () => { Auth.login(u.id); toast('Connecté : ' + u.name); location.hash = '#espace'; } }, 'Entrer') : h('span', { class: 'badge res' }, 'Compte désactivé')))));
  },
  notFound() { return h('div', {}, h('h1', {}, 'Page introuvable'), h('a', { class: 'btn', href: '#accueil' }, 'Retour à l’accueil')); },

  /* ----- Tableaux de bord ----- */
  space() {
    const u = Auth.user();
    if (!u) { location.hash = '#connexion'; return h('div'); }
    return { admin: Views.admin, teacher: Views.teacher, student: Views.student }[u.role](u);
  },
  admin() {
    const d = Store.data;
    const stat = (n, l) => h('div', { class: 'card stat' }, h('b', {}, String(n)), h('span', {}, l));
    return h('div', {}, h('h1', {}, 'Tableau de bord — Super administrateur'),
      h('div', { class: 'stats' }, stat(d.schools.length, 'Établissements'), stat(d.users.length, 'Utilisateurs fictifs'), stat(d.posts.filter(p => !p.archived).length, 'Annonces publiées'), stat(d.requests.length, 'Demandes en attente')),
      h('h2', {}, 'Demandes d’inscription'),
      d.requests.length ? h('div', { class: 'grid' }, d.requests.map(r => h('div', { class: 'card' }, h('h3', {}, r.name), h('p', { class: 'meta' }, r.type + ' · ' + r.city),
        h('div', { class: 'row' },
          h('button', { class: 'btn sm', onclick: () => { d.schools.push({ id: newId('s'), name: r.name, type: r.type, city: r.city, desc: 'Établissement récemment validé sur InfoSchool.' }); d.requests = d.requests.filter(x => x.id !== r.id); Store.log('Demande validée : ' + r.name); Store.save(); toast('Établissement validé'); render(); } }, 'Valider'),
          h('button', { class: 'btn sm warn', onclick: () => confirmBox('Refuser', 'Refuser la demande de ' + r.name + ' ?', () => { d.requests = d.requests.filter(x => x.id !== r.id); Store.log('Demande refusée : ' + r.name); Store.save(); toast('Demande refusée'); render(); }) }, 'Refuser'))))) : h('p', {}, 'Aucune demande en attente.'),
      h('h2', {}, 'Établissements'), h('div', { class: 'grid' }, d.schools.map(schoolCard)),
      h('h2', {}, 'Comptes de démonstration'),
      h('div', { class: 'grid' }, d.users.map(u => h('div', { class: 'card' }, h('h3', {}, u.name), h('p', { class: 'meta' }, ROLE_LABEL[u.role]),
        u.role === 'admin' ? null : h('button', { class: 'btn sm alt', onclick: () => { u.active = !u.active; Store.log('Compte ' + (u.active ? 'activé' : 'désactivé') + ' : ' + u.name); Store.save(); render(); } }, u.active ? 'Désactiver' : 'Activer')))),
      h('h2', {}, 'Historique des activités (simulé)'), h('ul', { class: 'log' }, d.log.map(l => h('li', {}, fmt(l.d) + ' — ' + l.t))));
  },
  teacher(u) {
    const s = Schools.get(u.schoolId);
    const mine = Store.data.posts.filter(p => p.schoolId === u.schoolId && !p.archived).sort((a, b) => b.date.localeCompare(a.date));
    return h('div', {}, h('h1', {}, 'Espace enseignant'),
      h('p', {}, 'Établissement de rattachement : ', h('b', {}, s.name), ' (non modifiable)'),
      h('button', { class: 'btn', onclick: () => Views.postForm(null) }, '➕ Nouvelle annonce'),
      h('h2', {}, 'Annonces de l’établissement'),
      h('div', { class: 'grid' }, mine.map(p => postCard(p, p.authorId === u.id ? [
        h('button', { class: 'btn sm alt', onclick: () => Views.postForm(p) }, 'Modifier'),
        h('button', { class: 'btn sm warn', onclick: () => confirmBox('Archiver', 'Archiver « ' + p.title + ' » ?', () => { Posts.archive(p.id); toast('Annonce archivée'); render(); }) }, 'Archiver')] : null))));
  },
  postForm(p) {
    const f = { title: h('input', { maxlength: '100', value: p ? p.title : '' }), content: h('textarea', { rows: '5' }), cat: h('select'), vis: h('select'), target: h('select') };
    f.content.value = p ? p.content : '';
    CATS.forEach(c => f.cat.append(h('option', { value: c }, c)));
    f.vis.append(h('option', { value: 'public' }, 'Publique (visible par tous)'), h('option', { value: 'reserved' }, 'Réservée (membres autorisés)'));
    LEVELS.forEach(l => f.target.append(h('option', { value: l }, l)));
    if (p) { f.cat.value = p.cat; f.vis.value = p.vis; f.target.value = p.target; }
    const errBox = h('div', { class: 'err', role: 'alert' }), preview = h('div');
    const read = () => ({ title: f.title.value, content: f.content.value, cat: f.cat.value, vis: f.vis.value, target: f.target.value });
    const body = h('div', {}, h('label', {}, 'Titre'), f.title, h('label', {}, 'Contenu'), f.content, h('label', {}, 'Catégorie'), f.cat, h('label', {}, 'Visibilité'), f.vis, h('label', {}, 'Public cible'), f.target,
      h('p', { class: 'meta' }, 'La date de publication est ajoutée automatiquement.'), errBox, preview);
    const d = openModal(p ? 'Modifier l’annonce' : 'Nouvelle annonce', body, [
      h('button', { class: 'btn alt', onclick: () => { const v = read(); preview.replaceChildren(postCard({ ...v, id: 'x', schoolId: Auth.user().schoolId, date: new Date().toISOString().slice(0, 10) })); } }, 'Prévisualiser'),
      h('button', { class: 'btn', onclick: () => { const v = read(), errs = Posts.validate(v); errBox.replaceChildren(...errs.map(e => h('div', {}, e))); if (errs.length) return; Posts.save(v, p ? p.id : null); d.close(); toast(p ? 'Annonce modifiée' : 'Annonce publiée'); render(); } }, 'Publier'),
      h('button', { class: 'btn alt', onclick: () => d.close() }, 'Annuler')]);
  },
  student(u) {
    const list = h('div', { class: 'grid' }), chipZone = h('div');
    const refresh = () => {
      liveList(list, () => { const r = Posts.list({ cat: State.cat, q: State.pq }).filter(p => p.vis === 'public' || p.schoolId === u.schoolId); return r.length ? r.map(p => postCard(p)) : [h('p', {}, 'Aucune annonce.')]; });
      chipZone.replaceChildren(chips(CATS, State.cat, c => { State.cat = c; refresh(); }, 'Toutes'));
    };
    refresh();
    const s = Schools.get(u.schoolId);
    return h('div', {}, h('h1', {}, 'Bonjour, ' + u.name),
      h('div', { class: 'card' }, h('h3', {}, 'Mon profil'), h('p', {}, 'Établissement : ' + s.name), h('p', {}, 'Niveau : ' + u.level), h('p', { class: 'meta' }, ROLE_LABEL[u.role])),
      h('h2', {}, 'Mes annonces'), searchBox(State.pq, 'Rechercher une annonce…', v => { State.pq = v; refresh(); }), chipZone, list);
  }
};

/* ========== 8. NAVIGATION ========== */
const app = document.getElementById('app'), nav = document.getElementById('nav'), menuBtn = document.getElementById('menuBtn');

function renderNav(route) {
  const u = Auth.user();
  const link = (hash, label, key) => h('a', { href: hash, class: route === key ? 'on' : '' }, label);
  nav.replaceChildren(link('#accueil', 'Accueil', ''), link('#etablissements', 'Établissements', 'etablissements'), link('#annonces', 'Annonces', 'annonces'), link('#apropos', 'À propos', 'apropos'),
    u ? h('a', { href: '#espace', class: 'pill', title: 'Mon espace' }, h('i', {}, ROLE_LABEL[u.role]), u.name.split(' (')[0]) : document.createDocumentFragment(),
    u ? h('button', { onclick: () => { Auth.logout(); toast('Déconnecté'); location.hash = '#accueil'; render(); } }, 'Déconnexion') : h('a', { href: '#connexion', class: 'cta' }, 'Connexion'));
}
function render() {
  SchoolsStore.listeners.clear(); // les anciennes vues n’écoutent plus les chargements
  let route = location.hash.replace(/^#/, ''), arg;
  if (route.startsWith('etab-')) { arg = route.slice(5); route = 'etab'; }
  if (route === 'accueil') route = '';
  const pages = { '': Views.home, etablissements: Views.schools, annonces: Views.announcements, apropos: Views.about, connexion: Views.login, espace: Views.space, etab: () => Views.school(arg) };
  renderNav(route);
  nav.classList.remove('open'); menuBtn.setAttribute('aria-expanded', 'false');
  try { app.replaceChildren((pages[route] || Views.notFound)()); } catch (e) { console.error(e); app.replaceChildren(h('p', { class: 'notice' }, 'Une erreur est survenue.')); }
  window.scrollTo(0, 0);
}
menuBtn.addEventListener('click', () => { const o = nav.classList.toggle('open'); menuBtn.setAttribute('aria-expanded', String(o)); });
window.addEventListener('hashchange', () => { State.cat = ''; State.pq = ''; render(); });
Store.load();
render();
