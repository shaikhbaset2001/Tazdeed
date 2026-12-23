/**
 * =============================================================================
 * Tazdeed — Main Backend Web App (Google Sheet + Google Drive) & Supabase Public Cache Publisher
 * Script Version: 2.0.0
 * Single Source of Truth: /automation/tazdeed-apps-script.gs
 *
 * Architecture:
 *   - MAIN BACKEND (100% Source of Truth): THIS Google Sheet (14 Master Tabs) + Google Drive (`Tazdeed Academy/`)
 *   - FAST PUBLIC CACHE: Supabase holds ONLY 4 public tables (`courses`, `packages`, `teachers`,
 *     `public_site_settings`) + public media bucket (`tazdeed-media`).
 *   - ZERO private student, guardian, payment, homework, report, or password data ever leaves Google Sheet/Drive!
 *
 * Security Model:
 *   - ZERO secrets are hardcoded in this file.
 *   - APPS_SCRIPT_SECRET, SUPABASE_URL, SUPABASE_SECRET_KEY, and ALERT_EMAIL live exclusively in PropertiesService.
 *   - All Vercel -> Web App requests are verified via constant-time APPS_SCRIPT_SECRET comparison inside POST body.
 *   - All write mutations acquire LockService.getScriptLock() to prevent concurrent corruption.
 *   - `User_Credentials` tab stores ONLY pre-hashed scrypt values from Vercel, stays hidden, and is NEVER exported.
 * =============================================================================
 */

var TAZDEED_SCRIPT_VERSION = '2.0.0';
var DRIVE_ROOT_FOLDER_NAME = 'Tazdeed Academy';
var DRIVE_SUBFOLDERS = {
  publicMedia: 'Public_Media',
  publicCourses: 'Courses',
  publicTeachers: 'Teachers',
  publicBranding: 'Branding',
  homework: 'Homework',
  reports: 'Reports',
  materials: 'Materials',
  backups: 'Backups'
};

var PUBLIC_SHEET_NAMES = ['Courses', 'Packages', 'Teachers', 'Site_Settings'];

/**
 * Complete 14-Tab Master Schema (Google Sheet = Main Backend Source of Truth).
 */
var TABLE_SCHEMAS = [
  // ── 4 Public Master Tabs (Synced automatically to Supabase Fast Public Cache) ──
  {
    sheetName: 'Courses',
    tableName: 'courses',
    isPublic: true,
    columns: [
      'id', 'slug', 'sort_order', 'image_url', 'focus_areas',
      'onboarding_flow', 'flow_config', 'is_published', 'translations', 'updated_at'
    ],
    jsonCols: ['focus_areas', 'flow_config', 'translations'],
    boolCols: ['is_published'],
    numCols: ['sort_order']
  },
  {
    sheetName: 'Packages',
    tableName: 'packages',
    isPublic: true,
    columns: [
      'id', 'slug', 'monthly_fee_usd', 'sessions_per_week', 'minutes_per_session',
      'featured', 'onboarding_flow', 'flow_config', 'is_published', 'translations', 'updated_at'
    ],
    jsonCols: ['flow_config', 'translations'],
    boolCols: ['featured', 'is_published'],
    numCols: ['monthly_fee_usd', 'sessions_per_week', 'minutes_per_session']
  },
  {
    sheetName: 'Teachers',
    tableName: 'teachers',
    isPublic: true,
    columns: [
      'id', 'name', 'email', 'avatar_url', 'is_hafiz', 'languages',
      'timezone', 'specialties', 'weekly_availability', 'translations', 'updated_at'
    ],
    jsonCols: ['languages', 'specialties', 'weekly_availability', 'translations'],
    boolCols: ['is_hafiz'],
    numCols: []
  },
  {
    sheetName: 'Site_Settings',
    tableName: 'public_site_settings',
    isPublic: true,
    keyCol: 'key',
    columns: ['key', 'value_json', 'updated_at'],
    jsonCols: ['value_json'],
    boolCols: [],
    numCols: []
  },

  // ── 10 Private Operational Tabs (100% Private in Google Sheet — NEVER pushed to Supabase) ──
  {
    sheetName: 'Guardians',
    tableName: 'guardians',
    isPublic: false,
    columns: [
      'id', 'full_name', 'email', 'whatsapp', 'timezone',
      'preferred_language', 'billing_email', 'updated_at'
    ],
    jsonCols: [],
    boolCols: [],
    numCols: []
  },
  {
    sheetName: 'Students',
    tableName: 'students',
    isPublic: false,
    columns: [
      'id', 'full_name', 'email', 'whatsapp', 'age', 'timezone', 'preferred_language',
      'course_id', 'teacher_id', 'package_id', 'monthly_fee_usd', 'status',
      'quran_progress', 'updated_at'
    ],
    jsonCols: ['quran_progress'],
    boolCols: [],
    numCols: ['age', 'monthly_fee_usd']
  },
  {
    sheetName: 'Guardian_Links',
    tableName: 'guardian_student_links',
    isPublic: false,
    columns: [
      'id', 'guardian_id', 'student_id', 'relationship', 'linked_by', 'created_at', 'updated_at'
    ],
    jsonCols: [],
    boolCols: [],
    numCols: []
  },
  {
    sheetName: 'Onboarding_Requests',
    tableName: 'onboarding_requests',
    isPublic: false,
    columns: [
      'id', 'flow_type', 'course_id', 'package_id', 'applicant_role', 'student_name',
      'student_age', 'guardian_name', 'email', 'whatsapp', 'timezone', 'preferred_language',
      'requested_slot_utc', 'assessment_answers', 'notes', 'status',
      'google_event_id', 'meet_link', 'created_at', 'updated_at'
    ],
    jsonCols: ['assessment_answers'],
    boolCols: [],
    numCols: ['student_age']
  },
  {
    sheetName: 'Class_Sessions',
    tableName: 'class_sessions',
    isPublic: false,
    columns: [
      'id', 'student_id', 'teacher_id', 'course_id', 'scheduled_start_utc', 'duration_mins',
      'status', 'google_event_id', 'meet_link', 'surah_ayah_covered', 'sabak_note',
      'tajweed_score', 'fluency_score', 'adab_score', 'teacher_summary', 'updated_at'
    ],
    jsonCols: [],
    boolCols: [],
    numCols: ['duration_mins', 'tajweed_score', 'fluency_score', 'adab_score']
  },
  {
    sheetName: 'Homework_Tasks',
    tableName: 'homework_tasks',
    isPublic: false,
    columns: [
      'id', 'student_id', 'teacher_id', 'session_id', 'title', 'instructions', 'due_date',
      'resource_drive_url', 'student_submission_note', 'student_recording_url',
      'status', 'teacher_feedback', 'updated_at'
    ],
    jsonCols: [],
    boolCols: [],
    numCols: []
  },
  {
    sheetName: 'Progress_Reports',
    tableName: 'progress_reports',
    isPublic: false,
    columns: [
      'id', 'student_id', 'teacher_id', 'month_key', 'attendance_rate', 'sessions_completed',
      'quran_milestone', 'tajweed_rating', 'memorization_rating', 'character_reflection',
      'drive_backup_url', 'published_at', 'updated_at'
    ],
    jsonCols: [],
    boolCols: [],
    numCols: ['attendance_rate', 'sessions_completed', 'tajweed_rating', 'memorization_rating']
  },
  {
    sheetName: 'Payments',
    tableName: 'payments',
    isPublic: false,
    columns: [
      'id', 'student_id', 'guardian_id', 'package_id', 'month_key', 'amount_usd',
      'status', 'stripe_payment_link', 'paid_at', 'updated_at'
    ],
    jsonCols: [],
    boolCols: [],
    numCols: ['amount_usd']
  },
  {
    sheetName: 'Sync_Logs',
    tableName: 'sync_logs',
    isPublic: false,
    columns: [
      'id', 'direction', 'summary', 'records_affected', 'status',
      'spreadsheet_id', 'timestamp', 'updated_at'
    ],
    jsonCols: [],
    boolCols: [],
    numCols: ['records_affected']
  },
  {
    sheetName: 'User_Credentials',
    tableName: 'user_credentials',
    isPublic: false,
    isSecret: true,
    columns: [
      'id', 'role', 'actor_id', 'email', 'password_salt', 'password_hash',
      'must_change_password', 'updated_at'
    ],
    jsonCols: [],
    boolCols: ['must_change_password'],
    numCols: []
  }
];

