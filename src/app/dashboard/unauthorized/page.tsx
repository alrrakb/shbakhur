'use client';

import Link from 'next/link';
import { ShieldAlert, ArrowRight } from 'lucide-react';

export default function UnauthorizedPage() {
  return (
    <div className="min-h-[70vh] flex items-center justify-center p-6 font-cairo" dir="rtl">
      <div className="max-w-md w-full bg-luxury-dark border border-red-500/30 rounded-2xl p-8 text-center shadow-2xl space-y-5">
        <div className="w-16 h-16 rounded-full bg-red-500/10 border border-red-500/30 flex items-center justify-center mx-auto text-red-400">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <h1 className="text-2xl font-bold text-white">غير مصرح بالوصول</h1>
        <p className="text-sm text-gray-400 leading-relaxed">
          عذراً، لا تملك صلاحية الوصول إلى هذه الصفحة. إذا كنت بحاجة إلى هذه الصلاحية، يرجى التواصل مع الأدمن الرئيسي.
        </p>
        <Link
          href="/dashboard"
          className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-luxury-gold hover:bg-luxury-gold-light text-luxury-black font-bold rounded-xl text-sm transition-colors"
        >
          <ArrowRight className="w-4 h-4" />
          <span>العودة إلى صفحتي الرئيسية</span>
        </Link>
      </div>
    </div>
  );
}
