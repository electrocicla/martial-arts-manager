import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { D1Database, Env } from './types/index';

const mocks = vi.hoisted(() => ({
  ensureNotificationsSchema: vi.fn<() => Promise<void>>(),
  deleteExpiredSessions: vi.fn<() => Promise<void>>(),
  cleanupExpiredQRCodes: vi.fn<() => Promise<{
    deletedCount: number;
    deletedQRs: Array<{
      id: string;
      code: string;
      location: string;
      instructor_id: string;
      instructor_name: string;
      instructor_email: string;
      valid_until: string;
    }>;
  }>>(),
}));

vi.mock('./utils/notifications', () => ({
  ensureNotificationsSchema: mocks.ensureNotificationsSchema,
}));

vi.mock('./utils/db', () => ({
  deleteExpiredSessions: mocks.deleteExpiredSessions,
  cleanupExpiredQRCodes: mocks.cleanupExpiredQRCodes,
}));

import { onScheduled } from './_scheduled';

interface InsertedNotification {
  id: string;
  userId: string;
  organizationId: string;
  message: string;
  type: string;
  read: number;
  createdAt: string;
}

function createMockDb(
  qrOrganizations: Readonly<Record<string, string | null>>,
  adminsByOrg: Readonly<Record<string, string[]>>,
): {
  db: D1Database;
  insertedNotifications: InsertedNotification[];
  adminQuerySqls: string[];
  adminQueryOrgBindings: string[];
  qrOrgQuerySqls: string[];
} {
  const insertedNotifications: InsertedNotification[] = [];
  const adminQuerySqls: string[] = [];
  const adminQueryOrgBindings: string[] = [];
  const qrOrgQuerySqls: string[] = [];

  const prepare = vi.fn((sql: string) => ({
    bind: (...params: unknown[]) => ({
      first: vi.fn(async () => {
        if (sql.includes('FROM attendance_qr_codes') && sql.includes('JOIN branches')) {
          qrOrgQuerySqls.push(sql);
          const qrId = String(params[0] ?? '');
          return { organization_id: qrOrganizations[qrId] ?? null };
        }
        return null;
      }),
      all: vi.fn(async () => {
        if (sql.includes('FROM users') && sql.includes('organization_memberships') && sql.includes('platform_admins')) {
          adminQuerySqls.push(sql);
          const orgId = String(params[0] ?? '');
          adminQueryOrgBindings.push(orgId);
          return { results: (adminsByOrg[orgId] ?? []).map((id) => ({ id })) };
        }
        return { results: [] };
      }),
      run: vi.fn(async () => {
        if (sql.includes('INSERT INTO notifications')) {
          expect(sql).toContain('organization_id');
          insertedNotifications.push({
            id: String(params[0]),
            userId: String(params[1]),
            organizationId: String(params[2]),
            message: String(params[3]),
            type: String(params[4]),
            read: Number(params[5]),
            createdAt: String(params[6]),
          });
        }
        return { success: true };
      }),
    }),
  }));

  return {
    db: { prepare } as unknown as D1Database,
    insertedNotifications,
    adminQuerySqls,
    adminQueryOrgBindings,
    qrOrgQuerySqls,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  mocks.ensureNotificationsSchema.mockResolvedValue();
  mocks.deleteExpiredSessions.mockResolvedValue();
});

