/**
 * =============================================================================
 * Tazdeed.com — Google Apps Script One-Click Automation & Two-Way Smart Sync
 * Script Version: 1.1.0
 * Single Source of Truth: /automation/tazdeed-apps-script.gs
 *
 * Security Model:
 *   - ZERO secrets are hardcoded in this file.
 *   - SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and ALERT_EMAIL are stored
 *     exclusively inside Google Apps Script Properties (`PropertiesService`).
 *   - Sensitive table `app_settings` is NEVER synced to Sheets or Drive.
 *
 * Capabilities:
 *   1. One-Click creation/upgrade of all 12 Google Sheet tabs & headers
 *   2. Automatic `updated_at` UTC stamping on every manual Sheet cell edit
 *   3. Conflict-safe Two-Way Smart Merge (Last-Write-Wins by `updated_at`)
 *   4. Force Pull (Supabase -> Sheet) & Force Push (Sheet -> Supabase)
 *   5. One-Click & Scheduled Full JSON Backup to Google Drive ("Tazdeed Backups")
 *   6. Deduplicated Email Alerts for new Trial / Onboarding Requests
 *   7. One-Click Hourly / Daily Auto-Sync Trigger Management
 * =============================================================================
 */

var TAZDEED_SCRIPT_VERSION = '1.1.0';
var BACKUP_FOLDER_NAME = 'Tazdeed Backups';

/**
 * Dependency-ordered table manifest matching /supabase/schema.sql (12 operational tables).
 * Parent tables come before child FK tables so upserts never fail foreign key checks.
 */
var TABLE_SCHEMAS = [
  {
    sheetName: 'Courses',
    tableName: 'courses',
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
    columns: [
      'id', 'name', 'email', 'avatar_url', 'is_hafiz', 'languages',
      'timezone', 'specialties', 'weekly_availability', 'translations', 'updated_at'
    ],
    jsonCols: ['languages', 'specialties', 'weekly_availability', 'translations'],
    boolCols: ['is_hafiz'],
    numCols: []
  },
  {
    sheetName: 'Guardians',
    tableName: 'guardians',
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
    columns: [
      'id', 'direction', 'summary', 'records_affected', 'status',
      'spreadsheet_id', 'timestamp', 'updated_at'
    ],
    jsonCols: [],
    boolCols: [],
    numCols: ['records_affected']
  }
];

// =============================================================================
// 1. CUSTOM MENU & ON-EDIT TIMESTAMPING
// =============================================================================

function onOpen() {
  var ui = SpreadsheetApp.getUi();
  var triggerMenu = ui
    .createMenu('Auto-Sync Triggers')
    .addItem('Enable Hourly Smart Sync + Alerts', 'installHourlyTrigger')
    .addItem('Enable Daily Smart Sync + Drive Backup (2 AM)', 'installDailyTrigger')
    .addSeparator()
    .addItem('Remove All Auto Triggers', 'removeAllAutoTriggers')
    .addItem('View Config & Trigger Status', 'showConfigStatus');

  ui.createMenu('Tazdeed Sync')
    .addItem('1. Setup Supabase Keys (Script Properties)', 'setupSupabaseCredentials')
    .addItem('2. Create / Update All 12 Tabs', 'initializeTazdeedSheets')
    .addSeparator()
    .addItem('3. Smart Two-Way Sync (updated_at)', 'runSmartTwoWaySyncManual')
    .addItem('4. Force Pull (Supabase → Sheet)', 'runForcePullManual')
    .addItem('5. Force Push (Sheet → Supabase)', 'runForcePushManual')
    .addSeparator()
    .addItem('6. Backup Full DB to Google Drive (JSON)', 'backupDatabaseToDriveManual')
    .addItem('7. Check & Email New Trial Requests', 'checkAndNotifyNewRequestsManual')
    .addSeparator()
    .addSubMenu(triggerMenu)
    .addToUi();
}

