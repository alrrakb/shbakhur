export type AdminPermission =
  | 'dashboard'
  | 'content'
  | 'products'
  | 'categories'
  | 'seo'
  | 'orders'
  | 'customers'
  | 'discounts';

export interface PermissionDefinition {
  key: AdminPermission;
  label: string;
  description: string;
  href: string;
}

export const DASHBOARD_PERMISSIONS: PermissionDefinition[] = [
  {
    key: 'dashboard',
    label: 'لوحة التحكم (الرئيسية)',
    description: 'عرض الإحصائيات والملخص العام للمتجر',
    href: '/dashboard',
  },
  {
    key: 'orders',
    label: 'الطلبات',
    description: 'استعراض وإدارة الطلبات والشحن والفواتير',
    href: '/dashboard/orders',
  },
  {
    key: 'products',
    label: 'المنتجات',
    description: 'إضافة وتعديل وحذف المنتجات',
    href: '/dashboard/products',
  },
  {
    key: 'categories',
    label: 'التصنيفات',
    description: 'إدارة أقسام وتصنيفات المتجر',
    href: '/dashboard/categories',
  },
  {
    key: 'customers',
    label: 'العملاء',
    description: 'عرض بيانات العملاء وسجل طلباتهم',
    href: '/dashboard/customers',
  },
  {
    key: 'discounts',
    label: 'الخصومات',
    description: 'إنشاء وإدارة أكواد الخصم',
    href: '/dashboard/discounts',
  },
  {
    key: 'content',
    label: 'المحتوى',
    description: 'تعديل واجهة المتجر والبانرات والفوتر',
    href: '/dashboard/content',
  },
  {
    key: 'seo',
    label: 'تحسين SEO',
    description: 'إدارة إعدادات محركات البحث وخرائط الموقع',
    href: '/dashboard/seo',
  },
];

export interface AdminUserRecord {
  id: string;
  username: string;
  email: string;
  is_super_admin: boolean;
  status: 'active' | 'suspended' | 'pending_deletion';
  permissions: AdminPermission[];
  deleted_at: string | null;
  purge_after: string | null;
  created_at: string;
  updated_at: string;
}

export function getRequiredPermissionForPath(
  pathname: string
): AdminPermission | 'admins' | 'unauthorized' | null {
  const clean = pathname.replace(/\/+$/, '') || '/';

  if (clean === '/dashboard/unauthorized') return 'unauthorized';
  if (clean === '/dashboard/admins' || clean.startsWith('/dashboard/admins/')) return 'admins';
  if (clean === '/dashboard/content' || clean.startsWith('/dashboard/content/')) return 'content';
  if (clean === '/dashboard/products' || clean.startsWith('/dashboard/products/')) return 'products';
  if (clean === '/dashboard/categories' || clean.startsWith('/dashboard/categories/')) return 'categories';
  if (clean === '/dashboard/seo' || clean.startsWith('/dashboard/seo/')) return 'seo';
  if (clean === '/dashboard/orders' || clean.startsWith('/dashboard/orders/')) return 'orders';
  if (clean === '/dashboard/customers' || clean.startsWith('/dashboard/customers/')) return 'customers';
  if (clean === '/dashboard/discounts' || clean.startsWith('/dashboard/discounts/')) return 'discounts';
  if (clean === '/dashboard') return 'dashboard';

  if (clean.startsWith('/dashboard/')) return 'dashboard';
  return null;
}

export function hasPathAccess(
  admin: Pick<AdminUserRecord, 'is_super_admin' | 'status' | 'permissions'>,
  pathname: string
): boolean {
  if (admin.status !== 'active') return false;
  if (admin.is_super_admin) return true;

  const required = getRequiredPermissionForPath(pathname);
  if (!required) return true;
  if (required === 'unauthorized') return true;
  if (required === 'admins') return false;

  return Array.isArray(admin.permissions) && admin.permissions.includes(required);
}

export function getFirstAllowedPath(
  admin: Pick<AdminUserRecord, 'is_super_admin' | 'permissions'>
): string {
  if (admin.is_super_admin) return '/dashboard';
  const perms = Array.isArray(admin.permissions) ? admin.permissions : [];
  if (perms.includes('dashboard')) return '/dashboard';

  for (const def of DASHBOARD_PERMISSIONS) {
    if (perms.includes(def.key)) return def.href;
  }
  return '/dashboard/unauthorized';
}
