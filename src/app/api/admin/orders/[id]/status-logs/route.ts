import { NextRequest, NextResponse } from 'next/server';
import { getAdminClient } from '@/lib/supabase';
import { requireSuperAdmin } from '@/lib/adminAuthServer';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const check = await requireSuperAdmin();
  if ('error' in check) {
    return NextResponse.json({ error: check.error }, { status: check.status });
  }

  const { id } = await context.params;
  const adminClient = getAdminClient();

  const { data, error } = await adminClient
    .from('order_status_logs')
    .select('*')
    .eq('order_id', id)
    .order('created_at', { ascending: false });

  if (error) {
    return NextResponse.json({ error: 'فشل جلب سجل تغييرات الحالة' }, { status: 500 });
  }

  return NextResponse.json({ logs: data || [] });
}
