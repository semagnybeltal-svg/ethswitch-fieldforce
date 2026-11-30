'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, Activity, Video, Wrench, Users } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { UserRole } from '@/types/database';

export default function DashboardNav({ role }: { role: UserRole }) {
  const pathname = usePathname();
  const { t } = useLanguage();
  const isManager = role === 'sales_supervisor' || role === 'bd_manager';

  const links = [
    {
      href: '/dashboard',
      label: t('navOverview'),
      mobileLabel: t('navOverviewShort'),
      icon: LayoutDashboard,
    },
    {
      href: '/dashboard/activity',
      label: isManager ? t('navRepActivity') : t('navMyReports'),
      mobileLabel: isManager ? t('navRepActivityShort') : t('navMyReportsShort'),
      icon: Activity,
    },
    {
      href: '/dashboard/calls',
      label: t('navCalls'),
      mobileLabel: t('navCallsShort'),
      icon: Video,
    },
    {
      href: '/dashboard/merchants',
      label: t('navIssues'),
      mobileLabel: t('navIssuesShort'),
      icon: Wrench,
    },
    ...(isManager
      ? [
          {
            href: '/dashboard/team',
            label: role === 'bd_manager' ? t('navTeamBdm') : t('navTeamSup'),
            mobileLabel: t('navTeamShort'),
            icon: Users,
          },
        ]
      : []),
  ];

  const gridCols =
    links.length === 5
      ? 'grid-cols-5'
      : links.length === 4
      ? 'grid-cols-4'
      : 'grid-cols-3';

  return (
    <>
      <nav className="hidden border-b border-slate-200 bg-major text-white md:block">
        <div className="mx-auto flex max-w-6xl items-center gap-1 overflow-x-auto px-4 py-2">
          {links.map((item) => {
            const Icon = item.icon;
            const active =
              pathname === item.href ||
              (item.href === '/dashboard/calls' && pathname.startsWith('/dashboard/calls/'));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  active
                    ? 'bg-minor text-white shadow-sm'
                    : 'text-slate-200 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      <nav
        aria-label="Mobile Navigation"
        className="safe-pb fixed inset-x-0 bottom-0 z-40 border-t-2 border-minor bg-major text-white shadow-[0_-4px_16px_rgba(19,24,38,0.2)] md:hidden"
      >
        <div className={`mx-auto grid max-w-lg ${gridCols}`}>
          {links.map((item) => {
            const Icon = item.icon;
            const active =
              pathname === item.href ||
              (item.href === '/dashboard/calls' && pathname.startsWith('/dashboard/calls/'));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex min-h-[60px] flex-col items-center justify-center gap-1 px-1 py-2 text-[10px] font-semibold transition ${
                  active ? 'bg-white/10 text-minor' : 'text-slate-300 hover:text-white'
                }`}
              >
                <Icon className={`h-5 w-5 ${active ? 'text-minor' : 'text-slate-300'}`} />
                <span className="truncate">{item.mobileLabel}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}