import { NextResponse } from 'next/server';
import { getAdminClient } from '@/lib/supabase';
import { getAuthenticatedAdminFromCookies } from '@/lib/adminAuthServer';

export async function GET() {
  const auth = await getAuthenticatedAdminFromCookies();
  if (!auth || auth.admin.status !== 'active') {
    return NextResponse.json({ error: 'غير مصرح' }, { status: 401 });
  }

  if (
    !auth.admin.is_super_admin &&
    !auth.admin.permissions?.includes('discounts')
  ) {
    return NextResponse.json({ error: 'غير مصرح' }, { status: 403 });
  }

  const adminClient = getAdminClient();
  const nowIso = new Date().toISOString();

  // Auto-disable expired coupons
  await adminClient
    .from('discounts')
    .update({ is_active: false, updated_at: nowIso })
    .eq('is_open_ended', false)
    .eq('is_active', true)
    .lte('end_date', nowIso);

  const [discountsRes, deliveredOrdersRes] = await Promise.all([
    adminClient.from('discounts').select('*').order('created_at', { ascending: false }),
    adminClient
      .from('orders')
      .select('id, discount_id, discount_code, is_test')
      .eq('status', 'delivered'),
  ]);

  if (discountsRes.error) {
    return NextResponse.json({ error: 'فشل جلب الكوبونات' }, { status: 500 });
  }

  const deliveredOrders = (deliveredOrdersRes.data || []).filter((o) => !o.is_test);

  const enriched = (discountsRes.data || []).map((d) => {
    const deliveredCount = deliveredOrders.filter(
      (o) =>
        (o.discount_id && o.discount_id === d.id) ||
        (o.discount_code && String(o.discount_code).toUpperCase() === String(d.code).toUpperCase())
    ).length;

    return {
      ...d,
      delivered_uses_count: deliveredCount,
    };
  });

  return NextResponse.json({ discounts: enriched });
}
