/* eslint-disable @next/next/no-img-element */
'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Activity,
  Video,
  Wrench,
  Users,
  Menu,
  X,
  LogOut,
} from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import LanguageToggle from '@/components/LanguageToggle';
import NotificationBell from '@/components/NotificationBell';
import PwaInstallBanner from '@/components/PwaInstallBanner';
import OfflineSyncBanner from '@/components/OfflineSyncBanner';
import IncomingCallBanner from '@/components/IncomingCallBanner';
import type { UserRole } from '@/types/database';

interface DashboardNavProps {
  role: UserRole;
  userId: string;
  userName: string;
  roleLabel: string;
  signOutAction: () => Promise<void>;
  children: React.ReactNode;
}

export default function DashboardNav({
  role,
  userId,
  userName,
  roleLabel,
  signOutAction,
  children,
}: DashboardNavProps) {
  const pathname = usePathname();
  const { t } = useLanguage();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isManager = role === 'sales_supervisor' || role === 'bd_manager';

  const links = [
    {
      href: '/dashboard',
      label: t('navOverview'),
      icon: LayoutDashboard,
    },
    {
      href: '/dashboard/activity',
      label: isManager ? t('navRepActivity') : t('navMyReports'),
      icon: Activity,
    },
    {
      href: '/dashboard/calls',
      label: t('navCalls'),
      icon: Video,
    },
    {
      href: '/dashboard/merchants',
      label: t('navIssues'),
      icon: Wrench,
    },
    ...(isManager
      ? [
          {
            href: '/dashboard/team',
            label: role === 'bd_manager' ? t('navTeamBdm') : t('navTeamSup'),
            icon: Users,
          },
        ]
      : []),
  ];

  const isLinkActive = (href: string) =>
    pathname === href ||
    (href === '/dashboard/calls' && pathname.startsWith('/dashboard/calls/'));

  const currentPageTitle =
    links.find((item) => isLinkActive(item.href))?.label ?? t('navOverview');

  return (
    <div className="flex min-h-screen overflow-x-clip bg-[#F4F6FA]">
      {/* Desktop Vertical Left Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r-2 border-minor/50 bg-major text-white shadow-lg md:flex">
        {/* Brand Header inside Sidebar */}
        <div className="border-b border-white/10 p-4">
          <Link
            href="/dashboard"
            className="flex items-center gap-2.5 rounded-xl bg-white px-3 py-2.5 shadow-xs"
          >
            <img
              src="/ethswitch-logo.png"
              alt="EthSwitch Logo"
              className="h-8 w-auto object-contain"
            />
            <span className="border-l border-slate-200 pl-2.5 text-sm font-extrabold tracking-tight text-major">
              Field<span className="text-minor">Force</span>
            </span>
          </Link>
          <div className="mt-3 flex items-center justify-between gap-2 px-1">
            <span className="rounded-full bg-minor px-2.5 py-0.5 text-[11px] font-bold text-white">
              {roleLabel}
            </span>
          </div>
        </div>

        {/* Vertical Navigation Links */}
        <nav aria-label="Main Vertical Navigation" className="flex-1 space-y-1.5 overflow-y-auto px-3 py-4">
          {links.map((item) => {
            const Icon = item.icon;
            const active = isLinkActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex min-h-[44px] items-center gap-3 rounded-xl px-3.5 py-2.5 text-xs font-bold transition ${
                  active
                    ? 'bg-minor text-white shadow-sm'
                    : 'text-slate-200 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-white' : 'text-minor'}`} />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Sidebar Footer: Account & Sign Out */}
        <div className="border-t border-white/10 p-3.5">
          <p className="truncate px-1 text-xs font-bold text-white">{userName}</p>
          <p className="truncate px-1 text-[11px] text-slate-400">{roleLabel}</p>
          <form action={signOutAction} className="mt-2.5">
            <button
              type="submit"
              className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/5 px-3 py-2 text-xs font-bold text-slate-200 transition hover:border-minor hover:bg-minor hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </button>
          </form>
        </div>
      </aside>

      {/* Mobile Vertical Slide-Out Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-major/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[82vw] flex-col border-r-2 border-minor bg-major text-white shadow-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-white/10 p-4">
              <Link
                href="/dashboard"
                onClick={() => setMobileOpen(false)}
                className="flex items-center gap-2 rounded-xl bg-white px-2.5 py-1.5"
              >
                <img
                  src="/ethswitch-logo.png"
                  alt="EthSwitch Logo"
                  className="h-7 w-auto object-contain"
                />
                <span className="text-xs font-extrabold text-major">
                  Field<span className="text-minor">Force</span>
                </span>
              </Link>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="px-4 pt-3">
              <span className="inline-block rounded-full bg-minor px-2.5 py-0.5 text-[11px] font-bold text-white">
                {roleLabel}
              </span>
              <p className="mt-1 truncate text-xs font-semibold text-slate-300">{userName}</p>
            </div>

            <nav aria-label="Mobile Vertical Navigation" className="flex-1 space-y-1.5 overflow-y-auto px-3 py-4">
              {links.map((item) => {
                const Icon = item.icon;
                const active = isLinkActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`flex min-h-[48px] items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-bold transition ${
                      active
                        ? 'bg-minor text-white shadow-sm'
                        : 'text-slate-200 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon className={`h-5 w-5 shrink-0 ${active ? 'text-white' : 'text-minor'}`} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>

            <div className="safe-pb border-t border-white/10 p-3.5">
              <form action={signOutAction}>
                <button
                  type="submit"
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-minor"
                >
                  <LogOut className="h-4 w-4" /> Sign Out
                </button>
              </form>
            </div>
          </aside>
        </div>
      )}

      {/* Right Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b-2 border-minor bg-white shadow-xs">
          <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2 px-3 py-2.5 sm:px-5">
            <div className="flex min-w-0 items-center gap-2.5">
              {/* Mobile Menu Trigger */}
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation menu"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-major text-white hover:bg-major-dark md:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>

              {/* Mobile Compact Brand */}
              <Link href="/dashboard" className="flex shrink-0 items-center gap-1.5 md:hidden">
                <img
                  src="/ethswitch-logo.png"
                  alt="EthSwitch Logo"
                  className="h-7 w-auto object-contain"
                />
              </Link>

              {/* Desktop Current Page Label */}
              <h2 className="hidden truncate text-sm font-extrabold text-major md:block">
                {currentPageTitle}
              </h2>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <LanguageToggle />
              <NotificationBell />
              <span className="hidden text-xs font-semibold text-major lg:inline">
                {userName}
              </span>
              <form action={signOutAction} className="md:hidden">
                <button
                  type="submit"
                  className="min-h-[40px] rounded-lg border border-major/25 bg-major-soft/50 px-2.5 py-1.5 text-xs font-bold text-major hover:bg-major hover:text-white"
                >
                  Sign Out
                </button>
              </form>
            </div>
          </div>
        </header>

        <PwaInstallBanner />

        <main className="mx-auto w-full max-w-6xl flex-1 overflow-x-clip px-3 py-4 sm:px-5 md:py-6">
          <IncomingCallBanner role={role} userId={userId} />
          <OfflineSyncBanner />
          {children}
        </main>
      </div>
    </div>
  );
}