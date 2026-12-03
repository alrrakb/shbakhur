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

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthenticatedAdminFromCookies();
  if (!auth || auth.admin.status !== 'active') {
    return NextResponse.json({ error: 'غير مصرح' }, { status: 401 });
  }
  if (!auth.admin.is_super_admin && !auth.admin.permissions?.includes('discounts')) {
    return NextResponse.json({ error: 'غير مصرح' }, { status: 403 });
  }

  try {
    const { id } = await context.params;
    const body = await request.json();
    const adminClient = getAdminClient();

    const { data: existing, error: fetchErr } = await adminClient
      .from('discounts')
      .select('*')
      .eq('id', id)
      .single();

    if (fetchErr || !existing) {
      return NextResponse.json({ error: 'الكوبون غير موجود' }, { status: 404 });
    }

    // Toggle-only or full update
    const nextIsOpenEnded =
      body.is_open_ended !== undefined ? Boolean(body.is_open_ended) : existing.is_open_ended !== false;
    const nextStartIso = nextIsOpenEnded
      ? null
      : body.start_date !== undefined
      ? parseRiyadhStartDate(body.start_date)
      : existing.start_date;
    const nextEndIso = nextIsOpenEnded
      ? null
      : body.end_date !== undefined
      ? parseRiyadhEndDate(body.end_date)
      : existing.end_date;
    const nextIsActive = body.is_active !== undefined ? Boolean(body.is_active) : existing.is_active;

    // Backend guard: block activating an expired coupon unless a future end_date or open-ended is set
    if (!nextIsOpenEnded) {
      if (!nextStartIso || !nextEndIso) {
        return NextResponse.json(
          { error: 'يرجى تحديد تاريخ البداية وتاريخ الانتهاء أو اختيار مدة مفتوحة' },
          { status: 400 }
        );
      }
      if (new Date(nextEndIso).getTime() <= new Date(nextStartIso).getTime()) {
        return NextResponse.json(
          { error: 'يجب أن يكون تاريخ الانتهاء بعد تاريخ البداية' },
          { status: 400 }
        );
      }
      if (nextIsActive && new Date(nextEndIso).getTime() <= Date.now()) {
        return NextResponse.json(
          {
            error:
              'لا يمكن إعادة تفعيل كوبون منتهي الصلاحية بتاريخ قديم. يرجى تجديد تاريخ الانتهاء لموعد مستقبلي أو اختيار مدة مفتوحة.',
          },
          { status: 400 }
        );
      }
    }

    const updatePayload: Record<string, any> = {
      is_active: nextIsActive,
      is_open_ended: nextIsOpenEnded,
      start_date: nextStartIso,
      end_date: nextEndIso,
      updated_at: new Date().toISOString(),
    };

    if (body.code !== undefined) updatePayload.code = String(body.code).trim().toUpperCase();
    if (body.type !== undefined) updatePayload.type = body.type === 'fixed' ? 'fixed' : 'percentage';
    if (body.value !== undefined) updatePayload.value = Number(body.value);
    if (body.description !== undefined) updatePayload.description = body.description || null;
    if (body.usage_limit_type !== undefined) {
      updatePayload.usage_limit_type = body.usage_limit_type;
      updatePayload.usage_limit =
        body.usage_limit_type === 'unlimited' ? null : Number(body.usage_limit) || 1;
    }
    if (body.min_order_amount !== undefined) {
      updatePayload.min_order_amount = body.min_order_amount ? Number(body.min_order_amount) : null;
    }
    if (body.max_discount_amount !== undefined) {
      updatePayload.max_discount_amount =
        (updatePayload.type || existing.type) === 'percentage' && body.max_discount_amount
          ? Number(body.max_discount_amount)
          : null;
    }

    const { data: updated, error: updateErr } = await adminClient
      .from('discounts')
      .update(updatePayload)
      .eq('id', id)
      .select('*')
      .single();

    if (updateErr) throw updateErr;

    const isToggleOnly = Object.keys(body).length === 1 && body.is_active !== undefined;
    await logAdminActivityServer({
      adminId: auth.admin.id,
      username: auth.admin.username,
      actionType: isToggleOnly ? 'toggle' : 'update',
      section: 'discounts',
      description: isToggleOnly
        ? nextIsActive
          ? `قام بتفعيل كوبون الخصم: ${updated.code}`
          : `قام بتعطيل كوبون الخصم: ${updated.code}`
        : `قام بتعديل كوبون الخصم: ${updated.code}`,
      targetId: id,
    });

    return NextResponse.json({ discount: updated });
  } catch (err) {
    console.error('Update discount error:', err);
    return NextResponse.json({ error: 'فشل تحديث الكوبون' }, { status: 500 });
  }
}
