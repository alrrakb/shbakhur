'use client';

export type ActivityActionType =
  | 'create'
  | 'update'
  | 'delete'
  | 'toggle'
  | 'login'
  | 'logout'
  | 'shipping'
  | 'security';

export interface LogActivityParams {
  actionType: ActivityActionType;
  section: string;
  description: string;
  targetId?: string | number | null;
  metadata?: Record<string, any>;
}

/**
 * Records an admin action in the server-side audit log.
 * Uses keepalive so logs are reliably recorded even right before a navigation/redirect.
 */
export function logAdminActivity(params: LogActivityParams): void {
  try {
    fetch('/api/admin/activity', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify(params),
    }).catch(() => {});
  } catch {
    // Non-blocking audit log
  }
}
