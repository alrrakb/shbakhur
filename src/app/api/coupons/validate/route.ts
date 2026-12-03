import { NextRequest, NextResponse } from 'next/server';
import {
  getBrowserToken,
  getClientIp,
  validateCouponServer,
} from '@/lib/couponServer';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const code = String(body.code || '');
    const subtotal = typeof body.subtotal === 'number' ? body.subtotal : null;
    const { token: browserToken, isNew } = getBrowserToken(request);
    const clientIp = getClientIp(request);

    const result = await validateCouponServer({
      code,
      subtotal,
      customerPhone: body.phone || null,
      city: body.city || null,
      area: body.area || null,
      street: body.street || null,
      clientIp,
      browserToken,
    });

    const response = NextResponse.json(result, {
      status: result.valid ? 200 : 400,
    });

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
    console.error('Validate coupon error:', err);
    return NextResponse.json(
      { valid: false, error: 'حدث خطأ أثناء التحقق من الكوبون' },
      { status: 500 }
    );
  }
}
