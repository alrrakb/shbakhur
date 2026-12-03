import { NextRequest, NextResponse } from 'next/server';
import { getAdminClient } from '@/lib/supabase';
import {
  generateStrongPassword,
  logAdminActivityServer,
  requireSuperAdmin,
  revokeAdminSessions,
} from '@/lib/adminAuthServer';
import { DASHBOARD_PERMISSIONS, type AdminPermission } from '@/lib/permissions';

const VALID_PERMISSION_KEYS = new Set<string>(DASHBOARD_PERMISSIONS.map((p) => p.key));

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const check = await requireSuperAdmin();
  if ('error' in check) {
    return NextResponse.json({ error: check.error }, { status: check.status });
  }

  try {
    const { id } = await context.params;
    const body = await request.json();
    const action = String(body.action || '');

    // Explicit backend self-protection for Super Admin
    if (id === check.auth.admin.id && action !== 'reset_password') {
      return NextResponse.json(
        { error: 'لا يمكنك إيقاف حسابك أو حذفه أو تعديل صلاحياتك كأدمن رئيسي' },
        { status: 403 }
      );
    }

    if (action === 'revoke_super_admin' || body.is_super_admin === false) {
      return NextResponse.json(
        { error: 'لا يمكن سحب صلاحية الأدمن الرئيسي' },
        { status: 403 }
      );
    }

    const adminClient = getAdminClient();

    const { data: target, error: fetchError } = await adminClient
      .from('admin_users')
      .select('*')
      .eq('id', id)
      .single();

    if (fetchError || !target) {
      return NextResponse.json({ error: 'الحساب غير موجود' }, { status: 404 });
    }

    if (target.is_super_admin && action !== 'reset_password') {
      return NextResponse.json(
        { error: 'لا يمكن إيقاف أو حذف أو تعديل صلاحيات الأدمن الرئيسي' },
        { status: 400 }
      );
    }

    if (action === 'update_permissions') {
      const rawPermissions: string[] = Array.isArray(body.permissions) ? body.permissions : [];
      const permissions = rawPermissions.filter((p): p is AdminPermission =>
        VALID_PERMISSION_KEYS.has(p)
      );

      if (permissions.length === 0) {
        return NextResponse.json(
          { error: 'يجب تحديد صفحة واحدة على الأقل للمشرف' },
          { status: 400 }
        );
      }

      const { data: updated, error } = await adminClient
        .from('admin_users')
        .update({ permissions, updated_at: new Date().toISOString() })
        .eq('id', id)
        .select('*')
        .single();

      if (error) throw error;

      await logAdminActivityServer({
        adminId: check.auth.admin.id,
        username: check.auth.admin.username,
        actionType: 'update',
        section: 'admins',
        description: `قام بتحديث صلاحيات حساب (@${target.username})`,
        targetId: id,
        metadata: { permissions },
      });

      return NextResponse.json({ user: updated });
    }

    if (action === 'reset_password') {
      if (target.status !== 'active') {
        return NextResponse.json(
          { error: 'لا يمكن تجديد كلمة المرور لحساب موقوف أو قيد الحذف' },
          { status: 400 }
        );
      }

      const newPassword = generateStrongPassword(14);
      const { error: authErr } = await adminClient.auth.admin.updateUserById(id, {
        password: newPassword,
      });

      if (authErr) {
        return NextResponse.json(
          { error: authErr.message || 'فشل تحديث كلمة المرور' },
          { status: 500 }
        );
      }

      await adminClient
        .from('admin_users')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', id);

      await revokeAdminSessions(id);

      await logAdminActivityServer({
        adminId: check.auth.admin.id,
        username: check.auth.admin.username,
        actionType: 'security',
        section: 'admins',
        description: `قام بتجديد كلمة المرور العشوائية لحساب (@${target.username})`,
        targetId: id,
      });

      return NextResponse.json({
        success: true,
        username: target.username,
        generatedPassword: newPassword,
      });
    }

    if (action === 'suspend') {
      await adminClient.auth.admin.updateUserById(id, {
        ban_duration: '876000h',
      });
      await revokeAdminSessions(id);

      const { data: updated, error } = await adminClient
        .from('admin_users')
        .update({
          status: 'suspended',
          updated_at: new Date().toISOString(),
        })
        .eq('id', id)
        .select('*')
        .single();

      if (error) throw error;

      await logAdminActivityServer({
        adminId: check.auth.admin.id,
        username: check.auth.admin.username,
        actionType: 'toggle',
        section: 'admins',
        description: `قام بإيقاف حساب (@${target.username}) مؤقتاً`,
        targetId: id,
      });

      return NextResponse.json({ user: updated });
    }

    if (action === 'activate' || action === 'restore') {
      await adminClient.auth.admin.updateUserById(id, {
        ban_duration: 'none',
      });

      const { data: updated, error } = await adminClient
        .from('admin_users')
        .update({
          status: 'active',
          deleted_at: null,
          purge_after: null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id)
        .select('*')
        .single();

      if (error) throw error;

      await logAdminActivityServer({
        adminId: check.auth.admin.id,
        username: check.auth.admin.username,
        actionType: 'toggle',
        section: 'admins',
        description:
          action === 'restore'
            ? `قام باستعادة حساب (@${target.username}) وإعادته للعمل`
            : `قام بإعادة تفعيل حساب (@${target.username})`,
        targetId: id,
      });

      return NextResponse.json({ user: updated });
    }

    if (action === 'soft_delete') {
      const now = new Date();
      const purgeDate = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);

      await adminClient.auth.admin.updateUserById(id, {
        ban_duration: '876000h',
      });
      await revokeAdminSessions(id);

      const { data: updated, error } = await adminClient
        .from('admin_users')
        .update({
          status: 'pending_deletion',
          deleted_at: now.toISOString(),
          purge_after: purgeDate.toISOString(),
          updated_at: now.toISOString(),
        })
        .eq('id', id)
        .select('*')
        .single();

      if (error) throw error;

      await logAdminActivityServer({
        adminId: check.auth.admin.id,
        username: check.auth.admin.username,
        actionType: 'delete',
        section: 'admins',
        description: `قام بنقل حساب (@${target.username}) للحذف النهائي بعد 14 يوماً`,
        targetId: id,
      });

      return NextResponse.json({ user: updated });
    }

    return NextResponse.json({ error: 'إجراء غير مدعوم' }, { status: 400 });
  } catch (err) {
    console.error('Update admin user error:', err);
    return NextResponse.json({ error: 'حدث خطأ أثناء تنفيذ العملية' }, { status: 500 });
  }
}
