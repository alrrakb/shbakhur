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

    // Ensure order carries full discount metadata
    await adminClient
      .from('orders')
      .update({
        discount_id: discountId,
        discount_code: String(discountCode).toUpperCase(),
        discount_type: discountType || null,
        discount_value: discountValue ?? null,
      })
      .eq('id', orderId);

    // Record usage in coupon_usages
    await adminClient.from('coupon_usages').insert({
      discount_id: discountId,
      discount_code: String(discountCode).toUpperCase(),
      order_id: orderId,
      customer_phone_norm: phoneNorm,
      address_norm: addrNorm,
      client_ip: clientIp,
      browser_token: browserToken,
      status: 'active',
    });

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
