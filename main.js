'use strict';
/* InfoSchool — main.js
   - Établissements et authentification (connexion, inscription, profil) : Supabase.
   - Annonces et gestion des demandes locales : stockées localement jusqu'à la
     migration complète des tables announcements / pending_requests.
   - Anti-XSS : tous les textes passent par append() (jamais innerHTML non fiable). */

/* ========== 1. CONSTANTES & UTILITAIRES ========== */
const CATS = ['Informations générales', 'Examens et évaluations', 'Inscriptions', 'Emploi du temps', 'Événements', 'Résultats', 'Communiqués importants'];
const TYPES = ['École primaire', 'Collège', 'Lycée', 'Université', 'Institut'];
const LEVELS_BY_CYCLE = {
  'École primaire': ['CP1', 'CP2', 'CE1', 'CE2', 'CM1', 'CM2'],
  'Collège': ['6ème', '5ème', '4ème', '3ème'],
  'Lycée': ['2nde A', '2nde C', '1ère A', '1ère C', '1ère D', 'Tle A', 'Tle C', 'Tle D'],
  'Université': ['Licence 1 (L1)', 'Licence 2 (L2)', 'Licence 3 (L3)', 'Master 1 (M1)', 'Master 2 (M2)'],
  'Institut': ['1ère année', '2ème année', '3ème année', 'Formation continue']
};
const TARGET_LEVELS = ['Tous', 'CM2', '3ème', 'Tle A', 'Tle C', 'Tle D', 'L1', 'L1 RSI', 'L2 RSI'];
const ROLE_LABEL = { admin: 'Administrateur', teacher: 'Enseignant', student: 'Élève / étudiant' };

function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== null && v !== undefined && v !== false) e.setAttribute(k, v);
  }
  kids.flat().forEach(c => { if (c !== null && c !== undefined && c !== false) e.append(c); });
  return e;
}
const fmt = d => new Date(d).toLocaleDateString('fr-FR');
const newId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const initials = n => n.split(' ').filter(w => w.length > 2).slice(0, 2).map(w => w[0].toUpperCase()).join('') || 'IS';
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

function toast(msg) {
  const t = h('div', { class: 'toast', role: 'status' }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), 3000);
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

/* ========== 2. DONNÉES LOCALES (ANNONCES EN ATTENTE DE MIGRATION SQL) ========== */
const KEY = 'infoschool_data_v3';
const SEED = {
  schools: [
    { id: 's1', name: 'Université Horizon d’Abidjan', type: 'Université', city: 'Abidjan', commune: 'Cocody', desc: 'Université pluridisciplinaire.' },
    { id: 's2', name: 'Lycée Moderne de Cocody-Angré', type: 'Lycée', city: 'Abidjan', commune: 'Cocody', desc: 'Lycée général de la seconde à la terminale, séries A, C et D.' },
    { id: 's3', name: 'Collège Les Lauréats d’Abobo', type: 'Collège', city: 'Abidjan', commune: 'Abobo', desc: 'Collège de la 6ème à la 3ème, préparant au BEPC.' },
    { id: 's4', name: 'École Primaire Les Pionniers', type: 'École primaire', city: 'Abidjan', commune: 'Marcory', desc: 'École primaire du CP1 au CM2.' },
    { id: 's5', name: 'Institut Numérique de Bouaké', type: 'Institut', city: 'Bouaké', desc: 'Centre de formation aux métiers du numérique.' },
    { id: 's6', name: 'Collège Moderne de San-Pédro', type: 'Collège', city: 'San-Pédro', desc: 'Collège public de la région du Bas-Sassandra.' }
  ],
  posts: [
    { id: 'p1', schoolId: 's1', title: 'Inscriptions ouvertes pour la rentrée 2027', content: 'Les inscriptions en Licence 1 sont ouvertes jusqu’au 30 juin. Pièces à fournir : relevé de notes du BAC, extrait d’acte de naissance et 4 photos d’identité.', cat: 'Inscriptions', vis: 'public', target: 'Tous', authorId: 'local-1', date: '2026-12-10', archived: false },
    { id: 'p3', schoolId: 's1', title: 'Journée portes ouvertes', content: 'Venez découvrir les filières et les laboratoires, et rencontrer les enseignants, samedi à partir de 9 h.', cat: 'Événements', vis: 'public', target: 'Tous', authorId: 'local-1', date: '2026-12-08', archived: false },
    { id: 'p6', schoolId: 's2', title: 'Rencontre parents-professeurs', content: 'La rencontre trimestrielle avec les parents d’élèves se tiendra samedi de 8 h 30 à 12 h dans la cour du lycée.', cat: 'Événements', vis: 'public', target: 'Tous', authorId: 'local-2', date: '2026-11-28', archived: false },
    { id: 'p7', schoolId: 's3', title: 'Dépôt des dossiers du BEPC', content: 'Les élèves de 3ème doivent déposer leur dossier d’inscription au BEPC avant le 20 janvier auprès du secrétariat.', cat: 'Inscriptions', vis: 'public', target: '3ème', authorId: 'local-2', date: '2026-12-01', archived: false },
    { id: 'p8', schoolId: 's4', title: 'Inscriptions au CEPE', content: 'Les parents des élèves de CM2 sont invités à fournir l’extrait de naissance de leur enfant avant le 15 janvier.', cat: 'Inscriptions', vis: 'public', target: 'CM2', authorId: 'local-2', date: '2026-12-03', archived: false },
    { id: 'p9', schoolId: 's4', title: 'Fête de fin de trimestre et remise des bulletins', content: 'Les parents sont conviés à la cérémonie de fin de trimestre, suivie de la remise des bulletins, vendredi à 10 h.', cat: 'Événements', vis: 'public', target: 'Tous', authorId: 'local-2', date: '2026-12-05', archived: false },
    { id: 'p10', schoolId: 's5', title: 'Emploi du temps du trimestre', content: 'Le nouvel emploi du temps est disponible au secrétariat et sur le tableau d’affichage.', cat: 'Emploi du temps', vis: 'public', target: 'Tous', authorId: 'local-2', date: '2026-11-25', archived: false },
    { id: 'p11', schoolId: 's6', title: 'Résultats du concours d’entrée en 6ème', content: 'La liste des admis est affichée à l’entrée du collège. Les inscriptions des admis ouvrent lundi.', cat: 'Résultats', vis: 'public', target: 'Tous', authorId: 'local-2', date: '2026-12-09', archived: false }
  ],
  requests: [],
  log: []
};

