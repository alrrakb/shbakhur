'use client';

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Edit3, Trash2, FolderTree, AlertTriangle, Layers, X, Globe } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/context/ToastContext';
import { logAdminActivity } from '@/lib/activityLogger';
import { revalidateSite } from '@/app/actions/revalidate';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';

interface Category {
  id: string;
  name: string;
  slug: string;
  taxonomy: string;
  parent_id?: string | null;
  is_active: boolean;
}

interface NavLink {
  id: string;
  name: string;
  link: string;
  has_dropdown: boolean;
  dropdown_items?: any[] | string;
  sort_order: number;
}

export default function CategoriesManagement() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [navLinks, setNavLinks] = useState<NavLink[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const [formData, setFormData] = useState({ name: '', slug: '', addToNav: false, navLink: '', parent_id: '' });
  const { showToast } = useToast();

  useEffect(() => {
    fetchData();
  }, []);

  async function fetchData() {
    try {
      const [catRes, navRes] = await Promise.all([
        supabase.from('categories').select('id, name, slug, taxonomy, parent_id, is_active').order('name'),
        supabase.from('navigation_links').select('id, name, link, has_dropdown, dropdown_items, sort_order').order('sort_order')
      ]);
      if (catRes.data) setCategories(catRes.data);
      if (navRes.data) setNavLinks(navRes.data);
    } catch (error) {
      console.error('Error fetching data:', error);
    } finally {
      setLoading(false);
    }
  }

  function getNavLinkForCategory(catSlug: string): NavLink | undefined {
    return navLinks.find(n => n.link === `/products/${catSlug}`);
  }

  function isInNav(category: Category): boolean {
    if (!category.parent_id) {
      return !!navLinks.find(n => n.link === `/products/${category.slug}`);
    }
    const parentCat = categories.find(c => c.id === category.parent_id);
    if (!parentCat) return false;
    const parentNav = navLinks.find(n => n.link === `/products/${parentCat.slug}`);
    if (!parentNav) return false;
    const items: any[] = typeof parentNav.dropdown_items === 'string'
      ? JSON.parse(parentNav.dropdown_items || '[]')
      : (parentNav.dropdown_items || []);
    return items.some((item: any) => item.href === `/products/${category.slug}`);
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parentIdVal = formData.parent_id === '' ? null : formData.parent_id;
    try {
      if (editingCategory) {
        const { error } = await supabase
          .from('categories')
          .update({ name: formData.name, slug: formData.slug, taxonomy: 'product_cat', parent_id: parentIdVal })
          .eq('id', editingCategory.id);
        if (error) throw error;
        logAdminActivity({
          actionType: 'update',
          section: 'categories',
          description: `قام بتعديل التصنيف: ${formData.name}`,
          targetId: editingCategory.id,
        });
        showToast('تم تحديث التصنيف بنجاح', 'success');
      } else {
        const { error } = await supabase
          .from('categories')
          .insert({ name: formData.name, slug: formData.slug, taxonomy: 'product_cat', parent_id: parentIdVal });
        if (error) throw error;
        logAdminActivity({
          actionType: 'create',
          section: 'categories',
          description: `قام بإضافة تصنيف جديد: ${formData.name}`,
        });
        showToast('تم إضافة التصنيف بنجاح', 'success');
      }

      if (formData.addToNav && formData.navLink) {
        if (parentIdVal) {
          // Subcategory → add as dropdown item under parent nav link
          const parentCat = categories.find(c => c.id === parentIdVal);
          if (parentCat) {
            const parentNav = navLinks.find(n => n.link === `/products/${parentCat.slug}`);
            if (parentNav) {
              const currentItems: any[] = typeof parentNav.dropdown_items === 'string'
                ? JSON.parse(parentNav.dropdown_items || '[]')
                : (parentNav.dropdown_items || []);
              if (!currentItems.some((i: any) => i.href === formData.navLink)) {
                currentItems.push({ name: formData.name, href: formData.navLink, is_active: true });
              }
              await supabase.from('navigation_links').update({
                has_dropdown: true,
                dropdown_items: JSON.stringify(currentItems)
              }).eq('id', parentNav.id);
            } else {
              showToast('يجب إضافة التصنيف الأب للقائمة أولاً', 'error');
            }
          }
        } else {
          // Top-level → insert as standalone nav link
          const maxOrder = navLinks.length > 0 ? Math.max(...navLinks.map(n => n.sort_order)) : 0;
          const existingNav = navLinks.find(n => n.link === formData.navLink);
          if (!existingNav) {
            await supabase.from('navigation_links').insert({
              name: formData.name,
              link: formData.navLink,
              has_dropdown: false,
              sort_order: maxOrder + 1
            });
          }
        }
      }

      fetchData();
      closeModal();
    } catch (error) {
      console.error('Error saving:', error);
      showToast('حدث خطأ في الحفظ', 'error');
    }
  };

  const confirmDelete = (category: Category) => {
    setDeleteTarget(category);
  };

  const executeDelete = async () => {
    if (!deleteTarget) return;
    try {
      const { error } = await supabase.from('categories').delete().eq('id', deleteTarget.id);
      if (error) throw error;
      setCategories(prev => prev.filter(c => c.id !== deleteTarget.id));
      logAdminActivity({
        actionType: 'delete',
        section: 'categories',
        description: `قام بحذف التصنيف: ${deleteTarget.name}`,
        targetId: deleteTarget.id,
      });
      showToast('تم حذف التصنيف بنجاح', 'success');
    } catch (error) {
      console.error('Error deleting:', error);
      showToast('حدث خطأ في الحذف', 'error');
    } finally {
      setDeleteTarget(null);
    }
  };

  const toggleNavLink = async (category: Category, add: boolean) => {
    try {
      const link = `/products/${category.slug}`;

      if (category.parent_id) {
        // Subcategory → modify parent's dropdown_items
        const parentCat = categories.find(c => c.id === category.parent_id);
        if (!parentCat) { showToast('لم يتم العثور على التصنيف الأب', 'error'); return; }
        const parentNav = navLinks.find(n => n.link === `/products/${parentCat.slug}`);

        if (add) {
          if (!parentNav) { showToast('يجب إضافة التصنيف الأب للقائمة أولاً', 'error'); return; }
          const currentItems: any[] = typeof parentNav.dropdown_items === 'string'
            ? JSON.parse(parentNav.dropdown_items || '[]')
            : (parentNav.dropdown_items || []);
          if (!currentItems.some((i: any) => i.href === link)) {
            currentItems.push({ name: category.name, href: link, is_active: true });
          }
          await supabase.from('navigation_links').update({
            has_dropdown: true,
            dropdown_items: JSON.stringify(currentItems)
          }).eq('id', parentNav.id);
          showToast('تمت إضافة التصنيف كعنصر فرعي تحت التصنيف الأب', 'success');
        } else {
          if (parentNav) {
            const currentItems: any[] = typeof parentNav.dropdown_items === 'string'
              ? JSON.parse(parentNav.dropdown_items || '[]')
              : (parentNav.dropdown_items || []);
            const updatedItems = currentItems.filter((i: any) => i.href !== link);
            await supabase.from('navigation_links').update({
              has_dropdown: updatedItems.length > 0,
              dropdown_items: JSON.stringify(updatedItems)
            }).eq('id', parentNav.id);
          }
          showToast('تمت إزالة التصنيف من القائمة', 'success');
        }
      } else {
        // Top-level category → standalone nav link
        if (add) {
          const maxOrder = navLinks.length > 0 ? Math.max(...navLinks.map(n => n.sort_order)) : 0;
          await supabase.from('navigation_links').insert({
            name: category.name,
            link: link,
            has_dropdown: false,
            sort_order: maxOrder + 1
          });
        } else {
          await supabase.from('navigation_links').delete().eq('link', link);
        }
        showToast(add ? 'تمت إضافة الرابط للقائمة' : 'تمت إزالة الرابط من القائمة', 'success');
      }

      fetchData();
    } catch (error) {
      console.error('Error toggling nav:', error);
      showToast('حدث خطأ', 'error');
    }
  };

  const toggleActive = async (category: Category) => {
    const newActive = !category.is_active;
    try {
      const { error } = await supabase
        .from('categories')
        .update({ is_active: newActive })
        .eq('id', category.id);
      if (error) throw error;

      // Sync the matching navigation link visibility
      await supabase
        .from('navigation_links')
        .update({ is_active: newActive })
        .eq('link', `/products/${category.slug}`);

      await revalidateSite();
      fetchData();
      logAdminActivity({
        actionType: 'toggle',
        section: 'categories',
        description: newActive ? `قام بتفعيل تصنيف: ${category.name}` : `قام بإيقاف تصنيف: ${category.name}`,
        targetId: category.id,
      });
      showToast(
        newActive ? `تم تفعيل تصنيف "${category.name}"` : `تم إيقاف تصنيف "${category.name}"`,
        'success'
      );
    } catch (error) {
      console.error('Error toggling active:', error);
      showToast('حدث خطأ في تغيير حالة التصنيف', 'error');
    }
  };

  const openAddModal = () => {
    setEditingCategory(null);
    setFormData({ name: '', slug: '', addToNav: true, navLink: '/products/', parent_id: '' });
    setModalOpen(true);
  };

  const openEditModal = (category: Category) => {
    const navLink = getNavLinkForCategory(category.slug);
    setEditingCategory(category);
    setFormData({
      name: category.name,
      slug: category.slug,
      addToNav: !!navLink,
      navLink: navLink?.link || `/products/${category.slug}`,
      parent_id: category.parent_id || ''
    });
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingCategory(null);
    setFormData({ name: '', slug: '', addToNav: false, navLink: '', parent_id: '' });
  };

  const generateSlug = (name: string) => {
    return name.replace(/\([^)]+\)/g, '').toLowerCase().replace(/[^a-z0-9\u0600-\u06FF]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').trim();
  };

  const getParentName = (parentId?: string | null) => {
    if (!parentId) return null;
    const parent = categories.find(c => c.id === parentId);
    return parent ? `تابع لـ ${parent.name}` : null;
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header */}
      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4"
      >
        <div>
          <h1 className="text-xl sm:text-3xl font-bold text-white mb-1 sm:mb-2">التصنيفات</h1>
          <p className="text-gray-400 text-sm">إدارة تصنيفات المنتجات ({categories.length} تصنيف)</p>
        </div>
        <div className="flex items-center gap-2">
          <DashboardRefreshButton onRefresh={fetchData} loading={loading} />
          <button
            onClick={openAddModal}
            className="w-full sm:w-auto px-5 sm:px-6 py-2.5 sm:py-3 bg-luxury-gold text-luxury-black font-bold rounded-sm hover:bg-luxury-gold-light transition-colors inline-flex items-center justify-center gap-2 text-sm sm:text-base"
          >
            <Plus size={18} /> إضافة تصنيف جديد
          </button>
        </div>
      </motion.div>

      {/* Categories Grid */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
        className="grid grid-cols-2 md:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4"
      >
        {loading ? (
          <div className="col-span-full flex items-center justify-center h-64">
            <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-luxury-gold" />
          </div>
        ) : categories.length > 0 ? (
          categories.map((category, index) => {
            const navLink = getNavLinkForCategory(category.slug);
            const inNav = isInNav(category);
            return (
              <motion.div
                key={category.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.05 }}
                className="bg-[#1a1a1a] rounded-sm border border-luxury-gold/20 p-3 sm:p-4 hover:border-luxury-gold/50 transition-colors"
              >
                {/* Name + badges */}
                <div className="flex items-start justify-between mb-2 gap-1">
                  <div className="min-w-0">
                    <h3 className={`font-bold text-sm truncate ${category.is_active !== false ? 'text-white' : 'text-gray-500'}`}>
                      {category.name}
                    </h3>
                    {category.parent_id && (
                      <span className="block text-xs text-luxury-gold mt-0.5">{getParentName(category.parent_id)}</span>
                    )}
                  </div>
                  <div className="flex flex-col items-end gap-1 flex-shrink-0">
                    <span className={`px-1.5 py-0.5 text-xs rounded ${category.is_active !== false ? 'bg-green-500/15 text-green-400' : 'bg-red-500/15 text-red-400'}`}>
                      {category.is_active !== false ? 'نشط' : 'متوقف'}
                    </span>
                    <span className={`px-1.5 py-0.5 text-xs rounded ${inNav ? 'bg-luxury-gold/20 text-luxury-gold' : 'bg-gray-700 text-gray-400'}`}>
                      {inNav ? 'في القائمة' : 'غير مرتبط'}
                    </span>
                  </div>
                </div>

                {/* Slug */}
                <p className="text-gray-500 text-xs mb-3 truncate">/products/{category.slug}</p>

                {/* Toggle nav */}
                <div className="mb-2">
                  <button
                    onClick={() => toggleNavLink(category, !inNav)}
                    className={`w-full px-2 py-1.5 rounded-sm text-xs transition-colors ${
                      inNav
                        ? 'bg-red-500/10 text-red-500 hover:bg-red-500/20'
                        : 'bg-luxury-gold/10 text-luxury-gold hover:bg-luxury-gold/20'
                    }`}
                  >
                    {inNav ? 'إزالة من القائمة' : 'إضافة للقائمة'}
                  </button>
                </div>

                {/* Toggle active */}
                <div className="mb-1.5">
                  <button
                    onClick={() => toggleActive(category)}
                    className={`w-full px-2 py-1.5 rounded-sm text-xs font-medium transition-colors ${
                      category.is_active !== false
                        ? 'bg-red-500/10 text-red-400 hover:bg-red-500/20'
                        : 'bg-green-500/10 text-green-400 hover:bg-green-500/20'
                    }`}
                  >
                    {category.is_active !== false ? 'إيقاف التصنيف' : 'تفعيل التصنيف'}
                  </button>
                </div>

                {/* Edit / Delete */}
                <div className="flex gap-1.5">
                  <button
                    onClick={() => openEditModal(category)}
                    className="flex-1 px-2 py-1.5 bg-luxury-gold/10 text-luxury-gold rounded-sm hover:bg-luxury-gold/20 transition-colors text-xs inline-flex items-center justify-center gap-1"
                  >
                    <Edit3 size={13} />
                    تعديل
                  </button>
                  <button
                    onClick={() => confirmDelete(category)}
                    className="px-2 py-1.5 bg-red-500/10 text-red-500 rounded-sm hover:bg-red-500/20 transition-colors text-xs inline-flex items-center justify-center gap-1"
                  >
                    <Trash2 size={13} />
                    حذف
                  </button>
                </div>
              </motion.div>
            );
          })
        ) : (
          <div className="col-span-full text-center py-12 text-gray-500">
            لا توجد تصنيفات
          </div>
        )}
      </motion.div>

      {/* Add/Edit Modal */}
      <AnimatePresence>
        {modalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[9999] bg-black/80 flex items-center justify-center p-4"
            onClick={closeModal}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-[#1a1a1a] border border-luxury-gold/30 rounded-sm p-4 sm:p-6 max-w-md w-full z-[10000] max-h-[90vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-lg sm:text-xl font-bold text-white mb-4 sm:mb-6">
                {editingCategory ? 'تعديل التصنيف' : 'إضافة تصنيف جديد'}
              </h3>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-white font-medium mb-2 text-sm">اسم التصنيف</label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData(prev => ({
                      ...prev,
                      name: e.target.value,
                      slug: generateSlug(e.target.value),
                      navLink: `/products/${generateSlug(e.target.value)}`
                    }))}
                    required
                    className="w-full px-4 py-3 bg-luxury-black border border-luxury-gold/20 rounded-sm text-white focus:border-luxury-gold focus:outline-none transition-colors"
                    placeholder="أدخل اسم التصنيف"
                  />
                </div>

                <div>
                  <label className="block text-white font-medium mb-2 text-sm">التصنيف الأب</label>
                  <select
                    value={formData.parent_id || ''}
                    onChange={(e) => setFormData(prev => ({ ...prev, parent_id: e.target.value }))}
                    className="w-full px-4 py-3 bg-luxury-black border border-luxury-gold/20 rounded-sm text-white focus:border-luxury-gold focus:outline-none transition-colors appearance-none"
                  >
                    <option value="">بدون تصنيف أب (تصنيف رئيسي)</option>
                    {categories.filter(c => c.id !== editingCategory?.id && !c.parent_id).map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-white font-medium mb-2 text-sm">الرابط (Slug)</label>
                  <input
                    type="text"
                    value={formData.slug}
                    onChange={(e) => setFormData(prev => ({ ...prev, slug: e.target.value, navLink: `/products/${e.target.value}` }))}
                    required
                    className="w-full px-4 py-3 bg-luxury-black border border-luxury-gold/20 rounded-sm text-white focus:border-luxury-gold focus:outline-none transition-colors"
                    placeholder="category-slug"
                  />
                </div>

                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    id="addToNav"
                    checked={formData.addToNav}
                    onChange={(e) => setFormData(prev => ({ ...prev, addToNav: e.target.checked }))}
                    className="w-4 h-4 rounded border-luxury-gold/30 text-luxury-gold"
                  />
                  <label htmlFor="addToNav" className="text-white text-sm">إضافة للقائمة العلوية</label>
                </div>

                {formData.addToNav && (
                  <div>
                    <label className="block text-white font-medium mb-2 text-sm">رابط الصفحة</label>
                    <input
                      type="text"
                      value={formData.navLink}
                      onChange={(e) => setFormData(prev => ({ ...prev, navLink: e.target.value }))}
                      className="w-full px-4 py-3 bg-luxury-black border border-luxury-gold/20 rounded-sm text-white focus:border-luxury-gold focus:outline-none transition-colors"
                      placeholder="/products/category-slug"
                    />
                  </div>
                )}

                <div className="flex gap-3 pt-2">
                  <button
                    type="submit"
                    className="flex-1 px-4 py-3 bg-luxury-gold text-luxury-black font-bold rounded-sm hover:bg-luxury-gold-light transition-colors text-sm"
                  >
                    {editingCategory ? 'حفظ' : 'إضافة'}
                  </button>
                  <button
                    type="button"
                    onClick={closeModal}
                    className="flex-1 px-4 py-3 border border-gray-600 text-gray-400 rounded-sm hover:border-gray-500 hover:text-white transition-colors text-sm"
                  >
                    إلغاء
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Delete Confirmation Modal */}
      <AnimatePresence>
        {deleteTarget && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[9999] bg-black/80 flex items-center justify-center p-4"
            onClick={() => setDeleteTarget(null)}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-[#1a1a1a] border border-red-500/30 rounded-sm p-4 sm:p-6 max-w-sm w-full z-[10000] text-center"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-14 h-14 rounded-full bg-red-500/10 flex items-center justify-center mx-auto mb-4">
                <Trash2 className="w-7 h-7 text-red-500" />
              </div>
              <h3 className="text-lg sm:text-xl font-bold text-white mb-2">تأكيد الحذف</h3>
              <p className="text-gray-400 mb-5 text-sm">
                هل أنت متأكد من رغبتك في حذف التصنيف <span className="text-luxury-gold font-bold">"{deleteTarget.name}"</span>؟ لا يمكن التراجع عن هذا الإجراء.
              </p>
              <div className="flex gap-3">
                <button
                  onClick={executeDelete}
                  className="flex-1 px-4 py-2.5 bg-red-500 text-white font-bold rounded-sm hover:bg-red-600 transition-colors text-sm"
                >
                  نعم، احذف
                </button>
                <button
                  onClick={() => setDeleteTarget(null)}
                  className="flex-1 px-4 py-2.5 border border-gray-600 text-gray-400 font-bold rounded-sm hover:border-gray-500 hover:text-white transition-colors text-sm"
                >
                  إلغاء
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
