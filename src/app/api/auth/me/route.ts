import { NextResponse } from 'next/server';
import { getAuthenticatedAdminFromCookies } from '@/lib/adminAuthServer';

export async function GET() {
  const auth = await getAuthenticatedAdminFromCookies();
  if (!auth) {
    return NextResponse.json({ error: 'غير مصرح' }, { status: 401 });
  }

  if (auth.admin.status !== 'active') {
    return NextResponse.json({ error: 'الحساب غير نشط' }, { status: 403 });
  }

  return NextResponse.json({
    admin: {
      id: auth.admin.id,
      username: auth.admin.username,
      email: auth.admin.email,
      is_super_admin: auth.admin.is_super_admin,
      status: auth.admin.status,
      permissions: auth.admin.permissions || [],
    },
  });
}