const Store = {
  data: null,
  load() {
    try { this.data = JSON.parse(localStorage.getItem(KEY)); } catch (e) { this.data = null; }
    if (!this.data || !Array.isArray(this.data.posts)) this.data = JSON.parse(JSON.stringify(SEED));
  },
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (e) { /* stockage indisponible */ } },
  log(text) {
    this.data.log.unshift({ d: new Date().toISOString(), t: text });
    this.data.log = this.data.log.slice(0, 30);
  }
};

/* ========== 3. AUTHENTIFICATION SUPABASE ========== */
const AuthState = {
  ready: false,
  session: null,
  profile: null,
  error: null
};

const Auth = {
  user() {
    if (!AuthState.session || !AuthState.session.user) return null;
    const u = AuthState.session.user;
    const p = AuthState.profile;
    const meta = u.user_metadata || {};
    return {
      id: u.id,
      email: u.email || (p && p.email) || '',
      name: (p && p.full_name) || meta.full_name || (u.email ? u.email.split('@')[0] : 'Utilisateur'),
      phone: (p && p.phone) || meta.phone || '',
      role: (p && p.role) || 'student',
      cycle: (p && p.cycle) || meta.cycle || '',
      schoolId: (p && p.school_id) || meta.school_id || null,
      schoolName: (p && p.school_name) || meta.school_name || '',
      level: (p && p.level) || meta.level || '',
      specialty: (p && p.specialty) || meta.specialty || '',
      active: p ? p.active !== false : true
    };
  },
  async refresh() {
    const api = window.InfoSchoolAPI;
    if (!api) { AuthState.ready = true; return; }
    try {
      const session = await api.getSession();
      AuthState.session = session;
      if (session && session.user) {
        try {
          AuthState.profile = await api.getMyProfile(session.user.id);
        } catch (err) {
          console.warn('Profil Supabase non chargé :', err);
          AuthState.profile = null;
        }
      } else {
        AuthState.profile = null;
      }
      AuthState.error = null;
    } catch (err) {
      AuthState.error = err;
      AuthState.session = null;
      AuthState.profile = null;
    } finally {
      AuthState.ready = true;
    }
  },
  async logout() {
    const api = window.InfoSchoolAPI;
    if (api) await api.signOut();
    AuthState.session = null;
    AuthState.profile = null;
  }
};

function friendlyAuthError(err) {
  const msg = err && err.message ? String(err.message) : String(err || '');
  if (/invalid login credentials/i.test(msg)) return 'Adresse e-mail ou mot de passe incorrect.';
  if (/email not confirmed/i.test(msg)) return 'Votre adresse e-mail n’est pas encore confirmée. Vérifiez votre boîte mail.';
  if (/user already registered|already been registered/i.test(msg)) return 'Un compte existe déjà avec cette adresse e-mail.';
  if (/password should be at least/i.test(msg)) return 'Le mot de passe doit contenir au moins 6 caractères.';
  if (/rate limit/i.test(msg)) return 'Trop de tentatives. Patientez quelques instants avant de réessayer.';
  if (/unable to validate email/i.test(msg)) return 'Adresse e-mail invalide.';
  if (/failed to fetch|network/i.test(msg)) return 'Connexion impossible. Vérifiez votre accès Internet.';
  if (/profiles/i.test(msg)) return 'La table « profiles » n’est pas encore configurée dans Supabase.';
  return msg || 'Une erreur est survenue. Veuillez réessayer.';
}

/* ========== 4. ÉTABLISSEMENTS (SUPABASE) ========== */
const SchoolsStore = { status: 'idle', items: [], error: null, loadedAt: 0, promise: null, listeners: new Set() };
function notifySchools() { SchoolsStore.listeners.forEach(fn => { try { fn(); } catch (e) { console.error(e); } }); }
function normalizeSchool(row) {
  return {
    id: String(row.id), name: String(row.name || 'Établissement sans nom'), sigle: row.sigle ? String(row.sigle) : '',
    type: row.type ? String(row.type) : 'Établissement', location: row.location ? String(row.location) : '',
    description: row.description ? String(row.description) : '', createdAt: row.created_at || ''
  };
}
function loadSchools(force) {
  const S = SchoolsStore;
  if (S.promise) return S.promise;
  if (!force && S.status === 'ready' && Date.now() - S.loadedAt < 60000) return Promise.resolve();
  if (S.status !== 'ready') { S.status = 'loading'; S.error = null; notifySchools(); }
  const api = window.InfoSchoolAPI;
  const request = api ? api.listSchools() : Promise.reject(new Error('Le fichier supabase.js n’a pas été chargé.'));
  S.promise = request
    .then(rows => { S.items = rows.map(normalizeSchool); S.status = 'ready'; S.error = null; S.loadedAt = Date.now(); })
    .catch(err => { console.error('Supabase :', err); if (S.status !== 'ready') { S.status = 'error'; S.error = err; } })
    .then(() => { S.promise = null; notifySchools(); });
  return S.promise;
}