// =============================================================================
// 1. WEB APP JSON RPC API (VERCEL -> GOOGLE SHEET & GOOGLE DRIVE MAIN BACKEND)
// =============================================================================

function doGet() {
  return jsonOut_({
    ok: true,
    service: 'Tazdeed Main Backend (Google Sheet + Google Drive)',
    version: TAZDEED_SCRIPT_VERSION
  });
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonOut_({ ok: false, error: 'Empty request body.' });
    }
    var body = JSON.parse(e.postData.contents);
    var props = PropertiesService.getScriptProperties();
    var expectedSecret = (props.getProperty('APPS_SCRIPT_SECRET') || '').trim();
    var providedSecret = String(body.secret || '').trim();

    if (!expectedSecret) {
      return jsonOut_({
        ok: false,
        error: 'APPS_SCRIPT_SECRET is not configured yet in Apps Script Properties.'
      });
    }
    if (!constantTimeEqual_(providedSecret, expectedSecret)) {
      return jsonOut_({ ok: false, error: 'Unauthorized backend request.' });
    }

    var action = String(body.action || '');
    var payload = body.payload || {};

    // Read-only actions do not require a write lock
    if (action === 'ping') {
      return jsonOut_({
        ok: true,
        version: TAZDEED_SCRIPT_VERSION,
        spreadsheetId: SpreadsheetApp.getActiveSpreadsheet().getId(),
        hasSupabaseCache: Boolean(props.getProperty('SUPABASE_URL') && props.getProperty('SUPABASE_SECRET_KEY')),
        driveRootFolderId: props.getProperty('DRIVE_ROOT_FOLDER_ID') || ''
      });
    }

    if (action === 'getSnapshot') {
      return jsonOut_({ ok: true, data: buildFullSnapshot_() });
    }

    if (action === 'getPublicCatalog') {
      return jsonOut_({ ok: true, data: buildPublicCatalog_() });
    }

    if (action === 'getCredentialByEmail') {
      return jsonOut_({
        ok: true,
        data: findCredentialByEmail_(String(payload.role || ''), String(payload.email || ''))
      });
    }

    if (action === 'getCredentialByActor') {
      return jsonOut_({
        ok: true,
        data: findCredentialByActor_(String(payload.role || ''), String(payload.actorId || ''))
      });
    }

    if (action === 'listCredentials') {
      return jsonOut_({ ok: true, data: listCredentialStatusRows_() });
    }

    // Write / mutation actions acquire a script lock for concurrency safety
    var lock = LockService.getScriptLock();
    lock.waitLock(25000);
    try {
      if (action === 'upsertRecord') {
        var upRes = upsertRowByTable_(String(payload.table || ''), payload.record || {});
        return jsonOut_({ ok: true, data: upRes });
      }

      if (action === 'deleteRecord') {
        var delRes = deleteRowByTable_(String(payload.table || ''), String(payload.id || ''));
        return jsonOut_({ ok: true, data: { deleted: delRes } });
      }

      if (action === 'saveSiteSettings') {
        var savedSettings = saveSiteSettingsRow_(payload.settings || {});
        return jsonOut_({ ok: true, data: savedSettings });
      }

      if (action === 'upsertCredential') {
        upsertRowByTable_('user_credentials', payload.record || {});
        return jsonOut_({ ok: true, data: { saved: true } });
      }

      if (action === 'syncCredentialEmail') {
        syncCredentialEmailRow_(String(payload.role || ''), String(payload.actorId || ''), String(payload.email || ''));
        return jsonOut_({ ok: true, data: { updated: true } });
      }

      if (action === 'deleteCredential') {
        deleteRowByTable_('user_credentials', String(payload.role || '') + ':' + String(payload.actorId || ''));
        return jsonOut_({ ok: true, data: { deleted: true } });
      }

      if (action === 'uploadDriveFile') {
        var uploaded = uploadBase64FileToDrive_(payload);
        return jsonOut_({ ok: true, data: uploaded });
      }

      if (action === 'publishPublicToSupabase') {
        var pubSummary = publishPublicCatalogToSupabase_();
        return jsonOut_({ ok: true, data: pubSummary });
      }

      return jsonOut_({ ok: false, error: 'Unknown action: ' + action });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return jsonOut_({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function constantTimeEqual_(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  var len = Math.max(a.length, b.length);
  var diff = a.length ^ b.length;
  for (var i = 0; i < len; i++) {
    var ca = i < a.length ? a.charCodeAt(i) : 0;
    var cb = i < b.length ? b.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

// =============================================================================
// 2. CUSTOM MENU & AUTOMATIC SHEET-EDIT TIMESTAMPING / AUTO-PUBLISH
// =============================================================================

function onOpen() {
  var ui = SpreadsheetApp.getUi();
  var triggerMenu = ui
    .createMenu('Auto-Sync Triggers')
    .addItem('Enable Auto-Publish on Public Sheet Edit', 'installAutoPublishEditTrigger')
    .addItem('Enable Daily Drive Backup + Trial Alerts (2 AM)', 'installDailyTrigger')
    .addSeparator()
    .addItem('Remove All Auto Triggers', 'removeAllAutoTriggers')
    .addItem('View Backend & Folder Status', 'showConfigStatus');

  ui.createMenu('Tazdeed Sync')
    .addItem('1. Setup Backend Secret & Supabase Public Cache', 'setupTazdeedBackendConfig')
    .addItem('2. Setup All 14 Tabs & Drive Folders (One-Click)', 'initializeTazdeedWorkspace')
    .addSeparator()
    .addItem('3. Publish Public Catalog to Supabase Now', 'publishPublicCatalogManual')
    .addItem('4. Backup All Sheet Data to Drive (JSON)', 'backupDatabaseToDriveManual')
    .addItem('5. Check & Email New Trial Requests', 'checkAndNotifyNewRequestsManual')
    .addSeparator()
    .addSubMenu(triggerMenu)
    .addToUi();
}

/**
 * Simple trigger: stamps ISO UTC `updated_at` whenever an admin edits any managed tab row.
 */
function onEdit(e) {
  if (!e || !e.range) return;
  var sheet = e.range.getSheet();
  var schema = findSchemaBySheetName_(sheet.getName());
  if (!schema) return;

  var row = e.range.getRow();
  var col = e.range.getColumn();
  if (row <= 1) return;

  var updatedAtIdx = schema.columns.indexOf('updated_at');
  if (updatedAtIdx === -1) return;
  var updatedAtCol = updatedAtIdx + 1;
  if (col === updatedAtCol) return;

  var keyVal = String(sheet.getRange(row, 1).getValue() || '').trim();
  if (!keyVal) return;

  sheet.getRange(row, updatedAtCol).setValue(new Date().toISOString());
}

/**
 * Installable onEdit trigger: when a public tab (`Courses`, `Packages`, `Teachers`, `Site_Settings`)
 * is edited directly in Google Sheet, automatically pushes the fresh public catalog to Supabase!
 */
function onPublicSheetEditAutoPublish(e) {
  try {
    if (!e || !e.range) return;
    var sheetName = e.range.getSheet().getName();
    if (PUBLIC_SHEET_NAMES.indexOf(sheetName) === -1) return;
    if (e.range.getRow() <= 1) return;

    var props = PropertiesService.getScriptProperties();
    if (!props.getProperty('SUPABASE_URL') || !props.getProperty('SUPABASE_SECRET_KEY')) return;

    publishPublicCatalogToSupabase_();
  } catch (err) {
    Logger.log('Auto-publish warning: ' + err.message);
  }
}

// =============================================================================
// 3. SECURE CONFIGURATION (SCRIPT PROPERTIES ONLY — ZERO HARDCODED SECRETS)
// =============================================================================

function setupTazdeedBackendConfig() {
  var ui = SpreadsheetApp.getUi();
  var props = PropertiesService.getScriptProperties();

  // Step 1: Shared Secret for Vercel -> Apps Script Web App API
  var existingSecret = props.getProperty('APPS_SCRIPT_SECRET') || '';
  var suggestedSecret = existingSecret || ('tzd_' + Utilities.getUuid().replace(/-/g, ''));
  var secResp = ui.prompt(
    'Step 1/4 — APPS_SCRIPT_SECRET (Required for Vercel)',
    'Set a strong shared secret to copy into Vercel as APPS_SCRIPT_SECRET.\nLeave blank to use the generated secret below:\n' + suggestedSecret,
    ui.ButtonSet.OK_CANCEL
  );
  if (secResp.getSelectedButton() !== ui.Button.OK) return;
  var cleanSecret = secResp.getResponseText().trim() || suggestedSecret;
  if (cleanSecret.length < 16) {
    ui.alert('Secret Too Short', 'APPS_SCRIPT_SECRET must be at least 16 characters.', ui.ButtonSet.OK);
    return;
  }

  // Step 2: Supabase Public Cache URL (Optional but recommended for fast public homepage)
  var existingUrl = props.getProperty('SUPABASE_URL') || '';
  var urlResp = ui.prompt(
    'Step 2/4 — Supabase Public Cache URL (Fast Homepage)',
    'Enter your Supabase Project URL (https://xxxx.supabase.co) for fast public catalog caching:' +
      (existingUrl ? '\nCurrent: ' + existingUrl : ''),
    ui.ButtonSet.OK_CANCEL
  );
  if (urlResp.getSelectedButton() !== ui.Button.OK) return;
  var cleanUrl = urlResp.getResponseText().trim().replace(/\/+$/, '');

  // Step 3: Supabase Secret Key (for auto-pushing public catalog from Sheet -> Supabase)
  var keyResp = ui.prompt(
    'Step 3/4 — Supabase Secret Key (Public Cache Push)',
    'Paste your SUPABASE_SECRET_KEY (sb_secret_... or service_role) so Sheet edits auto-publish to Supabase (leave blank to keep existing):',
    ui.ButtonSet.OK_CANCEL
  );
  if (keyResp.getSelectedButton() !== ui.Button.OK) return;
  var cleanKey = keyResp.getResponseText().trim() || props.getProperty('SUPABASE_SECRET_KEY') || '';

  // Step 4: Admin Alert Email
  var defaultEmail = props.getProperty('ALERT_EMAIL') || Session.getActiveUser().getEmail() || '';
  var emailResp = ui.prompt(
    'Step 4/4 — Admin Alert Email',
    'Email address to receive new Trial / Onboarding Request alerts:' +
      (defaultEmail ? '\nCurrent/Default: ' + defaultEmail : ''),
    ui.ButtonSet.OK_CANCEL
  );
  if (emailResp.getSelectedButton() !== ui.Button.OK) return;
  var cleanEmail = emailResp.getResponseText().trim() || defaultEmail;

  props.setProperties({
    APPS_SCRIPT_SECRET: cleanSecret,
    SUPABASE_URL: cleanUrl,
    SUPABASE_SECRET_KEY: cleanKey,
    ALERT_EMAIL: cleanEmail
  });

  ui.alert(
    'Backend Config Saved',
    'Saved securely in Script Properties!\n\n' +
      'Copy this exact secret into Vercel as APPS_SCRIPT_SECRET:\n' + cleanSecret +
      '\n\nNext steps:\n' +
      '1) Click "Tazdeed Sync → 2. Setup All 14 Tabs & Drive Folders (One-Click)"\n' +
      '2) Click Deploy → New deployment → Web app (Execute as: Me, Who has access: Anyone)\n' +
      '3) Copy the Web App URL into Vercel as APPS_SCRIPT_WEBAPP_URL.',
    ui.ButtonSet.OK
  );
}

// Backwards-compatible alias
function setupSupabaseCredentials() {
  setupTazdeedBackendConfig();
}

function showConfigStatus() {
  var ui = SpreadsheetApp.getUi();
  var props = PropertiesService.getScriptProperties();
  var hasSecret = Boolean(props.getProperty('APPS_SCRIPT_SECRET'));
  var url = props.getProperty('SUPABASE_URL') || '(Not set)';
  var hasKey = Boolean(props.getProperty('SUPABASE_SECRET_KEY'));
  var alertEmail = props.getProperty('ALERT_EMAIL') || '(Not set)';
  var rootFolderId = props.getProperty('DRIVE_ROOT_FOLDER_ID') || '(Run Step 2 to auto-create)';
  var publicMediaId = props.getProperty('DRIVE_PUBLIC_MEDIA_FOLDER_ID') || '(Not created yet)';
  var backupsFolderId = props.getProperty('DRIVE_BACKUPS_FOLDER_ID') || '(Not created yet)';
  var triggers = ScriptApp.getProjectTriggers().map(function (t) {
    return '• ' + t.getHandlerFunction() + ' (' + t.getEventType() + ')';
  });

  var msg = [
    'Tazdeed Main Backend Version: ' + TAZDEED_SCRIPT_VERSION,
    'Active Spreadsheet ID: ' + SpreadsheetApp.getActiveSpreadsheet().getId(),
    'APPS_SCRIPT_SECRET: ' + (hasSecret ? 'Configured (Hidden)' : 'NOT SET'),
    'Supabase Public Cache URL: ' + url,
    'SUPABASE_SECRET_KEY: ' + (hasKey ? 'Configured (Hidden)' : 'NOT SET'),
    'ALERT_EMAIL: ' + alertEmail,
    'Drive Root (' + DRIVE_ROOT_FOLDER_NAME + '): ' + rootFolderId,
    'Drive Public_Media Folder: ' + publicMediaId,
    'Drive Backups Folder: ' + backupsFolderId,
    '',
    'Active Auto Triggers (' + triggers.length + '):',
    triggers.length ? triggers.join('\n') : '• None enabled'
  ].join('\n');

  ui.alert('Tazdeed Main Backend Status', msg, ui.ButtonSet.OK);
}

// =============================================================================
// 4. ONE-CLICK 14 SHEET TABS & GOOGLE DRIVE FOLDER HIERARCHY (IDEMPOTENT)
// =============================================================================

function initializeTazdeedWorkspace() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var created = [];
  var updated = [];

  for (var i = 0; i < TABLE_SCHEMAS.length; i++) {
    var schema = TABLE_SCHEMAS[i];
    var sheet = ss.getSheetByName(schema.sheetName);
    var isNew = false;

    if (!sheet) {
      sheet = ss.insertSheet(schema.sheetName);
      isNew = true;
      created.push(schema.sheetName);
    } else {
      updated.push(schema.sheetName);
    }

    ensureHeaderRow_(sheet, schema.columns);
    styleHeaderRow_(sheet, schema.columns.length, Boolean(schema.isPublic));

    if (isNew && sheet.getMaxRows() > 200) {
      sheet.deleteRows(201, sheet.getMaxRows() - 200);
    }

    // Keep hashed credentials tab hidden from casual daily editing
    if (schema.isSecret) {
      sheet.hideSheet();
    }
  }

  var driveInfo = ensureDriveFolderStructure_();
  PropertiesService.getScriptProperties().setProperty('ACTIVE_SPREADSHEET_ID', ss.getId());

  SpreadsheetApp.getUi().alert(
    'Main Backend Ready (14 Tabs + Drive Folders)',
    'Google Sheet Master Tabs (14/14):' +
      '\n• Public Master (4): Courses, Packages, Teachers, Site_Settings' +
      '\n• Private Operational (10): Guardians, Students, Links, Onboarding, Sessions, Homework, Reports, Payments, Sync_Logs, User_Credentials (Hidden)' +
      '\n• Created: ' + (created.length ? created.join(', ') : 'None (already existed)') +
      '\n• Verified/Updated: ' + updated.length +
      '\n\nGoogle Drive Hierarchy:' +
      '\n• Root: ' + DRIVE_ROOT_FOLDER_NAME + ' (' + driveInfo.rootUrl + ')' +
      '\n• Public_Media (Courses, Teachers, Branding)' +
      '\n• Private Folders (Homework, Reports, Materials, Backups)' +
      '\n\nAll folder IDs are saved automatically in Script Properties.',
    SpreadsheetApp.getUi().ButtonSet.OK
  );
}

function initializeTazdeedSheets() {
  initializeTazdeedWorkspace();
}

function ensureSheetForTable_(tableName) {
  var schema = findSchemaByTableName_(tableName);
  if (!schema) throw new Error('Unknown table: ' + tableName);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(schema.sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(schema.sheetName);
    ensureHeaderRow_(sheet, schema.columns);
    styleHeaderRow_(sheet, schema.columns.length, Boolean(schema.isPublic));
    if (schema.isSecret) sheet.hideSheet();
  } else if (sheet.getLastRow() === 0) {
    ensureHeaderRow_(sheet, schema.columns);
    styleHeaderRow_(sheet, schema.columns.length, Boolean(schema.isPublic));
  }
  return { sheet: sheet, schema: schema };
}

function ensureHeaderRow_(sheet, expectedColumns) {
  var existingCols = Math.max(sheet.getLastColumn(), 0);
  if (existingCols === 0) {
    sheet.getRange(1, 1, 1, expectedColumns.length).setValues([expectedColumns]);
    return;
  }

  var currentHeaders = sheet.getRange(1, 1, 1, existingCols).getValues()[0].map(function (h) {
    return String(h || '').trim();
  });

  if (currentHeaders.join('') === '') {
    sheet.getRange(1, 1, 1, expectedColumns.length).setValues([expectedColumns]);
    return;
  }

  var missing = [];
  for (var i = 0; i < expectedColumns.length; i++) {
    if (currentHeaders.indexOf(expectedColumns[i]) === -1) {
      missing.push(expectedColumns[i]);
    }
  }
  if (missing.length > 0) {
    sheet.getRange(1, existingCols + 1, 1, missing.length).setValues([missing]);
  }
}

function styleHeaderRow_(sheet, colCount, isPublicTab) {
  var headerRange = sheet.getRange(1, 1, 1, Math.max(colCount, sheet.getLastColumn()));
  headerRange
    .setBackground(isPublicTab ? '#1E1B4B' : '#312E59')
    .setFontColor('#FAF9F6')
    .setFontWeight('bold')
    .setVerticalAlignment('middle');
  sheet.setRowHeight(1, 34);
  sheet.setFrozenRows(1);
}

function findOrCreateSubfolder_(parentFolder, name) {
  var existing = parentFolder.getFoldersByName(name);
  if (existing.hasNext()) return existing.next();
  return parentFolder.createFolder(name);
}

function ensureDriveFolderStructure_() {
  var props = PropertiesService.getScriptProperties();
  var root = null;
  var savedRootId = props.getProperty('DRIVE_ROOT_FOLDER_ID');
  if (savedRootId) {
    try {
      var candidate = DriveApp.getFolderById(savedRootId);
      if (candidate && !candidate.isTrashed()) root = candidate;
    } catch (e) {
      root = null;
    }
  }
  if (!root) {
    var roots = DriveApp.getFoldersByName(DRIVE_ROOT_FOLDER_NAME);
    root = roots.hasNext() ? roots.next() : DriveApp.createFolder(DRIVE_ROOT_FOLDER_NAME);
  }

  var publicMedia = findOrCreateSubfolder_(root, DRIVE_SUBFOLDERS.publicMedia);
  var publicCourses = findOrCreateSubfolder_(publicMedia, DRIVE_SUBFOLDERS.publicCourses);
  var publicTeachers = findOrCreateSubfolder_(publicMedia, DRIVE_SUBFOLDERS.publicTeachers);
  var publicBranding = findOrCreateSubfolder_(publicMedia, DRIVE_SUBFOLDERS.publicBranding);

  var homework = findOrCreateSubfolder_(root, DRIVE_SUBFOLDERS.homework);
  var reports = findOrCreateSubfolder_(root, DRIVE_SUBFOLDERS.reports);
  var materials = findOrCreateSubfolder_(root, DRIVE_SUBFOLDERS.materials);
  var backups = findOrCreateSubfolder_(root, DRIVE_SUBFOLDERS.backups);

  props.setProperties({
    DRIVE_ROOT_FOLDER_ID: root.getId(),
    DRIVE_PUBLIC_MEDIA_FOLDER_ID: publicMedia.getId(),
    DRIVE_PUBLIC_COURSES_FOLDER_ID: publicCourses.getId(),
    DRIVE_PUBLIC_TEACHERS_FOLDER_ID: publicTeachers.getId(),
    DRIVE_PUBLIC_BRANDING_FOLDER_ID: publicBranding.getId(),
    DRIVE_HOMEWORK_FOLDER_ID: homework.getId(),
    DRIVE_REPORTS_FOLDER_ID: reports.getId(),
    DRIVE_MATERIALS_FOLDER_ID: materials.getId(),
    DRIVE_BACKUPS_FOLDER_ID: backups.getId()
  });

  return {
    root: root,
    rootUrl: root.getUrl(),
    publicMedia: publicMedia,
    courses: publicCourses,
    teachers: publicTeachers,
    branding: publicBranding,
    homework: homework,
    reports: reports,
    materials: materials,
    backups: backups
  };
}

function getDriveFolderByKey_(folderKey) {
  var propByKey = {
    courses: 'DRIVE_PUBLIC_COURSES_FOLDER_ID',
    teachers: 'DRIVE_PUBLIC_TEACHERS_FOLDER_ID',
    branding: 'DRIVE_PUBLIC_BRANDING_FOLDER_ID',
    homework: 'DRIVE_HOMEWORK_FOLDER_ID',
    reports: 'DRIVE_REPORTS_FOLDER_ID',
    materials: 'DRIVE_MATERIALS_FOLDER_ID',
    backups: 'DRIVE_BACKUPS_FOLDER_ID'
  };
  var propName = propByKey[folderKey] || 'DRIVE_HOMEWORK_FOLDER_ID';
  var savedId = PropertiesService.getScriptProperties().getProperty(propName);
  if (savedId) {
    try {
      var existing = DriveApp.getFolderById(savedId);
      if (existing && !existing.isTrashed()) return existing;
    } catch (e) {
      // Fall through to rebuild cleanly
    }
  }
  var all = ensureDriveFolderStructure_();
  return all[folderKey] || all.homework;
}

function uploadBase64FileToDrive_(payload) {
  var folderKey = String(payload.folderKey || 'homework');
  var rawName = String(payload.fileName || 'tazdeed-file').replace(/[^a-zA-Z0-9._-]/g, '_');
  var mimeType = String(payload.mimeType || 'application/octet-stream');
  var base64Data = String(payload.base64Data || '');
  var isPublic = Boolean(payload.isPublic);

  if (!base64Data) throw new Error('Missing file content.');
  var bytes = Utilities.base64Decode(base64Data);
  var blob = Utilities.newBlob(bytes, mimeType, rawName);
  var folder = getDriveFolderByKey_(folderKey);
  var file = folder.createFile(blob);

  if (isPublic) {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  }

  var fileId = file.getId();
  return {
    fileId: fileId,
    fileName: file.getName(),
    folderKey: folderKey,
    webViewLink: file.getUrl(),
    directUrl: isPublic ? 'https://drive.google.com/uc?export=view&id=' + fileId : file.getUrl()
  };
}

// =============================================================================
// 5. CORE SHEET CRUD OPERATIONS (MAIN DATABASE ENGINE)
// =============================================================================

function buildFullSnapshot_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var out = {
    courses: [],
    packages: [],
    teachers: [],
    students: [],
    guardians: [],
    links: [],
    onboardingRequests: [],
    sessions: [],
    homework: [],
    reports: [],
    payments: [],
    syncLogs: [],
    siteSettings: null
  };

  var tableToField = {
    courses: 'courses',
    packages: 'packages',
    teachers: 'teachers',
    students: 'students',
    guardians: 'guardians',
    guardian_student_links: 'links',
    onboarding_requests: 'onboardingRequests',
    class_sessions: 'sessions',
    homework_tasks: 'homework',
    progress_reports: 'reports',
    payments: 'payments',
    sync_logs: 'syncLogs'
  };

  for (var i = 0; i < TABLE_SCHEMAS.length; i++) {
    var schema = TABLE_SCHEMAS[i];
    if (schema.isSecret) continue; // NEVER return password hashes in snapshot
    var sheet = ss.getSheetByName(schema.sheetName);
    if (!sheet) continue;

    if (schema.tableName === 'public_site_settings') {
      var settingsRows = readSheetRowsAsArray_(sheet, schema);
      for (var s = 0; s < settingsRows.length; s++) {
        if (settingsRows[s].key === 'site_settings' && settingsRows[s].value_json) {
          out.siteSettings = settingsRows[s].value_json;
          break;
        }
      }
      continue;
    }

    var targetField = tableToField[schema.tableName];
    if (targetField) {
      out[targetField] = readSheetRowsAsArray_(sheet, schema);
    }
  }
  return out;
}

function buildPublicCatalog_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var out = { courses: [], packages: [], teachers: [], siteSettings: null };
  var publicTables = ['courses', 'packages', 'teachers', 'public_site_settings'];

  for (var i = 0; i < publicTables.length; i++) {
    var schema = findSchemaByTableName_(publicTables[i]);
    if (!schema) continue;
    var sheet = ss.getSheetByName(schema.sheetName);
    if (!sheet) continue;

    var rows = readSheetRowsAsArray_(sheet, schema);
    if (schema.tableName === 'public_site_settings') {
      for (var j = 0; j < rows.length; j++) {
        if (rows[j].key === 'site_settings' && rows[j].value_json) {
          out.siteSettings = rows[j].value_json;
          break;
        }
      }
    } else {
      out[schema.tableName] = rows;
    }
  }
  return out;
}

function upsertRowByTable_(tableName, record) {
  var res = ensureSheetForTable_(tableName);
  var sheet = res.sheet;
  var schema = res.schema;
  var keyColName = schema.keyCol || 'id';
  var keyVal = String(record[keyColName] || '').trim();
  if (!keyVal) throw new Error('Missing primary key `' + keyColName + '` for ' + tableName);

  var headers = getSheetHeaders_(sheet, schema.columns);
  var keyIdx = headers.indexOf(keyColName);
  if (keyIdx === -1) keyIdx = 0;

  var normalized = Object.assign({}, record);
  if (!normalized.updated_at && schema.columns.indexOf('updated_at') !== -1) {
    normalized.updated_at = new Date().toISOString();
  }

  var rowValues = headers.map(function (col) {
    return serializeCell_(normalized[col], schema, col);
  });

  var lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    var existingKeys = sheet.getRange(2, keyIdx + 1, lastRow - 1, 1).getValues();
    for (var r = 0; r < existingKeys.length; r++) {
      if (String(existingKeys[r][0] || '').trim() === keyVal) {
        sheet.getRange(r + 2, 1, 1, headers.length).setValues([rowValues]);
        return normalized;
      }
    }
  }

  sheet.getRange(lastRow + 1, 1, 1, headers.length).setValues([rowValues]);
  return normalized;
}

function deleteRowByTable_(tableName, keyVal) {
  var schema = findSchemaByTableName_(tableName);
  if (!schema) throw new Error('Unknown table: ' + tableName);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(schema.sheetName);
  if (!sheet || sheet.getLastRow() < 2) return false;

  var keyColName = schema.keyCol || 'id';
  var headers = getSheetHeaders_(sheet, schema.columns);
  var keyIdx = headers.indexOf(keyColName);
  if (keyIdx === -1) keyIdx = 0;

  var existingKeys = sheet.getRange(2, keyIdx + 1, sheet.getLastRow() - 1, 1).getValues();
  for (var r = existingKeys.length - 1; r >= 0; r--) {
    if (String(existingKeys[r][0] || '').trim() === String(keyVal).trim()) {
      sheet.deleteRow(r + 2);
      return true;
    }
  }
  return false;
}

function saveSiteSettingsRow_(settingsObj) {
  var row = {
    key: 'site_settings',
    value_json: settingsObj,
    updated_at: settingsObj.updatedAt || new Date().toISOString()
  };
  upsertRowByTable_('public_site_settings', row);
  return settingsObj;
}

// ── Credentials Helpers (Hidden `User_Credentials` Tab) ──
function findCredentialByEmail_(role, email) {
  var normEmail = String(email || '').trim().toLowerCase();
  if (!role || !normEmail) return null;
  var schema = findSchemaByTableName_('user_credentials');
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(schema.sheetName);
  if (!sheet) return null;
  var rows = readSheetRowsAsArray_(sheet, schema);
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].role === role && String(rows[i].email || '').trim().toLowerCase() === normEmail) {
      return rows[i];
    }
  }
  return null;
}

