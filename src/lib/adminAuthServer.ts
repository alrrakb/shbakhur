import crypto from 'crypto';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { getAdminClient } from '@/lib/supabase';
import type { AdminUserRecord } from '@/lib/permissions';

const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const DIGITS = '23456789';
const SYMBOLS = '!@#$%^&*_-+=';
const ALL_CHARS = UPPER + LOWER + DIGITS + SYMBOLS;

export function generateStrongPassword(length = 14): string {
  const chars: string[] = [
    UPPER[crypto.randomInt(UPPER.length)],
    UPPER[crypto.randomInt(UPPER.length)],
    LOWER[crypto.randomInt(LOWER.length)],
    LOWER[crypto.randomInt(LOWER.length)],
    DIGITS[crypto.randomInt(DIGITS.length)],
    DIGITS[crypto.randomInt(DIGITS.length)],
    SYMBOLS[crypto.randomInt(SYMBOLS.length)],
    SYMBOLS[crypto.randomInt(SYMBOLS.length)],
  ];

  while (chars.length < length) {
    chars.push(ALL_CHARS[crypto.randomInt(ALL_CHARS.length)]);
  }

  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }

  return chars.join('');
}

export async function getAuthenticatedAdminFromCookies(): Promise<{
  userId: string;
  admin: AdminUserRecord;
} | null> {
  const cookieStore = await cookies();

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Safe to ignore in Server Components / read-only contexts
          }
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const adminClient = getAdminClient();
  const { data: admin, error } = await adminClient
    .from('admin_users')
    .select('*')
    .eq('id', user.id)
    .single();

  if (error || !admin) return null;

  return {
    userId: user.id,
    admin: admin as AdminUserRecord,
  };
}

export async function requireSuperAdmin() {
  const auth = await getAuthenticatedAdminFromCookies();
  if (!auth) {
    return { error: 'غير مصرح بالدخول', status: 401 as const };
  }
  if (auth.admin.status !== 'active') {
    return { error: 'هذا الحساب غير نشط', status: 403 as const };
  }
  if (!auth.admin.is_super_admin) {
    return { error: 'هذه الصلاحية متاحة للأدمن الرئيسي فقط', status: 403 as const };
  }
  return { auth };
}

export async function purgeExpiredDeletedAdmins() {
  try {
    const adminClient = getAdminClient();
    const nowIso = new Date().toISOString();

    const { data: expiredRows, error } = await adminClient
      .from('admin_users')
      .select('id')
      .eq('status', 'pending_deletion')
      .lte('purge_after', nowIso);

    if (error || !expiredRows || expiredRows.length === 0) return;

    for (const row of expiredRows) {
      const { error: authDelErr } = await adminClient.auth.admin.deleteUser(row.id);
      if (authDelErr && !authDelErr.message?.toLowerCase().includes('not found')) {
        console.error('Failed to delete expired auth user:', row.id, authDelErr.message);
      }
      await adminClient.from('admin_users').delete().eq('id', row.id);
    }
  } catch (err) {
    console.error('Failed to purge expired deleted admins:', err);
  }
}

export async function revokeAdminSessions(userId: string) {
  try {
    const adminClient = getAdminClient();
    await adminClient.rpc('revoke_user_sessions', { target_user_id: userId });
  } catch (err) {
    console.error('Failed to revoke admin sessions:', err);
  }
}

export async function logAdminActivityServer(params: {
  adminId: string;
  username: string;
  actionType: 'create' | 'update' | 'delete' | 'toggle' | 'login' | 'logout' | 'shipping' | 'security';
  section: string;
  description: string;
  targetId?: string | number | null;
  metadata?: Record<string, any>;
}) {
  try {
    const adminClient = getAdminClient();
    await adminClient.from('admin_activity_logs').insert({
      admin_id: params.adminId,
      username: params.username,
      actor_username_snapshot: params.username,
      action_type: params.actionType,
      section: params.section,
      description: params.description,
      target_id: params.targetId != null ? String(params.targetId) : null,
      metadata: params.metadata || {},
    });
  } catch (err) {
    console.error('Failed to write admin activity log:', err);
  }
}