const Schools = {
  get(id) {
    return SchoolsStore.items.find(s => s.id === id) || Store.data.schools.find(s => s.id === id) || null;
  }
};

function friendlyError(err) {
  const msg = err && err.message ? String(err.message) : String(err || '');
  const code = err && err.code ? String(err.code) : '';
  if ((err && err.name === 'AbortError') || /abort/i.test(msg)) return 'Le serveur met trop de temps à répondre. Vérifiez votre connexion puis réessayez.';
  if (!navigator.onLine) return 'Vous semblez hors ligne. Vérifiez votre connexion Internet puis réessayez.';
  if (code === '42501' || /permission denied|row-level security/i.test(msg)) return 'Accès refusé à la liste des établissements.';
  if (code === 'PGRST205' || /could not find the table|does not exist/i.test(msg)) return 'La liste des établissements n’est pas encore disponible.';
  if (/invalid api key|apikey/i.test(msg)) return 'Configuration de connexion invalide.';
  if (/failed to fetch|network|load failed/i.test(msg)) return 'Impossible de joindre le serveur. Vérifiez votre connexion puis réessayez.';
  return 'Une erreur est survenue pendant le chargement des établissements.';
}

function schoolInfo(s) {
  return {
    name: s.name, sigle: s.sigle || '', type: s.type || 'Établissement',
    location: s.location !== undefined ? s.location : [s.commune, s.city].filter(Boolean).join(', '),
    description: s.description !== undefined ? s.description : (s.desc || '')
  };
}

function loadingCard() {
  return h('div', { class: 'card state', role: 'status', 'aria-live': 'polite' },
    h('div', { class: 'spinner', 'aria-hidden': 'true' }),
    h('h3', {}, 'Chargement des établissements…'),
    h('p', { class: 'meta' }, 'Connexion en cours.'));
}
function errorCard() {
  return h('div', { class: 'card state error', role: 'alert' },
    h('h3', {}, 'Impossible de charger les établissements'),
    h('p', {}, friendlyError(SchoolsStore.error)),
    h('button', { class: 'btn sm', onclick: () => loadSchools(true) }, 'Réessayer'));
}
function emptyCard() {
  return h('div', { class: 'card state' },
    h('h3', {}, 'Aucun établissement pour le moment'),
    h('p', {}, 'Les établissements apparaîtront ici dès qu’ils seront enregistrés.'));
}
function schoolsContent(items) {
  const S = SchoolsStore;
  if (S.status === 'error') return [errorCard()];
  if (S.status !== 'ready') return [loadingCard()];
  return items.length ? items.map(schoolCard) : [emptyCard()];
}

/* ========== 5. ANNONCES ========== */
const Posts = {
  canSee(p, u) {
    if (p.archived) return !!u && (u.role === 'admin' || u.id === p.authorId);
    if (p.vis === 'public') return true;
    if (!u) return false;
    if (u.role === 'admin') return true;
    if (u.schoolId && u.schoolId !== p.schoolId) return false;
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
    if (!TARGET_LEVELS.includes(f.target)) errors.push('Public cible invalide.');
    return errors;
  },
  save(f, editId) {
    const u = Auth.user();
    if (!u || (u.role !== 'teacher' && u.role !== 'admin')) return;
    if (editId) {
      const p = Store.data.posts.find(x => x.id === editId);
      if (!p || (p.authorId !== u.id && u.role !== 'admin')) return;
      Object.assign(p, { title: f.title.trim(), content: f.content.trim(), cat: f.cat, vis: f.vis, target: f.target });
      Store.log(u.name + ' a modifié « ' + p.title + ' »');
    } else {
      Store.data.posts.push({ id: newId('p'), schoolId: u.schoolId || 's1', title: f.title.trim(), content: f.content.trim(), cat: f.cat, vis: f.vis, target: f.target, authorId: u.id, date: new Date().toISOString().slice(0, 10), archived: false });
      Store.log(u.name + ' a publié « ' + f.title.trim() + ' »');
    }
    Store.save();
  },
  archive(id) {
    const u = Auth.user();
    const p = Store.data.posts.find(x => x.id === id);
    if (!u || !p || (p.authorId !== u.id && u.role !== 'admin')) return;
    p.archived = true; Store.log(u.name + ' a archivé « ' + p.title + ' »'); Store.save();
  }
};

/* ========== 6. COMPOSANTS D'AFFICHAGE ========== */
const State = { q: '', type: '', city: '', cat: '', pq: '' };

function postCard(p, actions) {
  const s = Schools.get(p.schoolId);
  return h('article', { class: 'card post' + (p.vis === 'reserved' ? ' res' : '') + (p.cat === 'Communiqués importants' ? ' important' : '') },
    h('div', { class: 'row' },
      h('span', { class: 'badge ' + (p.vis === 'public' ? 'pub' : 'res') }, p.vis === 'public' ? 'Publique' : 'Réservée' + (p.target !== 'Tous' ? ' · ' + p.target : '')),
      h('span', { class: 'badge' }, p.cat),
      p.cat === 'Communiqués importants' ? h('span', { class: 'badge imp' }, 'Important') : null,
      p.archived ? h('span', { class: 'badge' }, 'Archivée') : null,
      !p.archived && Date.now() - new Date(p.date) < 7 * 864e5 ? h('span', { class: 'badge new' }, 'Nouveau') : null),
    h('h3', {}, p.title),
    h('p', {}, p.content),
    h('p', { class: 'meta' }, (s ? s.name : 'Établissement') + ' · ' + fmt(p.date)),
    h('div', { class: 'row' }, actions, p.vis === 'public' && !p.archived ? h('a', { class: 'btn sm alt', target: '_blank', rel: 'noopener', href: 'https://wa.me/?text=' + encodeURIComponent(p.title + ' — ' + (s ? s.name : '') + ' ' + location.href.split('#')[0]) }, 'Partager sur WhatsApp') : null));
}

