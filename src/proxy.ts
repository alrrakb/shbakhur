import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { getAdminClient } from '@/lib/supabase';
import {
  getFirstAllowedPath,
  hasPathAccess,
  type AdminUserRecord,
} from '@/lib/permissions';

export async function proxy(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // Check if user is authenticated
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;

  // If user is NOT authenticated and trying to access dashboard, redirect to login
  if (!user && pathname.startsWith('/dashboard')) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    return NextResponse.redirect(url);
  }

  if (user) {
    let admin: AdminUserRecord | null = null;
    try {
      const adminClient = getAdminClient();
      const { data } = await adminClient
        .from('admin_users')
        .select('*')
        .eq('id', user.id)
        .maybeSingle();
      if (data) admin = data as AdminUserRecord;
    } catch (err) {
      console.error('Proxy admin_users lookup error:', err);
    }

    // If user is not in admin_users or account is suspended / pending deletion
    if (!admin || admin.status !== 'active' || admin.deleted_at !== null) {
      await supabase.auth.signOut();
      if (pathname.startsWith('/dashboard')) {
        const url = request.nextUrl.clone();
        url.pathname = '/login';
        url.searchParams.set('blocked', '1');
        return NextResponse.redirect(url);
      }
      return supabaseResponse;
    }

    // If active admin visits /login, redirect to their first allowed page
    if (pathname === '/login') {
      const url = request.nextUrl.clone();
      url.pathname = getFirstAllowedPath(admin);
      return NextResponse.redirect(url);
    }

    // Enforce strict page-level permissions on /dashboard/*
    if (pathname.startsWith('/dashboard')) {
      const allowed = hasPathAccess(admin, pathname);
      if (!allowed) {
        const url = request.nextUrl.clone();
        const cleanPath = pathname.replace(/\/+$/, '');
        if (cleanPath === '/dashboard') {
          url.pathname = getFirstAllowedPath(admin);
        } else {
          url.pathname = '/dashboard/unauthorized';
        }
        return NextResponse.redirect(url);
      }
    }
  }

  return supabaseResponse;
}

// Configure which routes the proxy applies to
export const config = {
  matcher: ['/dashboard/:path*', '/login'],
};
