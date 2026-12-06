import {
  LayoutDashboard,
  FileText,
  Users,
  BarChart3,
  Settings,
  Award,
  PlayCircle,
  Layers,
  CreditCard,
  ShieldCheck,
  Tags,
  GraduationCap,
  LibraryBig,
  BookOpenCheck,
  Layout,
  Newspaper,
  Headphones,
  History,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

import type { Role } from '../../api/authApi';


export type NavigationGroupId = 'requests' | 'education' | 'content' | 'finance' | 'system';

export const navigationGroupLabel: Record<NavigationGroupId, string> = {
  requests: 'درخواست‌ها و رسیدگی',
  education: 'مدیریت آموزشی',
  content: 'مدیریت محتوا',
  finance: 'امور مالی',
  system: 'مدیریت سامانه',
};

export type NavigationItem = {
  label: string;
  adminLabel?: string;
  to: string;
  icon: LucideIcon;
  roles: Role[];
  group?: NavigationGroupId;
};

export const navigationItems: NavigationItem[] = [
  { label: 'پشتیبانی', to: '/support', icon: Users, roles: ['Instructor', 'Student'] },
  {
    label: 'میز کار',
    to: '/workspace',
    icon: LayoutDashboard,
    roles: ['Instructor', 'SuperAdmin'],
  },
  { label: 'گزارش‌ها', to: '/reports', icon: BarChart3, roles: ['SuperAdmin'] },
  {
    label: 'داشبورد',
    to: '/dashboard',
    icon: LayoutDashboard,
    roles: ['Student'],
  },
  {
    label: 'گروه‌ها',
    to: '/groups',
    icon: Layers,
    roles: ['Instructor'],
  },
  {
    label: 'آزمون‌ها',
    adminLabel: 'آزمون‌ها',
    to: '/exams',
    icon: FileText,
    roles: ['Instructor', 'Student'],
  },
  {
    label: 'بانک سؤال',
    to: '/question-banks',
    icon: LibraryBig,
    roles: ['Instructor'],
  },
  {
    label: 'تمرین‌ها',
    to: '/practice',
    icon: BookOpenCheck,
    roles: ['Instructor', 'Student'],
  },
  {
    label: 'دانشجویان',
    to: '/students',
    icon: Users,
    roles: ['Instructor'],
  },
  {
    label: 'درس‌ها',
    to: '/lessons',
    icon: PlayCircle,
    roles: ['Instructor', 'Student'],
  },
  {
    label: 'نتایج من',
    to: '/my-results',
    icon: Award,
    roles: ['Student'],
  },
  {
    label: 'تنظیمات',
    to: '/settings',
    icon: Settings,
    roles: ['Instructor', 'Student'],
  },
  {
    label: 'پکیج من',
    to: '/plans',
    icon: CreditCard,
    roles: ['Instructor'],
  },
  { label: 'تأیید مدرس‌ها', to: '/instructor-approvals', icon: ShieldCheck, roles: ['SuperAdmin'], group: 'requests' },
  { label: 'تأیید گروه‌ها', to: '/group-approvals', icon: ShieldCheck, roles: ['SuperAdmin'], group: 'requests' },
  { label: 'پشتیبانی', to: '/support', icon: Headphones, roles: ['SuperAdmin'], group: 'requests' },
  { label: 'مدرس‌ها', to: '/instructors', icon: GraduationCap, roles: ['SuperAdmin'], group: 'education' },
  { label: 'دانشجویان', to: '/instructor-students', icon: Users, roles: ['SuperAdmin'], group: 'education' },
  { label: 'آزمون‌ها', to: '/exams', icon: FileText, roles: ['SuperAdmin'], group: 'education' },
  { label: 'دسته‌بندی‌ها', to: '/categories', icon: Tags, roles: ['SuperAdmin'], group: 'content' },
  { label: 'محتواها', to: '/blog-posts', icon: Newspaper, roles: ['SuperAdmin'], group: 'content' },
  { label: 'محتوای فرود', to: '/site-content', icon: Layout, roles: ['SuperAdmin'], group: 'content' },
  { label: 'اشتراک‌ها', to: '/subscriptions', icon: CreditCard, roles: ['SuperAdmin'], group: 'finance' },
  { label: 'پرداخت‌ها', to: '/payments', icon: Wallet, roles: ['SuperAdmin'], group: 'finance' },
  { label: 'رویدادها', to: '/admin-events', icon: History, roles: ['SuperAdmin'], group: 'system' },
  { label: 'تنظیمات', to: '/settings', icon: Settings, roles: ['SuperAdmin'], group: 'system' },
];

export const roleLabel: Record<Role, string> = {
  SuperAdmin: 'کاربر ارشد',
  Instructor: 'مدرس',
  Student: 'دانشجو',
};

export type NavigationSection<T extends { group?: NavigationGroupId }> = {
  group?: NavigationGroupId;
  items: T[];
};

export function groupNavigationItems<T extends { group?: NavigationGroupId }>(
  items: T[]
): NavigationSection<T>[] {
  const sections: NavigationSection<T>[] = [];
  for (const item of items) {
    let section = sections.find((s) => s.group === item.group);
    if (!section) {
      section = { group: item.group, items: [] };
      sections.push(section);
    }
    section.items.push(item);
  }
  return sections;
}

// A collapsed sidebar shows every destination as an icon-only link instead of hiding grouped navigation.
export function compactNavigationItems<T extends { group?: NavigationGroupId }>(
  sections: readonly NavigationSection<T>[]
): T[] {
  return sections.flatMap((section) => section.items);
}

const roleNavigationOrder: Record<'Instructor' | 'Student', string[]> = {
  Instructor: [
    '/workspace',
    '/groups',
    '/exams',
    '/question-banks',
    '/practice',
    '/students',
    '/lessons',
    '/plans',
    '/settings',
    '/support',
  ],
  Student: [
    '/dashboard',
    '/exams',
    '/practice',
    '/lessons',
    '/my-results',
    '/settings',
    '/support',
  ],
};

export function sortRoleNavigationItems<T extends { to: string }>(
  items: readonly T[],
  role: 'Instructor' | 'Student'
): T[] {
  const order = roleNavigationOrder[role];
  return [...items].sort((a, b) => {
    const aIndex = order.indexOf(a.to);
    const bIndex = order.indexOf(b.to);
    return (aIndex < 0 ? Number.MAX_SAFE_INTEGER : aIndex) -
      (bIndex < 0 ? Number.MAX_SAFE_INTEGER : bIndex);
  });
}