function schoolCard(s) {
  const i = schoolInfo(s);
  return h('article', { class: 'card' },
    h('div', { class: 'row', style: 'flex-wrap:nowrap' },
      h('div', { class: 'avatar', 'aria-hidden': 'true' }, initials(i.name)),
      h('div', {}, h('h3', {}, i.name), h('div', { class: 'row', style: 'gap:6px;margin-top:4px' }, h('span', { class: 'badge' }, i.type), i.sigle ? h('span', { class: 'badge' }, i.sigle) : null))),
    i.location ? h('p', { class: 'meta' }, i.location) : null,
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
    h('button', { type: 'button', class: 'chip' + (o === current ? ' on' : ''), onclick: () => onPick(o) }, o || allLabel)));
}
function liveList(container, build) { container.replaceChildren(...build()); }
function pageHead(title, sub) { return h('section', { class: 'pagehead' }, h('h1', {}, title), h('p', {}, sub)); }

function passwordInput(id, placeholder, autocomplete) {
  const input = h('input', { id, type: 'password', placeholder, autocomplete, minlength: '6', required: 'required' });
  const btn = h('button', {
    type: 'button', class: 'pw-toggle',
    onclick: () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.textContent = show ? 'Masquer' : 'Afficher';
    }
  }, 'Afficher');
  return { input, node: h('div', { class: 'pw-row' }, input, btn) };
}