/**
 * Simple trigger: stamps ISO UTC `updated_at` whenever an admin edits any managed tab row.
 * Ensures Smart Two-Way Sync always recognizes fresh Sheet edits.
 */
function onEdit(e) {
  if (!e || !e.range) return;
  var sheet = e.range.getSheet();
  var schema = findSchemaBySheetName_(sheet.getName());
  if (!schema) return;

  var row = e.range.getRow();
  var col = e.range.getColumn();
  if (row <= 1) return; // Ignore header row

  var updatedAtIdx = schema.columns.indexOf('updated_at');
  if (updatedAtIdx === -1) return;
  var updatedAtCol = updatedAtIdx + 1;
  if (col === updatedAtCol) return; // Avoid loop if user edited timestamp directly

  var idVal = String(sheet.getRange(row, 1).getValue() || '').trim();
  if (!idVal) return;

  sheet.getRange(row, updatedAtCol).setValue(new Date().toISOString());
}

// =============================================================================
// 2. SECURE CREDENTIAL SETUP (SCRIPT PROPERTIES ONLY)
// =============================================================================

function setupSupabaseCredentials() {
  var ui = SpreadsheetApp.getUi();
  var props = PropertiesService.getScriptProperties();

  var existingUrl = props.getProperty('SUPABASE_URL') || '';
  var urlResp = ui.prompt(
    'Step 1/3 — Supabase Project URL',
    'Enter your Supabase URL (must start with https://, e.g. https://xxxx.supabase.co):' +
      (existingUrl ? '\nCurrent: ' + existingUrl : ''),
    ui.ButtonSet.OK_CANCEL
  );
  if (urlResp.getSelectedButton() !== ui.Button.OK) return;

  var cleanUrl = urlResp.getResponseText().trim().replace(/\/+$/, '');
  if (!/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}/i.test(cleanUrl)) {
    ui.alert('Invalid URL', 'SUPABASE_URL must start with https:// (for example https://your-project.supabase.co).', ui.ButtonSet.OK);
    return;
  }

  var keyResp = ui.prompt(
    'Step 2/3 — Supabase Service Role Key',
    'Paste your Supabase service_role key (saved securely in Script Properties, never written to Sheet or code):',
    ui.ButtonSet.OK_CANCEL
  );
  if (keyResp.getSelectedButton() !== ui.Button.OK) return;

  var cleanKey = keyResp.getResponseText().trim();
  if (cleanKey.length < 20) {
    ui.alert('Invalid Key', 'Please paste the complete Supabase service_role key from Supabase → Project Settings → API.', ui.ButtonSet.OK);
    return;
  }

  var defaultEmail = props.getProperty('ALERT_EMAIL') || Session.getActiveUser().getEmail() || '';
  var emailResp = ui.prompt(
    'Step 3/3 — Admin Alert Email (Optional)',
    'Email address to receive new Trial / Onboarding Request alerts:' +
      (defaultEmail ? '\nCurrent/Default: ' + defaultEmail : ''),
    ui.ButtonSet.OK_CANCEL
  );
  if (emailResp.getSelectedButton() !== ui.Button.OK) return;

  var cleanEmail = emailResp.getResponseText().trim() || defaultEmail;

  props.setProperties({
    SUPABASE_URL: cleanUrl,
    SUPABASE_SERVICE_ROLE_KEY: cleanKey,
    ALERT_EMAIL: cleanEmail
  });

  // Quick connectivity test against `courses` table
  try {
    supabaseRequest_('GET', 'courses?select=id&limit=1', null);
    ui.alert(
      'Connected Successfully',
      'Supabase credentials saved securely in Script Properties and connection verified!\n\nNext step: Click "Tazdeed Sync → 2. Create / Update All 12 Tabs".',
      ui.ButtonSet.OK
    );
  } catch (err) {
    ui.alert(
      'Keys Saved — Connection Warning',
      'Credentials were saved in Script Properties, but the test query returned:\n' + err.message +
        '\n\nMake sure you ran /supabase/schema.sql in Supabase SQL Editor first.',
      ui.ButtonSet.OK
    );
  }
}

