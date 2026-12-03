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
    const reason = String(body.reason || '').trim();

    if (!newStatus) {
      return NextResponse.json({ error: 'الحالة الجديدة مطلوبة' }, { status: 400 });
    }

    const adminClient = getAdminClient();
    const { data: currentOrder, error: fetchErr } = await adminClient
      .from('orders')
      .select('id, order_number, status, is_post_delivery_return')
      .eq('id', id)
      .single();

    if (fetchErr || !currentOrder) {
      return NextResponse.json({ error: 'الطلب غير موجود' }, { status: 404 });
    }

    // Strict rule: Delivered orders can ONLY be changed to 'cancelled' by non-super-admins.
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

    const isPostDeliveryReturn =
      currentOrder.status === 'delivered' && newStatus === 'cancelled';

    // Mandatory reason when transitioning from 'delivered' to 'cancelled' (post-delivery return/refund)
    if (isPostDeliveryReturn && reason.length < 3) {
      return NextResponse.json(
        { error: 'يجب إدخال سبب واضح ومكتوب عند إلغاء / استرجاع طلب تم توصيله.' },
        { status: 400 }
      );
    }

    const updateFields: Record<string, any> = {
      status: newStatus,
      updated_at: new Date().toISOString(),
    };
    if (isPostDeliveryReturn) {
      updateFields.is_post_delivery_return = true;
    } else if (newStatus === 'delivered') {
      updateFields.is_post_delivery_return = false;
    }

    const { error: updateErr } = await adminClient
      .from('orders')
      .update(updateFields)
      .eq('id', id);

    if (updateErr) throw updateErr;

    // Record status audit log
    await adminClient.from('order_status_logs').insert({
      order_id: id,
      admin_id: auth.admin.id,
      admin_username: auth.admin.username,
      old_status: currentOrder.status,
      new_status: newStatus,
      reason: reason || null,
      is_post_delivery_return: isPostDeliveryReturn,
    });

    // Release or restore coupon reservation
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
      description: isPostDeliveryReturn
        ? `قام باسترجاع/إلغاء الطلب (${currentOrder.order_number}) بعد التوصيل — السبب: ${reason}`
        : `قام بتغيير حالة الطلب (${currentOrder.order_number}) من ${currentOrder.status} إلى ${newStatus}`,
      targetId: id,
    });

    return NextResponse.json({
      success: true,
      status: newStatus,
      is_post_delivery_return: updateFields.is_post_delivery_return ?? currentOrder.is_post_delivery_return,
    });
  } catch (err) {
    console.error('Update order status error:', err);
    return NextResponse.json({ error: 'فشل تحديث حالة الطلب' }, { status: 500 });
  }
}
