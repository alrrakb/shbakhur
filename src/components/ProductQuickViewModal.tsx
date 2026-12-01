'use client';

import { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { useCart } from '@/context/CartContext';
import { useToast } from '@/context/ToastContext';
import { formatProductDisplayTitle } from '@/lib/productUtils';
import type { ProductVariant } from '@/types/product';

const PLACEHOLDER_IMAGE = 'https://placehold.co/600x600/1a1a1a/D4AF37?text=No+Image';

export interface QuickViewProduct {
  id: number | string;
  title: string;
  slug?: string;
  price: string;
  sale_price?: string;
  regular_price?: string;
  image: string;
  gallery_images?: string[];
  variants?: ProductVariant[];
  short_description?: string;
  categories?: { id: number | string; name: string; slug: string }[];
}

interface ProductQuickViewModalProps {
  product: QuickViewProduct | null;
  isOpen: boolean;
  onClose: () => void;
}

export default function ProductQuickViewModal({
  product,
  isOpen,
  onClose,
}: ProductQuickViewModalProps) {
  const { addItem } = useCart();
  const { showToast } = useToast();
  const [mounted, setMounted] = useState(false);

  const variants = useMemo(
    () => (Array.isArray(product?.variants) ? product!.variants.filter((v) => v.name && v.price) : []),
    [product]
  );

  const mainImage = product?.image && product.image.trim() !== '' ? product.image : PLACEHOLDER_IMAGE;

  const [selectedVariant, setSelectedVariant] = useState<ProductVariant | null>(null);
  const [selectedImage, setSelectedImage] = useState<string>(mainImage);
  const [quantity, setQuantity] = useState(1);
  const [isAdded, setIsAdded] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (isOpen && product) {
      const firstVariant = variants.length > 0 ? variants[0] : null;
      setSelectedVariant(firstVariant);
      setSelectedImage(
        firstVariant?.image && firstVariant.image.trim() !== '' ? firstVariant.image : mainImage
      );
      setQuantity(1);
      setIsAdded(false);
    }
  }, [isOpen, product, variants, mainImage]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  const allImages = useMemo(() => {
    if (!product) return [];
    const list: string[] = [mainImage];
    variants.forEach((v) => {
      if (v.image && v.image.trim() !== '' && !list.includes(v.image)) {
        list.push(v.image);
      }
    });
    if (Array.isArray(product.gallery_images)) {
      product.gallery_images.forEach((img) => {
        if (img && img.trim() !== '' && !list.includes(img)) {
          list.push(img);
        }
      });
    }
    return list;
  }, [product, mainImage, variants]);

  if (!mounted || !isOpen || !product) return null;

  const displayTitle = formatProductDisplayTitle(product.title);
  const productSlug = product.slug || String(product.id);
  const categoryName = product.categories?.[0]?.name || '';

  // Compute active price based on selected variant or base product
  const baseRegular = parseFloat(String(product.regular_price || product.price || '0').replace(/[^\d.]/g, '')) || 0;
  const baseSale = product.sale_price ? parseFloat(String(product.sale_price).replace(/[^\d.]/g, '')) : 0;

  let activePrice = baseSale > 0 && baseSale < baseRegular ? baseSale : baseRegular;
  let originalPrice: number | null = baseSale > 0 && baseSale < baseRegular ? baseRegular : null;

  if (selectedVariant) {
    const vPrice = parseFloat(String(selectedVariant.price || '0').replace(/[^\d.]/g, '')) || 0;
    const vSale = selectedVariant.sale_price
      ? parseFloat(String(selectedVariant.sale_price).replace(/[^\d.]/g, ''))
      : 0;
    if (vSale > 0 && vSale < vPrice) {
      activePrice = vSale;
      originalPrice = vPrice;
    } else {
      activePrice = vPrice;
      originalPrice = null;
    }
  }

  const handleSelectVariant = (variant: ProductVariant) => {
    setSelectedVariant(variant);
    if (variant.image && variant.image.trim() !== '') {
      setSelectedImage(variant.image);
    } else {
      setSelectedImage(mainImage);
    }
  };

  const handleAddToCart = () => {
    const itemId = selectedVariant ? `${product.id}__${selectedVariant.id}` : String(product.id);
    const itemName = selectedVariant ? `${displayTitle} (${selectedVariant.name})` : displayTitle;
    const itemImage = selectedVariant?.image && selectedVariant.image.trim() !== '' ? selectedVariant.image : mainImage;

    addItem({
      id: itemId,
      productId: product.id,
      variantName: selectedVariant?.name,
      name: itemName,
      price: activePrice,
      image: itemImage,
      quantity,
    });

    setIsAdded(true);
    showToast(`تمت إضافة "${itemName}" إلى سلة المشتريات`, 'success', {
      label: 'عرض السلة ←',
      href: '/cart',
    });

    setTimeout(() => {
      setIsAdded(false);
    }, 1500);
  };

  return createPortal(
    <AnimatePresence>
      <div
        className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-sm"
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label={displayTitle}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.94, y: 16 }}
          transition={{ duration: 0.2 }}
          onClick={(e) => e.stopPropagation()}
          className="relative w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-[#141414] border border-luxury-gold/30 rounded-2xl shadow-2xl p-4 sm:p-7 text-right font-cairo"
          dir="rtl"
        >
          {/* Close Button */}
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="absolute top-3.5 left-3.5 z-20 w-9 h-9 rounded-full bg-luxury-black/80 hover:bg-luxury-gold text-gray-300 hover:text-luxury-black border border-luxury-gold/30 flex items-center justify-center transition-colors cursor-pointer"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
            {/* Image + Sub-images Thumbnails */}
            <div>
              <div className="relative aspect-square rounded-xl overflow-hidden bg-luxury-dark border border-luxury-gold/25 shadow-lg">
                <img
                  src={selectedImage}
                  alt={displayTitle}
                  className="w-full h-full object-cover transition-all duration-300"
                />
              </div>

              {/* Small Thumbnail Squares (Primary Image + Variant/Gallery Images) */}
              {allImages.length > 1 && (
                <div className="flex flex-wrap gap-2 mt-3">
                  {allImages.map((img, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setSelectedImage(img)}
                      title={idx === 0 ? 'الصورة الأساسية' : `صورة ${idx + 1}`}
                      className={`w-14 h-14 sm:w-16 sm:h-16 rounded-lg overflow-hidden border-2 transition-all cursor-pointer shrink-0 ${
                        selectedImage === img
                          ? 'border-luxury-gold ring-2 ring-luxury-gold/30 scale-105'
                          : 'border-luxury-gold/20 opacity-70 hover:opacity-100 hover:border-luxury-gold/50'
                      }`}
                    >
                      <img
                        src={img}
                        alt={`${displayTitle} - ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Product Details & Size Selector */}
            <div className="space-y-4">
              {categoryName && (
                <span className="inline-block text-xs font-semibold text-luxury-gold bg-luxury-gold/10 px-3 py-1 rounded-full border border-luxury-gold/25">
                  {categoryName}
                </span>
              )}

              <h2 className="text-xl sm:text-2xl font-extrabold text-white leading-snug">
                {displayTitle}
              </h2>

              {/* Price */}
              <div className="flex items-center gap-3">
                <span className="text-2xl sm:text-3xl font-black text-luxury-gold font-mono">
                  {activePrice.toLocaleString('ar-SA')} ر.س
                </span>
                {originalPrice && (
                  <span className="text-gray-500 text-base line-through font-mono">
                    {originalPrice.toLocaleString('ar-SA')} ر.س
                  </span>
                )}
              </div>

              {product.short_description && (
                <p className="text-xs sm:text-sm text-gray-300 leading-relaxed line-clamp-3">
                  {product.short_description}
                </p>
              )}

              {/* Sizes / Variants Selector */}
              {variants.length > 0 && (
                <div className="pt-2 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-white">اختر الحجم / الوزن:</span>
                    {selectedVariant && (
                      <span className="text-xs text-luxury-gold font-semibold">
                        {selectedVariant.name}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {variants.map((variant) => {
                      const isSelected = selectedVariant?.id === variant.id;
                      const vDisplayPrice =
                        variant.sale_price &&
                        parseFloat(variant.sale_price) > 0 &&
                        parseFloat(variant.sale_price) < parseFloat(variant.price)
                          ? variant.sale_price
                          : variant.price;
                      return (
                        <button
                          key={variant.id}
                          type="button"
                          onClick={() => handleSelectVariant(variant)}
                          className={`px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center gap-2 ${
                            isSelected
                              ? 'bg-luxury-gold text-luxury-black border-luxury-gold shadow-lg shadow-luxury-gold/20'
                              : 'bg-luxury-black/70 text-gray-200 border-luxury-gold/25 hover:border-luxury-gold/60'
                          }`}
                        >
                          <span>{variant.name}</span>
                          <span className={`font-mono text-[11px] ${isSelected ? 'text-luxury-black/80' : 'text-luxury-gold'}`}>
                            ({vDisplayPrice} ر.س)
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Quantity */}
              <div className="flex items-center justify-between pt-2 border-t border-luxury-gold/15">
                <span className="text-sm font-bold text-white">الكمية:</span>
                <div className="flex items-center bg-luxury-black border border-luxury-gold/30 rounded-xl p-1">
                  <button
                    type="button"
                    onClick={() => setQuantity(Math.max(1, quantity - 1))}
                    className="w-8 h-8 rounded-lg text-luxury-gold hover:bg-luxury-gold hover:text-black transition-colors font-bold cursor-pointer"
                  >
                    -
                  </button>
                  <span className="w-9 text-center text-white font-mono font-bold text-sm">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuantity(quantity + 1)}
                    className="w-8 h-8 rounded-lg text-luxury-gold hover:bg-luxury-gold hover:text-black transition-colors font-bold cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="space-y-2.5 pt-2">
                <button
                  type="button"
                  onClick={handleAddToCart}
                  className={`w-full py-3.5 px-5 font-extrabold rounded-xl text-sm sm:text-base transition-all active:scale-98 flex items-center justify-center gap-2 shadow-xl cursor-pointer ${
                    isAdded
                      ? 'bg-emerald-500 text-white'
                      : 'bg-gradient-to-r from-luxury-gold via-luxury-gold-light to-luxury-gold text-luxury-black hover:brightness-110'
                  }`}
                >
                  {isAdded ? (
                    <span>✓ تمت الإضافة للسلة</span>
                  ) : (
                    <span>إضافة لسلة المشتريات</span>
                  )}
                </button>

                <Link
                  href={`/product/${productSlug}`}
                  onClick={onClose}
                  className="block w-full py-2.5 text-center text-xs sm:text-sm font-semibold text-luxury-gold hover:text-white border border-luxury-gold/25 hover:border-luxury-gold/60 rounded-xl transition-colors"
                >
                  عرض صفحة المنتج بالكامل ←
                </Link>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>,
    document.body
  );
}