describe('scheduled QR cleanup notifications', () => {
  it('resolves organization_id via branches and scopes instructor and admin notifications per tenant', async () => {
    mocks.cleanupExpiredQRCodes.mockResolvedValue({
      deletedCount: 3,
      deletedQRs: [
        {
          id: 'qr-hamarr-1',
          code: 'H-001',
          location: 'Hamarr Central',
          instructor_id: 'inst-hamarr-1',
          instructor_name: 'Coach Hamarr',
          instructor_email: 'coach@hamarr.test',
          valid_until: '2026-12-15T00:00:00.000Z',
        },
        {
          id: 'qr-hamarr-2',
          code: 'H-002',
          location: 'Hamarr Norte',
          instructor_id: 'inst-hamarr-2',
          instructor_name: 'Coach Norte',
          instructor_email: 'norte@hamarr.test',
          valid_until: '2026-12-15T00:00:00.000Z',
        },
        {
          id: 'qr-manzur-1',
          code: 'M-001',
          location: 'Manzur Dojo',
          instructor_id: 'inst-manzur-1',
          instructor_name: 'Coach Manzur',
          instructor_email: 'coach@manzur.test',
          valid_until: '2026-12-15T00:00:00.000Z',
        },
      ],
    });

    const { db, insertedNotifications, adminQuerySqls, adminQueryOrgBindings, qrOrgQuerySqls } = createMockDb(
      {
        'qr-hamarr-1': 'hamarr',
        'qr-hamarr-2': 'hamarr',
        'qr-manzur-1': 'manzur',
      },
      {
        hamarr: ['admin-hamarr', 'platform-admin'],
        manzur: ['admin-manzur', 'platform-admin'],
      },
    );

    await onScheduled({ env: { DB: db } as Env });

    expect(qrOrgQuerySqls).toHaveLength(3);
    expect(adminQueryOrgBindings).toEqual(['hamarr', 'manzur']);
    for (const sql of adminQuerySqls) {
      expect(sql).toContain('organization_memberships');
      expect(sql).toContain("om.role = 'admin'");
      expect(sql).toContain("om.status = 'active'");
      expect(sql).toContain('om.is_active = 1');
      expect(sql).toContain('platform_admins');
      expect(sql).toContain('u.is_active = 1');
    }

    // 3 instructor notifications + 2 hamarr admin notifications + 2 manzur admin notifications
    expect(insertedNotifications).toHaveLength(7);

    expect(insertedNotifications.filter((n) => n.userId === 'inst-hamarr-1')).toEqual([
      expect.objectContaining({
        organizationId: 'hamarr',
        type: 'qr_expired',
        read: 0,
        message: 'QR code "H-001" for location "Hamarr Central" has expired and been automatically deleted.',
      }),
    ]);

    expect(insertedNotifications.filter((n) => n.userId === 'inst-manzur-1')).toEqual([
      expect.objectContaining({
        organizationId: 'manzur',
        type: 'qr_expired',
        read: 0,
        message: 'QR code "M-001" for location "Manzur Dojo" has expired and been automatically deleted.',
      }),
    ]);

    expect(insertedNotifications.filter((n) => n.userId === 'admin-hamarr')).toEqual([
      expect.objectContaining({
        organizationId: 'hamarr',
        type: 'qr_expired',
        message: '2 expired QR code(s) have been automatically soft-deleted.',
      }),
    ]);

    expect(insertedNotifications.filter((n) => n.userId === 'admin-manzur')).toEqual([
      expect.objectContaining({
        organizationId: 'manzur',
        type: 'qr_expired',
        message: '1 expired QR code(s) have been automatically soft-deleted.',
      }),
    ]);

    expect(insertedNotifications.filter((n) => n.userId === 'platform-admin')).toEqual([
      expect.objectContaining({
        organizationId: 'hamarr',
        message: '2 expired QR code(s) have been automatically soft-deleted.',
      }),
      expect.objectContaining({
        organizationId: 'manzur',
        message: '1 expired QR code(s) have been automatically soft-deleted.',
      }),
    ]);
  });

  it('skips notifications when a QR code branch has no resolvable organization_id', async () => {
    mocks.cleanupExpiredQRCodes.mockResolvedValue({
      deletedCount: 1,
      deletedQRs: [
        {
          id: 'qr-orphan',
          code: 'ORPHAN-1',
          location: 'Unknown',
          instructor_id: 'inst-1',
          instructor_name: 'Coach',
          instructor_email: 'coach@example.test',
          valid_until: '2026-12-15T00:00:00.000Z',
        },
      ],
    });

    const { db, insertedNotifications, adminQueryOrgBindings } = createMockDb(
      { 'qr-orphan': null },
      { hamarr: ['admin-hamarr'] },
    );

    await onScheduled({ env: { DB: db } as Env });

    expect(insertedNotifications).toHaveLength(0);
    expect(adminQueryOrgBindings).toHaveLength(0);
  });

  it('exits early without touching notifications when no QR codes expired', async () => {
    mocks.cleanupExpiredQRCodes.mockResolvedValue({
      deletedCount: 0,
      deletedQRs: [],
    });

    const { db, insertedNotifications } = createMockDb({}, {});

    await onScheduled({ env: { DB: db } as Env });

    expect(mocks.ensureNotificationsSchema).not.toHaveBeenCalled();
    expect(insertedNotifications).toHaveLength(0);
  });
});
