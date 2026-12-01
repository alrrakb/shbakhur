'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { sanitizeFilename } from '@/lib/storage';
import { useToast } from '@/context/ToastContext';
import type { ProductVariant } from '@/types/product';

interface ProductVariantsEditorProps {
  variants: ProductVariant[];
  onChange: (variants: ProductVariant[]) => void;
}

export default function ProductVariantsEditor({ variants, onChange }: ProductVariantsEditorProps) {
  const { showToast } = useToast();
  const [uploadingId, setUploadingId] = useState<string | null>(null);

  const handleAddVariant = () => {
    const newVariant: ProductVariant = {
      id: `var_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: '',
      price: '',
      sale_price: '',
      image: '',
    };
    onChange([...variants, newVariant]);
  };

  const handleRemoveVariant = (id: string) => {
    onChange(variants.filter((v) => v.id !== id));
  };

  const handleUpdateField = (id: string, field: keyof ProductVariant, value: string) => {
    onChange(
      variants.map((v) => (v.id === id ? { ...v, [field]: value } : v))
    );
  };

  const handleUploadVariantImage = async (id: string, file: File) => {
    setUploadingId(id);
    try {
      const fileName = sanitizeFilename(file.name, 'variants');
      const { data, error } = await supabase.storage
        .from('products')
        .upload(fileName, file, { cacheControl: '3600', upsert: false });

      if (error || !data?.path) {
        throw new Error(error?.message || 'فشل رفع صورة الحجم');
      }

      const { data: urlData } = supabase.storage
        .from('products')
        .getPublicUrl(data.path);

      handleUpdateField(id, 'image', urlData.publicUrl);
      showToast('تم رفع صورة الحجم بنجاح', 'success');
    } catch (err: any) {
      console.error('Variant image upload error:', err);
      showToast(err?.message || 'فشل رفع صورة الحجم', 'error');
    } finally {
      setUploadingId(null);
    }
  };

  return (
    <div className="bg-luxury-dark border border-luxury-gold/20 rounded-xl p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-luxury-gold/10 pb-4">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <span>⚖️</span>
            <span>الأحجام والأوزان المتاحة (اختياري)</span>
          </h2>
          <p className="text-xs text-gray-400 mt-1">
            أضف أحجاماً أو أوزاناً مختلفة للمنتج مع سعر خاص لكل حجم، ويمكنك اختيارياً تخصيص صورة لكل حجم.
          </p>
        </div>

        <button
          type="button"
          onClick={handleAddVariant}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-luxury-gold/15 hover:bg-luxury-gold text-luxury-gold hover:text-luxury-black border border-luxury-gold/40 rounded-lg text-sm font-bold transition-all shrink-0 cursor-pointer"
        >
          <span className="text-lg leading-none">+</span>
          <span>إضافة حجم جديد</span>
        </button>
      </div>

      {variants.length === 0 ? (
        <div className="text-center py-6 bg-luxury-black/40 rounded-lg border border-dashed border-luxury-gold/20">
          <p className="text-sm text-gray-400">
            لا توجد أحجام إضافية لهذا المنتج حالياً — سيعمل المنتج بالسعر والصورة الأساسية فقط.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {variants.map((variant, idx) => (
            <div
              key={variant.id}
              className="bg-luxury-black/60 border border-luxury-gold/20 rounded-xl p-4 space-y-4 relative"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-luxury-gold bg-luxury-gold/10 px-2.5 py-1 rounded-full border border-luxury-gold/20">
                  الحجم #{idx + 1}
                </span>
                <button
                  type="button"
                  onClick={() => handleRemoveVariant(variant.id)}
                  className="text-xs text-red-400 hover:text-red-300 bg-red-500/10 hover:bg-red-500/20 px-2.5 py-1 rounded-lg border border-red-500/20 transition-colors cursor-pointer"
                >
                  حذف الحجم ✕
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs text-gray-400 mb-1.5">
                    اسم الحجم / الوزن <span className="text-red-400">*</span>
                  </label>
                  <input
                    type="text"
                    value={variant.name}
                    onChange={(e) => handleUpdateField(variant.id, 'name', e.target.value)}
                    placeholder="مثال: أوقية (28 جرام) أو 100 مل"
                    className="w-full px-3.5 py-2.5 bg-luxury-dark border border-luxury-gold/25 rounded-lg text-white text-sm focus:border-luxury-gold focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs text-gray-400 mb-1.5">
                    السعر (ر.س) <span className="text-red-400">*</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={variant.price}
                    onChange={(e) => handleUpdateField(variant.id, 'price', e.target.value)}
                    placeholder="مثال: 250"
                    className="w-full px-3.5 py-2.5 bg-luxury-dark border border-luxury-gold/25 rounded-lg text-white text-sm focus:border-luxury-gold focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs text-gray-400 mb-1.5">
                    سعر التخفيض (اختياري)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={variant.sale_price || ''}
                    onChange={(e) => handleUpdateField(variant.id, 'sale_price', e.target.value)}
                    placeholder="مثال: 199"
                    className="w-full px-3.5 py-2.5 bg-luxury-dark border border-luxury-gold/25 rounded-lg text-white text-sm focus:border-luxury-gold focus:outline-none font-mono"
                  />
                </div>
              </div>

              {/* Optional Variant Image */}
              <div className="pt-2 border-t border-luxury-gold/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  {variant.image ? (
                    <div className="relative w-14 h-14 rounded-lg overflow-hidden border border-luxury-gold/40 shrink-0 bg-luxury-dark">
                      <img
                        src={variant.image}
                        alt={variant.name || 'صورة الحجم'}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  ) : (
                    <div className="w-14 h-14 rounded-lg border border-dashed border-luxury-gold/30 flex items-center justify-center text-gray-500 text-xs shrink-0 bg-luxury-dark/50">
                      بدون
                    </div>
                  )}

                  <div>
                    <p className="text-xs font-semibold text-white">
                      صورة خاصة بهذا الحجم <span className="text-gray-400 font-normal">(اختياري)</span>
                    </p>
                    <p className="text-[11px] text-gray-400">
                      عند اختيار العميل لهذا الحجم، تتغيّر الصورة الرئيسية تلقائياً لهذه الصورة.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-luxury-dark hover:bg-luxury-gold/15 border border-luxury-gold/30 text-luxury-gold text-xs font-semibold cursor-pointer transition-colors">
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={uploadingId === variant.id}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleUploadVariantImage(variant.id, file);
                        e.target.value = '';
                      }}
                    />
                    <span>
                      {uploadingId === variant.id
                        ? 'جاري الرفع...'
                        : variant.image
                        ? 'تغيير الصورة'
                        : 'رفع صورة للحجم'}
                    </span>
                  </label>

                  {variant.image && (
                    <button
                      type="button"
                      onClick={() => handleUpdateField(variant.id, 'image', '')}
                      className="px-2.5 py-2 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 text-xs border border-red-500/20 transition-colors cursor-pointer"
                    >
                      إزالة
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