function showConfigStatus() {
  var ui = SpreadsheetApp.getUi();
  var props = PropertiesService.getScriptProperties();
  var url = props.getProperty('SUPABASE_URL') || '(Not set)';
  var hasKey = Boolean(props.getProperty('SUPABASE_SERVICE_ROLE_KEY'));
  var alertEmail = props.getProperty('ALERT_EMAIL') || '(Not set)';
  var lastAlert = props.getProperty('LAST_ALERTED_AT') || '(None yet)';
  var triggers = ScriptApp.getProjectTriggers().map(function (t) {
    return '• ' + t.getHandlerFunction() + ' (' + t.getEventType() + ')';
  });

  var msg = [
    'Tazdeed Apps Script Version: ' + TAZDEED_SCRIPT_VERSION,
    'SUPABASE_URL: ' + url,
    'SUPABASE_SERVICE_ROLE_KEY: ' + (hasKey ? 'Configured (Hidden)' : 'NOT SET'),
    'ALERT_EMAIL: ' + alertEmail,
    'Last Email Alert Cursor: ' + lastAlert,
    '',
    'Active Auto Triggers (' + triggers.length + '):',
    triggers.length ? triggers.join('\n') : '• None enabled'
  ].join('\n');

  ui.alert('Tazdeed Sync Status', msg, ui.ButtonSet.OK);
}

// =============================================================================
// 3. ONE-CLICK SHEET TAB & HEADER INITIALIZER (IDEMPOTENT)
// =============================================================================

function initializeTazdeedSheets() {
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
    styleHeaderRow_(sheet, schema.columns.length);

    if (isNew && sheet.getMaxRows() > 200) {
      sheet.deleteRows(201, sheet.getMaxRows() - 200);
    }
  }

  SpreadsheetApp.getUi().alert(
    'Tabs Ready (12/12)',
    'Created tabs: ' + (created.length ? created.join(', ') : 'None (already existed)') +
      '\nVerified/updated tabs: ' + updated.length +
      '\n\nAll headers match /supabase/schema.sql v' + TAZDEED_SCRIPT_VERSION + '.',
    SpreadsheetApp.getUi().ButtonSet.OK
  );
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

  // If header row is completely empty, write fresh headers
  if (currentHeaders.join('') === '') {
    sheet.getRange(1, 1, 1, expectedColumns.length).setValues([expectedColumns]);
    return;
  }

  // Non-destructively append any newly added schema columns to the right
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

function styleHeaderRow_(sheet, colCount) {
  var headerRange = sheet.getRange(1, 1, 1, Math.max(colCount, sheet.getLastColumn()));
  headerRange
    .setBackground('#0F4C3A')
    .setFontColor('#FAF8F3')
    .setFontWeight('bold')
    .setVerticalAlignment('middle');
  sheet.setRowHeight(1, 32);
  sheet.setFrozenRows(1);
}

// =============================================================================
// 4. SMART TWO-WAY SYNC (LAST-WRITE-WINS BY `updated_at`)
// =============================================================================

function runSmartTwoWaySyncManual() {
  var result = runSmartTwoWaySync_(true);
  SpreadsheetApp.getUi().alert(
    'Smart Two-Way Sync Complete',
    'Pushed to Supabase: ' + result.pushed + ' row(s)\n' +
      'Pulled to Google Sheet: ' + result.pulled + ' row(s)\n' +
      'Unchanged: ' + result.unchanged + ' row(s)\n' +
      'New Email Alerts Sent: ' + result.alertsSent,
    SpreadsheetApp.getUi().ButtonSet.OK
  );
}

/**
 * Entry point for Hourly / Daily time-driven triggers.
 */
