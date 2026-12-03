import { NextRequest, NextResponse } from 'next/server';
import { getAdminClient } from '@/lib/supabase';
import {
  getBrowserToken,
  getClientIp,
  normalizeFullAddress,
  normalizePhone,
} from '@/lib/couponServer';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const {
      orderId,
      discountId,
      discountCode,
      discountType,
      discountValue,
      phone,
      city,
      area,
      street,
    } = body;

    if (!orderId || !discountId || !discountCode) {
      return NextResponse.json({ error: 'بيانات غير مكتملة' }, { status: 400 });
    }

    const { token: browserToken, isNew } = getBrowserToken(request);
    const clientIp = getClientIp(request);
    const phoneNorm = normalizePhone(phone);
    const addrNorm = normalizeFullAddress(city, area, street);

    const adminClient = getAdminClient();

    // Atomic row-locked reservation via Postgres RPC
    const { data: rpcRes, error: rpcErr } = await adminClient.rpc(
      'reserve_coupon_redemption',
      {
        p_discount_id: discountId,
        p_discount_code: String(discountCode).toUpperCase(),
        p_order_id: orderId,
        p_phone_norm: phoneNorm,
        p_address_norm: addrNorm,
        p_client_ip: clientIp,
        p_browser_token: browserToken,
      }
    );

    if (rpcErr) {
      console.error('RPC reserve_coupon_redemption error:', rpcErr);
      return NextResponse.json({ error: 'فشل حجز الكوبون' }, { status: 500 });
    }

    if (rpcRes && rpcRes.ok === false) {
      return NextResponse.json({ error: rpcRes.error || 'تعذر تطبيق الكوبون' }, { status: 409 });
    }

    // Save immutable snapshot on order
    await adminClient
      .from('orders')
      .update({
        discount_id: discountId,
        discount_code: String(discountCode).toUpperCase(),
        discount_type: discountType || null,
        discount_value: discountValue ?? null,
      })
      .eq('id', orderId);

    const response = NextResponse.json({ success: true });
    if (isNew) {
      response.cookies.set('sh_client_fp', browserToken, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24 * 365,
      });
    }
    return response;
  } catch (err) {
    console.error('Record coupon usage error:', err);
    return NextResponse.json({ error: 'فشل تسجيل استخدام الكوبون' }, { status: 500 });
  }
}
