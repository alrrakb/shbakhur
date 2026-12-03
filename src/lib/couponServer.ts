import crypto from 'crypto';
import type { NextRequest } from 'next/server';
import { getAdminClient } from '@/lib/supabase';

function toAsciiDigits(input: string): string {
  return input
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
}

export function normalizePhone(phone?: string | null): string | null {
  if (!phone) return null;
  const digits = toAsciiDigits(String(phone)).replace(/\D/g, '');
  if (!digits) return null;

  // Unify Saudi mobile numbers (+9665..., 009665..., 9665..., 05..., 5...) -> 9665xxxxxxxx
  if (digits.startsWith('00966') && digits.length >= 14) {
    return digits.slice(2);
  }
  if (digits.startsWith('966') && digits.length === 12) {
    return digits;
  }
  if (digits.startsWith('05') && digits.length === 10) {
    return `966${digits.slice(1)}`;
  }
  if (digits.startsWith('5') && digits.length === 9) {
    return `966${digits}`;
  }
  return digits;
}

function normalizeArabicText(text: string): string {
  return toAsciiDigits(text)
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[\u064B-\u065F]/g, '')
    .replace(/[^\w\s\u0600-\u06FF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeFullAddress(
  city?: string | null,
  area?: string | null,
  street?: string | null
): string | null {
  const c = normalizeArabicText(city || '');
  const a = normalizeArabicText(area || '');
  const s = normalizeArabicText(street || '');

  // Must include city + district/area + street together so city alone never blocks other customers
  if (!c || (!a && !s)) return null;
  return `${c}|${a}|${s}`;
}

export function getClientIp(request: NextRequest): string | null {
  const cfIp = request.headers.get('cf-connecting-ip');
  if (cfIp) return cfIp.trim();
  const realIp = request.headers.get('x-real-ip');
  if (realIp) return realIp.trim();
  const fwd = request.headers.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0].trim();
  return null;
}

export function getBrowserToken(request: NextRequest): { token: string; isNew: boolean } {
  const existing = request.cookies.get('sh_client_fp')?.value;
  if (existing && existing.length >= 16) {
    return { token: existing, isNew: false };
  }
  return { token: crypto.randomUUID(), isNew: true };
}

export interface CouponValidationResult {
  valid: boolean;
  error?: string;
  discount?: {
    id: string;
    code: string;
    type: 'percentage' | 'fixed';
    value: number;
    is_open_ended: boolean;
    start_date: string | null;
    end_date: string | null;
    usage_limit_type: 'unlimited' | 'total' | 'per_user';
    usage_limit: number | null;
    min_order_amount: number | null;
    max_discount_amount: number | null;
  };
}

export async function validateCouponServer(params: {
  code: string;
  subtotal?: number | null;
  customerPhone?: string | null;
  city?: string | null;
  area?: string | null;
  street?: string | null;
  clientIp?: string | null;
  browserToken?: string | null;
}): Promise<CouponValidationResult> {
  const cleanCode = String(params.code || '').trim().toUpperCase();
  if (!cleanCode) {
    return { valid: false, error: 'يرجى إدخال كود الخصم' };
  }

  const adminClient = getAdminClient();
  const { data: discount, error } = await adminClient
    .from('discounts')
    .select('*')
    .eq('code', cleanCode)
    .maybeSingle();

  if (error || !discount) {
    return { valid: false, error: 'كود الخصم غير صحيح' };
  }

  const now = new Date();
  const isOpenEnded = discount.is_open_ended !== false;

  if (!isOpenEnded) {
    if (discount.end_date && new Date(discount.end_date) <= now) {
      if (discount.is_active) {
        await adminClient
          .from('discounts')
          .update({ is_active: false, updated_at: now.toISOString() })
          .eq('id', discount.id);
      }
      return { valid: false, error: 'عذراً، انتهت صلاحية هذا الكوبون' };
    }

    if (discount.start_date && new Date(discount.start_date) > now) {
      return { valid: false, error: 'هذا الكوبون لم تبدأ فترة صلاحيته بعد' };
    }
  }

  if (!discount.is_active) {
    return { valid: false, error: 'هذا الكوبون معطّل حالياً' };
  }

  const minOrderAmount = discount.min_order_amount ? Number(discount.min_order_amount) : null;
  if (minOrderAmount && minOrderAmount > 0 && typeof params.subtotal === 'number') {
    if (params.subtotal < minOrderAmount) {
      const remaining = Math.max(0, minOrderAmount - params.subtotal);
      return {
        valid: false,
        error: `لا يمكن تطبيق هذا الكوبون لأن الحد الأدنى للطلب هو ${minOrderAmount.toLocaleString('ar-SA')} ر.س (مجموع طلبك الحالي ${params.subtotal.toLocaleString('ar-SA')} ر.س — ينقصك ${remaining.toLocaleString('ar-SA')} ر.س)`,
      };
    }
  }

  const limitType = discount.usage_limit_type || 'unlimited';
  const limitVal = Number(discount.usage_limit) || 0;

  if (limitType === 'total' && limitVal > 0) {
    const { count } = await adminClient
      .from('coupon_usages')
      .select('id', { count: 'exact', head: true })
      .eq('discount_id', discount.id)
      .eq('status', 'active');

    if ((count || 0) >= limitVal) {
      return {
        valid: false,
        error: 'عذراً، تم الوصول للحد الأقصى الإجمالي لاستخدامات هذا الكوبون',
      };
    }
  }

  if (limitType === 'per_user' && limitVal > 0) {
    const phoneNorm = normalizePhone(params.customerPhone);
    const addrNorm = normalizeFullAddress(params.city, params.area, params.street);
    const browserToken = params.browserToken || null;

    // Permanent per-user check: phone OR browser_token OR full_address (NOT IP)
    const orFilters: string[] = [];
    if (browserToken) orFilters.push(`browser_token.eq.${browserToken}`);
    if (phoneNorm) orFilters.push(`customer_phone_norm.eq.${phoneNorm}`);
    if (addrNorm) orFilters.push(`address_norm.eq.${addrNorm}`);

    if (orFilters.length > 0) {
      const { data: matchedRows } = await adminClient
        .from('coupon_usages')
        .select('id')
        .eq('discount_id', discount.id)
        .eq('status', 'active')
        .or(orFilters.join(','));

      if ((matchedRows?.length || 0) >= limitVal) {
        return {
          valid: false,
          error:
            limitVal === 1
              ? 'عذراً، هذا الكوبون متاح للاستخدام مرة واحدة فقط لكل عميل وقد تم استخدامه مسبقاً.'
              : `عذراً، لقد وصلت للحد الأقصى (${limitVal} مرات) لاستخدام هذا الكوبون.`,
        };
      }
    }

    // CGNAT-safe IP Rate Limit: max 3 active uses per IP in 24 hours
    if (params.clientIp) {
      const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const { count: ipCount } = await adminClient
        .from('coupon_usages')
        .select('id', { count: 'exact', head: true })
        .eq('discount_id', discount.id)
        .eq('status', 'active')
        .eq('client_ip', params.clientIp)
        .gte('created_at', since24h);

      if ((ipCount || 0) >= 3) {
        return {
          valid: false,
          error: 'تم تجاوز الحد المؤقت لاستخدام هذا الكوبون من نفس الشبكة خلال 24 ساعة',
        };
      }
    }
  }

  return {
    valid: true,
    discount: {
      id: discount.id,
      code: discount.code,
      type: discount.type,
      value: Number(discount.value),
      is_open_ended: isOpenEnded,
      start_date: discount.start_date || null,
      end_date: discount.end_date || null,
      usage_limit_type: limitType,
      usage_limit: discount.usage_limit ?? null,
      min_order_amount: minOrderAmount,
      max_discount_amount: discount.max_discount_amount ? Number(discount.max_discount_amount) : null,
    },
  };
}