function scheduledSmartSyncJob() {
  runSmartTwoWaySync_(false);
}

/**
 * Entry point for Daily trigger (Smart Sync + Drive JSON Backup).
 */
function scheduledDailySyncAndBackupJob() {
  runSmartTwoWaySync_(false);
  backupDatabaseToDrive_(false);
}

function runSmartTwoWaySync_(isInteractive) {
  requireConfig_();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var totalPushed = 0;
  var totalPulled = 0;
  var totalUnchanged = 0;

  // Sync all tables except Sync_Logs first (Sync_Logs is append-oriented)
  for (var i = 0; i < TABLE_SCHEMAS.length; i++) {
    var schema = TABLE_SCHEMAS[i];
    if (schema.tableName === 'sync_logs') continue;

    var sheet = ss.getSheetByName(schema.sheetName);
    if (!sheet) {
      sheet = ss.insertSheet(schema.sheetName);
      ensureHeaderRow_(sheet, schema.columns);
      styleHeaderRow_(sheet, schema.columns.length);
    } else {
      ensureHeaderRow_(sheet, schema.columns);
    }

    var sheetMap = readSheetRowsAsMap_(sheet, schema);
    var remoteRows = supabaseRequest_('GET', schema.tableName + '?select=*', null) || [];
    var remoteMap = {};
    for (var r = 0; r < remoteRows.length; r++) {
      if (remoteRows[r] && remoteRows[r].id) {
        remoteMap[String(remoteRows[r].id)] = remoteRows[r];
      }
    }

    var allIdsMap = {};
    Object.keys(sheetMap).forEach(function (id) { allIdsMap[id] = true; });
    Object.keys(remoteMap).forEach(function (id) { allIdsMap[id] = true; });
    var allIds = Object.keys(allIdsMap);

    var toPush = [];
    var mergedForSheet = [];

    for (var k = 0; k < allIds.length; k++) {
      var id = allIds[k];
      var localRec = sheetMap[id];
      var remoteRec = remoteMap[id];

      if (localRec && !remoteRec) {
        if (!localRec.updated_at) localRec.updated_at = new Date().toISOString();
        toPush.push(localRec);
        mergedForSheet.push(localRec);
        totalPushed++;
      } else if (!localRec && remoteRec) {
        mergedForSheet.push(remoteRec);
        totalPulled++;
      } else {
        var localTs = parseIsoTime_(localRec.updated_at);
        var remoteTs = parseIsoTime_(remoteRec.updated_at);

        // Allow 1-second tolerance to avoid infinite loops from timestamp precision differences
        if (localTs > remoteTs + 1000) {
          toPush.push(localRec);
          mergedForSheet.push(localRec);
          totalPushed++;
        } else if (remoteTs > localTs + 1000) {
          mergedForSheet.push(remoteRec);
          totalPulled++;
        } else {
          mergedForSheet.push(remoteRec);
          totalUnchanged++;
        }
      }
    }

    if (toPush.length > 0) {
      supabaseRequest_('POST', schema.tableName + '?on_conflict=id', toPush, {
        Prefer: 'resolution=merge-duplicates,return=minimal'
      });
    }

    writeRecordsToSheet_(sheet, schema, mergedForSheet);
  }

  // Record audit log in both Supabase and Sync_Logs tab
  var logEntry = {
    id: 'sync_' + Utilities.getUuid().slice(0, 8),
    direction: 'smart_two_way',
    summary: 'Apps Script Smart Sync (' + (isInteractive ? 'manual' : 'scheduled') + '): pushed ' +
      totalPushed + ', pulled ' + totalPulled + ', unchanged ' + totalUnchanged,
    records_affected: totalPushed + totalPulled,
    status: 'success',
    spreadsheet_id: ss.getId(),
    timestamp: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  try {
    supabaseRequest_('POST', 'sync_logs?on_conflict=id', [logEntry], {
      Prefer: 'resolution=merge-duplicates,return=minimal'
    });
    var syncLogsSchema = findSchemaByTableName_('sync_logs');
    var latestLogs = supabaseRequest_('GET', 'sync_logs?select=*&order=timestamp.desc&limit=100', null) || [];
    var logSheet = ss.getSheetByName(syncLogsSchema.sheetName) || ss.insertSheet(syncLogsSchema.sheetName);
    ensureHeaderRow_(logSheet, syncLogsSchema.columns);
    writeRecordsToSheet_(logSheet, syncLogsSchema, latestLogs);
  } catch (logErr) {
    Logger.log('Sync log write warning: ' + logErr.message);
  }

  var alertsSent = checkAndNotifyNewRequests_(false);

  return {
    pushed: totalPushed,
    pulled: totalPulled,
    unchanged: totalUnchanged,
    alertsSent: alertsSent
  };
}

// =============================================================================
// 5. FORCE PULL & FORCE PUSH (MANUAL RECOVERY)
// =============================================================================

function runForcePullManual() {
  var ui = SpreadsheetApp.getUi();
  var confirm = ui.alert(
    'Confirm Force Pull (Supabase → Sheet)',
    'This will overwrite all 12 tabs in this Google Sheet with the latest data from Supabase. Continue?',
    ui.ButtonSet.YES_NO
  );
  if (confirm !== ui.Button.YES) return;

  requireConfig_();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var totalRows = 0;

  for (var i = 0; i < TABLE_SCHEMAS.length; i++) {
    var schema = TABLE_SCHEMAS[i];
    var sheet = ss.getSheetByName(schema.sheetName) || ss.insertSheet(schema.sheetName);
    ensureHeaderRow_(sheet, schema.columns);
    styleHeaderRow_(sheet, schema.columns.length);

    var rows = supabaseRequest_('GET', schema.tableName + '?select=*', null) || [];
    writeRecordsToSheet_(sheet, schema, rows);
    totalRows += rows.length;
  }

  ui.alert('Force Pull Complete', 'Pulled ' + totalRows + ' total row(s) across 12 tabs from Supabase.', ui.ButtonSet.OK);
}

function runForcePushManual() {
  var ui = SpreadsheetApp.getUi();
  var confirm = ui.alert(
    'Confirm Force Push (Sheet → Supabase)',
    'This will upsert all rows from your Google Sheet tabs into Supabase (matching by `id`). Continue?',
    ui.ButtonSet.YES_NO
  );
  if (confirm !== ui.Button.YES) return;

  requireConfig_();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var totalRows = 0;

  for (var i = 0; i < TABLE_SCHEMAS.length; i++) {
    var schema = TABLE_SCHEMAS[i];
    if (schema.tableName === 'sync_logs') continue;
    var sheet = ss.getSheetByName(schema.sheetName);
    if (!sheet) continue;

    var rowMap = readSheetRowsAsMap_(sheet, schema);
    var records = Object.keys(rowMap).map(function (id) { return rowMap[id]; });
    if (records.length > 0) {
      supabaseRequest_('POST', schema.tableName + '?on_conflict=id', records, {
        Prefer: 'resolution=merge-duplicates,return=minimal'
      });
      totalRows += records.length;
    }
  }

  ui.alert('Force Push Complete', 'Upserted ' + totalRows + ' row(s) into Supabase.', ui.ButtonSet.OK);
}

// =============================================================================
// 6. GOOGLE DRIVE FULL JSON BACKUP (EXCLUDES `app_settings`)
// =============================================================================

function backupDatabaseToDriveManual() {
  var fileInfo = backupDatabaseToDrive_(true);
  SpreadsheetApp.getUi().alert(
    'Google Drive Backup Saved',
    'File: ' + fileInfo.fileName + '\nFolder: ' + BACKUP_FOLDER_NAME + '\nRecords archived: ' + fileInfo.totalRecords,
    SpreadsheetApp.getUi().ButtonSet.OK
  );
}

function backupDatabaseToDrive_(isInteractive) {
  requireConfig_();
  var snapshot = {
    academy: 'Tazdeed.com',
    scriptVersion: TAZDEED_SCRIPT_VERSION,
    exportedAtUtc: new Date().toISOString(),
    tables: {}
  };
  var totalRecords = 0;

  for (var i = 0; i < TABLE_SCHEMAS.length; i++) {
    var schema = TABLE_SCHEMAS[i];
    var rows = supabaseRequest_('GET', schema.tableName + '?select=*', null) || [];
    snapshot.tables[schema.tableName] = rows;
    totalRecords += rows.length;
  }

  var folder = getOrCreateBackupFolder_();
  var stamp = Utilities.formatDate(new Date(), 'UTC', 'yyyy-MM-dd_HH-mm-ss');
  var fileName = 'tazdeed-backup-' + stamp + 'Z.json';
  var file = folder.createFile(fileName, JSON.stringify(snapshot, null, 2), MimeType.PLAIN_TEXT);

  try {
    supabaseRequest_('POST', 'sync_logs?on_conflict=id', [{
      id: 'bkp_' + Utilities.getUuid().slice(0, 8),
      direction: 'drive_backup',
      summary: 'Apps Script Drive JSON backup (' + (isInteractive ? 'manual' : 'scheduled') + '): ' + fileName,
      records_affected: totalRecords,
      status: 'success',
      spreadsheet_id: SpreadsheetApp.getActiveSpreadsheet().getId(),
      timestamp: new Date().toISOString(),
      updated_at: new Date().toISOString()
    }], { Prefer: 'resolution=merge-duplicates,return=minimal' });
  } catch (err) {
    Logger.log('Drive backup log warning: ' + err.message);
  }

  return { fileName: fileName, fileUrl: file.getUrl(), totalRecords: totalRecords };
}

function getOrCreateBackupFolder_() {
  var folders = DriveApp.getFoldersByName(BACKUP_FOLDER_NAME);
  if (folders.hasNext()) return folders.next();
  return DriveApp.createFolder(BACKUP_FOLDER_NAME);
}

// =============================================================================
// 7. DEDUPLICATED EMAIL ALERTS FOR NEW TRIAL / ONBOARDING REQUESTS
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
      throw new Error('ALERT_EMAIL is not configured. Run "1. Setup Supabase Keys" first.');
    }
    return 0;
  }

  requireConfig_();
  var lastAlertedAt = props.getProperty('LAST_ALERTED_AT') || '1970-01-01T00:00:00.000Z';
  var query =
    'onboarding_requests?select=*&created_at=gt.' +
    encodeURIComponent(lastAlertedAt) +
    '&order=created_at.asc';
  var fresh = supabaseRequest_('GET', query, null) || [];

  if (!fresh.length) return 0;

  var lines = [
    'Assalamu Alaikum,',
    '',
    'Tazdeed.com has received ' + fresh.length + ' new Trial / Onboarding request(s):',
    '------------------------------------------------------------'
  ];

  var newestTs = lastAlertedAt;
  for (var i = 0; i < fresh.length; i++) {
    var r = fresh[i];
    lines.push(
      (i + 1) + '. ' + (r.student_name || 'Learner') + ' (Age ' + (r.student_age || '-') + ')' +
        '\n   Role: ' + (r.applicant_role || 'student') + (r.guardian_name ? ' · Guardian: ' + r.guardian_name : '') +
        '\n   Flow: ' + (r.flow_type || '-') + ' · Course: ' + (r.course_id || '-') +
        '\n   Email: ' + (r.email || '-') + ' · WhatsApp: ' + (r.whatsapp || '-') +
        '\n   Timezone: ' + (r.timezone || 'UTC') + (r.requested_slot_utc ? ' · Slot (UTC): ' + r.requested_slot_utc : '') +
        (r.notes ? '\n   Notes: ' + r.notes : '') +
        '\n'
    );
    if (r.created_at && parseIsoTime_(r.created_at) > parseIsoTime_(newestTs)) {
      newestTs = r.created_at;
    }
  }

  lines.push('Open your Tazdeed Admin Dashboard or Master Google Sheet to review and enroll.');

  MailApp.sendEmail({
    to: alertEmail,
    subject: '[Tazdeed] ' + fresh.length + ' New Trial / Onboarding Request' + (fresh.length > 1 ? 's' : ''),
    body: lines.join('\n')
  });

  props.setProperty('LAST_ALERTED_AT', newestTs);
  return fresh.length;
}