function findCredentialByActor_(role, actorId) {
  if (!role || !actorId) return null;
  var schema = findSchemaByTableName_('user_credentials');
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(schema.sheetName);
  if (!sheet) return null;
  var rows = readSheetRowsAsArray_(sheet, schema);
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].role === role && String(rows[i].actor_id) === String(actorId)) {
      return rows[i];
    }
  }
  return null;
}

function syncCredentialEmailRow_(role, actorId, newEmail) {
  var existing = findCredentialByActor_(role, actorId);
  if (!existing) return;
  existing.email = String(newEmail || '').trim().toLowerCase();
  existing.updated_at = new Date().toISOString();
  upsertRowByTable_('user_credentials', existing);
}

function listCredentialStatusRows_() {
  var schema = findSchemaByTableName_('user_credentials');
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(schema.sheetName);
  if (!sheet) return [];
  var rows = readSheetRowsAsArray_(sheet, schema);
  return rows.map(function (r) {
    return {
      role: r.role,
      actorId: r.actor_id,
      hasPassword: Boolean(r.password_salt && r.password_hash),
      updatedAt: r.updated_at
    };
  });
}

// =============================================================================
// 6. PUBLISH PUBLIC CATALOG FROM GOOGLE SHEET -> SUPABASE FAST PUBLIC CACHE
// =============================================================================

