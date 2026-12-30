/* ==========================================================================
   apps/system/auth/protected-apps.js
   Single registry classifying protected personal-data apps, managed
   localStorage keys, and managed IndexedDB database names.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.RCProtectedApps = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const PROFILE_REGISTRY_KEY = 'carnsi_profiles_v1';
  const LOGIN_THEME_KEY = 'carnsi_login_theme_v1';
  const IAM_REGISTRY_KEY = 'carnsi_iam_v1';

  // Personal-data apps that require a signed-in profile before launching.
  const PROTECTED_APP_SLUGS = Object.freeze([
    'to-do-list',
    'calendar',
    'rc-typing',
    'rc-travel',
    'manager',
    'marketplace',
    'browser',
    'amazon-returns',
    'paint',
    'agent-context-studio',
    'local-sql-bench',
    'password-manager',
    'ai',
    'ai-connect',
    'encrypted-drives.js'
  ]);

  // localStorage keys encrypted under u:<userId>:ls:<key> when signed in,
  // and held strictly in-memory when in guest mode.
  const PROTECTED_LOCALSTORAGE_KEYS = Object.freeze([
    // Desktop hub preferences & stats (apps/apps.js)
    'carnsi_apps_uses_fallback_v1',
    'carnsi_apps_stats_v1',
    'carnsi_hidden_apps_v1',
    'carnsi_files_tree_v1',
    'carnsi_shell_tree_v1',
    'carnsi_shell_overlay_v1',
    'carnsi_site_db_vms_fallback_v1',
    'carnsi_apps_activity_v1',
    'carnsi_apps_custom_palette_v1',
    'carnsi_apps_mobile_palette_v1',
    'carnsi_apps_custom_styles_v1',
    'carnsi_apps_pointer_style_v1',
    'carnsi_desktop_icon_pos_v2',
    'carnsi_desktop_icon_pos_v1',
    'carnsi_app_titles_v1',
    'carnsi_hidden_desktop_icons_v1',
    // Calendar (apps/calendar/calendar-data.js)
    'rc_calendar_events_v1',
    // To-Do (apps/to-do-list/assets/engine.js)
    'rctodo_v1_settings',
    'rctodo_v1_data',
    'rctodo_v1_vault',
    // RC Typing (apps/rc-typing/assets/engine.js)
    'rctyping_v1_keys',
    'rctyping_v1_settings',
    'rctyping_v1_certificates',
    'rctyping_v1_registry_log',
    'rctyping_v1_data',
    'rctyping_v1_data_vault',
    // RC Travel (apps/rc-travel/index.html)
    'rc_travel_v1',
    // Memory NPC (apps/system/mascot/memory-data.js, ri-memory-chat.js, ri-director.js)
    'rc_memory_prefs_v1',
    'rc_memory_met',
    'rc_ri_show_mode_v1',
    'rc_ri_memory_visible_v1',
    'rc_ri_throw_best_v1',
    // Achievements animation preference (apps/apps.js)
    'carnsi_apps_ach_anim_v1',
    // Agent Context Studio (apps/agent-context-studio/app.js)
    'rc_agent_studio_v1',
    // Local SQL Bench (apps/local-sql-bench/app.js)
    'rc_sql_bench_v1',
    // Password Manager (apps/password-manager/engine.js)
    'rcpw_v1_vault',
    'rcpw_v1_data',
    // Testing (apps/testing/testing-engine.js)
    'rc_testing_results_v1',
    // Education (apps/education/education-engine.js)
    'rc_education_progress_v1',
    'rc_education_custom_v1',
    // Solitaire (apps/solitaire/assets/js/storage.js)
    'solitaire:v1',
    'solitaire:stats:v1',
    // Pinball (apps/pinball/assets/js/config.js)
    'pinball.table',
    'pinball.mute',
    // AI API Keys (apps/system/ai/api-keys.js)
    'carnsi_ai_api_keys_v1',
    // AI Connectors (apps/system/ai/connectors/)
    'carnsi_ai_connector_keys_v1',
    'carnsi_ai_conversations_v1',
    'carnsi_ai_user_narrowing_v1',
    'carnsi_ai_audit_archive_pass_v1',
    'carnsi_ai_openrouter_settings_v1',
    'carnsi_ai_copilot_settings_v1'
  ]);

  // Per-app storage map for lazy on-demand decryption & eviction on close.
  const APP_STORAGE_MAP = Object.freeze({
    'calendar': Object.freeze({ lsKeys: Object.freeze(['rc_calendar_events_v1']), lsPrefixes: Object.freeze([]), idbNames: Object.freeze([]) }),
    'to-do-list': Object.freeze({ lsKeys: Object.freeze(['rctodo_v1_settings', 'rctodo_v1_data', 'rctodo_v1_vault']), lsPrefixes: Object.freeze([]), idbNames: Object.freeze([]) }),
    'rc-typing': Object.freeze({ lsKeys: Object.freeze(['rctyping_v1_keys', 'rctyping_v1_settings', 'rctyping_v1_certificates', 'rctyping_v1_registry_log', 'rctyping_v1_data', 'rctyping_v1_data_vault']), lsPrefixes: Object.freeze([]), idbNames: Object.freeze([]) }),
    'rc-travel': Object.freeze({ lsKeys: Object.freeze(['rc_travel_v1']), lsPrefixes: Object.freeze([]), idbNames: Object.freeze(['rc_travel_locations_v1']) }),
    'agent-context-studio': Object.freeze({ lsKeys: Object.freeze(['rc_agent_studio_v1']), lsPrefixes: Object.freeze([]), idbNames: Object.freeze([]) }),
    'local-sql-bench': Object.freeze({ lsKeys: Object.freeze(['rc_sql_bench_v1']), lsPrefixes: Object.freeze([]), idbNames: Object.freeze([]) }),
    'password-manager': Object.freeze({ lsKeys: Object.freeze(['rcpw_v1_vault', 'rcpw_v1_data']), lsPrefixes: Object.freeze([]), idbNames: Object.freeze([]) }),
    'testing': Object.freeze({ lsKeys: Object.freeze(['rc_testing_results_v1']), lsPrefixes: Object.freeze([]), idbNames: Object.freeze([]) }),
    'education': Object.freeze({ lsKeys: Object.freeze(['rc_education_progress_v1', 'rc_education_custom_v1']), lsPrefixes: Object.freeze([]), idbNames: Object.freeze([]) }),
    'solitaire': Object.freeze({ lsKeys: Object.freeze(['solitaire:v1', 'solitaire:stats:v1']), lsPrefixes: Object.freeze([]), idbNames: Object.freeze([]) }),
    'pinball': Object.freeze({ lsKeys: Object.freeze(['pinball.table', 'pinball.mute']), lsPrefixes: Object.freeze(['pinball.high.']), idbNames: Object.freeze([]) }),
    'amazon-returns': Object.freeze({ lsKeys: Object.freeze([]), lsPrefixes: Object.freeze([]), idbNames: Object.freeze(['amazon-returns']) }),
    'paint': Object.freeze({ lsKeys: Object.freeze([]), lsPrefixes: Object.freeze([]), idbNames: Object.freeze(['rc-paint-autosave']) })
  });

  const KEY_TO_APP_SLUG = new Map();
  Object.keys(APP_STORAGE_MAP).forEach(function (slug) {
    const entry = APP_STORAGE_MAP[slug];
    entry.lsKeys.forEach(function (k) { KEY_TO_APP_SLUG.set(k, slug); });
  });

  function getAppSlugForStorageKey(key) {
    if (!key || typeof key !== 'string') return null;
    if (KEY_TO_APP_SLUG.has(key)) return KEY_TO_APP_SLUG.get(key);
    const slugs = Object.keys(APP_STORAGE_MAP);
    for (let i = 0; i < slugs.length; i++) {
      const prefixes = APP_STORAGE_MAP[slugs[i]].lsPrefixes;
      for (let j = 0; j < prefixes.length; j++) {
        if (key.startsWith(prefixes[j])) return slugs[i];
      }
    }
    return null;
  }

  // IndexedDB database names encrypted under u:<userId>:<dbName>.
  const PROTECTED_IDB_NAMES = Object.freeze([
    'rc-installed-apps',
    'carnsi_apps_usage_db',
    'carnsi_site_db',
    'rc_travel_locations_v1',
    'amazon-returns',
    'rc-paint-autosave',
    'carnsi_encrypted_drives_v1'
  ]);

  // Dynamic IndexedDB prefixes (e.g. per-VM disk overlay DBs: carnsi_vm_<slug>).
  const PROTECTED_IDB_PREFIXES = Object.freeze([
    'carnsi_vm_'
  ]);

  // Apps explicitly audited as having no personal/sensitive persistent storage.
  const PUBLIC_APP_SLUGS = Object.freeze([
    'har-analyzer',
    'ai-cost-calculator',
    'dashboard-design',
    'general-design',
    'icon-design',
    'website-design',
    'pinball',
    'solitaire',
    'shell',
    'mascot',
    'c2pa-verifier',
    'education',
    'testing',
    'passkey-lab',
    'local-media-studio',
    'music-player',
    'site-exporter',
    'virtual-files.js',
    'theme-sync.js'
  ]);

  const PROTECTED_APP_SET = new Set(PROTECTED_APP_SLUGS);
  const PROTECTED_KEY_SET = new Set(PROTECTED_LOCALSTORAGE_KEYS);
  const PROTECTED_DB_SET = new Set(PROTECTED_IDB_NAMES);

  function isProtectedApp(slug) {
    if (!slug || typeof slug !== 'string') return false;
    const clean = slug.trim().toLowerCase();
    if (clean.startsWith('vm:')) return true;
    return PROTECTED_APP_SET.has(clean);
  }

  function isManagedStorageKey(key) {
    if (!key || typeof key !== 'string') return false;
    if (key === PROFILE_REGISTRY_KEY || key === LOGIN_THEME_KEY || key === IAM_REGISTRY_KEY) return false;
    if (key.startsWith('u:')) return false;
    if (key.startsWith('carnsi_achievements_v1:')) return true;
    if (key.startsWith('pinball.high.')) return true;
    return PROTECTED_KEY_SET.has(key);
  }

  function isManagedDbName(name) {
    if (!name || typeof name !== 'string') return false;
    if (name.startsWith('u:')) return false;
    if (PROTECTED_DB_SET.has(name)) return true;
    for (let i = 0; i < PROTECTED_IDB_PREFIXES.length; i++) {
      if (name.startsWith(PROTECTED_IDB_PREFIXES[i])) return true;
    }
    return false;
  }

  function isUserNamespacedKey(key, userId) {
    if (!key || typeof key !== 'string' || !userId) return false;
    return key.startsWith('u:' + userId + ':ls:');
  }

  return {
    PROFILE_REGISTRY_KEY,
    LOGIN_THEME_KEY,
    IAM_REGISTRY_KEY,
    PROTECTED_APP_SLUGS,
    PROTECTED_LOCALSTORAGE_KEYS,
    PROTECTED_IDB_NAMES,
    PROTECTED_IDB_PREFIXES,
    PUBLIC_APP_SLUGS,
    APP_STORAGE_MAP,
    isProtectedApp,
    isManagedStorageKey,
    isManagedDbName,
    isUserNamespacedKey,
    getAppSlugForStorageKey
  };
});