// =============================================================================
// 8. TIME-DRIVEN AUTO-SYNC TRIGGERS
// =============================================================================

function installHourlyTrigger() {
  clearManagedTriggers_();
  ScriptApp.newTrigger('scheduledSmartSyncJob').timeBased().everyHours(1).create();
  SpreadsheetApp.getUi().alert(
    'Hourly Auto-Sync Enabled',
    'Tazdeed Smart Two-Way Sync + New Request Email Alerts will now run automatically every 1 hour.',
    SpreadsheetApp.getUi().ButtonSet.OK
  );
}

function installDailyTrigger() {
  clearManagedTriggers_();
  ScriptApp.newTrigger('scheduledDailySyncAndBackupJob').timeBased().everyDays(1).atHour(2).create();
  SpreadsheetApp.getUi().alert(
    'Daily Auto-Sync + Drive Backup Enabled',
    'Tazdeed Smart Sync, Email Alerts, and Full Drive JSON Backup will run automatically every day at ~2:00 AM.',
    SpreadsheetApp.getUi().ButtonSet.OK
  );
}

function removeAllAutoTriggers() {
  var removed = clearManagedTriggers_();
  SpreadsheetApp.getUi().alert(
    'Triggers Removed',
    'Removed ' + removed + ' scheduled Tazdeed trigger(s). Manual OnClick menu actions remain available.',
    SpreadsheetApp.getUi().ButtonSet.OK
  );
}

