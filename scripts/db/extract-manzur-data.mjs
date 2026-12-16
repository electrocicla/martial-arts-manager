#!/usr/bin/env node
/**
 * Extract tenant-isolated SQL data for a single organization (default: 'manzur')
 * from a `wrangler d1 export` SQL dump in strict FK- and trigger-safe order.
 *
 * Usage:
 *   node scripts/db/extract-manzur-data.mjs \
 *     --input .wrangler/backups/pre-manzur-split-20261215.sql \
 *     --output .wrangler/backups/manzur-data-20261215.sql \
 *     [--org manzur] [--include-platform-admins] [--json]
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';

export const EXCLUDED_TABLES = Object.freeze([
  'sessions',
  'auth_rate_limits',
  'd1_migrations',
]);

/**
 * Exact insertion order satisfying all SQLite foreign keys and all 32
 * production tenant-isolation triggers without disabling foreign keys.
 *
 * Circular FKs (users.student_id, users.approved_by,
 * organization_memberships.student_id, organization_memberships.requested_instructor_id)
 * are inserted as NULL initially and backfilled via UPDATE statements immediately
 * after `students` is inserted.
 */
export const PHASE_1_TABLES = Object.freeze([
  'organizations',
  'users',
  'platform_admins',
  'organization_memberships',
  'branches',
  'branch_staff',
  'students',
]);

export const PHASE_2_TABLES = Object.freeze([
  'student_branch_assignments',
  'classes',
  'attendance_qr_codes',
  'class_enrollments',
  'class_comments',
  'attendance',
  'payments',
  'belt_exams',
  'exam_assignments',
  'student_belt_history',
  'sparring_sessions',
  'tournament_participations',
  'notifications',
  'settings',
  'audit_logs',
]);

export const ALL_ORDERED_TABLES = Object.freeze([
  ...PHASE_1_TABLES,
  ...PHASE_2_TABLES,
]);

/**
 * Encode a JS primitive as a valid SQLite literal.
 * @param {string | number | null | undefined} value
 * @returns {string}
 */
export function encodeSqlLiteral(value) {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'NULL';
  return `'${String(value).replace(/'/g, "''")}'`;
}

/**
 * Decode a raw SQL value token from a `wrangler d1 export` INSERT VALUES list
 * into a JS primitive (`null | string | number`) for relational filtering.
 * @param {string} raw
 * @returns {string | number | null}
 */
export function decodeSqlLiteral(raw) {
  const trimmed = raw.trim();
  if (/^NULL$/i.test(trimmed)) return null;
  if (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2) {
    return trimmed.slice(1, -1).replace(/''/g, "'");
  }
  if (/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(trimmed)) {
    return Number(trimmed);
  }
  // Handle SQLite dump string concatenation expressions like replace('...', '\n', char(10))
  const replaceMatch = trimmed.match(/^replace\('((?:''|[^'])*)',\s*'\\n',\s*char\(10\)\)$/i);
  if (replaceMatch) {
    return replaceMatch[1].replace(/''/g, "'").replace(/\\n/g, '\n');
  }
  return trimmed;
}

/**
 * Split a comma-separated SQL VALUES argument list respecting quoted strings
 * and nested parentheses.
 * @param {string} tupleText
 * @returns {string[]}
 */
