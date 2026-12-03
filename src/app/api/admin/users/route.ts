import { NextRequest, NextResponse } from 'next/server';
import { getAdminClient } from '@/lib/supabase';
import {
  generateStrongPassword,
  logAdminActivityServer,
  purgeExpiredDeletedAdmins,
  requireSuperAdmin,
} from '@/lib/adminAuthServer';
import { DASHBOARD_PERMISSIONS, type AdminPermission } from '@/lib/permissions';

const VALID_PERMISSION_KEYS = new Set<string>(DASHBOARD_PERMISSIONS.map((p) => p.key));

export async function GET() {
  const check = await requireSuperAdmin();
  if ('error' in check) {
    return NextResponse.json({ error: check.error }, { status: check.status });
  }

  await purgeExpiredDeletedAdmins();

  const adminClient = getAdminClient();
  const { data, error } = await adminClient
    .from('admin_users')
    .select('*')
    .order('is_super_admin', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) {
    return NextResponse.json({ error: 'فشل جلب قائمة المشرفين' }, { status: 500 });
  }

  return NextResponse.json({ users: data || [] });
}

export async function POST(request: NextRequest) {
  const check = await requireSuperAdmin();
  if ('error' in check) {
    return NextResponse.json({ error: check.error }, { status: check.status });
  }

  try {
    const body = await request.json();
    const rawUsername = String(body.username || '').trim().toLowerCase();
    const rawPermissions: string[] = Array.isArray(body.permissions) ? body.permissions : [];

    if (!/^[a-z0-9_.-]{3,32}$/.test(rawUsername)) {
      return NextResponse.json(
        { error: 'اسم المستخدم يجب أن يكون من 3 إلى 32 حرفاً بالإنجليزية أو الأرقام أو (_ . -) فقط' },
        { status: 400 }
      );
    }

    const permissions = rawPermissions.filter((p): p is AdminPermission =>
      VALID_PERMISSION_KEYS.has(p)
    );

    if (permissions.length === 0) {
      return NextResponse.json(
        { error: 'يرجى تحديد صفحة واحدة على الأقل لصلاحيات هذا المشرف' },
        { status: 400 }
      );
    }

    const adminClient = getAdminClient();

    // Ensure expired soft-deleted accounts (14+ days) are permanently purged from auth.users & admin_users before reuse check
    await purgeExpiredDeletedAdmins();

    const { data: existing } = await adminClient
      .from('admin_users')
      .select('id')
      .ilike('username', rawUsername)
      .maybeSingle();

    if (existing) {
      return NextResponse.json(
        { error: 'اسم المستخدم مسجل مسبقاً، يرجى اختيار اسم آخر' },
        { status: 409 }
      );
    }

    const internalEmail = `${rawUsername}@admin.shbakhur.com`;
    const generatedPassword = generateStrongPassword(14);

    const { data: createdAuth, error: authCreateError } =
      await adminClient.auth.admin.createUser({
        email: internalEmail,
        password: generatedPassword,
        email_confirm: true,
        user_metadata: {
          role: 'sub_admin',
          username: rawUsername,
        },
      });

    if (authCreateError || !createdAuth?.user) {
      console.error('Auth create user error:', authCreateError);
      return NextResponse.json(
        { error: authCreateError?.message || 'فشل إنشاء حساب المصادقة' },
        { status: 500 }
      );
    }

    const { data: insertedAdmin, error: insertError } = await adminClient
      .from('admin_users')
      .insert({
        id: createdAuth.user.id,
        username: rawUsername,
        email: internalEmail,
        is_super_admin: false,
        status: 'active',
        permissions,
      })
      .select('*')
      .single();

    if (insertError) {
      await adminClient.auth.admin.deleteUser(createdAuth.user.id);
      return NextResponse.json({ error: 'فشل حفظ بيانات المشرف' }, { status: 500 });
    }

    await logAdminActivityServer({
      adminId: check.auth.admin.id,
      username: check.auth.admin.username,
      actionType: 'create',
      section: 'admins',
      description: `قام بإنشاء حساب مشرف جديد (@${rawUsername})`,
      targetId: createdAuth.user.id,
      metadata: { permissions },
    });

    return NextResponse.json(
      {
        user: insertedAdmin,
        generatedPassword,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('Create admin user error:', err);
    return NextResponse.json({ error: 'حدث خطأ أثناء إنشاء الحساب' }, { status: 500 });
  }
}