function publishPublicCatalogManual() {
  var summary = publishPublicCatalogToSupabase_();
  SpreadsheetApp.getUi().alert(
    'Public Cache Published to Supabase',
    'Published master public data from Google Sheet → Supabase:\n\n' +
      '• Courses: ' + summary.courses + '\n' +
      '• Packages: ' + summary.packages + '\n' +
      '• Teachers: ' + summary.teachers + '\n' +
      '• Site Settings: ' + (summary.siteSettings ? 'Synced' : 'Empty') +
      '\n\nPrivate student/guardian/payment/password tabs remain 100% private in Google Sheet.',
    SpreadsheetApp.getUi().ButtonSet.OK
  );
}

function publishPublicCatalogToSupabase_() {
  var props = PropertiesService.getScriptProperties();
  var url = (props.getProperty('SUPABASE_URL') || '').trim().replace(/\/+$/, '');
  var key = (props.getProperty('SUPABASE_SECRET_KEY') || '').trim();
  if (!url || !key) {
    throw new Error('Supabase Public Cache keys are not set. Click "1. Setup Backend Secret & Supabase Public Cache".');
  }

  var catalog = buildPublicCatalog_();
  var counts = { courses: 0, packages: 0, teachers: 0, siteSettings: false };

  // Mirror Courses, Packages, Teachers cleanly (upsert current + prune deleted IDs)
  var listTables = ['courses', 'packages', 'teachers'];
  for (var i = 0; i < listTables.length; i++) {
    var tbl = listTables[i];
    var rows = catalog[tbl] || [];
    if (rows.length > 0) {
      supabaseRequest_(url, key, 'POST', tbl + '?on_conflict=id', rows, {
        Prefer: 'resolution=merge-duplicates,return=minimal'
      });
    }
    // Remove stale cached rows deleted in Google Sheet
    var remoteIds = supabaseRequest_(url, key, 'GET', tbl + '?select=id', null) || [];
    var localIdSet = {};
    for (var r = 0; r < rows.length; r++) localIdSet[String(rows[r].id)] = true;
    for (var d = 0; d < remoteIds.length; d++) {
      var rid = String(remoteIds[d].id);
      if (!localIdSet[rid]) {
        supabaseRequest_(url, key, 'DELETE', tbl + '?id=eq.' + encodeURIComponent(rid), null);
      }
    }
    counts[tbl] = rows.length;
  }

  if (catalog.siteSettings) {
    supabaseRequest_(
      url,
      key,
      'POST',
      'public_site_settings?on_conflict=key',
      [{
        key: 'site_settings',
        value_json: catalog.siteSettings,
        updated_at: catalog.siteSettings.updatedAt || new Date().toISOString()
      }],
      { Prefer: 'resolution=merge-duplicates,return=minimal' }
    );
    counts.siteSettings = true;
  }

  return counts;
}

