'use client';

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Search, Trash2, Edit3, Tag, Percent, AlertTriangle } from 'lucide-react';
import { createClient } from '@supabase/supabase-js';
import { useToast } from '@/context/ToastContext';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';
import { logAdminActivity } from '@/lib/activityLogger';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

interface Discount {
  id: string;
  code: string | null;
  type: 'percentage' | 'fixed';
  value: number;
  description: string | null;
  is_active: boolean;
  is_open_ended?: boolean;
  start_date?: string | null;
  end_date?: string | null;
  usage_limit_type?: 'unlimited' | 'total' | 'per_user';
  usage_limit?: number | null;
  min_order_amount?: number | null;
  max_discount_amount?: number | null;
  completed_redemptions?: number;
  active_redemptions?: number;
  delivered_uses_count?: number;
  created_at: string;
}

const emptyForm = {
  code: '',
  type: 'percentage' as 'percentage' | 'fixed',
  value: '',
  description: '',
  is_active: true,
  is_open_ended: true,
  start_date: '',
  end_date: '',
  usage_limit_type: 'unlimited' as 'unlimited' | 'total' | 'per_user',
  usage_limit: '1',
  min_order_amount: '',
  max_discount_amount: '',
};

function toRiyadhDateInput(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  // Format in Asia/Riyadh YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Riyadh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

function isCouponExpired(d: Discount): boolean {
  if (d.is_open_ended !== false) return false;
  if (!d.end_date) return false;
  return new Date(d.end_date).getTime() <= Date.now();
}

function isCouponScheduled(d: Discount): boolean {
  if (d.is_open_ended !== false) return false;
  if (!d.start_date) return false;
  return new Date(d.start_date).getTime() > Date.now();
}

function getCouponStatusBadge(d: Discount): { label: string; className: string } {
  if (isCouponExpired(d)) {
    return { label: 'منتهي', className: 'bg-red-500/15 text-red-400 border-red-500/30' };
  }
  if (!d.is_active) {
    return { label: 'معطّل', className: 'bg-gray-500/10 text-gray-400 border-gray-500/30' };
  }
  if (isCouponScheduled(d)) {
    return { label: 'مجدول', className: 'bg-blue-500/15 text-blue-300 border-blue-500/30' };
  }
  return { label: 'نشط', className: 'bg-green-400/10 text-green-400 border-green-400/30' };
}

export default function DiscountsPage() {
  const [discounts, setDiscounts] = useState<Discount[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editId, setEditId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<{ open: boolean; id: string }>({ open: false, id: '' });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const { showToast } = useToast();

  useEffect(() => { fetchDiscounts(); }, []);

  async function fetchDiscounts() {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/discounts', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.discounts) {
        setDiscounts(data.discounts);
      }
    } catch (e) {
      console.error('Error fetching discounts:', e);
    }
    setLoading(false);
  }

  async function handleSave() {
    if (!form.code.trim()) { showToast('كود الخصم مطلوب', 'error'); return; }
    if (!form.value || isNaN(Number(form.value))) { showToast('القيمة مطلوبة', 'error'); return; }

    if (!form.is_open_ended) {
      if (!form.start_date || !form.end_date) {
        showToast('يرجى تحديد تاريخ البداية وتاريخ النهاية أو اختيار مدة مفتوحة', 'error');
        return;
      }
      const startMs = new Date(`${form.start_date}T00:00:00+03:00`).getTime();
      const endMs = new Date(`${form.end_date}T23:59:59+03:00`).getTime();
      if (isNaN(startMs) || isNaN(endMs) || endMs <= startMs) {
        showToast('يجب أن يكون تاريخ انتهاء الصلاحية بعد تاريخ البداية', 'error');
        return;
      }
      if (form.is_active && endMs <= Date.now()) {
        showToast('لا يمكن تفعيل الكوبون بتاريخ انتهاء في الماضي؛ يرجى اختيار تاريخ مستقبلي', 'error');
        return;
      }
    }

    if (form.usage_limit_type !== 'unlimited') {
      const limitNum = Number(form.usage_limit);
      if (!limitNum || limitNum < 1 || !Number.isInteger(limitNum)) {
        showToast('يرجى تحديد عدد مرات استخدام صحيح (1 فأكثر)', 'error');
        return;
      }
    }

    setSaving(true);
    const payload = {
      code: form.code.trim().toUpperCase(),
      type: form.type,
      value: Number(form.value),
      description: form.description || null,
      is_active: form.is_active,
      is_open_ended: form.is_open_ended,
      start_date: form.is_open_ended ? null : form.start_date,
      end_date: form.is_open_ended ? null : form.end_date,
      usage_limit_type: form.usage_limit_type,
      usage_limit: form.usage_limit_type === 'unlimited' ? null : Number(form.usage_limit),
      min_order_amount: form.min_order_amount ? Number(form.min_order_amount) : null,
      max_discount_amount:
        form.type === 'percentage' && form.max_discount_amount
          ? Number(form.max_discount_amount)
          : null,
    };

    try {
      const url = editId ? `/api/admin/discounts/${editId}` : '/api/admin/discounts';
      const method = editId ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'فشل حفظ الكوبون', 'error');
      } else {
        showToast(editId ? 'تم تحديث الخصم بنجاح' : 'تم إضافة الخصم بنجاح', 'success');
        fetchDiscounts();
        closeForm();
      }
    } catch {
      showToast('حدث خطأ في الاتصال بالخادم', 'error');
    }
    setSaving(false);
  }

  async function toggleActive(d: Discount) {
    const newActive = !d.is_active;
    try {
      const res = await fetch(`/api/admin/discounts/${d.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_active: newActive }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'تعذر تغيير حالة الكوبون', 'error');
        if (newActive && isCouponExpired(d)) openEdit(d);
        return;
      }
      setDiscounts(prev => prev.map(x => x.id === d.id ? { ...x, is_active: newActive } : x));
      showToast(newActive ? 'تم تفعيل الكوبون' : 'تم تعطيل الكوبون', 'success');
    } catch {
      showToast('حدث خطأ في الاتصال بالخادم', 'error');
    }
  }

  async function handleDelete(id: string) {
    setDeleteConfirm({ open: true, id });
  }

  async function confirmDelete() {
    const id = deleteConfirm.id;
    if (!id) return;
    const targetDiscount = discounts.find(d => d.id === id);
    const { error } = await supabase.from('discounts').delete().eq('id', id);
    if (!error) {
      setDiscounts(prev => prev.filter(d => d.id !== id));
      showToast('تم حذف الخصم', 'success');
      logAdminActivity({
        actionType: 'delete',
        section: 'discounts',
        description: `قام بحذف كوبون الخصم: ${targetDiscount?.code || id}`,
        targetId: id,
      });
    }
    else showToast('فشل الحذف', 'error');
    setDeleteConfirm({ open: false, id: '' });
  }

  async function handleBulkDelete() {
    if (!confirm(`هل أنت متأكد من حذف ${selectedIds.length} كود/كودات خصم؟`)) return;
    const deletedCodes = discounts.filter(d => selectedIds.includes(d.id)).map(d => d.code).join('، ');
    const { error } = await supabase.from('discounts').delete().in('id', selectedIds);
    if (!error) {
      logAdminActivity({
        actionType: 'delete',
        section: 'discounts',
        description: `قام بحذف ${selectedIds.length} كوبونات خصم (${deletedCodes})`,
      });
      setDiscounts(prev => prev.filter(d => !selectedIds.includes(d.id)));
      showToast('تم حذف الخصومات المحددة', 'success');
      setSelectedIds([]);
    } else {
      showToast('فشل حذف الخصومات', 'error');
    }
  }

  function openEdit(d: Discount) {
    setEditId(d.id);
    setForm({
      code: d.code || '',
      type: d.type,
      value: String(d.value),
      description: d.description || '',
      is_active: d.is_active,
      is_open_ended: d.is_open_ended !== false,
      start_date: toRiyadhDateInput(d.start_date),
      end_date: toRiyadhDateInput(d.end_date),
      usage_limit_type: d.usage_limit_type || 'unlimited',
      usage_limit: d.usage_limit ? String(d.usage_limit) : '1',
      min_order_amount: d.min_order_amount ? String(d.min_order_amount) : '',
      max_discount_amount: d.max_discount_amount ? String(d.max_discount_amount) : '',
    });
    setShowForm(true);
  }

  function closeForm() { setShowForm(false); setEditId(null); setForm(emptyForm); }

  const filtered = discounts.filter(d => {
    const matchesSearch = !search ||
      d.code?.toLowerCase().includes(search.toLowerCase()) ||
      d.description?.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === '' ? true : (statusFilter === 'active' ? d.is_active : !d.is_active);
    const matchesType = typeFilter === '' ? true : d.type === typeFilter;
    return matchesSearch && matchesStatus && matchesType;
  });

  return (
    <div className="space-y-4 sm:space-y-6" dir="rtl">
      <motion.div initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }}
        className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-3xl font-bold text-white mb-1">الخصومات</h1>
          <p className="text-gray-400 text-sm">{discounts.length} كود خصم</p>
        </div>
        <div className="flex items-center gap-2">
          <DashboardRefreshButton onRefresh={fetchDiscounts} loading={loading} />
          <button onClick={() => { closeForm(); setShowForm(true); }}
            className="w-full sm:w-auto px-5 sm:px-6 py-2.5 sm:py-3 bg-luxury-gold text-luxury-black font-bold rounded-sm hover:bg-luxury-gold/80 transition-colors text-sm inline-flex items-center justify-center gap-2">
            <Plus size={16} /> إضافة خصم
          </button>
        </div>
      </motion.div>

      {/* Search + Filters Toolbar */}
      <div className="flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <input type="text" placeholder="بحث بكود الخصم أو الوصف..." value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full pr-10 pl-4 py-3 bg-[#1a1a1a] border border-luxury-gold/20 rounded-sm text-white focus:border-luxury-gold focus:outline-none transition-colors" />
          <Search size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none" />
        </div>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
          className="w-full md:w-48 px-4 py-3 bg-[#1a1a1a] border border-luxury-gold/20 rounded-sm text-white focus:border-luxury-gold focus:outline-none transition-colors">
          <option value="">كل الحالات</option>
          <option value="active">مفعّل</option>
          <option value="inactive">معطّل</option>
        </select>
        <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)}
          className="w-full md:w-48 px-4 py-3 bg-[#1a1a1a] border border-luxury-gold/20 rounded-sm text-white focus:border-luxury-gold focus:outline-none transition-colors">
          <option value="">كل الأنواع</option>
          <option value="percentage">نسبة مئوية</option>
          <option value="fixed">مبلغ ثابت</option>
        </select>
      </div>

      {selectedIds.length > 0 && (
        <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}
          className="bg-luxury-gold/10 border border-luxury-gold/30 rounded-sm p-4 flex items-center justify-between">
          <span className="text-luxury-gold font-bold">تم تحديد {selectedIds.length} كود</span>
          <button onClick={handleBulkDelete}
            className="px-4 py-2 bg-red-500/20 text-red-400 hover:bg-red-500/30 border border-red-500/30 rounded-sm transition-colors text-sm">
            حذف المحددين
          </button>
        </motion.div>
      )}

      {/* Form */}
      <AnimatePresence>
        {showForm && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="bg-[#1a1a1a] border border-luxury-gold/30 rounded-sm p-6 space-y-4">
            <h2 className="text-lg font-bold text-luxury-gold">{editId ? 'تعديل الخصم' : 'إضافة خصم جديد'}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-gray-400 text-sm mb-1">كود الخصم *</label>
                <input value={form.code} onChange={e => setForm(f => ({ ...f, code: e.target.value.toUpperCase() }))}
                  placeholder="SAVE20"
                  className="w-full px-4 py-2 bg-luxury-black border border-luxury-gold/20 rounded-sm text-white focus:border-luxury-gold focus:outline-none uppercase" />
              </div>
              <div>
                <label className="block text-gray-400 text-sm mb-1">نوع الخصم *</label>
                <select value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value as any }))}
                  className="w-full px-4 py-2 bg-luxury-black border border-luxury-gold/20 rounded-sm text-white focus:border-luxury-gold focus:outline-none">
                  <option value="percentage">نسبة مئوية %</option>
                  <option value="fixed">مبلغ ثابت ر.س</option>
                </select>
              </div>
              <div>
                <label className="block text-gray-400 text-sm mb-1">القيمة *</label>
                <input type="number" min="0" value={form.value} onChange={e => setForm(f => ({ ...f, value: e.target.value }))}
                  placeholder={form.type === 'percentage' ? '10' : '50'}
                  className="w-full px-4 py-2 bg-luxury-black border border-luxury-gold/20 rounded-sm text-white focus:border-luxury-gold focus:outline-none" />
              </div>
              <div>
                <label className="block text-gray-400 text-sm mb-1">الوصف</label>
                <input value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                  placeholder="خصم ترحيبي للعملاء الجدد"
                  className="w-full px-4 py-2 bg-luxury-black border border-luxury-gold/20 rounded-sm text-white focus:border-luxury-gold focus:outline-none" />
              </div>
            </div>

            {/* Validity Period (Mandatory: Open-ended OR Start -> End) */}
            <div className="bg-luxury-black/50 border border-luxury-gold/15 rounded-sm p-4 space-y-3">
              <label className="block text-white text-sm font-bold">صلاحية الكوبون *</label>
              <div className="flex flex-wrap gap-4">
                <label className="flex items-center gap-2 text-sm text-gray-300 cursor-pointer">
                  <input
                    type="radio"
                    name="validity_mode"
                    checked={form.is_open_ended}
                    onChange={() => setForm(f => ({ ...f, is_open_ended: true }))}
                    className="accent-luxury-gold"
                  />
                  <span>مدة مفتوحة (بدون تاريخ انتهاء)</span>
                </label>
                <label className="flex items-center gap-2 text-sm text-gray-300 cursor-pointer">
                  <input
                    type="radio"
                    name="validity_mode"
                    checked={!form.is_open_ended}
                    onChange={() => setForm(f => ({ ...f, is_open_ended: false }))}
                    className="accent-luxury-gold"
                  />
                  <span>تحديد تاريخ (من - إلى)</span>
                </label>
              </div>

              {!form.is_open_ended && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div>
                    <label className="block text-gray-400 text-xs mb-1">من تاريخ (يبدأ 00:00 بتوقيت السعودية) *</label>
                    <input
                      type="date"
                      value={form.start_date}
                      onChange={e => setForm(f => ({ ...f, start_date: e.target.value }))}
                      dir="ltr"
                      className="w-full px-3 py-2 bg-luxury-dark border border-luxury-gold/20 rounded-sm text-white text-sm focus:border-luxury-gold focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-gray-400 text-xs mb-1">إلى تاريخ (ينتهي 23:59 بتوقيت السعودية) *</label>
                    <input
                      type="date"
                      value={form.end_date}
                      onChange={e => setForm(f => ({ ...f, end_date: e.target.value }))}
                      dir="ltr"
                      className="w-full px-3 py-2 bg-luxury-dark border border-luxury-gold/20 rounded-sm text-white text-sm focus:border-luxury-gold focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Min Order & Max Discount Caps (Optional) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-gray-400 text-xs mb-1">الحد الأدنى للطلب ر.س (اختياري)</label>
                <input
                  type="number"
                  min="0"
                  value={form.min_order_amount}
                  onChange={e => setForm(f => ({ ...f, min_order_amount: e.target.value }))}
                  placeholder="مثال: 200"
                  className="w-full px-3 py-2 bg-luxury-black border border-luxury-gold/20 rounded-sm text-white text-sm focus:border-luxury-gold focus:outline-none font-mono"
                />
              </div>
              {form.type === 'percentage' && (
                <div>
                  <label className="block text-gray-400 text-xs mb-1">الحد الأقصى لمبلغ الخصم ر.س (اختياري)</label>
                  <input
                    type="number"
                    min="0"
                    value={form.max_discount_amount}
                    onChange={e => setForm(f => ({ ...f, max_discount_amount: e.target.value }))}
                    placeholder="مثال: 100"
                    className="w-full px-3 py-2 bg-luxury-black border border-luxury-gold/20 rounded-sm text-white text-sm focus:border-luxury-gold focus:outline-none font-mono"
                  />
                </div>
              )}
            </div>

            {/* Usage Limits */}
            <div className="bg-luxury-black/50 border border-luxury-gold/15 rounded-sm p-4 space-y-3">
              <label className="block text-white text-sm font-bold">حدود الاستخدام</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-gray-400 text-xs mb-1">نوع الحد</label>
                  <select
                    value={form.usage_limit_type}
                    onChange={e => setForm(f => ({ ...f, usage_limit_type: e.target.value as any }))}
                    className="w-full px-3 py-2 bg-luxury-dark border border-luxury-gold/20 rounded-sm text-white text-sm focus:border-luxury-gold focus:outline-none"
                  >
                    <option value="unlimited">غير محدود</option>
                    <option value="total">حد كلي (إجمالي الاستخدامات للجميع)</option>
                    <option value="per_user">لكل عميل (يُفحص بالهاتف، العنوان الكامل، IP والكوكيز)</option>
                  </select>
                </div>

                {form.usage_limit_type !== 'unlimited' && (
                  <div>
                    <label className="block text-gray-400 text-xs mb-1">
                      {form.usage_limit_type === 'per_user' ? 'عدد المرات المسموحة لكل عميل *' : 'الحد الأقصى الإجمالي للاستخدامات *'}
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={form.usage_limit}
                      onChange={e => setForm(f => ({ ...f, usage_limit: e.target.value }))}
                      placeholder="1"
                      className="w-full px-3 py-2 bg-luxury-dark border border-luxury-gold/20 rounded-sm text-white text-sm focus:border-luxury-gold focus:outline-none font-mono"
                    />
                  </div>
                )}
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button onClick={() => setForm(f => ({ ...f, is_active: !f.is_active }))}
                className={`relative w-12 h-6 rounded-full transition-colors ${form.is_active ? 'bg-luxury-gold' : 'bg-gray-600'}`}>
                <span className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-all ${form.is_active ? 'right-0.5' : 'left-0.5'}`} />
              </button>
              <span className="text-gray-400">{form.is_active ? 'مفعّل' : 'معطّل'}</span>
            </div>
            <div className="flex gap-3 pt-2">
              <button onClick={closeForm} className="px-4 py-2 border border-gray-600 text-gray-400 rounded-sm hover:border-gray-500">إلغاء</button>
              <button onClick={handleSave} disabled={saving}
                className="px-6 py-2 bg-luxury-gold text-luxury-black font-bold rounded-sm hover:bg-luxury-gold/80 disabled:opacity-50">
                {saving ? 'جاري الحفظ...' : (editId ? 'تحديث' : 'إضافة')}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Delete Confirmation Modal */}
      <AnimatePresence>
        {deleteConfirm.open && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-[#111] border border-luxury-gold/30 rounded-sm p-6 w-full max-w-md"
            >
              <div className="w-14 h-14 rounded-full bg-red-500/10 flex items-center justify-center mx-auto mb-4">
                <Trash2 className="w-7 h-7 text-red-500" />
              </div>
              <h3 className="text-xl font-bold text-white mb-2 text-center">تأكيد الحذف</h3>
              <p className="text-gray-400 mb-6 text-center">هل أنت متأكد من حذف كود الخصم هذا؟ هذا الإجراء لا يمكن التراجع عنه.</p>
              <div className="flex gap-4">
                <button
                  onClick={() => setDeleteConfirm({ open: false, id: '' })}
                  className="flex-1 px-4 py-2 border border-gray-600 text-gray-400 rounded-sm hover:border-gray-500 transition-colors"
                >
                  إلغاء
                </button>
                <button
                  onClick={confirmDelete}
                  className="flex-1 px-4 py-2 bg-red-500/10 text-red-500 border border-red-500/30 font-bold rounded-sm hover:bg-red-500/20 transition-colors"
                >
                  نعم، احذف
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Table */}
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
        className="bg-[#1a1a1a] rounded-sm border border-luxury-gold/20 overflow-hidden">
        {loading ? (
          <div className="flex justify-center items-center h-48">
            <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-luxury-gold" />
          </div>
        ) : discounts.length === 0 ? (
          <div className="text-center py-16 text-gray-500">لا توجد كودات خصم</div>
        ) : (
          <>
            {/* ── Mobile & Tablet Cards (hidden on lg+) ── */}
            <div className="lg:hidden divide-y divide-luxury-gold/10">
              {filtered.map((d, i) => {
                const statusBadge = getCouponStatusBadge(d);
                return (
                <motion.div key={d.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}
                  className={`p-4 ${selectedIds.includes(d.id) ? 'bg-luxury-gold/5' : ''}`}>
                  
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center gap-3">
                      <input type="checkbox"
                        checked={selectedIds.includes(d.id)}
                        onChange={e => {
                          const checked = e.target.checked;
                          setSelectedIds(prev => checked ? [...prev, d.id] : prev.filter(id => id !== d.id));
                        }}
                        className="accent-luxury-gold w-4 h-4 cursor-pointer" />
                      <div className="font-mono text-luxury-gold font-bold text-lg">{d.code || '—'}</div>
                    </div>
                    
                    <button onClick={() => toggleActive(d)}
                      className={`px-2.5 py-1 rounded-sm text-xs border transition-all whitespace-nowrap ${statusBadge.className}`}>
                      {statusBadge.label}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-sm mb-3">
                    <div>
                      <div className="text-gray-500 text-xs mb-0.5">القيمة والنوع</div>
                      <div className="text-white font-bold">
                        {d.value}{d.type === 'percentage' ? '%' : ' ر.س'}{' '}
                        <span className="text-gray-400 text-xs font-normal">
                          ({d.type === 'percentage' ? 'نسبة مئوية' : 'مبلغ ثابت'})
                        </span>
                      </div>
                    </div>
                    <div>
                      <div className="text-gray-500 text-xs mb-0.5">الاستخدامات</div>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/25 font-mono">
                          {d.completed_redemptions ?? 0} مكتمل
                        </span>
                        <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/25 font-mono">
                          {d.active_redemptions ?? 0} محجوز
                        </span>
                      </div>
                    </div>
                    <div>
                      <div className="text-gray-500 text-xs mb-0.5">الصلاحية</div>
                      <div className="text-gray-300 text-xs">
                        {d.is_open_ended !== false ? 'مدة مفتوحة' : (isCouponExpired(d) ? 'منتهي الصلاحية' : `حتى ${new Date(d.end_date!).toLocaleDateString('ar-SA')}`)}
                      </div>
                    </div>
                    <div>
                      <div className="text-gray-500 text-xs mb-0.5">حد الاستخدام</div>
                      <div className="text-gray-300 text-xs">
                        {d.usage_limit_type === 'total' ? `كلي: ${d.usage_limit}` : d.usage_limit_type === 'per_user' ? `لكل عميل: ${d.usage_limit}` : 'غير محدود'}
                      </div>
                    </div>
                  </div>
                  
                  <div className="flex gap-2">
                    <button onClick={() => openEdit(d)}
                      className="px-3 py-1.5 bg-luxury-gold/10 text-luxury-gold border border-luxury-gold/30 rounded-sm hover:bg-luxury-gold/20 transition-colors text-xs flex-1 inline-flex items-center justify-center gap-1">
                      <Edit3 size={13} />
                      تعديل
                    </button>
                    <button onClick={() => handleDelete(d.id)}
                      className="px-3 py-1.5 bg-red-500/10 text-red-400 border border-red-500/30 rounded-sm hover:bg-red-500/20 transition-colors text-xs flex-1 inline-flex items-center justify-center gap-1">
                      <Trash2 size={13} />
                      حذف
                    </button>
                  </div>
                </motion.div>
              );})}
            </div>

            {/* ── Desktop Table (hidden below lg) ── */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full min-w-[1050px] text-sm">
                <thead>
                  <tr className="border-b border-luxury-gold/20 bg-luxury-black/40">
                    <th className="p-3.5 w-12 text-center">
                      <input type="checkbox"
                        checked={filtered.length > 0 && selectedIds.length === filtered.length}
                        onChange={e => setSelectedIds(e.target.checked ? filtered.map(d => d.id) : [])}
                        className="accent-luxury-gold w-4 h-4 cursor-pointer" />
                    </th>
                    {['الكود', 'الخصم', 'الصلاحية', 'حد الاستخدام', 'الاستخدامات', 'الحالة', 'إجراءات'].map(h => (
                      <th key={h} className="text-right text-gray-400 font-medium p-3.5 whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((d, i) => {
                    const statusBadge = getCouponStatusBadge(d);
                    return (
                  <motion.tr key={d.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                    transition={{ delay: i * 0.03 }}
                    className={`border-b border-luxury-gold/10 hover:bg-luxury-gold/5 transition-colors ${selectedIds.includes(d.id) ? 'bg-luxury-gold/5' : ''}`}>
                    <td className="p-3.5 text-center">
                      <input type="checkbox"
                        checked={selectedIds.includes(d.id)}
                        onChange={e => {
                          const checked = e.target.checked;
                          setSelectedIds(prev => checked ? [...prev, d.id] : prev.filter(id => id !== d.id));
                        }}
                        className="accent-luxury-gold w-4 h-4 cursor-pointer" />
                    </td>
                    <td className="p-3.5 font-mono text-luxury-gold font-bold whitespace-nowrap">{d.code || '—'}</td>
                    <td className="p-3.5 whitespace-nowrap">
                      <div className="text-white font-bold">
                        {d.value}{d.type === 'percentage' ? '%' : ' ر.س'}
                      </div>
                      <div className="text-[11px] text-gray-400">
                        {d.type === 'percentage' ? 'نسبة مئوية' : 'مبلغ ثابت'}
                      </div>
                    </td>
                    <td className="p-3.5 text-xs text-gray-300 whitespace-nowrap">
                      {d.is_open_ended !== false ? (
                        <span className="px-2.5 py-1 rounded bg-white/5 border border-white/10 inline-block">مدة مفتوحة</span>
                      ) : (
                        <div className="space-y-0.5">
                          <div className="text-gray-400">من: {d.start_date ? new Date(d.start_date).toLocaleDateString('ar-SA') : '—'}</div>
                          <div className="text-luxury-gold">إلى: {d.end_date ? new Date(d.end_date).toLocaleDateString('ar-SA') : '—'}</div>
                        </div>
                      )}
                    </td>
                    <td className="p-3.5 text-xs text-gray-300 whitespace-nowrap">
                      {d.usage_limit_type === 'total'
                        ? `كلي: ${d.usage_limit}`
                        : d.usage_limit_type === 'per_user'
                        ? `لكل عميل: ${d.usage_limit}`
                        : 'غير محدود'}
                    </td>
                    <td className="p-3.5 whitespace-nowrap">
                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/25 font-mono font-bold">
                          {d.completed_redemptions ?? 0} مكتمل
                        </span>
                        <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/25 font-mono">
                          {d.active_redemptions ?? 0} محجوز
                        </span>
                      </div>
                    </td>
                    <td className="p-3.5 whitespace-nowrap">
                      <button onClick={() => toggleActive(d)}
                        className={`px-2.5 py-1 rounded-sm text-xs border transition-all whitespace-nowrap cursor-pointer ${statusBadge.className}`}>
                        {statusBadge.label}
                      </button>
                    </td>
                    <td className="p-3.5 whitespace-nowrap">
                      <div className="flex gap-2">
                        <button onClick={() => openEdit(d)}
                          className="px-3 py-1.5 bg-luxury-gold/10 text-luxury-gold border border-luxury-gold/30 rounded-sm hover:bg-luxury-gold/20 text-xs inline-flex items-center gap-1 cursor-pointer">
                          <Edit3 size={13} />
                          تعديل
                        </button>
                        <button onClick={() => handleDelete(d.id)}
                          className="px-3 py-1.5 bg-red-500/10 text-red-400 border border-red-500/30 rounded-sm hover:bg-red-500/20 text-xs inline-flex items-center gap-1 cursor-pointer">
                          <Trash2 size={13} />
                          حذف
                        </button>
                      </div>
                    </td>
                  </motion.tr>
                  );})}
              </tbody>
            </table>
            </div>
          </>
        )}
      </motion.div>
    </div>
  );
}
