import { NextRequest, NextResponse } from 'next/server';
import { getAdminClient } from '@/lib/supabase';
import {
  getAuthenticatedAdminFromCookies,
  logAdminActivityServer,
  requireSuperAdmin,
} from '@/lib/adminAuthServer';

export async function GET(request: NextRequest) {
  const check = await requireSuperAdmin();
  if ('error' in check) {
    return NextResponse.json({ error: check.error }, { status: check.status });
  }

  const { searchParams } = new URL(request.url);
  const adminId = searchParams.get('adminId');
  const section = searchParams.get('section');
  const limitParam = Number(searchParams.get('limit') || '150');
  const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 500) : 150;

  if (!adminId) {
    return NextResponse.json({ error: 'معرف المشرف مطلوب' }, { status: 400 });
  }

  const adminClient = getAdminClient();
  let query = adminClient
    .from('admin_activity_logs')
    .select('*')
    .eq('admin_id', adminId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (section && section !== 'all') {
    query = query.eq('section', section);
  }

  const { data, error } = await query;

  if (error) {
    return NextResponse.json({ error: 'فشل جلب سجل النشاط' }, { status: 500 });
  }

  return NextResponse.json({ logs: data || [] });
}

const ALLOWED_ACTION_TYPES = new Set([
  'create',
  'update',
  'delete',
  'toggle',
  'login',
  'logout',
  'shipping',
  'security',
]);

export async function POST(request: NextRequest) {
  const auth = await getAuthenticatedAdminFromCookies();
  if (!auth || auth.admin.status !== 'active' || auth.admin.deleted_at !== null) {
    return NextResponse.json({ error: 'غير مصرح' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const actionType = String(body.actionType || 'update');
    const section = String(body.section || 'dashboard').trim();
    const description = String(body.description || '').trim();

    if (!ALLOWED_ACTION_TYPES.has(actionType)) {
      return NextResponse.json({ error: 'نوع النشاط غير صالح' }, { status: 400 });
    }

    if (!description || description.length > 500) {
      return NextResponse.json({ error: 'وصف النشاط مطلوب' }, { status: 400 });
    }

    const isAllowedSection =
      auth.admin.is_super_admin ||
      section === 'dashboard' ||
      section === 'auth' ||
      (Array.isArray(auth.admin.permissions) &&
        auth.admin.permissions.includes(section as any));

    if (!isAllowedSection) {
      return NextResponse.json({ error: 'لا تملك صلاحية تسجيل نشاط لهذا القسم' }, { status: 403 });
    }

    await logAdminActivityServer({
      adminId: auth.admin.id,
      username: auth.admin.username,
      actionType: actionType as any,
      section,
      description,
      targetId: body.targetId ?? null,
      metadata: body.metadata && typeof body.metadata === 'object' ? body.metadata : {},
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('Activity POST error:', err);
    return NextResponse.json({ error: 'فشل تسجيل النشاط' }, { status: 500 });
  }
}