function supabaseRequest_(baseUrl, secretKey, method, endpoint, payload, extraHeaders) {
  var headers = {
    apikey: secretKey,
    'Content-Type': 'application/json'
  };
  if (!/^sb_secret_/i.test(secretKey)) {
    headers.Authorization = 'Bearer ' + secretKey;
  }
  if (extraHeaders) {
    Object.keys(extraHeaders).forEach(function (k) { headers[k] = extraHeaders[k]; });
  }
  var options = {
    method: method,
    headers: headers,
    muteHttpExceptions: true
  };
  if (payload !== null && payload !== undefined) {
    options.payload = JSON.stringify(payload);
  }
  var resp = UrlFetchApp.fetch(baseUrl + '/rest/v1/' + endpoint, options);
  var code = resp.getResponseCode();
  var text = resp.getContentText();
  if (code < 200 || code >= 300) {
    throw new Error('Supabase HTTP ' + code + ' on ' + endpoint + ': ' + text.slice(0, 300));
  }
  if (!text) return null;
  return JSON.parse(text);
}

// =============================================================================
// 7. GOOGLE DRIVE FULL JSON BACKUP (EXCLUDES `User_Credentials`)
// =============================================================================

function backupDatabaseToDriveManual() {
  var fileInfo = backupDatabaseToDrive_(true);
  SpreadsheetApp.getUi().alert(
    'Google Drive Backup Saved',
    'File: ' + fileInfo.fileName +
      '\nFolder: ' + DRIVE_ROOT_FOLDER_NAME + '/' + DRIVE_SUBFOLDERS.backups +
      '\nRecords archived: ' + fileInfo.totalRecords,
    SpreadsheetApp.getUi().ButtonSet.OK
  );
}

