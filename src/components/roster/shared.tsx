'use client';

import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import { ACTIVE_DEPARTMENTS } from '@/lib/departments';

/** 휴대폰에서 기본 선택 창이 뜨도록 브라우저 기본 select를 씁니다. */
export const selectClass =
  'h-10 w-full min-w-0 rounded-lg border border-input bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9';

export function DepartmentSelect({ value, onChange }: { value: string; onChange: (department: string) => void }) {
  return (
    <div className="w-28">
      <select aria-label="부서" className={selectClass} value={value} onChange={(e) => onChange(e.target.value)}>
        {ACTIVE_DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
      </select>
    </div>
  );
}

export function LoadFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-xl border bg-card py-12 text-sm text-muted-foreground shadow-sm">
      <p>불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p>
      <Button variant="outline" onClick={onRetry}>다시 시도</Button>
    </div>
  );
}

/** 화면 아래에 떠 있는 작업 막대. 휴대폰에서는 하단 메뉴 위에 놓입니다. */
export function FloatingBar({ children }: { children: ReactNode }) {
  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-40 flex justify-center px-4 lg:bottom-6">
      <div className="pointer-events-auto flex max-h-[40vh] max-w-full flex-wrap items-center gap-2 overflow-y-auto rounded-xl border bg-popover p-3 text-sm shadow-lg">
        {children}
      </div>
    </div>,
    document.body
  );
}