function clearManagedTriggers_() {
  var managed = ['scheduledSmartSyncJob', 'scheduledDailySyncAndBackupJob'];
  var triggers = ScriptApp.getProjectTriggers();
  var count = 0;
  for (var i = 0; i < triggers.length; i++) {
    if (managed.indexOf(triggers[i].getHandlerFunction()) !== -1) {
      ScriptApp.deleteTrigger(triggers[i]);
      count++;
    }
  }
  return count;
}

// =============================================================================
// 9. INTERNAL HELPERS (HTTP, SERIALIZATION, TYPE COERCION)
// =============================================================================

function requireConfig_() {
  var props = PropertiesService.getScriptProperties();
  var url = (props.getProperty('SUPABASE_URL') || '').trim();
  var key = (props.getProperty('SUPABASE_SERVICE_ROLE_KEY') || '').trim();
  if (!url || !key) {
    throw new Error('Supabase keys are not configured yet. Click "Tazdeed Sync → 1. Setup Supabase Keys".');
  }
  if (!/^https:\/\//i.test(url)) {
    throw new Error('SUPABASE_URL must start with https://');
  }
  return { url: url.replace(/\/+$/, ''), key: key };
}

function supabaseRequest_(method, endpoint, payload, extraHeaders) {
  var cfg = requireConfig_();
  var headers = {
    apikey: cfg.key,
    Authorization: 'Bearer ' + cfg.key,
    'Content-Type': 'application/json'
  };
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

  var resp = UrlFetchApp.fetch(cfg.url + '/rest/v1/' + endpoint, options);
  var code = resp.getResponseCode();
  var text = resp.getContentText();

  if (code < 200 || code >= 300) {
    throw new Error('Supabase HTTP ' + code + ' on ' + endpoint + ': ' + text.slice(0, 300));
  }
  if (!text) return null;
  return JSON.parse(text);
}