function splitSqlValueList(tupleText) {
  const items = [];
  let current = '';
  let inSingle = false;
  let inDouble = false;
  let depth = 0;

  for (let i = 0; i < tupleText.length; i += 1) {
    const ch = tupleText[i];
    if (inSingle) {
      current += ch;
      if (ch === "'") {
        if (tupleText[i + 1] === "'") {
          current += tupleText[i + 1];
          i += 1;
        } else {
          inSingle = false;
        }
      }
      continue;
    }
    if (inDouble) {
      current += ch;
      if (ch === '"') {
        if (tupleText[i + 1] === '"') {
          current += tupleText[i + 1];
          i += 1;
        } else {
          inDouble = false;
        }
      }
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      current += ch;
    } else if (ch === '"') {
      inDouble = true;
      current += ch;
    } else if (ch === '(') {
      depth += 1;
      current += ch;
    } else if (ch === ')') {
      depth -= 1;
      current += ch;
    } else if (ch === ',' && depth === 0) {
      items.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim().length > 0) {
    items.push(current.trim());
  }
  return items;
}

/**
 * Split a SQL dump into individual top-level statements while respecting
 * quoted strings, SQL comments, and BEGIN ... END trigger blocks.
 * @param {string} sqlText
 * @returns {string[]}
 */
export function splitSqlStatements(sqlText) {
  const statements = [];
  let start = 0;
  let inSingle = false;
  let inDouble = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < sqlText.length; i += 1) {
    const ch = sqlText[i];
    const next = sqlText[i + 1];

    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i += 1;
      }
      continue;
    }
    if (inSingle) {
      if (ch === "'") {
        if (next === "'") {
          i += 1;
        } else {
          inSingle = false;
        }
      }
      continue;
    }
    if (inDouble) {
      if (ch === '"') {
        if (next === '"') {
          i += 1;
        } else {
          inDouble = false;
        }
      }
      continue;
    }

    if (ch === '-' && next === '-') {
      inLineComment = true;
      i += 1;
    } else if (ch === '/' && next === '*') {
      inBlockComment = true;
      i += 1;
    } else if (ch === "'") {
      inSingle = true;
    } else if (ch === '"') {
      inDouble = true;
    } else if (ch === ';') {
      const stmt = sqlText.slice(start, i + 1).trim();
      if (stmt.length > 0) statements.push(stmt);
      start = i + 1;
    }
  }

  const tail = sqlText.slice(start).trim();
  if (tail.length > 0) statements.push(tail);
  return statements;
}

/**
 * Parse all `INSERT INTO ... VALUES (...);` statements from a SQL dump.
 * Preserves exact raw SQL tokens alongside decoded JS values.
 * @param {string} sqlText
 * @returns {Array<{ table: string, columns: string[], rawValues: string[], row: Record<string, string | number | null>, rawByCol: Record<string, string> }>}
 */