/* ========== 7. VUES (PAGES) ========== */
const Views = {
  home() {
    const S = SchoolsStore, latestZone = h('div', { class: 'grid' }), statSchools = h('b', {}, '…');
    const paint = () => {
      statSchools.textContent = S.status === 'ready' ? String(S.items.length) : '—';
      latestZone.replaceChildren(...schoolsContent(S.items.slice(0, 3)));
    };
    const pub = Store.data.posts.filter(p => p.vis === 'public' && !p.archived).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
    const box = searchBox('', 'Rechercher un établissement…', v => { State.q = v; });
    box.addEventListener('keydown', e => { if (e.key === 'Enter') location.hash = '#etablissements'; });
    S.listeners.add(paint); paint(); loadSchools();
    return h('div', {},
      h('section', { class: 'hero' }, h('div', { class: 'hero-grid' },
        h('div', {},
          h('span', { class: 'tag' }, 'Plateforme éducative de Côte d’Ivoire 🇨🇮'),
          h('h1', {}, 'Restez informé de toute l’actualité de votre établissement.'),
          h('p', {}, 'InfoSchool réunit les annonces officielles des écoles, collèges, lycées, universités et instituts. Les enseignants publient, les élèves et étudiants consultent une information fiable au même endroit.'),
          h('div', { class: 'hero-search' }, box, h('a', { class: 'btn warn', href: '#etablissements' }, 'Rechercher'))),
        h('div', { class: 'hero-card' }, h('h3', {}, 'La plateforme en un coup d’œil'),
          h('div', { class: 'mini' }, [[statSchools, 'Établissements actifs'], [Store.data.posts.filter(p => !p.archived).length, 'Annonces publiées'], ['2', 'Niveaux de visibilité'], ['3', 'Espaces dédiés']].map(([n, l]) => h('div', {}, n instanceof Node ? n : h('b', {}, String(n)), h('span', {}, l))))))),
      h('h2', {}, 'Derniers établissements ajoutés'), latestZone,
      h('h2', {}, 'Dernières annonces publiques'), h('div', { class: 'grid' }, pub.map(p => postCard(p))),
      h('h2', {}, 'Pourquoi InfoSchool ?'),
      h('div', { class: 'grid' },
        [['Un seul endroit', 'Toutes les annonces d’examen, d’inscription et d’emploi du temps centralisées.'],
         ['Visibilité maîtrisée', 'Annonces publiques accessibles à tous ou réservées aux membres autorisés.'],
         ['Pensé mobile', 'Consultation rapide et claire sur téléphone, tablette et ordinateur.']]
          .map(([t, d]) => h('div', { class: 'card' }, h('h3', {}, t), h('p', {}, d)))));
  },

  schools() {
    const S = SchoolsStore;
    const list = h('div', { class: 'grid' }), chipZone = h('div');
    const sel = h('select', { 'aria-label': 'Filtrer par localisation' });
    const typesPresent = () => {
      const p = [...new Set(S.items.map(s => s.type))];
      return [...TYPES.filter(t => p.includes(t)), ...p.filter(t => !TYPES.includes(t)).sort((a, b) => a.localeCompare(b, 'fr'))];
    };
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
    let id = rawId; try { id = decodeURIComponent(rawId); } catch (e) { /* inchangé */ }
    const S = SchoolsStore, box = h('div');
    const paint = () => {
      const s = S.items.find(x => x.id === id) || Store.data.schools.find(x => x.id === id);
      if (!s) {
        box.replaceChildren(...(S.status === 'ready'
          ? [h('div', { class: 'card state' }, h('h3', {}, 'Établissement introuvable'), h('p', {}, 'Cet établissement n’existe pas ou n’est plus disponible.'), h('a', { class: 'btn sm', href: '#etablissements' }, 'Retour aux établissements'))]
          : schoolsContent([])));
        return;
      }
      const i = schoolInfo(s), list = h('div', { class: 'grid' }), chipZone = h('div');
      const refresh = () => {
        liveList(list, () => {
          const r = Posts.list({ schoolId: id, cat: State.cat, q: State.pq });
          return r.length ? r.map(p => postCard(p)) : [h('p', {}, 'Aucune annonce publiée pour le moment dans cet établissement.')];
        });
        chipZone.replaceChildren(chips(CATS, State.cat, c => { State.cat = c; refresh(); }, 'Toutes'));
      };
      refresh();
      box.replaceChildren(...[
        h('div', { class: 'row' }, h('div', { class: 'avatar' }, initials(i.name)), h('div', {}, h('h1', { style: 'margin:0' }, i.name), h('p', { class: 'meta', style: 'margin:0' }, i.type + (i.location ? ' · ' + i.location : '')))),
        h('p', {}, i.description),
        !Auth.user() ? h('p', { class: 'notice' }, 'Vous consultez les annonces publiques. ', h('a', { href: '#connexion' }, 'Connectez-vous'), ' pour accéder aux annonces réservées.') : null,
        searchBox(State.pq, 'Rechercher une annonce…', v => { State.pq = v; refresh(); }), chipZone, list].filter(Boolean));
    };
    S.listeners.add(paint); paint(); loadSchools();
    return box;
  },

  announcements() {
    const list = h('div', { class: 'grid' }), chipZone = h('div');
    const refresh = () => {
      liveList(list, () => {
        const r = Posts.list({ cat: State.cat, q: State.pq });
        return r.length ? r.map(p => postCard(p)) : [h('p', {}, 'Aucune annonce disponible.')];
      });
      chipZone.replaceChildren(chips(CATS, State.cat, c => { State.cat = c; refresh(); }, 'Toutes'));
    };
    refresh();
    return h('div', {}, pageHead('Annonces', 'Toutes les annonces auxquelles vous avez accès.'), searchBox(State.pq, 'Rechercher une annonce…', v => { State.pq = v; refresh(); }), chipZone, list);
  },

  about() {
    return h('div', {}, pageHead('À propos', 'Toute l’information de votre établissement, au même endroit.'),
      h('div', { class: 'grid' },
        h('div', { class: 'card' },
          h('h3', {}, 'Notre mission'),
          h('p', {}, 'InfoSchool simplifie la communication entre les établissements et leurs apprenants en Côte d’Ivoire : primaire (CEPE), collège (BEPC), lycée (BAC), universités et instituts.')),
        h('div', { class: 'card' },
          h('h3', {}, 'Une info claire et fiable'),
          h('p', {}, 'Chaque établissement dispose d’un espace dédié distinguant les annonces publiques (ouvertes à tous) des annonces réservées aux classes concernées.')),
        h('div', { class: 'card' },
          h('h3', {}, 'Nous contacter'),
          h('p', {}, 'Une question, une suggestion ou un établissement à référencer ? Écrivez-nous à : ', h('a', { href: 'mailto:contact.infoschool.support@gmail.com' }, 'contact.infoschool.support@gmail.com'), '.'))));
  },

  /* ----- Connexion réelle (Supabase Auth) ----- */
  login() {
    if (Auth.user()) { location.hash = '#espace'; return h('div'); }
    const emailInput = h('input', { id: 'login-email', type: 'email', placeholder: 'exemple@gmail.com', autocomplete: 'email', required: 'required' });
    const pw = passwordInput('login-password', 'Votre mot de passe', 'current-password');
    const msgBox = h('div');
    const submitBtn = h('button', { type: 'submit', class: 'btn', style: 'width:100%;margin-top:14px' }, 'Se connecter');

    const form = h('form', {
      onsubmit: async e => {
        e.preventDefault();
        msgBox.replaceChildren();
        const email = emailInput.value.trim();
        const password = pw.input.value;
        if (!email || !password) {
          msgBox.append(h('p', { class: 'err', role: 'alert' }, 'Veuillez remplir votre adresse e-mail et votre mot de passe.'));
          return;
        }
        submitBtn.disabled = true; submitBtn.textContent = 'Connexion…';
        try {
          await window.InfoSchoolAPI.signIn(email, password);
          await Auth.refresh();
          toast('Connexion réussie');
          location.hash = '#espace';
        } catch (err) {
          msgBox.append(h('p', { class: 'err', role: 'alert' }, friendlyAuthError(err)));
        } finally {
          submitBtn.disabled = false; submitBtn.textContent = 'Se connecter';
        }
      }
    },
      h('label', { for: 'login-email' }, 'Adresse e-mail'), emailInput,
      h('label', { for: 'login-password' }, 'Mot de passe'), pw.node,
      msgBox, submitBtn,
      h('p', { class: 'auth-switch' }, 'Pas encore de compte ? ', h('a', { href: '#inscription' }, 'Créer un compte')));

    return h('div', { class: 'auth-wrap' },
      pageHead('Connexion', 'Accédez à votre espace InfoSchool avec votre adresse e-mail.'),
      h('div', { class: 'card' },
        h('div', { class: 'auth-tabs' },
          h('a', { class: 'auth-tab on', href: '#connexion' }, 'Connexion'),
          h('a', { class: 'auth-tab', href: '#inscription' }, 'Créer un compte')),
        form));
  },

  /* ----- Création de compte réelle (Supabase Auth) ----- */
  register() {
    if (Auth.user()) { location.hash = '#espace'; return h('div'); }
    const S = SchoolsStore;

    const nameInput = h('input', { id: 'reg-name', type: 'text', placeholder: 'Ex. Kouadio Jean-Marc', autocomplete: 'name', required: 'required' });
    const emailInput = h('input', { id: 'reg-email', type: 'email', placeholder: 'exemple@gmail.com', autocomplete: 'email', required: 'required' });
    const phoneInput = h('input', { id: 'reg-phone', type: 'tel', placeholder: '+225 07 00 00 00 00', autocomplete: 'tel' });
    const cycleSelect = h('select', { id: 'reg-cycle', required: 'required' },
      h('option', { value: '' }, 'Choisissez votre cycle…'),
      ...TYPES.map(t => h('option', { value: t }, t)));
    const schoolSelect = h('select', { id: 'reg-school', required: 'required' });
    const customSchoolWrap = h('div', { style: 'display:none' });
    const customSchoolInput = h('input', { id: 'reg-school-custom', type: 'text', placeholder: 'Nom de votre établissement' });
    customSchoolWrap.append(h('label', { for: 'reg-school-custom' }, 'Nom de votre établissement'), customSchoolInput);

    const levelSelect = h('select', { id: 'reg-level', required: 'required' },
      h('option', { value: '' }, 'Choisissez d’abord un cycle'));
    const specialtyWrap = h('div', { style: 'display:none' });
    const specialtyInput = h('input', { id: 'reg-specialty', type: 'text', placeholder: 'Ex. RSI, Génie logiciel, Comptabilité…' });
    specialtyWrap.append(h('label', { for: 'reg-specialty' }, 'Filière / Spécialité (optionnel)'), specialtyInput);

    const pw1 = passwordInput('reg-pw1', 'Minimum 6 caractères', 'new-password');
    const pw2 = passwordInput('reg-pw2', 'Confirmez le mot de passe', 'new-password');
    const msgBox = h('div');
    const submitBtn = h('button', { type: 'submit', class: 'btn', style: 'width:100%;margin-top:14px' }, 'Créer mon compte');

    function populateSchools() {
      const cycle = cycleSelect.value;
      const list = S.items.filter(s => !cycle || s.type === cycle);
      const opts = [h('option', { value: '' }, S.status === 'loading' ? 'Chargement des établissements…' : 'Choisissez votre établissement…')];
      list.forEach(s => opts.push(h('option', { value: s.id }, s.name + (s.location ? ' (' + s.location + ')' : ''))));
      opts.push(h('option', { value: '__other__' }, 'Mon établissement n’est pas dans la liste'));
      schoolSelect.replaceChildren(...opts);
      customSchoolWrap.style.display = schoolSelect.value === '__other__' ? 'block' : 'none';
    }

    function populateLevels() {
      const cycle = cycleSelect.value;
      const levels = LEVELS_BY_CYCLE[cycle] || [];
      if (!levels.length) {
        levelSelect.replaceChildren(h('option', { value: '' }, 'Choisissez d’abord un cycle'));
        specialtyWrap.style.display = 'none';
        return;
      }
      levelSelect.replaceChildren(
        h('option', { value: '' }, 'Choisissez votre niveau…'),
        ...levels.map(l => h('option', { value: l }, l)));
      specialtyWrap.style.display = (cycle === 'Université' || cycle === 'Institut') ? 'block' : 'none';
    }

    cycleSelect.addEventListener('change', () => { populateSchools(); populateLevels(); });
    schoolSelect.addEventListener('change', () => {
      customSchoolWrap.style.display = schoolSelect.value === '__other__' ? 'block' : 'none';
    });

    S.listeners.add(populateSchools);
    populateSchools();
    loadSchools();

    const form = h('form', {
      onsubmit: async e => {
        e.preventDefault();
        msgBox.replaceChildren();
        const fullName = nameInput.value.trim();
        const email = emailInput.value.trim();
        const phone = phoneInput.value.trim();
        const cycle = cycleSelect.value;
        const selectedSchoolId = schoolSelect.value;
        const isOther = selectedSchoolId === '__other__';
        const chosenSchool = !isOther && selectedSchoolId ? S.items.find(x => x.id === selectedSchoolId) : null;
        const schoolName = isOther ? customSchoolInput.value.trim() : (chosenSchool ? chosenSchool.name : '');
        const level = levelSelect.value;
        const specialty = specialtyInput.value.trim();
        const p1 = pw1.input.value;
        const p2 = pw2.input.value;

        const errs = [];
        if (fullName.length < 2) errs.push('Veuillez indiquer votre nom complet.');
        if (!email || !email.includes('@')) errs.push('Veuillez indiquer une adresse e-mail valide.');
        if (!cycle) errs.push('Veuillez sélectionner votre cycle.');
        if (!schoolName) errs.push('Veuillez sélectionner ou saisir votre établissement.');
        if (!level) errs.push('Veuillez sélectionner votre niveau.');
        if (p1.length < 6) errs.push('Le mot de passe doit contenir au moins 6 caractères.');
        if (p1 !== p2) errs.push('Les deux mots de passe ne correspondent pas.');

        if (errs.length) {
          errs.forEach(t => msgBox.append(h('p', { class: 'err', role: 'alert' }, t)));
          return;
        }

        submitBtn.disabled = true; submitBtn.textContent = 'Création du compte…';
        try {
          const data = await window.InfoSchoolAPI.signUp(email, p1, {
            full_name: fullName,
            phone: phone || null,
            cycle,
            school_id: isOther ? null : selectedSchoolId,
            school_name: schoolName,
            level,
            specialty: specialty || null
          });
          if (data && data.session) {
            await Auth.refresh();
            toast('Compte créé avec succès');
            location.hash = '#espace';
          } else {
            msgBox.append(h('div', { class: 'ok-box', role: 'status' },
              h('b', {}, 'Compte créé ! '),
              'Un lien de confirmation vient d’être envoyé à ' + email + '. Ouvrez-le puis connectez-vous.'));
            form.reset();
            populateSchools();
            populateLevels();
          }
        } catch (err) {
          msgBox.append(h('p', { class: 'err', role: 'alert' }, friendlyAuthError(err)));
        } finally {
          submitBtn.disabled = false; submitBtn.textContent = 'Créer mon compte';
        }
      }
    },
      h('label', { for: 'reg-name' }, 'Nom complet'), nameInput,
      h('div', { class: 'form-grid' },
        h('div', {}, h('label', { for: 'reg-email' }, 'Adresse e-mail'), emailInput),
        h('div', {}, h('label', { for: 'reg-phone' }, 'Téléphone (optionnel)'), phoneInput)),
      h('p', { class: 'hint' }, 'L’adresse e-mail sert à la connexion et à la sécurité du compte.'),
      h('div', { class: 'form-grid' },
        h('div', {}, h('label', { for: 'reg-cycle' }, 'Cycle scolaire'), cycleSelect),
        h('div', {}, h('label', { for: 'reg-level' }, 'Niveau / Classe'), levelSelect)),
      h('label', { for: 'reg-school' }, 'Établissement'), schoolSelect,
      customSchoolWrap,
      specialtyWrap,
      h('label', { for: 'reg-pw1' }, 'Mot de passe'), pw1.node,
      h('label', { for: 'reg-pw2' }, 'Confirmer le mot de passe'), pw2.node,
      msgBox, submitBtn,
      h('p', { class: 'auth-switch' }, 'Vous avez déjà un compte ? ', h('a', { href: '#connexion' }, 'Se connecter')));

    return h('div', { class: 'auth-wrap' },
      pageHead('Créer un compte', 'Rejoignez InfoSchool pour suivre les annonces de votre établissement.'),
      h('div', { class: 'card' },
        h('div', { class: 'auth-tabs' },
          h('a', { class: 'auth-tab', href: '#connexion' }, 'Connexion'),
          h('a', { class: 'auth-tab on', href: '#inscription' }, 'Créer un compte')),
        form));
  },

  notFound() { return h('div', {}, h('h1', {}, 'Page introuvable'), h('a', { class: 'btn', href: '#accueil' }, 'Retour à l’accueil')); },

  /* ----- Espace personnel (selon le rôle du profil Supabase) ----- */
  space() {
    const u = Auth.user();
    if (!u) { location.hash = '#connexion'; return h('div'); }
    if (!u.active) {
      return h('div', { class: 'card state error' },
        h('h3', {}, 'Compte désactivé'),
        h('p', {}, 'Contactez l’équipe sur contact.infoschool.support@gmail.com pour plus d’informations.'));
    }
    if (u.role === 'admin') return Views.admin(u);
    if (u.role === 'teacher') return Views.teacher(u);
    return Views.student(u);
  },

  student(u) {
    const list = h('div', { class: 'grid' }), chipZone = h('div');
    const refresh = () => {
      liveList(list, () => {
        const r = Posts.list({ cat: State.cat, q: State.pq });
        return r.length ? r.map(p => postCard(p)) : [h('p', {}, 'Aucune annonce disponible pour le moment.')];
      });
      chipZone.replaceChildren(chips(CATS, State.cat, c => { State.cat = c; refresh(); }, 'Toutes'));
    };
    refresh();
    return h('div', {},
      pageHead('Bonjour, ' + u.name, 'Retrouvez votre profil et les annonces qui vous concernent.'),
      h('div', { class: 'card' },
        h('h3', {}, 'Mon profil'),
        h('div', { class: 'profile-grid' },
          h('div', { class: 'profile-item' }, h('span', {}, 'Établissement'), h('b', {}, u.schoolName || 'Non renseigné')),
          h('div', { class: 'profile-item' }, h('span', {}, 'Cycle'), h('b', {}, u.cycle || 'Non renseigné')),
          h('div', { class: 'profile-item' }, h('span', {}, 'Niveau'), h('b', {}, u.level || 'Non renseigné')),
          u.specialty ? h('div', { class: 'profile-item' }, h('span', {}, 'Filière'), h('b', {}, u.specialty)) : null,
          h('div', { class: 'profile-item' }, h('span', {}, 'E-mail'), h('b', {}, u.email)),
          u.phone ? h('div', { class: 'profile-item' }, h('span', {}, 'Téléphone'), h('b', {}, u.phone)) : null)),
      h('h2', {}, 'Mes annonces'),
      searchBox(State.pq, 'Rechercher une annonce…', v => { State.pq = v; refresh(); }),
      chipZone, list);
  },

  teacher(u) {
    const s = u.schoolId ? Schools.get(u.schoolId) : null;
    const schoolLabel = (s && s.name) || u.schoolName || 'Établissement assigné';
    const mine = Store.data.posts.filter(p => !p.archived && (!u.schoolId || p.schoolId === u.schoolId)).sort((a, b) => b.date.localeCompare(a.date));
    return h('div', {},
      pageHead('Espace enseignant', schoolLabel),
      h('button', { class: 'btn', onclick: () => Views.postForm(null) }, 'Nouvelle annonce'),
      h('h2', {}, 'Annonces publiées'),
      h('div', { class: 'grid' }, mine.map(p => postCard(p, p.authorId === u.id ? [
        h('button', { class: 'btn sm alt', onclick: () => Views.postForm(p) }, 'Modifier'),
        h('button', { class: 'btn sm warn', onclick: () => confirmBox('Archiver', 'Archiver « ' + p.title + ' » ?', () => { Posts.archive(p.id); toast('Annonce archivée'); render(); }) }, 'Archiver')] : null))));
  },

  admin() {
    const stat = (n, l) => h('div', { class: 'card stat' }, h('b', {}, String(n)), h('span', {}, l));
    return h('div', {},
      pageHead('Administration', 'Vue d’ensemble de la plateforme InfoSchool.'),
      h('div', { class: 'stats' },
        stat(SchoolsStore.items.length || Store.data.schools.length, 'Établissements'),
        stat(Store.data.posts.filter(p => !p.archived).length, 'Annonces actives')),
      h('h2', {}, 'Gestion rapide'),
      h('div', { class: 'card' },
        h('p', {}, 'Pour valider un nouvel établissement ou promouvoir un compte en enseignant/administrateur, gérez directement vos tables ', h('b', {}, 'schools'), ' et ', h('b', {}, 'profiles'), ' dans le tableau de bord Supabase.')));
  },

  postForm(p) {
    const f = { title: h('input', { maxlength: '100', value: p ? p.title : '' }), content: h('textarea', { rows: '5' }), cat: h('select'), vis: h('select'), target: h('select') };
    f.content.value = p ? p.content : '';
    CATS.forEach(c => f.cat.append(h('option', { value: c }, c)));
    f.vis.append(h('option', { value: 'public' }, 'Publique (visible par tous)'), h('option', { value: 'reserved' }, 'Réservée (membres autorisés)'));
    TARGET_LEVELS.forEach(l => f.target.append(h('option', { value: l }, l)));
    if (p) { f.cat.value = p.cat; f.vis.value = p.vis; f.target.value = p.target; }
    const errBox = h('div', { class: 'err', role: 'alert' }), preview = h('div');
    const read = () => ({ title: f.title.value, content: f.content.value, cat: f.cat.value, vis: f.vis.value, target: f.target.value });
    const body = h('div', {}, h('label', {}, 'Titre'), f.title, h('label', {}, 'Contenu'), f.content, h('label', {}, 'Catégorie'), f.cat, h('label', {}, 'Visibilité'), f.vis, h('label', {}, 'Public cible'), f.target,
      h('p', { class: 'meta' }, 'La date de publication est ajoutée automatiquement.'), errBox, preview);
    const d = openModal(p ? 'Modifier l’annonce' : 'Nouvelle annonce', body, [
      h('button', { class: 'btn alt', onclick: () => { const v = read(); preview.replaceChildren(postCard({ ...v, id: 'x', schoolId: Auth.user().schoolId || 's1', date: new Date().toISOString().slice(0, 10) })); } }, 'Prévisualiser'),
      h('button', { class: 'btn', onclick: () => { const v = read(), errs = Posts.validate(v); errBox.replaceChildren(...errs.map(e => h('div', {}, e))); if (errs.length) return; Posts.save(v, p ? p.id : null); d.close(); toast(p ? 'Annonce modifiée' : 'Annonce publiée'); render(); } }, 'Publier'),
      h('button', { class: 'btn alt', onclick: () => d.close() }, 'Annuler')]);
  }
};

