'use client';

import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ShieldCheck,
  UserPlus,
  KeyRound,
  PauseCircle,
  PlayCircle,
  Trash2,
  RotateCcw,
  Copy,
  Check,
  Edit3,
  AlertTriangle,
  Crown,
} from 'lucide-react';
import { useToast } from '@/context/ToastContext';
import {
  DASHBOARD_PERMISSIONS,
  type AdminPermission,
  type AdminUserRecord,
} from '@/lib/permissions';

function getRemainingDays(purgeAfter: string | null): number {
  if (!purgeAfter) return 14;
  const diffMs = new Date(purgeAfter).getTime() - Date.now();
  return Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
}

export default function AdminsManagementPage() {
  const { showToast } = useToast();
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Add Admin Modal State
  const [showAddModal, setShowAddModal] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newPermissions, setNewPermissions] = useState<AdminPermission[]>(['orders']);

  // Edit Permissions Modal State
  const [editingUser, setEditingUser] = useState<AdminUserRecord | null>(null);
  const [editPermissions, setEditPermissions] = useState<AdminPermission[]>([]);

  // Soft Delete Confirmation Modal State
  const [deleteTarget, setDeleteTarget] = useState<AdminUserRecord | null>(null);

  // Credentials Modal (for newly created admin or password reset)
  const [credentialsModal, setCredentialsModal] = useState<{
    title: string;
    username: string;
    password: string;
  } | null>(null);
  const [copiedField, setCopiedField] = useState<'pass' | 'all' | null>(null);

  const fetchUsers = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/admin/users', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'فشل تحميل قائمة المشرفين', 'error');
        return;
      }
      setUsers(data.users || []);
    } catch {
      showToast('حدث خطأ في الاتصال بالخادم', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const togglePermission = (
    list: AdminPermission[],
    setList: (val: AdminPermission[]) => void,
    key: AdminPermission
  ) => {
    setList(list.includes(key) ? list.filter((p) => p !== key) : [...list, key]);
  };

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUsername.trim()) return;

    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: newUsername.trim(),
          permissions: newPermissions,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'تعذر إنشاء الحساب', 'error');
        return;
      }

      setShowAddModal(false);
      setNewUsername('');
      setNewPermissions(['orders']);
      await fetchUsers();

      setCredentialsModal({
        title: 'تم إنشاء حساب المشرف بنجاح',
        username: data.user.username,
        password: data.generatedPassword,
      });
    } catch {
      showToast('حدث خطأ غير متوقع', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSavePermissions = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;

    setSubmitting(true);
    try {
      const res = await fetch(`/api/admin/users/${editingUser.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_permissions',
          permissions: editPermissions,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'فشل تحديث الصلاحيات', 'error');
        return;
      }

      showToast('تم تحديث صلاحيات المشرف بنجاح', 'success');
      setEditingUser(null);
      await fetchUsers();
    } catch {
      showToast('حدث خطأ في الاتصال بالخادم', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAccountAction = async (
    user: AdminUserRecord,
    action: 'reset_password' | 'suspend' | 'activate' | 'soft_delete' | 'restore'
  ) => {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'فشل تنفيذ العملية', 'error');
        return;
      }

      if (action === 'reset_password') {
        setCredentialsModal({
          title: 'تم تجديد كلمة المرور بنجاح',
          username: data.username || user.username,
          password: data.generatedPassword,
        });
      } else if (action === 'suspend') {
        showToast(`تم إيقاف حساب "${user.username}" مؤقتاً`, 'success');
      } else if (action === 'activate') {
        showToast(`تم تفعيل حساب "${user.username}" بنجاح`, 'success');
      } else if (action === 'soft_delete') {
        setDeleteTarget(null);
        showToast(
          `تم إيقاف حساب "${user.username}" وسيتم حذفه نهائياً بعد 14 يوماً`,
          'success'
        );
      } else if (action === 'restore') {
        showToast(`تم استعادة حساب "${user.username}" وعاد للعمل بشكل طبيعي`, 'success');
      }

      await fetchUsers();
    } catch {
      showToast('حدث خطأ في الاتصال بالخادم', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = (text: string, type: 'pass' | 'all') => {
    navigator.clipboard.writeText(text);
    setCopiedField(type);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const activeCount = users.filter((u) => u.status === 'active').length;
  const suspendedCount = users.filter((u) => u.status === 'suspended').length;
  const pendingDeleteCount = users.filter((u) => u.status === 'pending_deletion').length;

  return (
    <div className="space-y-6 font-cairo" dir="rtl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white flex items-center gap-2.5">
            <ShieldCheck className="w-7 h-7 text-luxury-gold" />
            <span>إدارة المشرفين والصلاحيات</span>
          </h1>
          <p className="text-sm text-gray-400 mt-1">
            تحكم كامل للأدمن الرئيسي: إنشاء حسابات بالاسم فقط، كلمات مرور عشوائية قوية، صلاحيات بالصفحة، إيقاف مؤقت، وحذف آمن بمهلة 14 يوماً.
          </p>
        </div>

        <button
          onClick={() => setShowAddModal(true)}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 bg-luxury-gold hover:bg-luxury-gold-light text-luxury-black font-bold rounded-xl text-sm transition-colors shadow-lg cursor-pointer shrink-0"
        >
          <UserPlus className="w-4 h-4" />
          <span>إضافة مشرف جديد</span>
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-luxury-dark border border-luxury-gold/20 rounded-xl p-4">
          <span className="text-xs text-gray-400 block">إجمالي الحسابات</span>
          <span className="text-2xl font-bold text-white font-mono mt-1 block">{users.length}</span>
        </div>
        <div className="bg-luxury-dark border border-emerald-500/20 rounded-xl p-4">
          <span className="text-xs text-emerald-400 block">حسابات نشطة</span>
          <span className="text-2xl font-bold text-emerald-400 font-mono mt-1 block">{activeCount}</span>
        </div>
        <div className="bg-luxury-dark border border-amber-500/20 rounded-xl p-4">
          <span className="text-xs text-amber-400 block">موقوفة مؤقتاً</span>
          <span className="text-2xl font-bold text-amber-400 font-mono mt-1 block">{suspendedCount}</span>
        </div>
        <div className="bg-luxury-dark border border-red-500/20 rounded-xl p-4">
          <span className="text-xs text-red-400 block">قيد الحذف (مهلة 14 يوم)</span>
          <span className="text-2xl font-bold text-red-400 font-mono mt-1 block">{pendingDeleteCount}</span>
        </div>
      </div>

      {/* Admins List */}
      <div className="bg-luxury-dark border border-luxury-gold/20 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-gray-400 text-sm">جاري تحميل الحسابات...</div>
        ) : users.length === 0 ? (
          <div className="p-12 text-center text-gray-400 text-sm">لا توجد حسابات مسجلة.</div>
        ) : (
          <div className="divide-y divide-luxury-gold/10">
            {users.map((user) => {
              const remainingDays = getRemainingDays(user.purge_after);

              return (
                <div
                  key={user.id}
                  className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-luxury-black/30 transition-colors"
                >
                  {/* User Info */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-lg font-bold text-white font-mono" dir="ltr">
                        @{user.username}
                      </span>

                      {user.is_super_admin ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-luxury-gold/20 text-luxury-gold border border-luxury-gold/40 text-xs font-bold">
                          <Crown className="w-3.5 h-3.5" />
                          <span>الأدمن الرئيسي</span>
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full bg-white/5 text-gray-300 border border-white/10 text-xs">
                          مشرف بصلاحيات محددة
                        </span>
                      )}

                      {user.status === 'active' && (
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-xs font-semibold">
                          نشط
                        </span>
                      )}
                      {user.status === 'suspended' && (
                        <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/30 text-xs font-semibold">
                          موقوف مؤقتاً
                        </span>
                      )}
                      {user.status === 'pending_deletion' && (
                        <span className="px-2.5 py-0.5 rounded-full bg-red-500/15 text-red-400 border border-red-500/30 text-xs font-semibold">
                          قيد الحذف النهائي (متبقي {remainingDays} يوم)
                        </span>
                      )}
                    </div>

                    {/* Permissions */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {user.is_super_admin ? (
                        <span className="text-xs text-luxury-gold/80">
                          كامل الصلاحيات + إدارة حسابات المشرفين
                        </span>
                      ) : (
                        (user.permissions || []).map((permKey) => {
                          const def = DASHBOARD_PERMISSIONS.find((d) => d.key === permKey);
                          return (
                            <span
                              key={permKey}
                              className="text-[11px] px-2 py-0.5 rounded bg-luxury-black border border-luxury-gold/20 text-gray-300"
                            >
                              {def ? def.label : permKey}
                            </span>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* Actions (Super Admin controls sub-admins) */}
                  {!user.is_super_admin && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {user.status === 'active' && (
                        <>
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => {
                              setEditingUser(user);
                              setEditPermissions(user.permissions || []);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-luxury-black hover:bg-luxury-gold/15 text-gray-200 hover:text-luxury-gold border border-luxury-gold/25 text-xs font-semibold transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>الصلاحيات</span>
                          </button>

                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => handleAccountAction(user, 'reset_password')}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-luxury-black hover:bg-blue-500/15 text-blue-300 border border-blue-500/30 text-xs font-semibold transition-colors cursor-pointer"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            <span>تجديد كلمة المرور</span>
                          </button>

                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => handleAccountAction(user, 'suspend')}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs font-semibold transition-colors cursor-pointer"
                          >
                            <PauseCircle className="w-3.5 h-3.5" />
                            <span>إيقاف مؤقت</span>
                          </button>

                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => setDeleteTarget(user)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 text-xs font-semibold transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>حذف</span>
                          </button>
                        </>
                      )}

                      {user.status === 'suspended' && (
                        <>
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => handleAccountAction(user, 'activate')}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-semibold transition-colors cursor-pointer"
                          >
                            <PlayCircle className="w-3.5 h-3.5" />
                            <span>تفعيل الحساب</span>
                          </button>

                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => setDeleteTarget(user)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 text-xs font-semibold transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>حذف</span>
                          </button>
                        </>
                      )}

                      {user.status === 'pending_deletion' && (
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleAccountAction(user, 'restore')}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500 text-emerald-300 hover:text-black border border-emerald-500/40 text-xs font-bold transition-colors cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>استعادة الحساب الآن</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add Admin Modal */}
      <AnimatePresence>
        {showAddModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-lg bg-[#161616] border border-luxury-gold/30 rounded-2xl p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between border-b border-luxury-gold/15 pb-3">
                <h2 className="text-xl font-bold text-white">إضافة حساب مشرف جديد</h2>
                <button
                  onClick={() => setShowAddModal(false)}
                  className="text-gray-400 hover:text-white cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleCreateAdmin} className="space-y-5">
                <div>
                  <label className="block text-sm font-semibold text-white mb-1.5">
                    اسم المستخدم (Username) <span className="text-red-400">*</span>
                  </label>
                  <input
                    type="text"
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                    required
                    dir="ltr"
                    placeholder="example: ahmed_orders"
                    className="w-full px-4 py-2.5 bg-luxury-black border border-luxury-gold/25 rounded-lg text-white text-sm focus:border-luxury-gold focus:outline-none font-mono"
                  />
                  <p className="text-[11px] text-gray-400 mt-1">
                    سيتم توليد كلمة مرور عشوائية قوية تلقائياً من داخل النظام عند الإنشاء.
                  </p>
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-sm font-semibold text-white">
                      الصفحات المسموح بالوصول إليها <span className="text-red-400">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setNewPermissions(
                          newPermissions.length === DASHBOARD_PERMISSIONS.length
                            ? []
                            : DASHBOARD_PERMISSIONS.map((p) => p.key)
                        )
                      }
                      className="text-xs text-luxury-gold hover:underline cursor-pointer"
                    >
                      {newPermissions.length === DASHBOARD_PERMISSIONS.length
                        ? 'إلغاء تحديد الكل'
                        : 'تحديد الكل'}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {DASHBOARD_PERMISSIONS.map((perm) => {
                      const checked = newPermissions.includes(perm.key);
                      return (
                        <label
                          key={perm.key}
                          className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                            checked
                              ? 'bg-luxury-gold/10 border-luxury-gold/50'
                              : 'bg-luxury-black/60 border-luxury-gold/15 hover:border-luxury-gold/30'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              togglePermission(newPermissions, setNewPermissions, perm.key)
                            }
                            className="mt-1 accent-[#D4AF37]"
                          />
                          <div>
                            <span className="text-xs font-bold text-white block">{perm.label}</span>
                            <span className="text-[10px] text-gray-400 block">{perm.description}</span>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="flex gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex-1 py-3 bg-luxury-gold hover:bg-luxury-gold-light text-luxury-black font-bold rounded-xl text-sm transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    {submitting ? 'جاري الإنشاء...' : 'إنشاء الحساب وتوليد كلمة المرور'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddModal(false)}
                    className="px-5 py-3 border border-gray-600 text-gray-300 rounded-xl text-sm hover:text-white cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Edit Permissions Modal */}
      <AnimatePresence>
        {editingUser && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-lg bg-[#161616] border border-luxury-gold/30 rounded-2xl p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between border-b border-luxury-gold/15 pb-3">
                <h2 className="text-xl font-bold text-white">
                  تعديل صلاحيات <span className="text-luxury-gold font-mono" dir="ltr">@{editingUser.username}</span>
                </h2>
                <button
                  onClick={() => setEditingUser(null)}
                  className="text-gray-400 hover:text-white cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSavePermissions} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {DASHBOARD_PERMISSIONS.map((perm) => {
                    const checked = editPermissions.includes(perm.key);
                    return (
                      <label
                        key={perm.key}
                        className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                          checked
                            ? 'bg-luxury-gold/10 border-luxury-gold/50'
                            : 'bg-luxury-black/60 border-luxury-gold/15 hover:border-luxury-gold/30'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            togglePermission(editPermissions, setEditPermissions, perm.key)
                          }
                          className="mt-1 accent-[#D4AF37]"
                        />
                        <div>
                          <span className="text-xs font-bold text-white block">{perm.label}</span>
                          <span className="text-[10px] text-gray-400 block">{perm.description}</span>
                        </div>
                      </label>
                    );
                  })}
                </div>

                <div className="flex gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex-1 py-3 bg-luxury-gold hover:bg-luxury-gold-light text-luxury-black font-bold rounded-xl text-sm transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    {submitting ? 'جاري الحفظ...' : 'حفظ الصلاحيات'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingUser(null)}
                    className="px-5 py-3 border border-gray-600 text-gray-300 rounded-xl text-sm hover:text-white cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Soft Delete 14-Day Warning Modal */}
      <AnimatePresence>
        {deleteTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md bg-[#161616] border border-red-500/40 rounded-2xl p-6 shadow-2xl space-y-5"
            >
              <div className="flex items-center gap-3 text-red-400">
                <div className="w-11 h-11 rounded-full bg-red-500/15 border border-red-500/30 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-white">تأكيد حذف الحساب</h3>
                  <p className="text-xs text-gray-400 font-mono" dir="ltr">@{deleteTarget.username}</p>
                </div>
              </div>

              <div className="bg-red-500/10 border border-red-500/25 rounded-xl p-4 text-xs sm:text-sm text-gray-200 leading-relaxed space-y-2">
                <p className="font-bold text-red-300">
                  تنبيه: سيتم حذف هذا الحساب نهائياً بعد 14 يوماً.
                </p>
                <p>
                  خلال فترة الـ 14 يوماً سيكون الحساب في حالة <strong>الإيقاف التام</strong> ولن يتمكن صاحبه من تسجيل الدخول أو القيام بأي إجراء، ويمكنك كأدمن رئيسي <strong>استعادة الحساب</strong> في أي وقت خلال هذه المهلة ليعود للعمل بشكل طبيعي كما كان.
                </p>
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleAccountAction(deleteTarget, 'soft_delete')}
                  className="flex-1 py-2.5 bg-red-600 hover:bg-red-500 text-white font-bold rounded-xl text-sm transition-colors cursor-pointer"
                >
                  {submitting ? 'جاري التنفيذ...' : 'نعم، نقل للحذف (مهلة 14 يوم)'}
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="px-4 py-2.5 border border-gray-600 text-gray-300 rounded-xl text-sm hover:text-white cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Generated Credentials Modal */}
      <AnimatePresence>
        {credentialsModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md bg-[#161616] border border-luxury-gold/40 rounded-2xl p-6 shadow-2xl space-y-5"
            >
              <div className="text-center space-y-2">
                <div className="w-12 h-12 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center mx-auto text-emerald-400">
                  <KeyRound className="w-6 h-6" />
                </div>
                <h3 className="text-xl font-bold text-white">{credentialsModal.title}</h3>
                <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg p-2">
                  احتفظ بهذه البيانات الآن وانسخها لإرسالها للمشرف؛ كلمة المرور المشفرة لا تظهر مرة أخرى بعد إغلاق هذه النافذة.
                </p>
              </div>

              <div className="space-y-3 bg-luxury-black border border-luxury-gold/25 rounded-xl p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-gray-400">اسم المستخدم:</span>
                  <span className="text-sm font-mono font-bold text-white" dir="ltr">
                    {credentialsModal.username}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-luxury-gold/15">
                  <span className="text-xs text-gray-400">كلمة المرور القوية:</span>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-mono font-bold text-luxury-gold select-all" dir="ltr">
                      {credentialsModal.password}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy(credentialsModal.password, 'pass')}
                      className="p-1.5 rounded bg-luxury-gold/15 text-luxury-gold hover:bg-luxury-gold hover:text-black transition-colors cursor-pointer"
                      title="نسخ كلمة المرور"
                    >
                      {copiedField === 'pass' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() =>
                    handleCopy(
                      `رابط الدخول: https://shbkhur.com/login\nاسم المستخدم: ${credentialsModal.username}\nكلمة المرور: ${credentialsModal.password}`,
                      'all'
                    )
                  }
                  className="flex-1 py-2.5 bg-luxury-gold hover:bg-luxury-gold-light text-luxury-black font-bold rounded-xl text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  {copiedField === 'all' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedField === 'all' ? 'تم النسخ!' : 'نسخ بيانات الدخول كاملة'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCredentialsModal(null)}
                  className="px-4 py-2.5 border border-gray-600 text-gray-300 rounded-xl text-sm hover:text-white cursor-pointer"
                >
                  إغلاق
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
