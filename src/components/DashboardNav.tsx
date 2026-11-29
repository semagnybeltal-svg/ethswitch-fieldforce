'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, Activity, Wrench, Users } from 'lucide-react';
import type { UserRole } from '@/types/database';

export default function DashboardNav({ role }: { role: UserRole }) {
  const pathname = usePathname();
  const isManager = role === 'sales_supervisor' || role === 'bd_manager';

  const links = [
    {
      href: '/dashboard',
      label: 'Overview & Graphs',
      icon: LayoutDashboard,
    },
    {
      href: '/dashboard/activity',
      label: isManager ? 'Rep Activity Monitor' : 'My Field Reports',
      icon: Activity,
    },
    {
      href: '/dashboard/merchants',
      label: 'Field Issues',
      icon: Wrench,
    },
    ...(isManager
      ? [
          {
            href: '/dashboard/team',
            label: role === 'bd_manager' ? 'Team Control & Emails' : 'Attendance & Team',
            icon: Users,
          },
        ]
      : []),
  ];

  return (
    <nav className="border-b border-slate-200 bg-major text-white">
      <div className="mx-auto flex max-w-6xl items-center gap-1 overflow-x-auto px-4 py-2">
        {links.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href;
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
  );
}