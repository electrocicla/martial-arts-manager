-- ============================================================================
-- AUTHORITATIVE PRODUCTION SCHEMA (Cloudflare D1 / SQLite)
-- Aligned with all 24 production tables, indexes, and tenant-isolation triggers.
-- Safe for bootstrapping fresh D1 databases via IF NOT EXISTS.
-- ============================================================================

-- ============================================================================
-- ORGANIZATIONS & MULTI-TENANT MEMBERSHIP
-- ============================================================================

CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- ============================================================================
-- AUTHENTICATION & USER MANAGEMENT
-- ============================================================================

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('admin', 'instructor', 'student')),
  student_id TEXT,
  avatar_url TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  is_approved INTEGER NOT NULL DEFAULT 0,
  approved_by TEXT REFERENCES users(id),
  approved_at TEXT,
  registration_notes TEXT,
  FOREIGN KEY (student_id) REFERENCES students(id)
);

CREATE TABLE IF NOT EXISTS organization_memberships (
  organization_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('admin', 'instructor', 'student')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'active', 'rejected')),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1)),
  student_id TEXT,
  approved_by TEXT,
  approved_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  requested_instructor_id TEXT REFERENCES users(id),
  PRIMARY KEY (organization_id, user_id),
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE SET NULL,
  FOREIGN KEY (approved_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS platform_admins (
  user_id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  refresh_token TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  ip_address TEXT,
  user_agent TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS auth_rate_limits (
  bucket TEXT PRIMARY KEY,
  window_end INTEGER NOT NULL,
  attempts INTEGER NOT NULL CHECK(attempts > 0)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  changes TEXT, -- JSON
  ip_address TEXT,
  timestamp TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT NOT NULL,
  read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  requires_confirmation INTEGER NOT NULL DEFAULT 0,
  confirmed_at TEXT,
  action_type TEXT,
  metadata TEXT,
  confirmation_notify_user_id TEXT,
  organization_id TEXT NOT NULL DEFAULT 'hamarr',
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS settings (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  section TEXT NOT NULL,
  value TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  branch_id TEXT,
  organization_id TEXT NOT NULL DEFAULT 'hamarr'
);

-- ============================================================================
-- CORE BUSINESS ENTITIES
-- ============================================================================

CREATE TABLE IF NOT EXISTS branches (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  address TEXT,
  phone TEXT,
  email TEXT,
  notes TEXT,
  is_main INTEGER NOT NULL DEFAULT 0 CHECK(is_main IN (0, 1)),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1)),
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  organization_id TEXT NOT NULL DEFAULT 'hamarr',
  FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS branch_staff (
  branch_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_by TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (branch_id, user_id),
  FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS students (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  phone TEXT,
  belt TEXT NOT NULL,
  discipline TEXT NOT NULL,
  join_date TEXT NOT NULL,
  date_of_birth TEXT,
  emergency_contact_name TEXT,
  emergency_contact_phone TEXT,
  avatar_url TEXT,
  notes TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_by TEXT,
  updated_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  instructor_id TEXT REFERENCES users(id),
  disciplines TEXT,
  branch_id TEXT NOT NULL DEFAULT 'main',
  organization_id TEXT NOT NULL DEFAULT 'hamarr',
  FOREIGN KEY (created_by) REFERENCES users(id),
  FOREIGN KEY (updated_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS student_branch_assignments (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  branch_id TEXT NOT NULL,
  source_branch_id TEXT,
  started_at TEXT NOT NULL,
  ended_at TEXT,
  reason TEXT,
  assigned_by TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  FOREIGN KEY (branch_id) REFERENCES branches(id),
  FOREIGN KEY (source_branch_id) REFERENCES branches(id),
  FOREIGN KEY (assigned_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS classes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  discipline TEXT NOT NULL,
  date TEXT NOT NULL,
  time TEXT NOT NULL,
  location TEXT NOT NULL,
  instructor TEXT NOT NULL,
  max_students INTEGER NOT NULL,
  description TEXT,
  is_recurring INTEGER NOT NULL DEFAULT 0,
  recurrence_pattern TEXT, -- JSON: {frequency: 'weekly', days: [1,3,5], endDate: '...'}
  is_active INTEGER NOT NULL DEFAULT 1,
  created_by TEXT,
  updated_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  parent_course_id TEXT,
  instructor_id TEXT REFERENCES users(id),
  branch_id TEXT NOT NULL DEFAULT 'main',
  FOREIGN KEY (created_by) REFERENCES users(id),
  FOREIGN KEY (updated_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS class_enrollments (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  enrolled_at TEXT NOT NULL,
  enrollment_status TEXT NOT NULL DEFAULT 'active' CHECK(enrollment_status IN ('active', 'dropped', 'completed')),
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users(id),
  UNIQUE(class_id, student_id)
);

CREATE TABLE IF NOT EXISTS class_comments (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL,
  comment TEXT NOT NULL,
  author_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT,
  deleted_at TEXT,
  FOREIGN KEY (class_id) REFERENCES classes(id)
);

CREATE TABLE IF NOT EXISTS attendance_qr_codes (
  id TEXT PRIMARY KEY,
  instructor_id TEXT NOT NULL,
  class_id TEXT,                           -- NULL if it's a general location QR
  location TEXT NOT NULL,                  -- Training location name
  code TEXT UNIQUE NOT NULL,               -- Unique QR code value (UUID or similar)
  is_active INTEGER NOT NULL DEFAULT 1,    -- Whether this QR is currently valid
  valid_from TEXT,                         -- Optional: time window start
  valid_until TEXT,                        -- Optional: time window end
  check_in_radius_meters INTEGER,          -- Optional: geofence radius
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  branch_id TEXT NOT NULL DEFAULT 'main',
  FOREIGN KEY (instructor_id) REFERENCES users(id),
  FOREIGN KEY (class_id) REFERENCES classes(id)
);

CREATE TABLE IF NOT EXISTS attendance (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  attended INTEGER NOT NULL, -- 0 or 1
  check_in_time TEXT,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  check_in_method TEXT DEFAULT 'manual',
  qr_code_id TEXT REFERENCES attendance_qr_codes(id),
  device_info TEXT,
  latitude REAL,
  longitude REAL,
  FOREIGN KEY (class_id) REFERENCES classes(id),
  FOREIGN KEY (student_id) REFERENCES students(id),
  UNIQUE(class_id, student_id)
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  branch_id TEXT NOT NULL DEFAULT 'main',
  amount REAL NOT NULL,
  date TEXT NOT NULL,
  type TEXT NOT NULL,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'completed' CHECK(status IN ('completed', 'pending', 'failed', 'refunded')),
  payment_method TEXT,
  payment_source TEXT NOT NULL DEFAULT 'manual',
  external_id TEXT,
  external_reference TEXT,
  receipt_url TEXT,
  created_by TEXT,
  updated_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  FOREIGN KEY (student_id) REFERENCES students(id),
  FOREIGN KEY (branch_id) REFERENCES branches(id),
  FOREIGN KEY (created_by) REFERENCES users(id),
  FOREIGN KEY (updated_by) REFERENCES users(id)
);

-- ============================================================================
-- BELT EXAMINATION, SPARRING & TOURNAMENT TRACKING
-- ============================================================================

CREATE TABLE IF NOT EXISTS belt_exams (
  id TEXT PRIMARY KEY,
  belt_level TEXT NOT NULL,
  exam_date TEXT NOT NULL,
  exam_time TEXT NOT NULL,
  location TEXT NOT NULL,
  examiner_id TEXT NOT NULL,
  discipline TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled', -- scheduled, completed, cancelled
  max_candidates INTEGER DEFAULT 20,
  notes TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  organization_id TEXT NOT NULL DEFAULT 'hamarr',
  FOREIGN KEY (examiner_id) REFERENCES users(id),
  FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS exam_assignments (
  id TEXT PRIMARY KEY,
  exam_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'assigned', -- assigned, completed, passed, failed, absent
  result TEXT, -- pass, fail
  score INTEGER,
  feedback TEXT,
  assigned_at TEXT NOT NULL,
  completed_at TEXT,
  FOREIGN KEY (exam_id) REFERENCES belt_exams(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  UNIQUE(exam_id, student_id)
);

CREATE TABLE IF NOT EXISTS student_belt_history (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  from_belt TEXT NOT NULL,
  to_belt TEXT NOT NULL,
  exam_id TEXT,
  promotion_date TEXT NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  FOREIGN KEY (exam_id) REFERENCES belt_exams(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS sparring_sessions (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  class_id TEXT,
  instructor_id TEXT,
  sessions_count INTEGER NOT NULL DEFAULT 1,
  session_date TEXT NOT NULL,
  intensity TEXT,                   -- light | medium | hard (optional)
  partner_name TEXT,                -- optional free-form
  notes TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  organization_id TEXT,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE SET NULL,
  FOREIGN KEY (instructor_id) REFERENCES users(id),
  FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS tournament_participations (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  tournament_name TEXT NOT NULL,
  tournament_date TEXT NOT NULL,
  belt_at_time TEXT,                -- belt the student wore
  placement TEXT,                   -- gold | silver | bronze | participation | etc.
  notes TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  organization_id TEXT,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users(id)
);

-- ============================================================================
-- INDEXES
-- ============================================================================

-- Users indexes
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_users_student_id ON users(student_id);
CREATE INDEX IF NOT EXISTS idx_users_approval ON users(is_approved, created_at);

-- Sessions & rate limits indexes
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_auth_rate_limits_window_end ON auth_rate_limits(window_end);

-- Audit logs indexes
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_timestamp ON audit_logs(timestamp);

-- Students indexes
CREATE INDEX IF NOT EXISTS idx_students_email ON students(email);
CREATE INDEX IF NOT EXISTS idx_students_discipline ON students(discipline);
CREATE INDEX IF NOT EXISTS idx_students_is_active ON students(is_active);
CREATE INDEX IF NOT EXISTS idx_students_deleted_at ON students(deleted_at);
CREATE INDEX IF NOT EXISTS idx_students_created_by ON students(created_by);
CREATE INDEX IF NOT EXISTS idx_students_instructor_id ON students(instructor_id);
CREATE INDEX IF NOT EXISTS idx_students_branch ON students(branch_id, deleted_at, is_active);
CREATE INDEX IF NOT EXISTS idx_students_organization_branch ON students(organization_id, branch_id, deleted_at, is_active);
CREATE UNIQUE INDEX IF NOT EXISTS idx_students_id_organization ON students(id, organization_id);

-- Classes indexes
CREATE INDEX IF NOT EXISTS idx_classes_date ON classes(date);
CREATE INDEX IF NOT EXISTS idx_classes_discipline ON classes(discipline);
CREATE INDEX IF NOT EXISTS idx_classes_instructor ON classes(instructor);
CREATE INDEX IF NOT EXISTS idx_classes_instructor_id ON classes(instructor_id);
CREATE INDEX IF NOT EXISTS idx_classes_is_active ON classes(is_active);
CREATE INDEX IF NOT EXISTS idx_classes_deleted_at ON classes(deleted_at);
CREATE INDEX IF NOT EXISTS idx_classes_created_by ON classes(created_by);
CREATE INDEX IF NOT EXISTS idx_classes_parent_course_created_by ON classes(parent_course_id, created_by);
CREATE UNIQUE INDEX IF NOT EXISTS idx_classes_parent_date_time_unique
  ON classes(parent_course_id, date, time, created_by)
  WHERE parent_course_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_classes_branch_date ON classes(branch_id, date, deleted_at);

-- Attendance & enrollments & comments indexes
CREATE INDEX IF NOT EXISTS idx_attendance_class_id ON attendance(class_id);
CREATE INDEX IF NOT EXISTS idx_attendance_student_id ON attendance(student_id);
CREATE INDEX IF NOT EXISTS idx_attendance_method ON attendance(check_in_method);
CREATE INDEX IF NOT EXISTS idx_enrollments_class_id ON class_enrollments(class_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_student_id ON class_enrollments(student_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_status ON class_enrollments(enrollment_status);
CREATE INDEX IF NOT EXISTS idx_class_comments_class_id ON class_comments(class_id);
CREATE INDEX IF NOT EXISTS idx_class_comments_author_id ON class_comments(author_id);

-- QR codes indexes
CREATE INDEX IF NOT EXISTS idx_qr_codes_code ON attendance_qr_codes(code);
CREATE INDEX IF NOT EXISTS idx_qr_codes_instructor ON attendance_qr_codes(instructor_id);
CREATE INDEX IF NOT EXISTS idx_qr_codes_active ON attendance_qr_codes(is_active);
CREATE INDEX IF NOT EXISTS idx_qr_codes_deleted_at ON attendance_qr_codes(deleted_at);
CREATE INDEX IF NOT EXISTS idx_qr_codes_branch ON attendance_qr_codes(branch_id, deleted_at, is_active);

-- Belt exams & assignments & history indexes
CREATE INDEX IF NOT EXISTS idx_belt_exams_date ON belt_exams(exam_date);
CREATE INDEX IF NOT EXISTS idx_belt_exams_status ON belt_exams(status);
CREATE INDEX IF NOT EXISTS idx_belt_exams_examiner ON belt_exams(examiner_id);
CREATE INDEX IF NOT EXISTS idx_belt_exams_organization_date ON belt_exams(organization_id, exam_date, status);
CREATE INDEX IF NOT EXISTS idx_exam_assignments_exam ON exam_assignments(exam_id);
CREATE INDEX IF NOT EXISTS idx_exam_assignments_student ON exam_assignments(student_id);
CREATE INDEX IF NOT EXISTS idx_exam_assignments_status ON exam_assignments(status);
CREATE INDEX IF NOT EXISTS idx_student_belt_history_student ON student_belt_history(student_id);

-- Notifications indexes
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_created_at ON notifications(created_at);
CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, read);
CREATE INDEX IF NOT EXISTS idx_notifications_action_type ON notifications(action_type);
CREATE INDEX IF NOT EXISTS idx_notifications_requires_confirmation
  ON notifications(user_id, requires_confirmation, confirmed_at);
CREATE INDEX IF NOT EXISTS idx_notifications_organization_user
  ON notifications(organization_id, user_id, read, created_at);
CREATE INDEX IF NOT EXISTS idx_notifications_org_user_read
  ON notifications(organization_id, user_id, read, created_at);

-- Sparring & tournament indexes
CREATE INDEX IF NOT EXISTS idx_sparring_student ON sparring_sessions(student_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_sparring_class ON sparring_sessions(class_id);
CREATE INDEX IF NOT EXISTS idx_sparring_date ON sparring_sessions(session_date);
CREATE INDEX IF NOT EXISTS idx_sparring_instructor_date ON sparring_sessions(instructor_id, session_date);
CREATE INDEX IF NOT EXISTS idx_sparring_organization_student ON sparring_sessions(organization_id, student_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_tournament_student ON tournament_participations(student_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_tournament_date ON tournament_participations(tournament_date);
CREATE INDEX IF NOT EXISTS idx_tournament_organization_student ON tournament_participations(organization_id, student_id, deleted_at);

-- Branches & assignments indexes
CREATE INDEX IF NOT EXISTS idx_branches_active ON branches(is_active, name);
CREATE UNIQUE INDEX IF NOT EXISTS idx_branches_org_single_main
  ON branches(organization_id)
  WHERE is_main = 1;
CREATE INDEX IF NOT EXISTS idx_branches_organization_active ON branches(organization_id, is_active, name);
CREATE UNIQUE INDEX IF NOT EXISTS idx_branches_id_organization ON branches(id, organization_id);
CREATE INDEX IF NOT EXISTS idx_branch_staff_user ON branch_staff(user_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_student_branch_assignments_student ON student_branch_assignments(student_id, started_at);
CREATE INDEX IF NOT EXISTS idx_student_branch_assignments_branch_active ON student_branch_assignments(branch_id, ended_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_student_branch_assignments_active
  ON student_branch_assignments(student_id)
  WHERE ended_at IS NULL;

-- Payments indexes
CREATE INDEX IF NOT EXISTS idx_payments_student_id ON payments(student_id);
CREATE INDEX IF NOT EXISTS idx_payments_date ON payments(date);
CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status);
CREATE INDEX IF NOT EXISTS idx_payments_deleted_at ON payments(deleted_at);
CREATE INDEX IF NOT EXISTS idx_payments_student_date ON payments(student_id, date);
CREATE INDEX IF NOT EXISTS idx_payments_branch_date ON payments(branch_id, date, deleted_at);
CREATE INDEX IF NOT EXISTS idx_payments_source ON payments(payment_source);
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_external_id ON payments(external_id) WHERE external_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_payments_external_reference ON payments(external_reference);

-- Settings indexes
CREATE INDEX IF NOT EXISTS idx_settings_organization_owner_section_branch
  ON settings(organization_id, owner_id, section, branch_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_settings_organization_owner_section
  ON settings(organization_id, owner_id, section)
  WHERE branch_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_settings_organization_owner_section_branch_unique
  ON settings(organization_id, owner_id, section, branch_id)
  WHERE branch_id IS NOT NULL;

-- Organization memberships indexes
CREATE INDEX IF NOT EXISTS idx_organization_memberships_user
  ON organization_memberships(user_id, organization_id, status, is_active);
CREATE INDEX IF NOT EXISTS idx_organization_memberships_role
  ON organization_memberships(organization_id, role, status, is_active);
CREATE INDEX IF NOT EXISTS idx_org_memberships_pending_instructor
  ON organization_memberships(organization_id, requested_instructor_id, status, is_active)
  WHERE role = 'student';

-- ============================================================================
-- TENANT-ISOLATION & REFERENTIAL TRIGGERS
-- ============================================================================

CREATE TRIGGER IF NOT EXISTS trg_org_membership_student_tenant_insert
BEFORE INSERT ON organization_memberships
WHEN NEW.student_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM students s
    WHERE s.id = NEW.student_id
      AND s.organization_id = NEW.organization_id
  )
BEGIN
  SELECT RAISE(ABORT, 'organization membership student tenant mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_org_membership_student_tenant_update
BEFORE UPDATE OF organization_id, student_id ON organization_memberships
WHEN NEW.student_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM students s
    WHERE s.id = NEW.student_id
      AND s.organization_id = NEW.organization_id
  )
BEGIN
  SELECT RAISE(ABORT, 'organization membership student tenant mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_students_branch_tenant_insert
BEFORE INSERT ON students
WHEN NOT EXISTS (
  SELECT 1 FROM branches b
  WHERE b.id = NEW.branch_id
    AND b.organization_id = NEW.organization_id
)
BEGIN
  SELECT RAISE(ABORT, 'student branch tenant mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_students_branch_tenant_update
BEFORE UPDATE OF organization_id, branch_id ON students
WHEN NOT EXISTS (
  SELECT 1 FROM branches b
  WHERE b.id = NEW.branch_id
    AND b.organization_id = NEW.organization_id
)
BEGIN
  SELECT RAISE(ABORT, 'student branch tenant mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_students_instructor_tenant_insert
BEFORE INSERT ON students
WHEN NEW.instructor_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM organization_memberships om
    WHERE om.organization_id = NEW.organization_id
      AND om.user_id = NEW.instructor_id
      AND om.role IN ('admin', 'instructor')
      AND om.status = 'active'
      AND om.is_active = 1
  )
  AND NOT EXISTS (
    SELECT 1 FROM platform_admins pa WHERE pa.user_id = NEW.instructor_id
  )
BEGIN
  SELECT RAISE(ABORT, 'student instructor tenant mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_students_instructor_tenant_update
BEFORE UPDATE OF organization_id, instructor_id ON students
WHEN NEW.instructor_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM organization_memberships om
    WHERE om.organization_id = NEW.organization_id
      AND om.user_id = NEW.instructor_id
      AND om.role IN ('admin', 'instructor')
      AND om.status = 'active'
      AND om.is_active = 1
  )
  AND NOT EXISTS (
    SELECT 1 FROM platform_admins pa WHERE pa.user_id = NEW.instructor_id
  )
BEGIN
  SELECT RAISE(ABORT, 'student instructor tenant mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_branch_staff_tenant_insert
BEFORE INSERT ON branch_staff
WHEN NOT EXISTS (
  SELECT 1
  FROM branches b
  WHERE b.id = NEW.branch_id
    AND (
      EXISTS (
        SELECT 1
        FROM organization_memberships om
        WHERE om.organization_id = b.organization_id
          AND om.user_id = NEW.user_id
          AND om.role IN ('admin', 'instructor')
          AND om.status = 'active'
          AND om.is_active = 1
      )
      OR EXISTS (
        SELECT 1 FROM platform_admins pa WHERE pa.user_id = NEW.user_id
      )
    )
)
BEGIN
  SELECT RAISE(ABORT, 'branch staff tenant mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_branch_staff_tenant_update
BEFORE UPDATE OF branch_id, user_id ON branch_staff
WHEN NOT EXISTS (
  SELECT 1
  FROM branches b
  WHERE b.id = NEW.branch_id
    AND (
      EXISTS (
        SELECT 1
        FROM organization_memberships om
        WHERE om.organization_id = b.organization_id
          AND om.user_id = NEW.user_id
          AND om.role IN ('admin', 'instructor')
          AND om.status = 'active'
          AND om.is_active = 1
      )
      OR EXISTS (
        SELECT 1 FROM platform_admins pa WHERE pa.user_id = NEW.user_id
      )
    )
)
BEGIN
  SELECT RAISE(ABORT, 'branch staff tenant mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_settings_branch_tenant_insert
BEFORE INSERT ON settings
WHEN (
  NOT EXISTS (
    SELECT 1
    FROM organization_memberships om
    WHERE om.organization_id = NEW.organization_id
      AND om.user_id = NEW.owner_id
      AND om.status = 'active'
      AND om.is_active = 1
  )
  AND NOT EXISTS (
    SELECT 1 FROM platform_admins pa WHERE pa.user_id = NEW.owner_id
  )
)
OR (
  NEW.branch_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM branches b
    WHERE b.id = NEW.branch_id
      AND b.organization_id = NEW.organization_id
  )
)
BEGIN
  SELECT RAISE(ABORT, 'settings tenant mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_settings_branch_tenant_update
BEFORE UPDATE OF owner_id, organization_id, branch_id ON settings
WHEN (
  NOT EXISTS (
    SELECT 1
    FROM organization_memberships om
    WHERE om.organization_id = NEW.organization_id
      AND om.user_id = NEW.owner_id
      AND om.status = 'active'
      AND om.is_active = 1
  )
  AND NOT EXISTS (
    SELECT 1 FROM platform_admins pa WHERE pa.user_id = NEW.owner_id
  )
)
OR (
  NEW.branch_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM branches b
    WHERE b.id = NEW.branch_id
      AND b.organization_id = NEW.organization_id
  )
)
BEGIN
  SELECT RAISE(ABORT, 'settings tenant mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_classes_instructor_tenant_insert
BEFORE INSERT ON classes
WHEN NEW.instructor_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM branches b
    WHERE b.id = NEW.branch_id
      AND (
        EXISTS (
          SELECT 1
          FROM organization_memberships om
          WHERE om.organization_id = b.organization_id
            AND om.user_id = NEW.instructor_id
            AND om.role IN ('admin', 'instructor')
            AND om.status = 'active'
            AND om.is_active = 1
        )
        OR EXISTS (
          SELECT 1 FROM platform_admins pa WHERE pa.user_id = NEW.instructor_id
        )
      )
  )
BEGIN
  SELECT RAISE(ABORT, 'class instructor tenant mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_classes_instructor_tenant_update
BEFORE UPDATE OF branch_id, instructor_id ON classes
WHEN NEW.instructor_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM branches b
    WHERE b.id = NEW.branch_id
      AND (
        EXISTS (
          SELECT 1
          FROM organization_memberships om
          WHERE om.organization_id = b.organization_id
            AND om.user_id = NEW.instructor_id
            AND om.role IN ('admin', 'instructor')
            AND om.status = 'active'
            AND om.is_active = 1
        )
        OR EXISTS (
          SELECT 1 FROM platform_admins pa WHERE pa.user_id = NEW.instructor_id
        )
      )
  )
BEGIN
  SELECT RAISE(ABORT, 'class instructor tenant mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_payments_tenant_insert
BEFORE INSERT ON payments
WHEN NOT EXISTS (
  SELECT 1
  FROM students s
  INNER JOIN branches b ON b.id = NEW.branch_id
  WHERE s.id = NEW.student_id
    AND s.organization_id = b.organization_id
)
BEGIN
  SELECT RAISE(ABORT, 'payment tenant mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_payments_tenant_update
BEFORE UPDATE OF student_id, branch_id ON payments
WHEN NOT EXISTS (
  SELECT 1
  FROM students s
  INNER JOIN branches b ON b.id = NEW.branch_id
  WHERE s.id = NEW.student_id
    AND s.organization_id = b.organization_id
)
BEGIN
  SELECT RAISE(ABORT, 'payment tenant mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_class_enrollments_tenant_insert
BEFORE INSERT ON class_enrollments
WHEN NOT EXISTS (
  SELECT 1
  FROM classes c
  INNER JOIN branches b ON b.id = c.branch_id
  INNER JOIN students s ON s.id = NEW.student_id
  WHERE c.id = NEW.class_id
    AND s.organization_id = b.organization_id
)
BEGIN
  SELECT RAISE(ABORT, 'class enrollment tenant mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_class_enrollments_tenant_update
BEFORE UPDATE OF class_id, student_id ON class_enrollments
WHEN NOT EXISTS (
  SELECT 1
  FROM classes c
  INNER JOIN branches b ON b.id = c.branch_id
  INNER JOIN students s ON s.id = NEW.student_id
  WHERE c.id = NEW.class_id
    AND s.organization_id = b.organization_id
)
BEGIN
  SELECT RAISE(ABORT, 'class enrollment tenant mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_attendance_tenant_insert
BEFORE INSERT ON attendance
WHEN NOT EXISTS (
  SELECT 1
  FROM classes c
  INNER JOIN branches b ON b.id = c.branch_id
  INNER JOIN students s ON s.id = NEW.student_id
  WHERE c.id = NEW.class_id
    AND s.organization_id = b.organization_id
)
BEGIN
  SELECT RAISE(ABORT, 'attendance tenant mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_attendance_tenant_update
BEFORE UPDATE OF class_id, student_id ON attendance
WHEN NOT EXISTS (
  SELECT 1
  FROM classes c
  INNER JOIN branches b ON b.id = c.branch_id
  INNER JOIN students s ON s.id = NEW.student_id
  WHERE c.id = NEW.class_id
    AND s.organization_id = b.organization_id
)
BEGIN
  SELECT RAISE(ABORT, 'attendance tenant mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_exam_assignments_tenant_insert
BEFORE INSERT ON exam_assignments
WHEN NOT EXISTS (
  SELECT 1
  FROM belt_exams e
  INNER JOIN students s ON s.id = NEW.student_id
  WHERE e.id = NEW.exam_id
    AND e.organization_id = s.organization_id
)
BEGIN
  SELECT RAISE(ABORT, 'exam assignment tenant mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_exam_assignments_tenant_update
BEFORE UPDATE OF exam_id, student_id ON exam_assignments
WHEN NOT EXISTS (
  SELECT 1
  FROM belt_exams e
  INNER JOIN students s ON s.id = NEW.student_id
  WHERE e.id = NEW.exam_id
    AND e.organization_id = s.organization_id
)
BEGIN
  SELECT RAISE(ABORT, 'exam assignment tenant mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_student_belt_history_tenant_insert
BEFORE INSERT ON student_belt_history
WHEN NEW.exam_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM belt_exams e
    INNER JOIN students s ON s.id = NEW.student_id
    WHERE e.id = NEW.exam_id
      AND e.organization_id = s.organization_id
  )
BEGIN
  SELECT RAISE(ABORT, 'belt history tenant mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_student_belt_history_tenant_update
BEFORE UPDATE OF exam_id, student_id ON student_belt_history
WHEN NEW.exam_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM belt_exams e
    INNER JOIN students s ON s.id = NEW.student_id
    WHERE e.id = NEW.exam_id
      AND e.organization_id = s.organization_id
  )
BEGIN
  SELECT RAISE(ABORT, 'belt history tenant mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_attendance_qr_tenant_insert
BEFORE INSERT ON attendance_qr_codes
WHEN NOT EXISTS (
  SELECT 1
  FROM branches b
  WHERE b.id = NEW.branch_id
    AND (NEW.class_id IS NULL OR EXISTS (
      SELECT 1 FROM classes c
      WHERE c.id = NEW.class_id
        AND c.branch_id = NEW.branch_id
    ))
    AND (
      EXISTS (
        SELECT 1
        FROM organization_memberships om
        WHERE om.organization_id = b.organization_id
          AND om.user_id = NEW.instructor_id
          AND om.role IN ('admin', 'instructor')
          AND om.status = 'active'
          AND om.is_active = 1
      )
      OR EXISTS (
        SELECT 1 FROM platform_admins pa WHERE pa.user_id = NEW.instructor_id
      )
    )
)
BEGIN
  SELECT RAISE(ABORT, 'attendance QR tenant mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_attendance_qr_tenant_update
BEFORE UPDATE OF branch_id, class_id, instructor_id ON attendance_qr_codes
WHEN NOT EXISTS (
  SELECT 1
  FROM branches b
  WHERE b.id = NEW.branch_id
    AND (NEW.class_id IS NULL OR EXISTS (
      SELECT 1 FROM classes c
      WHERE c.id = NEW.class_id
        AND c.branch_id = NEW.branch_id
    ))
    AND (
      EXISTS (
        SELECT 1
        FROM organization_memberships om
        WHERE om.organization_id = b.organization_id
          AND om.user_id = NEW.instructor_id
          AND om.role IN ('admin', 'instructor')
          AND om.status = 'active'
          AND om.is_active = 1
      )
      OR EXISTS (
        SELECT 1 FROM platform_admins pa WHERE pa.user_id = NEW.instructor_id
      )
    )
)
BEGIN
  SELECT RAISE(ABORT, 'attendance QR tenant mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_student_branch_assignment_tenant_insert
BEFORE INSERT ON student_branch_assignments
WHEN NOT EXISTS (
  SELECT 1
  FROM students s
  INNER JOIN branches destination ON destination.id = NEW.branch_id
  WHERE s.id = NEW.student_id
    AND s.organization_id = destination.organization_id
    AND (
      NEW.source_branch_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM branches source
        WHERE source.id = NEW.source_branch_id
          AND source.organization_id = s.organization_id
      )
    )
)
BEGIN
  SELECT RAISE(ABORT, 'student branch assignment tenant mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_student_branch_assignment_tenant_update
BEFORE UPDATE OF student_id, branch_id, source_branch_id ON student_branch_assignments
WHEN NOT EXISTS (
  SELECT 1
  FROM students s
  INNER JOIN branches destination ON destination.id = NEW.branch_id
  WHERE s.id = NEW.student_id
    AND s.organization_id = destination.organization_id
    AND (
      NEW.source_branch_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM branches source
        WHERE source.id = NEW.source_branch_id
          AND source.organization_id = s.organization_id
      )
    )
)
BEGIN
  SELECT RAISE(ABORT, 'student branch assignment tenant mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_student_branch_assignment_actor_tenant_insert
BEFORE INSERT ON student_branch_assignments
WHEN NEW.assigned_by IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM students s
    INNER JOIN organization_memberships om
      ON om.organization_id = s.organization_id
     AND om.user_id = NEW.assigned_by
     AND om.role IN ('admin', 'instructor')
     AND om.status = 'active'
     AND om.is_active = 1
    WHERE s.id = NEW.student_id
  )
  AND NOT EXISTS (
    SELECT 1 FROM platform_admins pa WHERE pa.user_id = NEW.assigned_by
  )
BEGIN
  SELECT RAISE(ABORT, 'student branch assignment actor tenant mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_student_branch_assignment_actor_tenant_update
BEFORE UPDATE OF student_id, assigned_by ON student_branch_assignments
WHEN NEW.assigned_by IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM students s
    INNER JOIN organization_memberships om
      ON om.organization_id = s.organization_id
     AND om.user_id = NEW.assigned_by
     AND om.role IN ('admin', 'instructor')
     AND om.status = 'active'
     AND om.is_active = 1
    WHERE s.id = NEW.student_id
  )
  AND NOT EXISTS (
    SELECT 1 FROM platform_admins pa WHERE pa.user_id = NEW.assigned_by
  )
BEGIN
  SELECT RAISE(ABORT, 'student branch assignment actor tenant mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_belt_exam_examiner_tenant_insert
BEFORE INSERT ON belt_exams
WHEN NOT EXISTS (
  SELECT 1
  FROM organization_memberships om
  WHERE om.organization_id = NEW.organization_id
    AND om.user_id = NEW.examiner_id
    AND om.role IN ('admin', 'instructor')
    AND om.status = 'active'
    AND om.is_active = 1
)
AND NOT EXISTS (
  SELECT 1 FROM platform_admins pa WHERE pa.user_id = NEW.examiner_id
)
BEGIN
  SELECT RAISE(ABORT, 'belt exam examiner tenant mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_belt_exam_examiner_tenant_update
BEFORE UPDATE OF organization_id, examiner_id ON belt_exams
WHEN NOT EXISTS (
  SELECT 1
  FROM organization_memberships om
  WHERE om.organization_id = NEW.organization_id
    AND om.user_id = NEW.examiner_id
    AND om.role IN ('admin', 'instructor')
    AND om.status = 'active'
    AND om.is_active = 1
)
AND NOT EXISTS (
  SELECT 1 FROM platform_admins pa WHERE pa.user_id = NEW.examiner_id
)
BEGIN
  SELECT RAISE(ABORT, 'belt exam examiner tenant mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_notification_tenant_insert
BEFORE INSERT ON notifications
WHEN NOT EXISTS (
  SELECT 1
  FROM organization_memberships om
  WHERE om.organization_id = NEW.organization_id
    AND om.user_id = NEW.user_id
)
AND NOT EXISTS (
  SELECT 1 FROM platform_admins pa WHERE pa.user_id = NEW.user_id
)
BEGIN
  SELECT RAISE(ABORT, 'notification tenant mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_notification_tenant_update
BEFORE UPDATE OF organization_id, user_id ON notifications
WHEN NOT EXISTS (
  SELECT 1
  FROM organization_memberships om
  WHERE om.organization_id = NEW.organization_id
    AND om.user_id = NEW.user_id
)
AND NOT EXISTS (
  SELECT 1 FROM platform_admins pa WHERE pa.user_id = NEW.user_id
)
BEGIN
  SELECT RAISE(ABORT, 'notification tenant mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_branches_org_exists BEFORE INSERT ON branches
WHEN NOT EXISTS (SELECT 1 FROM organizations WHERE id = NEW.organization_id)
BEGIN
  SELECT RAISE(ABORT, 'branch organization missing');
END;

CREATE TRIGGER IF NOT EXISTS trg_students_org_exists BEFORE INSERT ON students
WHEN NOT EXISTS (SELECT 1 FROM organizations WHERE id = NEW.organization_id)
BEGIN
  SELECT RAISE(ABORT, 'student organization missing');
END;

CREATE TRIGGER IF NOT EXISTS trg_belt_exams_org_exists BEFORE INSERT ON belt_exams
WHEN NOT EXISTS (SELECT 1 FROM organizations WHERE id = NEW.organization_id)
BEGIN
  SELECT RAISE(ABORT, 'exam organization missing');
END;

CREATE TRIGGER IF NOT EXISTS trg_notifications_org_exists BEFORE INSERT ON notifications
WHEN NOT EXISTS (SELECT 1 FROM organizations WHERE id = NEW.organization_id)
BEGIN
  SELECT RAISE(ABORT, 'notification organization missing');
END;

CREATE TRIGGER IF NOT EXISTS trg_settings_org_exists BEFORE INSERT ON settings
WHEN NOT EXISTS (SELECT 1 FROM organizations WHERE id = NEW.organization_id)
BEGIN
  SELECT RAISE(ABORT, 'settings organization missing');
END;

CREATE TRIGGER IF NOT EXISTS trg_branches_org_immutable BEFORE UPDATE OF organization_id ON branches
WHEN NEW.organization_id <> OLD.organization_id
BEGIN
  SELECT RAISE(ABORT, 'branch organization immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_students_org_immutable BEFORE UPDATE OF organization_id ON students
WHEN NEW.organization_id <> OLD.organization_id
BEGIN
  SELECT RAISE(ABORT, 'student organization immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_belt_exams_org_immutable BEFORE UPDATE OF organization_id ON belt_exams
WHEN NEW.organization_id <> OLD.organization_id
BEGIN
  SELECT RAISE(ABORT, 'exam organization immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_notifications_org_exists_update BEFORE UPDATE OF organization_id ON notifications
WHEN NOT EXISTS (SELECT 1 FROM organizations WHERE id = NEW.organization_id)
BEGIN
  SELECT RAISE(ABORT, 'notification organization missing');
END;

CREATE TRIGGER IF NOT EXISTS trg_settings_org_exists_update BEFORE UPDATE OF organization_id ON settings
WHEN NOT EXISTS (SELECT 1 FROM organizations WHERE id = NEW.organization_id)
BEGIN
  SELECT RAISE(ABORT, 'settings organization missing');
END;

CREATE TRIGGER IF NOT EXISTS trg_organizations_no_delete BEFORE DELETE ON organizations
BEGIN
  SELECT RAISE(ABORT, 'deactivate organization rather than deleting');
END;

CREATE TRIGGER IF NOT EXISTS trg_classes_branch_exists_insert BEFORE INSERT ON classes
WHEN NOT EXISTS (SELECT 1 FROM branches WHERE id = NEW.branch_id)
BEGIN
  SELECT RAISE(ABORT, 'class branch missing');
END;

CREATE TRIGGER IF NOT EXISTS trg_classes_branch_tenant_update BEFORE UPDATE OF branch_id ON classes
WHEN NOT EXISTS (SELECT 1 FROM branches WHERE id = NEW.branch_id)
OR EXISTS (
  SELECT 1 FROM branches old_branch JOIN branches new_branch ON new_branch.id = NEW.branch_id
  WHERE old_branch.id = OLD.branch_id AND old_branch.organization_id <> new_branch.organization_id
)
BEGIN
  SELECT RAISE(ABORT, 'class branch tenant mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_org_membership_requested_instructor_insert
BEFORE INSERT ON organization_memberships
WHEN NEW.requested_instructor_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM organization_memberships staff
    JOIN users u ON u.id = staff.user_id
    WHERE staff.organization_id = NEW.organization_id
      AND staff.user_id = NEW.requested_instructor_id
      AND staff.role IN ('admin', 'instructor')
      AND staff.status = 'active' AND staff.is_active = 1 AND u.is_active = 1
  )
BEGIN
  SELECT RAISE(ABORT, 'requested instructor is not active in organization');
END;

CREATE TRIGGER IF NOT EXISTS trg_org_membership_requested_instructor_update
BEFORE UPDATE OF organization_id, requested_instructor_id ON organization_memberships
WHEN NEW.requested_instructor_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM organization_memberships staff
    JOIN users u ON u.id = staff.user_id
    WHERE staff.organization_id = NEW.organization_id
      AND staff.user_id = NEW.requested_instructor_id
      AND staff.role IN ('admin', 'instructor')
      AND staff.status = 'active' AND staff.is_active = 1 AND u.is_active = 1
  )
BEGIN
  SELECT RAISE(ABORT, 'requested instructor is not active in organization');
END;
