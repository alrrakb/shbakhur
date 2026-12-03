import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { getAdminClient } from '@/lib/supabase';
import { logAdminActivityServer } from '@/lib/adminAuthServer';
import { getFirstAllowedPath, type AdminUserRecord } from '@/lib/permissions';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const identifier = String(body.identifier || body.email || '').trim().toLowerCase();
    const password = String(body.password || '');

    if (!identifier || !password) {
      return NextResponse.json(
        { error: 'يرجى إدخال اسم المستخدم وكلمة المرور' },
        { status: 400 }
      );
    }

    const adminClient = getAdminClient();

    // Look up admin by username or email
    const { data: adminRow, error: lookupError } = await adminClient
      .from('admin_users')
      .select('*')
      .or(`username.ilike.${identifier},email.ilike.${identifier}`)
      .limit(1)
      .maybeSingle();

    if (lookupError || !adminRow) {
      return NextResponse.json(
        { error: 'اسم المستخدم أو كلمة المرور غير صحيحة' },
        { status: 401 }
      );
    }

    const admin = adminRow as AdminUserRecord;

    if (admin.status === 'suspended') {
      return NextResponse.json(
        { error: 'تم إيقاف هذا الحساب مؤقتاً. يرجى التواصل مع الأدمن الرئيسي.' },
        { status: 403 }
      );
    }

    if (admin.status === 'pending_deletion') {
      return NextResponse.json(
        { error: 'هذا الحساب قيد الحذف النهائي وموقوف حالياً. يمكن للأدمن الرئيسي استعادته خلال مهلة الـ 14 يوماً.' },
        { status: 403 }
      );
    }

    // Create response and attach Supabase SSR session cookies
    const cookiesToSetOnResponse: { name: string; value: string; options: any }[] = [];

    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach((c) => cookiesToSetOnResponse.push(c));
          },
        },
      }
    );

    const { data: signInData, error: authError } = await supabase.auth.signInWithPassword({
      email: admin.email,
      password,
    });

    if (authError || !signInData.user) {
      return NextResponse.json(
        { error: 'اسم المستخدم أو كلمة المرور غير صحيحة' },
        { status: 401 }
      );
    }

    const redirectTo = getFirstAllowedPath(admin);

    await logAdminActivityServer({
      adminId: admin.id,
      username: admin.username,
      actionType: 'login',
      section: 'auth',
      description: 'قام بتسجيل الدخول إلى لوحة التحكم',
    });

    const response = NextResponse.json({
      success: true,
      redirectTo,
      admin: {
        id: admin.id,
        username: admin.username,
        is_super_admin: admin.is_super_admin,
        permissions: admin.permissions,
      },
    });

    cookiesToSetOnResponse.forEach(({ name, value, options }) => {
      response.cookies.set(name, value, options);
    });

    return response;
  } catch (err) {
    console.error('Login API error:', err);
    return NextResponse.json(
      { error: 'حدث خطأ غير متوقع أثناء تسجيل الدخول' },
      { status: 500 }
    );
  }
}