function backupDatabaseToDrive_(isInteractive) {
  var snap = buildFullSnapshot_();
  var totalRecords = 0;
  Object.keys(snap).forEach(function (k) {
    if (Array.isArray(snap[k])) totalRecords += snap[k].length;
  });

  var archive = {
    academy: 'Tazdeed',
    scriptVersion: TAZDEED_SCRIPT_VERSION,
    exportedAtUtc: new Date().toISOString(),
    snapshot: snap
  };

  var folder = getDriveFolderByKey_('backups');
  var stamp = Utilities.formatDate(new Date(), 'UTC', 'yyyy-MM-dd_HH-mm-ss');
  var fileName = 'tazdeed-backup-' + stamp + 'Z.json';
  var file = folder.createFile(fileName, JSON.stringify(archive, null, 2), MimeType.PLAIN_TEXT);

  upsertRowByTable_('sync_logs', {
    id: 'bkp_' + Utilities.getUuid().slice(0, 8),
    direction: 'drive_backup',
    summary: 'Drive JSON backup (' + (isInteractive ? 'manual' : 'scheduled') + '): ' + fileName,
    records_affected: totalRecords,
    status: 'success',
    spreadsheet_id: SpreadsheetApp.getActiveSpreadsheet().getId(),
    timestamp: new Date().toISOString(),
    updated_at: new Date().toISOString()
  });

  return { fileName: fileName, fileUrl: file.getUrl(), totalRecords: totalRecords };
}

