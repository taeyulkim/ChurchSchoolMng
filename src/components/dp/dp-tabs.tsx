'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';

const TABS = [
  { href: '/dp', label: '주일 입력' },
  { href: '/dp/missions', label: '미션·승급' },
  { href: '/dp/status', label: '현황' },
];

/** 디사이플 포인트 화면 위의 제목과 탭 */
export function DpHeader({ description }: { description: string }) {
  const pathname = usePathname();
  return (
    <div className="space-y-3 print:hidden">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">디사이플 포인트</h1>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      <nav aria-label="디사이플 포인트 메뉴" className="flex gap-1 rounded-xl bg-muted p-1">
        {TABS.map((tab) => {
          const active = pathname === tab.href;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex h-9 flex-1 items-center justify-center rounded-lg text-sm font-medium text-muted-foreground transition-colors',
                active ? 'bg-background text-foreground shadow-sm' : 'hover:text-foreground'
              )}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
