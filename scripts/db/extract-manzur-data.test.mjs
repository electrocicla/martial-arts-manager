import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, test } from 'vitest';
import {
  extractAvatarR2Key,
  extractOrganizationData,
  parseCliArgs,
  parseInsertStatements,
} from './extract-manzur-data.mjs';
import { assertManzurDedicatedBindings } from '../web/deploy-web.mjs';

const MULTI_ORG_DUMP = `
PRAGMA defer_foreign_keys=TRUE;
CREATE TABLE organizations (id TEXT PRIMARY KEY, slug TEXT, name TEXT, is_active INTEGER, created_at TEXT, updated_at TEXT);
INSERT INTO "organizations" ("id","slug","name","is_active","created_at","updated_at") VALUES('hamarr','hamarr','HAMARR',1,'2025-01-01','2025-01-01');
INSERT INTO "organizations" ("id","slug","name","is_active","created_at","updated_at") VALUES('manzur','manzur','Manzur Bros',1,'2026-01-01','2026-01-01');

INSERT INTO "users" ("id","email","password_hash","name","role","student_id","avatar_url","is_active","created_at","updated_at","is_approved","approved_by","approved_at","registration_notes") VALUES('u-hamarr-admin','admin@hamarr.cl','hash1','Hamarr Admin','admin',NULL,'/api/avatars?key=avatars%2Fhamarr%2Fadmin.jpg',1,'2025-01-01','2025-01-01',1,NULL,NULL,NULL);
INSERT INTO "users" ("id","email","password_hash","name","role","student_id","avatar_url","is_active","created_at","updated_at","is_approved","approved_by","approved_at","registration_notes") VALUES('u-hamarr-student','student@hamarr.cl','hash2','Hamarr Student','student','s-hamarr-1','/api/avatars?key=avatars%2Fhamarr%2Fstudent.jpg',1,'2025-01-02','2025-01-02',1,'u-hamarr-admin','2025-01-02',NULL);
INSERT INTO "users" ("id","email","password_hash","name","role","student_id","avatar_url","is_active","created_at","updated_at","is_approved","approved_by","approved_at","registration_notes") VALUES('u-manzur-admin','admin@manzurbros.cl','hash3','Manzur Admin','admin',NULL,'/api/avatars?key=avatars%2Fu-manzur-admin%2Fprofile-1.png',1,'2026-01-01','2026-01-01',1,NULL,NULL,NULL);
INSERT INTO "users" ("id","email","password_hash","name","role","student_id","avatar_url","is_active","created_at","updated_at","is_approved","approved_by","approved_at","registration_notes") VALUES('u-manzur-student','student@manzurbros.cl','hash4','Manzur O''Connor','student','s-manzur-1','/api/avatars?key=avatars%2Fu-manzur-student%2Fs-manzur-1.jpeg',1,'2026-01-05','2026-01-05',1,'u-manzur-admin','2026-01-05',NULL);
INSERT INTO "users" ("id","email","password_hash","name","role","student_id","avatar_url","is_active","created_at","updated_at","is_approved","approved_by","approved_at","registration_notes") VALUES('u-platform-admin','platform@electrocicla.com','hash5','Platform Admin','admin',NULL,NULL,1,'2025-01-01','2025-01-01',1,NULL,NULL,NULL);

INSERT INTO "platform_admins" ("user_id","created_at") VALUES('u-platform-admin','2025-01-01');

INSERT INTO "sessions" ("id","user_id","refresh_token","expires_at","created_at","ip_address","user_agent") VALUES('sess-1','u-manzur-admin','tok-1','2027-01-01','2026-01-01','1.1.1.1','Mozilla');
INSERT INTO "auth_rate_limits" ("bucket","window_end","attempts") VALUES('login:1.1.1.1',999999999,3);

INSERT INTO "organization_memberships" ("organization_id","user_id","role","status","is_active","student_id","approved_by","approved_at","created_at","updated_at","requested_instructor_id") VALUES('hamarr','u-hamarr-admin','admin','active',1,NULL,NULL,NULL,'2025-01-01','2025-01-01',NULL);
INSERT INTO "organization_memberships" ("organization_id","user_id","role","status","is_active","student_id","approved_by","approved_at","created_at","updated_at","requested_instructor_id") VALUES('hamarr','u-hamarr-student','student','active',1,'s-hamarr-1','u-hamarr-admin','2025-01-02','2025-01-02','2025-01-02','u-hamarr-admin');
INSERT INTO "organization_memberships" ("organization_id","user_id","role","status","is_active","student_id","approved_by","approved_at","created_at","updated_at","requested_instructor_id") VALUES('manzur','u-manzur-admin','admin','active',1,NULL,NULL,NULL,'2026-01-01','2026-01-01',NULL);
INSERT INTO "organization_memberships" ("organization_id","user_id","role","status","is_active","student_id","approved_by","approved_at","created_at","updated_at","requested_instructor_id") VALUES('manzur','u-manzur-student','student','active',1,'s-manzur-1','u-manzur-admin','2026-01-05','2026-01-05','2026-01-05','u-manzur-admin');

INSERT INTO "branches" ("id","name","address","phone","email","notes","is_main","is_active","created_by","created_at","updated_at","organization_id") VALUES('b-hamarr-main','Hamarr HQ',NULL,NULL,NULL,NULL,1,1,'u-hamarr-admin','2025-01-01','2025-01-01','hamarr');
INSERT INTO "branches" ("id","name","address","phone","email","notes","is_main","is_active","created_by","created_at","updated_at","organization_id") VALUES('b-manzur-main','Manzur HQ',NULL,NULL,NULL,NULL,1,1,'u-manzur-admin','2026-01-01','2026-01-01','manzur');

INSERT INTO "branch_staff" ("branch_id","user_id","created_by","created_at") VALUES('b-hamarr-main','u-hamarr-admin','u-hamarr-admin','2025-01-01');
INSERT INTO "branch_staff" ("branch_id","user_id","created_by","created_at") VALUES('b-manzur-main','u-manzur-admin','u-manzur-admin','2026-01-01');

INSERT INTO "students" ("id","name","email","phone","belt","discipline","join_date","date_of_birth","emergency_contact_name","emergency_contact_phone","avatar_url","notes","is_active","created_by","updated_by","created_at","updated_at","deleted_at","instructor_id","disciplines","branch_id","organization_id") VALUES('s-hamarr-1','Hamarr Student','student@hamarr.cl',NULL,'white','BJJ','2025-01-02',NULL,NULL,NULL,'/api/avatars?key=avatars%2Fhamarr%2Fstudent-card.jpg',NULL,1,'u-hamarr-admin',NULL,'2025-01-02','2025-01-02',NULL,'u-hamarr-admin',NULL,'b-hamarr-main','hamarr');
INSERT INTO "students" ("id","name","email","phone","belt","discipline","join_date","date_of_birth","emergency_contact_name","emergency_contact_phone","avatar_url","notes","is_active","created_by","updated_by","created_at","updated_at","deleted_at","instructor_id","disciplines","branch_id","organization_id") VALUES('s-manzur-1','Manzur O''Connor','student@manzurbros.cl',NULL,'blue','BJJ','2026-01-05',NULL,NULL,NULL,'/api/avatars?key=avatars%2Fu-manzur-student%2Fs-manzur-1-card.webp',NULL,1,'u-manzur-admin',NULL,'2026-01-05','2026-01-05',NULL,'u-manzur-admin',NULL,'b-manzur-main','manzur');

INSERT INTO "student_branch_assignments" ("id","student_id","branch_id","source_branch_id","started_at","ended_at","reason","assigned_by","created_at") VALUES('sba-manzur-1','s-manzur-1','b-manzur-main',NULL,'2026-01-05',NULL,'initial','u-manzur-admin','2026-01-05');
INSERT INTO "classes" ("id","name","discipline","date","time","location","instructor","max_students","description","is_recurring","recurrence_pattern","is_active","created_by","updated_by","created_at","updated_at","deleted_at","parent_course_id","instructor_id","branch_id") VALUES('c-hamarr-1','Hamarr BJJ','BJJ','2026-02-01','19:00','Mat 1','Hamarr Admin',20,NULL,0,NULL,1,'u-hamarr-admin',NULL,'2026-01-01','2026-01-01',NULL,NULL,'u-hamarr-admin','b-hamarr-main');
INSERT INTO "classes" ("id","name","discipline","date","time","location","instructor","max_students","description","is_recurring","recurrence_pattern","is_active","created_by","updated_by","created_at","updated_at","deleted_at","parent_course_id","instructor_id","branch_id") VALUES('c-manzur-1','Manzur BJJ','BJJ','2026-02-01','20:00','Mat A','Manzur Admin',25,NULL,0,NULL,1,'u-manzur-admin',NULL,'2026-01-05','2026-01-05',NULL,NULL,'u-manzur-admin','b-manzur-main');

INSERT INTO "attendance_qr_codes" ("id","instructor_id","class_id","location","code","is_active","valid_from","valid_until","check_in_radius_meters","created_at","updated_at","deleted_at","branch_id") VALUES('qr-manzur-1','u-manzur-admin','c-manzur-1','Mat A','code-manzur-1',1,NULL,NULL,NULL,'2026-02-01','2026-02-01',NULL,'b-manzur-main');
INSERT INTO "class_enrollments" ("id","class_id","student_id","enrolled_at","enrollment_status","created_by","created_at","updated_at") VALUES('enr-manzur-1','c-manzur-1','s-manzur-1','2026-02-01','active','u-manzur-admin','2026-02-01','2026-02-01');
INSERT INTO "class_comments" ("id","class_id","comment","author_id","created_at","updated_at","deleted_at") VALUES('cmt-manzur-1','c-manzur-1','Great roll!','u-manzur-admin','2026-02-01',NULL,NULL);
INSERT INTO "attendance" ("id","class_id","student_id","attended","check_in_time","notes","created_at","updated_at","check_in_method","qr_code_id","device_info","latitude","longitude") VALUES('att-manzur-1','c-manzur-1','s-manzur-1',1,'2026-02-01T20:01:00Z',NULL,'2026-02-01','2026-02-01','qr','qr-manzur-1',NULL,NULL,NULL);
INSERT INTO "payments" ("id","student_id","branch_id","amount","date","type","notes","status","payment_method","payment_source","external_id","external_reference","receipt_url","created_by","updated_by","created_at","updated_at","deleted_at") VALUES('pay-hamarr-1','s-hamarr-1','b-hamarr-main',35000,'2026-02-01','monthly',NULL,'completed','cash','manual',NULL,NULL,NULL,'u-hamarr-admin',NULL,'2026-02-01','2026-02-01',NULL);
INSERT INTO "payments" ("id","student_id","branch_id","amount","date","type","notes","status","payment_method","payment_source","external_id","external_reference","receipt_url","created_by","updated_by","created_at","updated_at","deleted_at") VALUES('pay-manzur-1','s-manzur-1','b-manzur-main',45000,'2026-02-01','monthly',NULL,'completed','transfer','manual',NULL,NULL,NULL,'u-manzur-admin',NULL,'2026-02-01','2026-02-01',NULL);
INSERT INTO "belt_exams" ("id","belt_level","exam_date","exam_time","location","examiner_id","discipline","status","max_candidates","notes","created_by","created_at","updated_at","organization_id") VALUES('ex-manzur-1','purple','2026-06-01','18:00','Mat A','u-manzur-admin','BJJ','scheduled',15,NULL,'u-manzur-admin','2026-02-01','2026-02-01','manzur');
INSERT INTO "exam_assignments" ("id","exam_id","student_id","status","result","score","feedback","assigned_at","completed_at") VALUES('exa-manzur-1','ex-manzur-1','s-manzur-1','assigned',NULL,NULL,NULL,'2026-02-01',NULL);
INSERT INTO "student_belt_history" ("id","student_id","from_belt","to_belt","exam_id","promotion_date","notes","created_at") VALUES('bh-manzur-1','s-manzur-1','white','blue','ex-manzur-1','2026-01-10',NULL,'2026-01-10');
INSERT INTO "sparring_sessions" ("id","student_id","class_id","instructor_id","sessions_count","session_date","intensity","partner_name","notes","created_by","created_at","updated_at","deleted_at","organization_id") VALUES('sp-manzur-1','s-manzur-1','c-manzur-1','u-manzur-admin',3,'2026-02-01','medium',NULL,NULL,'u-manzur-admin','2026-02-01','2026-02-01',NULL,'manzur');
INSERT INTO "tournament_participations" ("id","student_id","tournament_name","tournament_date","belt_at_time","placement","notes","created_by","created_at","updated_at","deleted_at","organization_id") VALUES('tp-manzur-1','s-manzur-1','Santiago Open','2026-03-01','blue','gold',NULL,'u-manzur-admin','2026-03-01','2026-03-01',NULL,'manzur');
INSERT INTO "notifications" ("id","user_id","message","type","read","created_at","requires_confirmation","confirmed_at","action_type","metadata","confirmation_notify_user_id","organization_id") VALUES('not-manzur-1','u-manzur-student','Welcome to Manzur Bros','info',0,'2026-01-05',0,NULL,NULL,NULL,NULL,'manzur');
INSERT INTO "settings" ("id","owner_id","section","value","created_at","updated_at","branch_id","organization_id") VALUES('set-manzur-1','u-manzur-admin','general','{"currency":"CLP"}','2026-01-01','2026-01-01','b-manzur-main','manzur');
INSERT INTO "audit_logs" ("id","user_id","action","entity_type","entity_id","changes","ip_address","timestamp") VALUES('aud-hamarr-1','u-hamarr-admin','create','student','s-hamarr-1','{}','1.1.1.1','2025-01-02');
INSERT INTO "audit_logs" ("id","user_id","action","entity_type","entity_id","changes","ip_address","timestamp") VALUES('aud-manzur-1','u-manzur-admin','create','student','s-manzur-1','{}','2.2.2.2','2026-01-05');
`;