// =============================================================================
// 8. DEDUPLICATED EMAIL ALERTS FOR NEW TRIAL / ONBOARDING REQUESTS
// =============================================================================

function checkAndNotifyNewRequestsManual() {
  var count = checkAndNotifyNewRequests_(true);
  SpreadsheetApp.getUi().alert(
    'Onboarding Alert Check Complete',
    count > 0
      ? 'Sent email alert for ' + count + ' new onboarding / trial request(s).'
      : 'No new onboarding requests since the last check.',
    SpreadsheetApp.getUi().ButtonSet.OK
  );
}

function checkAndNotifyNewRequests_(isInteractive) {
  var props = PropertiesService.getScriptProperties();
  var alertEmail = (props.getProperty('ALERT_EMAIL') || '').trim();
  if (!alertEmail) {
    if (isInteractive) {
      throw new Error('ALERT_EMAIL is not configured. Run "1. Setup Backend Secret & Supabase Public Cache" first.');
    }
    return 0;
  }

  var schema = findSchemaByTableName_('onboarding_requests');
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(schema.sheetName);
  if (!sheet) return 0;

  var lastAlertedAt = props.getProperty('LAST_ALERTED_AT') || '1970-01-01T00:00:00.000Z';
  var allRows = readSheetRowsAsArray_(sheet, schema);
  var fresh = allRows.filter(function (r) {
    return String(r.created_at || '') > lastAlertedAt;
  });
  fresh.sort(function (a, b) {
    return String(a.created_at || '').localeCompare(String(b.created_at || ''));
  });

  if (!fresh.length) return 0;

  var lines = [
    'Assalamu Alaikum,',
    '',
    'Tazdeed has received ' + fresh.length + ' new Trial / Onboarding request(s):',
    '------------------------------------------------------------'
  ];

  var newestTs = lastAlertedAt;
  for (var i = 0; i < fresh.length; i++) {
    var r = fresh[i];
    lines.push(
      (i + 1) + '. ' + (r.student_name || 'Student') + ' (Age ' + (r.student_age || '-') + ')' +
        '\n   Role: ' + (r.applicant_role || 'student') +
        (r.guardian_name ? ' · Guardian: ' + r.guardian_name : '') +
        '\n   Email: ' + (r.email || '-') + ' · WhatsApp: ' + (r.whatsapp || '-') +
        '\n   Flow: ' + (r.flow_type || '-') + ' · Slot (UTC): ' + (r.requested_slot_utc || 'Flexible') +
        '\n   Notes: ' + (r.notes || '-') +
        '\n'
    );
    if (r.created_at && r.created_at > newestTs) newestTs = r.created_at;
  }

  lines.push('Open your Tazdeed Google Sheet or /admin Dashboard to review and enroll.');
  MailApp.sendEmail({
    to: alertEmail,
    subject: '[Tazdeed] ' + fresh.length + ' New Trial / Enrollment Request(s)',
    body: lines.join('\n')
  });

  props.setProperty('LAST_ALERTED_AT', newestTs);
  return fresh.length;
}