/* ========== 8. NAVIGATION ========== */
const app = document.getElementById('app'), nav = document.getElementById('nav'), menuBtn = document.getElementById('menuBtn');

function renderNav(route) {
  const u = Auth.user();
  const link = (hash, label, key) => h('a', { href: hash, class: route === key ? 'on' : '' }, label);
  nav.replaceChildren(
    link('#accueil', 'Accueil', ''),
    link('#etablissements', 'Établissements', 'etablissements'),
    link('#annonces', 'Annonces', 'annonces'),
    link('#apropos', 'À propos', 'apropos'),
    u ? h('a', { href: '#espace', class: 'pill', title: 'Mon espace' }, h('i', {}, ROLE_LABEL[u.role] || 'Membre'), u.name.split(' ')[0]) : document.createDocumentFragment(),
    u ? h('button', {
      type: 'button',
      onclick: async () => {
        try { await Auth.logout(); toast('Déconnecté'); location.hash = '#accueil'; render(); }
        catch (err) { toast('Erreur lors de la déconnexion'); }
      }
    }, 'Déconnexion') : h('a', { href: '#connexion', class: 'cta' }, 'Connexion'));
}

function render() {
  SchoolsStore.listeners.clear();
  let route = location.hash.replace(/^#/, ''), arg;
  if (route.startsWith('access_token=')) {
    history.replaceState(null, '', location.pathname + '#connexion');
    route = 'connexion';
    toast('E-mail confirmé ! Vous pouvez vous connecter.');
  }

  if (route.startsWith('etab-')) { arg = route.slice(5); route = 'etab'; }
  if (route === 'accueil') route = '';
  const pages = {
    '': Views.home,
    etablissements: Views.schools,
    annonces: Views.announcements,
    apropos: Views.about,
    connexion: Views.login,
    inscription: Views.register,
    espace: Views.space,
    etab: () => Views.school(arg)
  };
  renderNav(route);
  nav.classList.remove('open');
  menuBtn.setAttribute('aria-expanded', 'false');
  try { app.replaceChildren((pages[route] || Views.notFound)()); }
  catch (e) { console.error(e); app.replaceChildren(h('p', { class: 'notice' }, 'Une erreur est survenue.')); }
  window.scrollTo(0, 0);
}

menuBtn.addEventListener('click', () => {
  const o = nav.classList.toggle('open');
  menuBtn.setAttribute('aria-expanded', String(o));
});
window.addEventListener('hashchange', () => { State.cat = ''; State.pq = ''; render(); });

async function boot() {
  Store.load();
  render();
  await Auth.refresh();
  render();
  if (window.InfoSchoolAPI) {
    window.InfoSchoolAPI.onAuthStateChange(async () => {
      await Auth.refresh();
      renderNav(location.hash.replace(/^#/, '').replace(/^accueil$/, ''));
    });
  }
}

boot();