describe('extract-manzur-data', () => {
  test('extracts only Manzur rows across all tables and excludes Hamarr, sessions, rate limits, and platform_admins by default', () => {
    const result = extractOrganizationData(MULTI_ORG_DUMP);

    assert.equal(result.organizationId, 'manzur');
    assert.equal(result.counts.organizations, 1);
    assert.equal(result.counts.users, 2);
    assert.equal(result.counts.platform_admins, 0);
    assert.equal(result.counts.organization_memberships, 2);
    assert.equal(result.counts.branches, 1);
    assert.equal(result.counts.branch_staff, 1);
    assert.equal(result.counts.students, 1);
    assert.equal(result.counts.student_branch_assignments, 1);
    assert.equal(result.counts.classes, 1);
    assert.equal(result.counts.attendance_qr_codes, 1);
    assert.equal(result.counts.class_enrollments, 1);
    assert.equal(result.counts.class_comments, 1);
    assert.equal(result.counts.attendance, 1);
    assert.equal(result.counts.payments, 1);
    assert.equal(result.counts.belt_exams, 1);
    assert.equal(result.counts.exam_assignments, 1);
    assert.equal(result.counts.student_belt_history, 1);
    assert.equal(result.counts.sparring_sessions, 1);
    assert.equal(result.counts.tournament_participations, 1);
    assert.equal(result.counts.notifications, 1);
    assert.equal(result.counts.settings, 1);
    assert.equal(result.counts.audit_logs, 1);

    // Zero leakage of Hamarr rows, sessions, rate limits, or platform_admins
    assert.doesNotMatch(result.sql, /hamarr/i);
    assert.doesNotMatch(result.sql, /INSERT INTO "sessions"/);
    assert.doesNotMatch(result.sql, /INSERT INTO "auth_rate_limits"/);
    assert.doesNotMatch(result.sql, /INSERT INTO "platform_admins"/);
    assert.doesNotMatch(result.sql, /u-platform-admin/);
  });

  test('breaks circular FKs with initial NULL inserts and backfills via UPDATE statements after students', () => {
    const result = extractOrganizationData(MULTI_ORG_DUMP);

    assert.deepEqual(result.backfillCounts, {
      usersStudentId: 1,
      usersApprovedBy: 1,
      membershipsStudentId: 1,
      membershipsRequestedInstructorId: 1,
    });

    // Verify initial user insert for u-manzur-student has NULL for student_id and approved_by
    const userInsertMatch = result.sql.match(
      /INSERT INTO "users" \([^)]+\) VALUES\('u-manzur-student',[^\n]+;/,
    );
    assert.ok(userInsertMatch, 'expected INSERT for u-manzur-student');
    const [parsedUser] = parseInsertStatements(userInsertMatch[0]);
    assert.equal(parsedUser.row.student_id, null);
    assert.equal(parsedUser.row.approved_by, null);
    assert.equal(parsedUser.row.name, "Manzur O'Connor");

    // Verify initial membership insert for u-manzur-student has NULL for student_id and requested_instructor_id
    const memberInsertMatch = result.sql.match(
      /INSERT INTO "organization_memberships" \([^)]+\) VALUES\('manzur','u-manzur-student',[^\n]+;/,
    );
    assert.ok(memberInsertMatch, 'expected INSERT for u-manzur-student membership');
    const [parsedMembership] = parseInsertStatements(memberInsertMatch[0]);
    assert.equal(parsedMembership.row.student_id, null);
    assert.equal(parsedMembership.row.requested_instructor_id, null);

    // Verify ordering: users -> organization_memberships -> branches -> students -> UPDATE backfills -> payments
    const idxUsers = result.sql.indexOf('INSERT INTO "users"');
    const idxMemberships = result.sql.indexOf('INSERT INTO "organization_memberships"');
    const idxBranches = result.sql.indexOf('INSERT INTO "branches"');
    const idxStudents = result.sql.indexOf('INSERT INTO "students"');
    const idxBackfillUserStudent = result.sql.indexOf(
      `UPDATE "users" SET "student_id" = 's-manzur-1' WHERE "id" = 'u-manzur-student';`,
    );
    const idxBackfillUserApproved = result.sql.indexOf(
      `UPDATE "users" SET "approved_by" = 'u-manzur-admin' WHERE "id" = 'u-manzur-student';`,
    );
    const idxBackfillMemberStudent = result.sql.indexOf(
      `UPDATE "organization_memberships" SET "student_id" = 's-manzur-1' WHERE "organization_id" = 'manzur' AND "user_id" = 'u-manzur-student';`,
    );
    const idxBackfillMemberInstructor = result.sql.indexOf(
      `UPDATE "organization_memberships" SET "requested_instructor_id" = 'u-manzur-admin' WHERE "organization_id" = 'manzur' AND "user_id" = 'u-manzur-student';`,
    );
    const idxPayments = result.sql.indexOf('INSERT INTO "payments"');

    assert.ok(idxUsers > 0 && idxUsers < idxMemberships);
    assert.ok(idxMemberships < idxBranches);
    assert.ok(idxBranches < idxStudents);
    assert.ok(idxStudents < idxBackfillUserStudent);
    assert.ok(idxStudents < idxBackfillUserApproved);
    assert.ok(idxStudents < idxBackfillMemberStudent);
    assert.ok(idxStudents < idxBackfillMemberInstructor);
    assert.ok(idxBackfillMemberInstructor < idxPayments);
  });

  test('includes platform_admins when includePlatformAdmins option is true', () => {
    const result = extractOrganizationData(MULTI_ORG_DUMP, { includePlatformAdmins: true });
    assert.equal(result.counts.platform_admins, 1);
    assert.equal(result.counts.users, 3);
    assert.match(result.sql, /INSERT INTO "platform_admins" \("user_id","created_at"\) VALUES\('u-platform-admin','2025-01-01'\);/);
  });

  test('extracts deduplicated R2 avatar keys exclusively for Manzur users and students', () => {
    const result = extractOrganizationData(MULTI_ORG_DUMP);
    assert.deepEqual(result.avatarKeys, [
      'avatars/u-manzur-admin/profile-1.png',
      'avatars/u-manzur-student/s-manzur-1-card.webp',
      'avatars/u-manzur-student/s-manzur-1.jpeg',
    ]);

    assert.equal(
      extractAvatarR2Key('/api/avatars?key=avatars%2Fabc%2F123.jpg'),
      'avatars/abc/123.jpg',
    );
    assert.equal(
      extractAvatarR2Key('https://manzurbros.pages.dev/api/avatars?key=avatars%2Fabc%2F456.png'),
      'avatars/abc/456.png',
    );
    assert.equal(extractAvatarR2Key('avatars/direct/key.webp'), 'avatars/direct/key.webp');
    assert.equal(extractAvatarR2Key('https://example.com/external.png'), null);
    assert.equal(extractAvatarR2Key(null), null);
  });

  test('parses CLI flags accurately and rejects missing required arguments', () => {
    assert.deepEqual(
      parseCliArgs([
        '--input', 'in.sql',
        '--output', 'out.sql',
        '--include-platform-admins',
        '--json',
      ]),
      {
        input: 'in.sql',
        output: 'out.sql',
        organizationId: 'manzur',
        includePlatformAdmins: true,
        json: true,
      },
    );
    assert.throws(() => parseCliArgs(['--output', 'out.sql']), /Missing required --input/);
    assert.throws(() => parseCliArgs(['--input', 'in.sql']), /Missing required --output/);
    assert.throws(() => parseCliArgs(['--input', 'in.sql', '--output', 'out.sql', '--bogus']), /Unknown argument/);
  });

  test('schema.sql defines all 24 production tables once with IF NOT EXISTS and no internal dump artifacts', async () => {
    const schema = await readFile('schema.sql', 'utf8');
    const tables = [...schema.matchAll(/^CREATE TABLE IF NOT EXISTS ([a-z_]+)\s*\(/gm)].map((m) => m[1]);
    assert.equal(tables.length, 24);
    assert.equal(new Set(tables).size, 24);
    assert.doesNotMatch(schema, /d1_migrations/i);
    assert.doesNotMatch(schema, /sqlite_sequence/i);
    assert.doesNotMatch(schema, /^CREATE TABLE (?!IF NOT EXISTS)/m);
  });

  test('wrangler.manzur.toml and deploy-web.mjs enforce dedicated Manzur D1/R2 and reject Hamarr bindings', async () => {
    const [hamarrConfig, manzurConfig] = await Promise.all([
      readFile('wrangler.toml', 'utf8'),
      readFile('wrangler.manzur.toml', 'utf8'),
    ]);
    const validProject = {
      name: 'manzurbros',
      production_branch: 'main',
      domains: ['manzurbros.pages.dev'],
      deployment_configs: {
        production: {
          d1_databases: { DB: { id: '4163ca73-ff16-47fc-9ec2-f0aa6ab97cf1' } },
          r2_buckets: { AVATARS: { name: 'manzurbros-avatars' } },
          env_vars: { SITE_ORGANIZATION_ID: { type: 'plain_text', value: 'manzur' } },
        },
      },
    };

    const verified = assertManzurDedicatedBindings(validProject, hamarrConfig, manzurConfig);
    assert.deepEqual(verified, {
      projectName: 'manzurbros',
      domain: 'manzurbros.pages.dev',
      databaseId: '4163ca73-ff16-47fc-9ec2-f0aa6ab97cf1',
      bucketName: 'manzurbros-avatars',
    });

    assert.throws(
      () => assertManzurDedicatedBindings(
        validProject,
        hamarrConfig,
        manzurConfig.replace('4163ca73-ff16-47fc-9ec2-f0aa6ab97cf1', '4ad2408a-54e1-45e3-a352-42be3e284299'),
      ),
      /cannot point to Hamarr D1/,
    );
    assert.throws(
      () => assertManzurDedicatedBindings(
        validProject,
        hamarrConfig,
        manzurConfig.replace('bucket_name = "manzurbros-avatars"', 'bucket_name = "martial-arts-manager-bucket"'),
      ),
      /cannot point to Hamarr R2/,
    );
  });
});