export function parseInsertStatements(sqlText) {
  const statements = splitSqlStatements(sqlText);
  const parsed = [];

  for (const stmt of statements) {
    const match = stmt.match(
      /^INSERT\s+(?:OR\s+\w+\s+)?INTO\s+(?:"([^"]+)"|`([^`]+)`|([a-zA-Z0-9_]+))\s*\(([^)]+)\)\s*VALUES\s*\(([\s\S]*)\)\s*;$/i,
    );
    if (!match) continue;

    const table = match[1] ?? match[2] ?? match[3];
    const columns = match[4]
      .split(',')
      .map((col) => col.trim().replace(/^["`]|["`]$/g, ''));
    const rawValues = splitSqlValueList(match[5]);

    if (columns.length !== rawValues.length) {
      throw new Error(
        `Column/value count mismatch in INSERT INTO "${table}": ${columns.length} columns vs ${rawValues.length} values`,
      );
    }

    /** @type {Record<string, string | number | null>} */
    const row = {};
    /** @type {Record<string, string>} */
    const rawByCol = {};
    for (let i = 0; i < columns.length; i += 1) {
      const col = columns[i];
      rawByCol[col] = rawValues[i];
      row[col] = decodeSqlLiteral(rawValues[i]);
    }

    parsed.push({ table, columns, rawValues, row, rawByCol });
  }

  return parsed;
}

/**
 * Extract the R2 object key from an avatar_url stored in `users` or `students`.
 * Supports `/api/avatars?key=avatars%2F...`, full URLs with `?key=...`,
 * and direct `avatars/...` keys.
 * @param {string | number | null | undefined} avatarUrl
 * @returns {string | null}
 */
export function extractAvatarR2Key(avatarUrl) {
  if (typeof avatarUrl !== 'string') return null;
  const trimmed = avatarUrl.trim();
  if (!trimmed) return null;

  if (trimmed.includes('key=')) {
    try {
      const parsed = new URL(trimmed, 'https://local.invalid');
      const key = parsed.searchParams.get('key');
      return key && key.trim().length > 0 ? key.trim() : null;
    } catch {
      return null;
    }
  }

  if (trimmed.startsWith('avatars/')) {
    return trimmed;
  }

  return null;
}

/**
 * Format an INSERT statement for a parsed record, optionally overriding specific
 * columns with raw SQL expressions (e.g. 'NULL').
 * @param {{ table: string, columns: string[], rawByCol: Record<string, string> }} record
 * @param {Record<string, string>} [rawOverrides]
 * @returns {string}
 */
function formatInsert(record, rawOverrides = {}) {
  const quotedCols = record.columns.map((c) => `"${c}"`).join(',');
  const vals = record.columns.map((c) => (
    Object.prototype.hasOwnProperty.call(rawOverrides, c)
      ? rawOverrides[c]
      : record.rawByCol[c]
  )).join(',');
  return `INSERT INTO "${record.table}" (${quotedCols}) VALUES(${vals});`;
}

/**
 * Extract all tenant-scoped data for `organizationId` (default: `'manzur'`)
 * from a full `wrangler d1 export` SQL string.
 *
 * @param {string} sqlText
 * @param {{ organizationId?: string, includePlatformAdmins?: boolean }} [options]
 */
export function extractOrganizationData(sqlText, options = {}) {
  const organizationId = options.organizationId ?? 'manzur';
  const includePlatformAdmins = Boolean(options.includePlatformAdmins);

  const inserts = parseInsertStatements(sqlText);
  /** @type {Record<string, typeof inserts>} */
  const byTable = {};
  for (const record of inserts) {
    if (!byTable[record.table]) byTable[record.table] = [];
    byTable[record.table].push(record);
  }

  const getRows = (table) => byTable[table] ?? [];

  // 1. Primary tenant-scoped tables
  const organizations = getRows('organizations').filter((r) => r.row.id === organizationId);
  const orgMemberships = getRows('organization_memberships').filter((r) => r.row.organization_id === organizationId);
  const branches = getRows('branches').filter((r) => r.row.organization_id === organizationId);
  const students = getRows('students').filter((r) => r.row.organization_id === organizationId);
  const beltExams = getRows('belt_exams').filter((r) => r.row.organization_id === organizationId);
  const notifications = getRows('notifications').filter((r) => r.row.organization_id === organizationId);
  const settings = getRows('settings').filter((r) => r.row.organization_id === organizationId);

  const branchIds = new Set(branches.map((r) => String(r.row.id)));
  const studentIds = new Set(students.map((r) => String(r.row.id)));
  const examIds = new Set(beltExams.map((r) => String(r.row.id)));

  // 2. Branch- and student-scoped child tables
  const branchStaff = getRows('branch_staff').filter((r) => branchIds.has(String(r.row.branch_id)));
  const studentBranchAssignments = getRows('student_branch_assignments').filter(
    (r) => studentIds.has(String(r.row.student_id)) && branchIds.has(String(r.row.branch_id)),
  );
  const classes = getRows('classes').filter((r) => branchIds.has(String(r.row.branch_id)));
  const classIds = new Set(classes.map((r) => String(r.row.id)));

  const attendanceQrCodes = getRows('attendance_qr_codes').filter(
    (r) => branchIds.has(String(r.row.branch_id))
      && (r.row.class_id === null || classIds.has(String(r.row.class_id))),
  );
  const qrCodeIds = new Set(attendanceQrCodes.map((r) => String(r.row.id)));

  const classEnrollments = getRows('class_enrollments').filter(
    (r) => classIds.has(String(r.row.class_id)) && studentIds.has(String(r.row.student_id)),
  );
  const classComments = getRows('class_comments').filter(
    (r) => classIds.has(String(r.row.class_id)),
  );
  const attendance = getRows('attendance').filter(
    (r) => classIds.has(String(r.row.class_id)) && studentIds.has(String(r.row.student_id)),
  );
  const payments = getRows('payments').filter(
    (r) => studentIds.has(String(r.row.student_id)) && branchIds.has(String(r.row.branch_id)),
  );
  const examAssignments = getRows('exam_assignments').filter(
    (r) => examIds.has(String(r.row.exam_id)) && studentIds.has(String(r.row.student_id)),
  );
  const studentBeltHistory = getRows('student_belt_history').filter(
    (r) => studentIds.has(String(r.row.student_id)),
  );
  const sparringSessions = getRows('sparring_sessions').filter(
    (r) => studentIds.has(String(r.row.student_id))
      && (r.row.organization_id === organizationId || r.row.organization_id === null),
  );
  const tournamentParticipations = getRows('tournament_participations').filter(
    (r) => studentIds.has(String(r.row.student_id))
      && (r.row.organization_id === organizationId || r.row.organization_id === null),
  );

  // 3. Resolve tenant user set (members + optional platform admins + NOT NULL FK actors)
  const userIds = new Set();
  for (const m of orgMemberships) {
    if (m.row.user_id) userIds.add(String(m.row.user_id));
  }

  const platformAdmins = includePlatformAdmins ? getRows('platform_admins') : [];
  for (const pa of platformAdmins) {
    if (pa.row.user_id) userIds.add(String(pa.row.user_id));
  }

  // Ensure any user referenced by a NOT NULL user FK on an extracted row is included
  const requiredActorSources = [
    [branchStaff, ['user_id']],
    [classComments, ['author_id']],
    [attendanceQrCodes, ['instructor_id']],
    [beltExams, ['examiner_id', 'created_by']],
    [notifications, ['user_id']],
    [settings, ['owner_id']],
  ];
  for (const [rows, cols] of requiredActorSources) {
    for (const r of rows) {
      for (const col of cols) {
        if (r.row[col]) userIds.add(String(r.row[col]));
      }
    }
  }

  const users = getRows('users').filter((r) => userIds.has(String(r.row.id)));
  const extractedUserIds = new Set(users.map((r) => String(r.row.id)));

  // Identify users who ONLY belong to this organization (safe for user-level audit logs)
  const otherOrgUserIds = new Set(
    getRows('organization_memberships')
      .filter((r) => r.row.organization_id !== organizationId)
      .map((r) => String(r.row.user_id)),
  );

  // 4. Tenant-scoped audit_logs (only entries referencing extracted tenant entities)
  const tenantEntityIds = new Set([
    ...organizations.map((r) => String(r.row.id)),
    ...branches.map((r) => String(r.row.id)),
    ...students.map((r) => String(r.row.id)),
    ...studentBranchAssignments.map((r) => String(r.row.id)),
    ...classes.map((r) => String(r.row.id)),
    ...attendanceQrCodes.map((r) => String(r.row.id)),
    ...classEnrollments.map((r) => String(r.row.id)),
    ...classComments.map((r) => String(r.row.id)),
    ...attendance.map((r) => String(r.row.id)),
    ...payments.map((r) => String(r.row.id)),
    ...beltExams.map((r) => String(r.row.id)),
    ...examAssignments.map((r) => String(r.row.id)),
    ...studentBeltHistory.map((r) => String(r.row.id)),
    ...sparringSessions.map((r) => String(r.row.id)),
    ...tournamentParticipations.map((r) => String(r.row.id)),
    ...notifications.map((r) => String(r.row.id)),
    ...settings.map((r) => String(r.row.id)),
    ...[...extractedUserIds].filter((uid) => !otherOrgUserIds.has(uid)),
  ]);

  const auditLogs = getRows('audit_logs').filter(
    (r) => extractedUserIds.has(String(r.row.user_id))
      && tenantEntityIds.has(String(r.row.entity_id)),
  );

  // 5. Build extracted map and emit FK- and trigger-safe SQL
  /** @type {Record<string, typeof inserts>} */
  const extracted = {
    organizations,
    users,
    platform_admins: platformAdmins.filter((r) => extractedUserIds.has(String(r.row.user_id))),
    organization_memberships: orgMemberships.filter((r) => extractedUserIds.has(String(r.row.user_id))),
    branches,
    branch_staff: branchStaff.filter((r) => extractedUserIds.has(String(r.row.user_id))),
    students,
    student_branch_assignments: studentBranchAssignments,
    classes,
    attendance_qr_codes: attendanceQrCodes,
    class_enrollments: classEnrollments,
    class_comments: classComments,
    attendance,
    payments,
    belt_exams: beltExams,
    exam_assignments: examAssignments,
    student_belt_history: studentBeltHistory,
    sparring_sessions: sparringSessions,
    tournament_participations: tournamentParticipations,
    notifications,
    settings,
    audit_logs: auditLogs,
  };

  /**
   * Build safe nullable FK overrides for a record so no row references
   * an excluded user/entity from another organization.
   * @param {string} table
   * @param {typeof inserts[number]} record
   * @returns {Record<string, string>}
   */
  function buildOverrides(table, record) {
    /** @type {Record<string, string>} */
    const overrides = {};
    const nullifyIfMissing = (col, validSet) => {
      if (record.row[col] !== null && record.row[col] !== undefined && !validSet.has(String(record.row[col]))) {
        overrides[col] = 'NULL';
      }
    };

    if (table === 'users') {
      // Break circular FKs initially; backfilled after students are inserted.
      if (record.row.student_id !== null) overrides.student_id = 'NULL';
      if (record.row.approved_by !== null) overrides.approved_by = 'NULL';
    } else if (table === 'organization_memberships') {
      // Break circular FKs & triggers initially; backfilled after students and staff exist.
      if (record.row.student_id !== null) overrides.student_id = 'NULL';
      if (record.row.requested_instructor_id !== null) overrides.requested_instructor_id = 'NULL';
      nullifyIfMissing('approved_by', extractedUserIds);
    } else if (table === 'branches') {
      nullifyIfMissing('created_by', extractedUserIds);
    } else if (table === 'branch_staff') {
      nullifyIfMissing('created_by', extractedUserIds);
    } else if (table === 'students') {
      nullifyIfMissing('instructor_id', extractedUserIds);
      nullifyIfMissing('created_by', extractedUserIds);
      nullifyIfMissing('updated_by', extractedUserIds);
    } else if (table === 'student_branch_assignments') {
      nullifyIfMissing('source_branch_id', branchIds);
      nullifyIfMissing('assigned_by', extractedUserIds);
    } else if (table === 'classes') {
      nullifyIfMissing('instructor_id', extractedUserIds);
      nullifyIfMissing('created_by', extractedUserIds);
      nullifyIfMissing('updated_by', extractedUserIds);
    } else if (table === 'class_enrollments') {
      nullifyIfMissing('created_by', extractedUserIds);
    } else if (table === 'attendance') {
      nullifyIfMissing('qr_code_id', qrCodeIds);
    } else if (table === 'payments') {
      nullifyIfMissing('created_by', extractedUserIds);
      nullifyIfMissing('updated_by', extractedUserIds);
    } else if (table === 'student_belt_history') {
      nullifyIfMissing('exam_id', examIds);
    } else if (table === 'sparring_sessions') {
      nullifyIfMissing('class_id', classIds);
      nullifyIfMissing('instructor_id', extractedUserIds);
      nullifyIfMissing('created_by', extractedUserIds);
    } else if (table === 'tournament_participations') {
      nullifyIfMissing('created_by', extractedUserIds);
    } else if (table === 'notifications') {
      nullifyIfMissing('confirmation_notify_user_id', extractedUserIds);
    }

    return overrides;
  }

  const lines = [
    `-- Tenant-isolated data extract for organization_id = '${organizationId}'`,
    `-- Excluded tables: ${EXCLUDED_TABLES.join(', ')}${includePlatformAdmins ? '' : ', platform_admins'}`,
    '-- Ordered for strict foreign-key and tenant-isolation trigger compatibility.',
    '',
  ];

  // Phase 1 inserts
  for (const table of PHASE_1_TABLES) {
    const rows = extracted[table];
    if (rows.length === 0) continue;
    lines.push(`-- ${table} (${rows.length})`);
    for (const record of rows) {
      lines.push(formatInsert(record, buildOverrides(table, record)));
    }
    lines.push('');
  }

  // Circular FK backfill UPDATE statements
  const backfillStatements = [];
  const backfillCounts = {
    usersStudentId: 0,
    usersApprovedBy: 0,
    membershipsStudentId: 0,
    membershipsRequestedInstructorId: 0,
  };

  for (const u of extracted.users) {
    const uid = String(u.row.id);
    if (u.row.student_id !== null && studentIds.has(String(u.row.student_id))) {
      backfillStatements.push(
        `UPDATE "users" SET "student_id" = ${encodeSqlLiteral(String(u.row.student_id))} WHERE "id" = ${encodeSqlLiteral(uid)};`,
      );
      backfillCounts.usersStudentId += 1;
    }
    if (u.row.approved_by !== null && extractedUserIds.has(String(u.row.approved_by))) {
      backfillStatements.push(
        `UPDATE "users" SET "approved_by" = ${encodeSqlLiteral(String(u.row.approved_by))} WHERE "id" = ${encodeSqlLiteral(uid)};`,
      );
      backfillCounts.usersApprovedBy += 1;
    }
  }

  for (const m of extracted.organization_memberships) {
    const orgId = String(m.row.organization_id);
    const uid = String(m.row.user_id);
    if (m.row.student_id !== null && studentIds.has(String(m.row.student_id))) {
      backfillStatements.push(
        `UPDATE "organization_memberships" SET "student_id" = ${encodeSqlLiteral(String(m.row.student_id))} WHERE "organization_id" = ${encodeSqlLiteral(orgId)} AND "user_id" = ${encodeSqlLiteral(uid)};`,
      );
      backfillCounts.membershipsStudentId += 1;
    }
    if (
      m.row.requested_instructor_id !== null
      && extractedUserIds.has(String(m.row.requested_instructor_id))
    ) {
      backfillStatements.push(
        `UPDATE "organization_memberships" SET "requested_instructor_id" = ${encodeSqlLiteral(String(m.row.requested_instructor_id))} WHERE "organization_id" = ${encodeSqlLiteral(orgId)} AND "user_id" = ${encodeSqlLiteral(uid)};`,
      );
      backfillCounts.membershipsRequestedInstructorId += 1;
    }
  }

  if (backfillStatements.length > 0) {
    lines.push(`-- circular FK backfill (${backfillStatements.length})`);
    lines.push(...backfillStatements);
    lines.push('');
  }

  // Phase 2 inserts
  for (const table of PHASE_2_TABLES) {
    const rows = extracted[table];
    if (rows.length === 0) continue;
    lines.push(`-- ${table} (${rows.length})`);
    for (const record of rows) {
      lines.push(formatInsert(record, buildOverrides(table, record)));
    }
    lines.push('');
  }

  // 6. Collect unique sorted R2 avatar keys
  const avatarKeySet = new Set();
  for (const u of extracted.users) {
    const key = extractAvatarR2Key(u.row.avatar_url);
    if (key) avatarKeySet.add(key);
  }
  for (const s of extracted.students) {
    const key = extractAvatarR2Key(s.row.avatar_url);
    if (key) avatarKeySet.add(key);
  }
  const avatarKeys = [...avatarKeySet].sort();

  /** @type {Record<string, number>} */
  const counts = {};
  let totalRows = 0;
  for (const table of ALL_ORDERED_TABLES) {
    counts[table] = extracted[table].length;
    totalRows += extracted[table].length;
  }

  return {
    organizationId,
    includePlatformAdmins,
    sql: lines.join('\n'),
    counts,
    backfillCounts,
    totalRows,
    avatarKeys,
    excludedTables: includePlatformAdmins
      ? [...EXCLUDED_TABLES]
      : [...EXCLUDED_TABLES, 'platform_admins'],
  };
}

/**
 * Parse CLI arguments for `extract-manzur-data.mjs`.
 * @param {string[]} argv
 */
export function parseCliArgs(argv) {
  let input = '';
  let output = '';
  let organizationId = 'manzur';
  let includePlatformAdmins = false;
  let json = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--input' || arg === '-i') {
      input = argv[++i] ?? '';
    } else if (arg === '--output' || arg === '-o') {
      output = argv[++i] ?? '';
    } else if (arg === '--org') {
      organizationId = argv[++i] ?? 'manzur';
    } else if (arg === '--include-platform-admins') {
      includePlatformAdmins = true;
    } else if (arg === '--json') {
      json = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (!input) throw new Error('Missing required --input <path> argument');
  if (!output) throw new Error('Missing required --output <path> argument');

  return { input, output, organizationId, includePlatformAdmins, json };
}

/**
 * Format a human-readable summary report of extraction counts and R2 avatar keys.
 * @param {ReturnType<typeof extractOrganizationData>} result
 */
export function formatSummaryReport(result) {
  const lines = [
    `Organization: ${result.organizationId}`,
    `Total rows extracted: ${result.totalRows}`,
    `Excluded tables: ${result.excludedTables.join(', ')}`,
    '',
    'Row counts per table:',
  ];
  for (const [table, count] of Object.entries(result.counts)) {
    if (count > 0) {
      lines.push(`  ${table.padEnd(28)} ${count}`);
    }
  }
  lines.push('');
  lines.push(
    `Circular FK backfills: users.student_id=${result.backfillCounts.usersStudentId}, `
    + `users.approved_by=${result.backfillCounts.usersApprovedBy}, `
    + `organization_memberships.student_id=${result.backfillCounts.membershipsStudentId}, `
    + `organization_memberships.requested_instructor_id=${result.backfillCounts.membershipsRequestedInstructorId}`,
  );
  lines.push('');
  lines.push(`R2 avatar keys to migrate (${result.avatarKeys.length}):`);
  for (const key of result.avatarKeys) {
    lines.push(`  - ${key}`);
  }
  return lines.join('\n');
}

async function runCli(argv) {
  const args = parseCliArgs(argv);
  const sqlText = await readFile(args.input, 'utf8');
  const result = extractOrganizationData(sqlText, {
    organizationId: args.organizationId,
    includePlatformAdmins: args.includePlatformAdmins,
  });

  await mkdir(dirname(args.output), { recursive: true });
  await writeFile(args.output, result.sql, 'utf8');

  if (args.json) {
    console.log(JSON.stringify({
      organizationId: result.organizationId,
      input: args.input,
      output: args.output,
      totalRows: result.totalRows,
      counts: result.counts,
      backfillCounts: result.backfillCounts,
      excludedTables: result.excludedTables,
      avatarKeys: result.avatarKeys,
    }, null, 2));
  } else {
    console.log(formatSummaryReport(result));
    console.log(`\nWrote extracted SQL to ${args.output}`);
  }
}

if (process.argv[1]?.endsWith('extract-manzur-data.mjs')) {
  runCli(process.argv.slice(2)).catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