function readSheetRowsAsMap_(sheet, schema) {
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow <= 1 || lastCol === 0) return {};

  var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  var headers = values[0].map(function (h) { return String(h || '').trim(); });
  var map = {};

  for (var r = 1; r < values.length; r++) {
    var rowArr = values[r];
    var rec = {};
    var id = '';

    for (var c = 0; c < headers.length; c++) {
      var colName = headers[c];
      if (!colName || schema.columns.indexOf(colName) === -1) continue;
      var raw = rowArr[c];
      var parsed = parseCellValue_(colName, raw, schema);
      if (colName === 'id') id = String(parsed || '').trim();
      if (parsed !== undefined) {
        rec[colName] = parsed;
      }
    }

    if (id) {
      rec.id = id;
      map[id] = rec;
    }
  }
  return map;
}

function writeRecordsToSheet_(sheet, schema, records) {
  var lastCol = Math.max(sheet.getLastColumn(), schema.columns.length);
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
    return String(h || '').trim();
  });

  // Sort deterministically by id
  var sorted = records.slice().sort(function (a, b) {
    return String(a.id || '').localeCompare(String(b.id || ''));
  });

  var oldLastRow = sheet.getLastRow();
  if (oldLastRow > 1) {
    sheet.getRange(2, 1, oldLastRow - 1, lastCol).clearContent();
  }
  if (!sorted.length) return;

  var matrix = sorted.map(function (rec) {
    return headers.map(function (colName) {
      if (!colName) return '';
      return formatValueForCell_(colName, rec[colName], schema);
    });
  });

  sheet.getRange(2, 1, matrix.length, headers.length).setValues(matrix);
}