// =============================================================================
// 9. AUTO-SYNC & SCHEDULED TRIGGER MANAGEMENT
// =============================================================================

function installAutoPublishEditTrigger() {
  deleteTriggersByHandler_('onPublicSheetEditAutoPublish');
  ScriptApp.newTrigger('onPublicSheetEditAutoPublish')
    .forSpreadsheet(SpreadsheetApp.getActiveSpreadsheet())
    .onEdit()
    .create();
  SpreadsheetApp.getUi().alert(
    'Auto-Publish Enabled',
    'Any direct edit to Courses, Packages, Teachers, or Site_Settings in this Sheet will now automatically publish to your Supabase Fast Public Cache.',
    SpreadsheetApp.getUi().ButtonSet.OK
  );
}

function installDailyTrigger() {
  deleteTriggersByHandler_('scheduledDailyMaintenance_');
  ScriptApp.newTrigger('scheduledDailyMaintenance_')
    .timeBased()
    .everyDays(1)
    .atHour(2)
    .create();
  SpreadsheetApp.getUi().alert(
    'Daily Maintenance Enabled',
    'Every day at 2:00 AM, Tazdeed will back up all Sheet data to Tazdeed Academy/Backups in Google Drive and email any new trial requests.',
    SpreadsheetApp.getUi().ButtonSet.OK
  );
}

function scheduledDailyMaintenance_() {
  try {
    backupDatabaseToDrive_(false);
    checkAndNotifyNewRequests_(false);
  } catch (err) {
    Logger.log('Scheduled daily maintenance error: ' + err.message);
  }
}

function removeAllAutoTriggers() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    ScriptApp.deleteTrigger(triggers[i]);
  }
  SpreadsheetApp.getUi().alert(
    'Triggers Removed',
    'Removed ' + triggers.length + ' automated trigger(s).',
    SpreadsheetApp.getUi().ButtonSet.OK
  );
}

function deleteTriggersByHandler_(handlerName) {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === handlerName) {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
}

// =============================================================================
// 10. SHEET SERIALIZATION & SCHEMA HELPERS
// =============================================================================

function findSchemaBySheetName_(sheetName) {
  for (var i = 0; i < TABLE_SCHEMAS.length; i++) {
    if (TABLE_SCHEMAS[i].sheetName === sheetName) return TABLE_SCHEMAS[i];
  }
  return null;
}

function findSchemaByTableName_(tableName) {
  for (var i = 0; i < TABLE_SCHEMAS.length; i++) {
    if (TABLE_SCHEMAS[i].tableName === tableName) return TABLE_SCHEMAS[i];
  }
  return null;
}

function getSheetHeaders_(sheet, fallbackColumns) {
  var lastCol = sheet.getLastColumn();
  if (lastCol <= 0) return fallbackColumns.slice();
  return sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
    return String(h || '').trim();
  });
}

function readSheetRowsAsArray_(sheet, schema) {
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return [];

  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
    return String(h || '').trim();
  });
  var values = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  var keyColName = schema.keyCol || 'id';
  var out = [];

  for (var r = 0; r < values.length; r++) {
    var row = values[r];
    var obj = {};
    for (var c = 0; c < headers.length; c++) {
      var col = headers[c];
      if (!col) continue;
      obj[col] = deserializeCell_(row[c], schema, col);
    }
    var keyVal = String(obj[keyColName] || '').trim();
    if (!keyVal) continue;
    out.push(obj);
  }
  return out;
}

function serializeCell_(val, schema, col) {
  if (val === null || val === undefined) return '';
  if (schema.jsonCols.indexOf(col) !== -1) {
    return typeof val === 'string' ? val : JSON.stringify(val);
  }
  if (schema.boolCols.indexOf(col) !== -1) {
    return Boolean(val);
  }
  if (val instanceof Date) {
    return val.toISOString();
  }
  return val;
}

function deserializeCell_(raw, schema, col) {
  if (raw === '' || raw === null || raw === undefined) {
    if (schema.jsonCols.indexOf(col) !== -1) {
      return col === 'focus_areas' || col === 'languages' || col === 'specialties' || col === 'weekly_availability'
        ? []
        : {};
    }
    if (schema.boolCols.indexOf(col) !== -1) return false;
    if (schema.numCols.indexOf(col) !== -1) return 0;
    return null;
  }

  if (schema.jsonCols.indexOf(col) !== -1) {
    if (typeof raw === 'object') return raw;
    try {
      return JSON.parse(String(raw));
    } catch (e) {
      return {};
    }
  }

  if (schema.boolCols.indexOf(col) !== -1) {
    if (typeof raw === 'boolean') return raw;
    return String(raw).toLowerCase() === 'true';
  }

  if (schema.numCols.indexOf(col) !== -1) {
    var num = Number(raw);
    return isNaN(num) ? 0 : num;
  }

  if (raw instanceof Date) {
    return raw.toISOString();
  }

  return String(raw);
}
