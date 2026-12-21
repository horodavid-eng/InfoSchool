/* ==========================================================================
   InfoSchool — js/supabase.js
   Connexion au projet Supabase (bibliothèque supabase-js v2, chargée par le
   CDN dans index.html AVANT ce fichier).

   RÈGLES DE SÉCURITÉ
   - Ce fichier est public (GitHub Pages) : on n’y met QUE la clé « publishable ».
   - Ne mettez JAMAIS une clé « secret » ou « service_role » dans le navigateur.
   - Ce qui protège les données, ce sont les politiques RLS définies dans Supabase.
   ========================================================================== */
(function () {
  'use strict';

  /* === Configuration du projet (valeurs publiques) === */
  var SUPABASE_URL = 'https://yqechpuddxrwbvccundm.supabase.co';
  var SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_NBleUQSXGvb2xBWjEpDi1g_8Y1DJcr7';

  var REQUEST_TIMEOUT_MS = 12000; // au-delà, on affiche une erreur au lieu d’attendre sans fin
  var SCHOOL_COLUMNS = 'id, name, sigle, type, location, description, created_at';

  /* Garde-fou : refuse toute clé secrète placée ici par erreur. */
  function isSecretKey(key) {
    if (/^sb_secret_/.test(key)) return true;
    try {
      var parts = key.split('.');
      if (parts.length === 3) {
        var payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
        return payload.role === 'service_role';
      }
    } catch (e) { /* clé non décodable : ce n’est pas un jeton JWT, on la laisse passer */ }
    return false;
  }

  var client = null;
  var initError = null;

  try {
    if (!window.supabase || typeof window.supabase.createClient !== 'function') {
      throw new Error('La bibliothèque supabase-js n’a pas pu être chargée (CDN inaccessible ?).');
    }
    if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
      throw new Error('L’URL ou la clé publique Supabase est manquante dans js/supabase.js.');
    }
    if (isSecretKey(SUPABASE_PUBLISHABLE_KEY)) {
      throw new Error('Clé secrète détectée : utilisez uniquement la clé « publishable ».');
    }
    client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      // L’authentification n’est pas encore connectée : on désactive la session
      // (et la lecture de l’URL, pour ne pas gêner la navigation par « # »).
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    });
  } catch (e) {
    initError = e;
    console.error('Supabase :', e);
  }

  /**
   * Lit tous les établissements de la table « schools », du plus récent au plus ancien.
   * Renvoie une promesse : résultat = tableau de lignes ; erreur = exception (jamais de fausses données).
   */
  function listSchools() {
    if (!client) {
      return Promise.reject(initError || new Error('Le client Supabase n’est pas disponible.'));
    }
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, REQUEST_TIMEOUT_MS);
    return client
      .from('schools')
      .select(SCHOOL_COLUMNS)
      .order('created_at', { ascending: false })
      .abortSignal(controller.signal)
      .then(function (result) {
        if (result.error) throw result.error;
        return result.data || [];
      })
      .finally(function () { clearTimeout(timer); });
  }

  // Interface utilisée par js/main.js (le client reste disponible pour les prochaines étapes).
  window.InfoSchoolAPI = Object.freeze({
    client: client,
    initError: initError,
    listSchools: listSchools
  });
})();
