import { NextRequest, NextResponse } from 'next/server';
import { getAdminClient } from '@/lib/supabase';
import {
  getAuthenticatedAdminFromCookies,
  logAdminActivityServer,
} from '@/lib/adminAuthServer';

function parseRiyadhStartDate(dateStr?: string | null): string | null {
  if (!dateStr) return null;
  if (dateStr.includes('T')) return new Date(dateStr).toISOString();
  return new Date(`${dateStr}T00:00:00+03:00`).toISOString();
}

function parseRiyadhEndDate(dateStr?: string | null): string | null {
  if (!dateStr) return null;
  if (dateStr.includes('T')) return new Date(dateStr).toISOString();
  return new Date(`${dateStr}T23:59:59+03:00`).toISOString();
}

export async function GET() {
  const auth = await getAuthenticatedAdminFromCookies();
  if (!auth || auth.admin.status !== 'active') {
    return NextResponse.json({ error: 'غير مصرح' }, { status: 401 });
  }

  if (!auth.admin.is_super_admin && !auth.admin.permissions?.includes('discounts')) {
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

  const [discountsRes, deliveredOrdersRes, activeUsagesRes] = await Promise.all([
    adminClient.from('discounts').select('*').order('created_at', { ascending: false }),
    adminClient
      .from('orders')
      .select('id, discount_id, discount_code, is_test, is_post_delivery_return')
      .eq('status', 'delivered'),
    adminClient
      .from('coupon_usages')
      .select('discount_id')
      .eq('status', 'active'),
  ]);

  if (discountsRes.error) {
    return NextResponse.json({ error: 'فشل جلب الكوبونات' }, { status: 500 });
  }

  const deliveredOrders = (deliveredOrdersRes.data || []).filter(
    (o) => !o.is_test && !o.is_post_delivery_return
  );

  const activeUsageCounts = new Map<string, number>();
  (activeUsagesRes.data || []).forEach((u) => {
    activeUsageCounts.set(u.discount_id, (activeUsageCounts.get(u.discount_id) || 0) + 1);
  });

  const enriched = (discountsRes.data || []).map((d) => {
    const completedCount = deliveredOrders.filter(
      (o) =>
        (o.discount_id && o.discount_id === d.id) ||
        (o.discount_code && String(o.discount_code).toUpperCase() === String(d.code).toUpperCase())
    ).length;

    const totalActiveReserved = activeUsageCounts.get(d.id) || 0;
    const inProgressReserved = Math.max(0, totalActiveReserved - completedCount);

    return {
      ...d,
      completed_redemptions: completedCount,
      active_redemptions: inProgressReserved,
      delivered_uses_count: completedCount,
    };
  });

  return NextResponse.json({ discounts: enriched });
}

export async function POST(request: NextRequest) {
  const auth = await getAuthenticatedAdminFromCookies();
  if (!auth || auth.admin.status !== 'active') {
    return NextResponse.json({ error: 'غير مصرح' }, { status: 401 });
  }
  if (!auth.admin.is_super_admin && !auth.admin.permissions?.includes('discounts')) {
    return NextResponse.json({ error: 'غير مصرح' }, { status: 403 });
  }

  try {
    const body = await request.json();
    const code = String(body.code || '').trim().toUpperCase();
    const type = body.type === 'fixed' ? 'fixed' : 'percentage';
    const value = Number(body.value);
    const isOpenEnded = body.is_open_ended !== false;
    const isActive = body.is_active !== false;

    if (!code) {
      return NextResponse.json({ error: 'كود الخصم مطلوب' }, { status: 400 });
    }
    if (!value || isNaN(value) || value <= 0) {
      return NextResponse.json({ error: 'قيمة الخصم يجب أن تكون أكبر من صفر' }, { status: 400 });
    }

    const startIso = isOpenEnded ? null : parseRiyadhStartDate(body.start_date);
    const endIso = isOpenEnded ? null : parseRiyadhEndDate(body.end_date);

    if (!isOpenEnded) {
      if (!startIso || !endIso) {
        return NextResponse.json(
          { error: 'يرجى تحديد تاريخ البداية وتاريخ الانتهاء أو اختيار مدة مفتوحة' },
          { status: 400 }
        );
      }
      if (new Date(endIso).getTime() <= new Date(startIso).getTime()) {
        return NextResponse.json(
          { error: 'يجب أن يكون تاريخ الانتهاء بعد تاريخ البداية' },
          { status: 400 }
        );
      }
      if (isActive && new Date(endIso).getTime() <= Date.now()) {
        return NextResponse.json(
          { error: 'لا يمكن تفعيل الكوبون بتاريخ انتهاء في الماضي' },
          { status: 400 }
        );
      }
    }

    const adminClient = getAdminClient();
    const { data, error } = await adminClient
      .from('discounts')
      .insert({
        code,
        type,
        value,
        description: body.description || null,
        is_active: isActive,
        is_open_ended: isOpenEnded,
        start_date: startIso,
        end_date: endIso,
        usage_limit_type: body.usage_limit_type || 'unlimited',
        usage_limit: body.usage_limit_type === 'unlimited' ? null : Number(body.usage_limit) || 1,
        min_order_amount: body.min_order_amount ? Number(body.min_order_amount) : null,
        max_discount_amount:
          type === 'percentage' && body.max_discount_amount ? Number(body.max_discount_amount) : null,
      })
      .select('*')
      .single();

    if (error) {
      return NextResponse.json(
        { error: error.message.includes('unique') ? 'الكود مستخدم مسبقاً' : 'فشل إضافة الكوبون' },
        { status: 400 }
      );
    }

    await logAdminActivityServer({
      adminId: auth.admin.id,
      username: auth.admin.username,
      actionType: 'create',
      section: 'discounts',
      description: `قام بإضافة كوبون خصم جديد: ${code} (${value}${type === 'percentage' ? '%' : ' ر.س'})`,
      targetId: data.id,
    });

    return NextResponse.json({ discount: data }, { status: 201 });
  } catch (err) {
    console.error('Create discount error:', err);
    return NextResponse.json({ error: 'حدث خطأ أثناء إضافة الكوبون' }, { status: 500 });
  }
}
