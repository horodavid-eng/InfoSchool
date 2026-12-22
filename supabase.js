/* ==========================================================================
   InfoSchool — supabase.js
   Connexion au projet Supabase (bibliothèque supabase-js v2, chargée par le
   CDN dans index.html AVANT ce fichier).

   RÈGLES DE SÉCURITÉ
   - Ce fichier est public (GitHub Pages) : on n’y met QUE la clé « publishable ».
   - Ne mettez JAMAIS une clé « secret » ou « service_role » dans le navigateur.
   - La sécurité des données est assurée par les politiques RLS côté Supabase.
   ========================================================================== */
(function () {
  'use strict';

  /* === Configuration du projet (valeurs publiques) === */
  var SUPABASE_URL = 'https://yqechpuddxrwbvccundm.supabase.co';
  var SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_NBleUQSXGvb2xBWjEpDi1g_8Y1DJcr7';

  var REQUEST_TIMEOUT_MS = 12000;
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
    } catch (e) { /* clé non décodable : ce n’est pas un JWT */ }
    return false;
  }

  var client = null;
  var initError = null;

  try {
    if (!window.supabase || typeof window.supabase.createClient !== 'function') {
      throw new Error('La bibliothèque supabase-js n’a pas pu être chargée.');
    }
    if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
      throw new Error('L’URL ou la clé publique Supabase est manquante dans supabase.js.');
    }
    if (isSecretKey(SUPABASE_PUBLISHABLE_KEY)) {
      throw new Error('Clé secrète détectée : utilisez uniquement la clé « publishable ».');
    }
    client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        // On laisse à false pour éviter tout conflit avec la navigation par « # ».
        detectSessionInUrl: false
      }
    });
  } catch (e) {
    initError = e;
    console.error('Supabase :', e);
  }

  function ensureClient() {
    if (!client) {
      return Promise.reject(initError || new Error('Le client Supabase n’est pas disponible.'));
    }
    return Promise.resolve(client);
  }

  /* Lit tous les établissements de la table « schools », du plus récent au plus ancien. */
  function listSchools() {
    return ensureClient().then(function (sb) {
      var controller = new AbortController();
      var timer = setTimeout(function () { controller.abort(); }, REQUEST_TIMEOUT_MS);
      return sb
        .from('schools')
        .select(SCHOOL_COLUMNS)
        .order('created_at', { ascending: false })
        .abortSignal(controller.signal)
        .then(function (result) {
          if (result.error) throw result.error;
          return result.data || [];
        })
        .finally(function () { clearTimeout(timer); });
    });
  }

  /* Authentification : session courante */
  function getSession() {
    return ensureClient().then(function (sb) {
      return sb.auth.getSession().then(function (res) {
        if (res.error) throw res.error;
        return res.data.session || null;
      });
    });
  }

  function onAuthStateChange(callback) {
    if (!client) return { data: { subscription: { unsubscribe: function () {} } } };
    return client.auth.onAuthStateChange(callback);
  }

  /* Connexion email + mot de passe */
  function signIn(email, password) {
    return ensureClient().then(function (sb) {
      return sb.auth.signInWithPassword({ email: email, password: password }).then(function (res) {
        if (res.error) throw res.error;
        return res.data;
      });
    });
  }

  /* Création de compte avec métadonnées scolaires (le rôle « student » est imposé côté SQL) */
  function signUp(email, password, profileMeta) {
    return ensureClient().then(function (sb) {
      return sb.auth.signUp({
        email: email,
        password: password,
        options: {
  data: profileMeta,
  emailRedirectTo: 'https://horodavid-eng.github.io/InfoSchool/'
}

      }).then(function (res) {
        if (res.error) throw res.error;
        return res.data;
      });
    });
  }

  /* Déconnexion */
  function signOut() {
    return ensureClient().then(function (sb) {
      return sb.auth.signOut().then(function (res) {
        if (res.error) throw res.error;
      });
    });
  }

  /* Lecture du profil de l’utilisateur connecté */
  function getMyProfile(userId) {
    return ensureClient().then(function (sb) {
      return sb
        .from('profiles')
        .select('id, full_name, email, phone, role, cycle, school_id, school_name, level, specialty, active, created_at')
        .eq('id', userId)
        .maybeSingle()
        .then(function (res) {
          if (res.error) throw res.error;
          return res.data || null;
        });
    });
  }

  /* Mise à jour du profil de l’utilisateur connecté (champs autorisés uniquement) */
  function updateMyProfile(userId, patch) {
    return ensureClient().then(function (sb) {
      return sb
        .from('profiles')
        .update({
          full_name: patch.full_name,
          phone: patch.phone || null,
          cycle: patch.cycle,
          school_id: patch.school_id || null,
          school_name: patch.school_name || null,
          level: patch.level,
          specialty: patch.specialty || null
        })
        .eq('id', userId)
        .select()
        .single()
        .then(function (res) {
          if (res.error) throw res.error;
          return res.data;
        });
    });
  }

  window.InfoSchoolAPI = Object.freeze({
    client: client,
    initError: initError,
    listSchools: listSchools,
    getSession: getSession,
    onAuthStateChange: onAuthStateChange,
    signIn: signIn,
    signUp: signUp,
    signOut: signOut,
    getMyProfile: getMyProfile,
    updateMyProfile: updateMyProfile
  });
})();
