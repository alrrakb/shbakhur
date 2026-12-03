import { NextRequest, NextResponse } from 'next/server';
import { getAdminClient } from '@/lib/supabase';
import {
  getAuthenticatedAdminFromCookies,
  logAdminActivityServer,
} from '@/lib/adminAuthServer';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthenticatedAdminFromCookies();
  if (!auth || auth.admin.status !== 'active') {
    return NextResponse.json({ error: 'غير مصرح' }, { status: 401 });
  }

  if (!auth.admin.is_super_admin && !auth.admin.permissions?.includes('orders')) {
    return NextResponse.json({ error: 'لا تملك صلاحية تعديل الطلبات' }, { status: 403 });
  }

  try {
    const { id } = await context.params;
    const body = await request.json();
    const newStatus = String(body.status || '').trim();

    if (!newStatus) {
      return NextResponse.json({ error: 'الحالة الجديدة مطلوبة' }, { status: 400 });
    }

    const adminClient = getAdminClient();
    const { data: currentOrder, error: fetchErr } = await adminClient
      .from('orders')
      .select('id, order_number, status')
      .eq('id', id)
      .single();

    if (fetchErr || !currentOrder) {
      return NextResponse.json({ error: 'الطلب غير موجود' }, { status: 404 });
    }

    // Strict rule: Delivered orders can ONLY be changed to 'cancelled' by non-super-admins.
    // Super Admin can change to any status.
    if (
      currentOrder.status === 'delivered' &&
      !auth.admin.is_super_admin &&
      newStatus !== 'cancelled' &&
      newStatus !== 'delivered'
    ) {
      return NextResponse.json(
        {
          error:
            'لا يُسمح بتغيير حالة الطلب بعد التوصيل إلى أي حالة سابقة إلا عن طريق الأدمن الرئيسي فقط. يمكنك تحديثه إلى "ملغي" فقط في حال الاسترجاع.',
        },
        { status: 403 }
      );
    }

    const { error: updateErr } = await adminClient
      .from('orders')
      .update({ status: newStatus, updated_at: new Date().toISOString() })
      .eq('id', id);

    if (updateErr) throw updateErr;

    // Sync coupon_usages when order is cancelled (or restored from cancelled by super admin)
    if (newStatus === 'cancelled') {
      await adminClient
        .from('coupon_usages')
        .update({ status: 'released' })
        .eq('order_id', id);
    } else if (currentOrder.status === 'cancelled' && newStatus !== 'cancelled') {
      await adminClient
        .from('coupon_usages')
        .update({ status: 'active' })
        .eq('order_id', id);
    }

    await logAdminActivityServer({
      adminId: auth.admin.id,
      username: auth.admin.username,
      actionType: 'update',
      section: 'orders',
      description: `قام بتغيير حالة الطلب (${currentOrder.order_number}) من ${currentOrder.status} إلى ${newStatus}`,
      targetId: id,
    });

    return NextResponse.json({ success: true, status: newStatus });
  } catch (err) {
    console.error('Update order status error:', err);
    return NextResponse.json({ error: 'فشل تحديث حالة الطلب' }, { status: 500 });
  }
}
