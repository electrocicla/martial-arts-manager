/**
 * Scheduled Handler for Cloudflare Pages
 * 
 * This handles scheduled cron triggers configured in wrangler.toml
 * Runs every hour to cleanup expired QR codes
 */

import { D1Database, Env } from './types/index';
import { ensureNotificationsSchema } from './utils/notifications';
import { deleteExpiredSessions, cleanupExpiredQRCodes } from './utils/db';

interface QrOrganizationRecord {
  organization_id: string | null;
}

async function resolveQrOrganizationId(db: D1Database, qrId: string): Promise<string | null> {
  const row = await db.prepare(`
    SELECT b.organization_id
    FROM attendance_qr_codes qr
    JOIN branches b ON b.id = qr.branch_id
    WHERE qr.id = ?
    LIMIT 1
  `).bind(qrId).first<QrOrganizationRecord>();

  const organizationId = row?.organization_id?.trim();
  return organizationId ? organizationId : null;
}

interface AdminRecord {
  id: string;
}

export async function onScheduled({ env }: { env: Env }) {
  try {
    console.warn('Running scheduled QR code cleanup...');
    
    const now = new Date().toISOString();

    // Clean up expired sessions
    try {
      await deleteExpiredSessions(env.DB);
      console.warn('Expired sessions cleaned up');
    } catch (error) {
      console.error('Session cleanup error:', error);
    }
    
    // Cleanup expired QR codes using shared utility
    const { deletedCount, deletedQRs } = await cleanupExpiredQRCodes(env.DB);

    if (deletedCount === 0) {
      console.warn('No expired QR codes found');
      return;
    }

    console.warn(`Found ${deletedCount} expired QR codes to soft-delete`);

    // Ensure notifications table exists
    await ensureNotificationsSchema(env.DB);

    const deletedCountsByOrg = new Map<string, number>();

    // Create tenant-scoped notifications for each instructor
    for (const qr of deletedQRs) {
      try {
        const organizationId = await resolveQrOrganizationId(env.DB, qr.id);
        if (!organizationId) {
          console.error(`Skipping QR expiry notification for ${qr.code}: unable to resolve organization_id`);
          continue;
        }
        deletedCountsByOrg.set(organizationId, (deletedCountsByOrg.get(organizationId) ?? 0) + 1);
        const notificationId = crypto.randomUUID();
        const message = `QR code "${qr.code}" for location "${qr.location}" has expired and been automatically deleted.`;
        
        await env.DB.prepare(`
          INSERT INTO notifications (id, user_id, organization_id, message, type, read, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).bind(
          notificationId,
          qr.instructor_id,
          organizationId,
          message,
          'qr_expired',
          0,
          now
        ).run();

        console.warn(`Notified instructor ${qr.instructor_name} about expired QR code ${qr.code}`);
      } catch (error) {
        console.error(`Failed to notify about QR code ${qr.code}:`, error);
      }
    }

    // Notify active organization admins and platform admins per affected organization
    for (const [organizationId, orgDeletedCount] of deletedCountsByOrg.entries()) {
    const admins = await env.DB.prepare(`
      SELECT DISTINCT u.id
      FROM users u
      LEFT JOIN organization_memberships om
        ON om.user_id = u.id
       AND om.organization_id = ?
       AND om.role = 'admin'
       AND om.status = 'active'
       AND om.is_active = 1
      LEFT JOIN platform_admins pa
        ON pa.user_id = u.id
      WHERE u.is_active = 1
        AND (om.user_id IS NOT NULL OR pa.user_id IS NOT NULL)
    `).bind(organizationId).all<AdminRecord>();

    if (admins.results && admins.results.length > 0) {
      for (const admin of admins.results) {
        const adminNotificationId = crypto.randomUUID();
        const adminMessage = `${orgDeletedCount} expired QR code(s) have been automatically soft-deleted.`;
        
        try {
          await env.DB.prepare(`
            INSERT INTO notifications (id, user_id, organization_id, message, type, read, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
          `).bind(
            adminNotificationId,
            admin.id,
            organizationId,
            adminMessage,
            'qr_expired',
            0,
            now
          ).run();
        } catch (error) {
          console.error('Failed to create admin notification:', error);
        }
      }
    }

    }

    console.warn(`QR cleanup completed: ${deletedCount} codes soft-deleted`);
  } catch (error) {
    console.error('Scheduled QR cleanup error:', error);
  }
}