function parseCellValue_(colName, raw, schema) {
  if (raw === '' || raw === null || raw === undefined) {
    if (schema.jsonCols.indexOf(colName) !== -1) return undefined;
    return null;
  }

  if (raw instanceof Date) {
    if (colName === 'due_date') {
      return Utilities.formatDate(raw, 'UTC', 'yyyy-MM-dd');
    }
    return raw.toISOString();
  }

  if (schema.jsonCols.indexOf(colName) !== -1) {
    if (typeof raw === 'object') return raw;
    try {
      return JSON.parse(String(raw));
    } catch (_e) {
      return {};
    }
  }

  if (schema.boolCols.indexOf(colName) !== -1) {
    if (typeof raw === 'boolean') return raw;
    var s = String(raw).trim().toLowerCase();
    return s === 'true' || s === '1' || s === 'yes';
  }

  if (schema.numCols.indexOf(colName) !== -1) {
    var num = Number(raw);
    return isNaN(num) ? null : num;
  }

  return String(raw).trim();
}

function formatValueForCell_(colName, val, schema) {
  if (val === null || val === undefined) return '';
  if (schema.jsonCols.indexOf(colName) !== -1) {
    return typeof val === 'string' ? val : JSON.stringify(val);
  }
  if (typeof val === 'boolean') return val;
  return val;
}

function parseIsoTime_(val) {
  if (!val) return 0;
  var t = Date.parse(String(val));
  return isNaN(t) ? 0 : t;
}

function findSchemaBySheetName_(name) {
  for (var i = 0; i < TABLE_SCHEMAS.length; i++) {
    if (TABLE_SCHEMAS[i].sheetName === name) return TABLE_SCHEMAS[i];
  }
  return null;
}

function findSchemaByTableName_(tableName) {
  for (var i = 0; i < TABLE_SCHEMAS.length; i++) {
    if (TABLE_SCHEMAS[i].tableName === tableName) return TABLE_SCHEMAS[i];
  }
  return null;
}
