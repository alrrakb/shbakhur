import crypto from 'crypto';
import type { NextRequest } from 'next/server';
import { getAdminClient } from '@/lib/supabase';

export function normalizePhone(phone?: string | null): string | null {
  if (!phone) return null;
  const digits = String(phone).replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length >= 9) {
    return digits.slice(-9);
  }
  return digits;
}

function normalizeArabicText(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[\u064B-\u065F]/g, '')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\s+/g, ' ');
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
  };
}

export async function validateCouponServer(params: {
  code: string;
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
    const ip = params.clientIp || null;
    const browserToken = params.browserToken || null;

    const orFilters: string[] = [];
    if (browserToken) orFilters.push(`browser_token.eq.${browserToken}`);
    if (ip) orFilters.push(`client_ip.eq.${ip}`);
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
    },
  };
}
