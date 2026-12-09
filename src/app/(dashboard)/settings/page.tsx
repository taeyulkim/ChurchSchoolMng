import Link from 'next/link';
import { UserCog, Users, ScrollText, GraduationCap, Coins, FileDown, ChevronRight, Sprout, KeyRound } from 'lucide-react';
import { isMasterAdmin } from '@/lib/actions/user';

export default async function SettingsPage() {
  const isMaster = await isMasterAdmin();

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">시스템 설정</h1>
        <p className="text-sm text-muted-foreground">계정 정보와 사용자 권한을 관리합니다.</p>
      </div>

      <div className="space-y-3">
        <Link
          href="/settings/profile"
          className="flex items-center justify-between rounded-2xl border bg-card p-5 shadow-sm hover:border-primary/30 hover:shadow-md transition-all group"
        >
          <div className="flex items-center gap-4">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <UserCog className="h-5 w-5" />
            </div>
            <div>
              <p className="font-semibold">내 정보 관리</p>
              <p className="text-sm text-muted-foreground">이름, 담당 부서, 비밀번호를 변경합니다.</p>
            </div>
          </div>
          <ChevronRight className="h-5 w-5 text-muted-foreground group-hover:text-primary transition-colors" />
        </Link>

        {isMaster && (
          <Link
            href="/settings/users"
            className="flex items-center justify-between rounded-2xl border bg-card p-5 shadow-sm hover:border-primary/30 hover:shadow-md transition-all group"
          >
            <div className="flex items-center gap-4">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-500/10 text-violet-600 dark:text-violet-400">
                <Users className="h-5 w-5" />
              </div>
              <div>
                <p className="font-semibold">사용자 및 권한 관리</p>
                <p className="text-sm text-muted-foreground">교사 가입을 승인하고 메뉴 접근 권한을 설정합니다.</p>
              </div>
            </div>
            <ChevronRight className="h-5 w-5 text-muted-foreground group-hover:text-primary transition-colors" />
          </Link>
        )}

        {isMaster && (
          <Link
            href="/settings/promotion"
            className="flex items-center justify-between rounded-2xl border bg-card p-5 shadow-sm hover:border-primary/30 hover:shadow-md transition-all group"
          >
            <div className="flex items-center gap-4">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <GraduationCap className="h-5 w-5" />
              </div>
              <div>
                <p className="font-semibold">학년/부서 진급 처리</p>
                <p className="text-sm text-muted-foreground">해가 바뀔 때 생년월일 기준으로 학년과 소속 부서를 갱신합니다.</p>
              </div>
            </div>
            <ChevronRight className="h-5 w-5 text-muted-foreground group-hover:text-primary transition-colors" />
          </Link>
        )}

        {isMaster && (
          <Link
            href="/settings/talent-rules"
            className="flex items-center justify-between rounded-2xl border bg-card p-5 shadow-sm hover:border-primary/30 hover:shadow-md transition-all group"
          >
            <div className="flex items-center gap-4">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-yellow-500/10 text-yellow-600 dark:text-yellow-400">
                <Coins className="h-5 w-5" />
              </div>
              <div>
                <p className="font-semibold">달란트 규정</p>
                <p className="text-sm text-muted-foreground">출석, 암송, 전도 등 항목별 부여 금액을 설정합니다.</p>
              </div>
            </div>
            <ChevronRight className="h-5 w-5 text-muted-foreground group-hover:text-primary transition-colors" />
          </Link>
        )}

        {isMaster && (
          <Link
            href="/settings/dp-rules"
            className="flex items-center justify-between rounded-2xl border bg-card p-5 shadow-sm hover:border-primary/30 hover:shadow-md transition-all group"
          >
            <div className="flex items-center gap-4">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <Sprout className="h-5 w-5" />
              </div>
              <div>
                <p className="font-semibold">DP 기준표</p>
                <p className="text-sm text-muted-foreground">디사이플 포인트 항목별 점수를 설정합니다.</p>
              </div>
            </div>
            <ChevronRight className="h-5 w-5 text-muted-foreground group-hover:text-primary transition-colors" />
          </Link>
        )}

        {isMaster && (
          <Link
            href="/settings/export-keys"
            className="flex items-center justify-between rounded-2xl border bg-card p-5 shadow-sm hover:border-primary/30 hover:shadow-md transition-all group"
          >
            <div className="flex items-center gap-4">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-500/10 text-violet-600 dark:text-violet-400">
                <KeyRound className="h-5 w-5" />
              </div>
              <div>
                <p className="font-semibold">제작 도구 키</p>
                <p className="text-sm text-muted-foreground">PC의 주보·예배 화면 제작 프로그램이 한 주 자료를 읽어 가는 키입니다.</p>
              </div>
            </div>
            <ChevronRight className="h-5 w-5 text-muted-foreground group-hover:text-primary transition-colors" />
          </Link>
        )}

        {isMaster && (
          <Link
            href="/settings/ontology-export"
            className="flex items-center justify-between rounded-2xl border bg-card p-5 shadow-sm hover:border-primary/30 hover:shadow-md transition-all group"
          >
            <div className="flex items-center gap-4">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400">
                <FileDown className="h-5 w-5" />
              </div>
              <div>
                <p className="font-semibold">온톨로지 내보내기</p>
                <p className="text-sm text-muted-foreground">학생·교사 정보를 교회 온톨로지 입력 템플릿(CSV)으로 내려받습니다.</p>
              </div>
            </div>
            <ChevronRight className="h-5 w-5 text-muted-foreground group-hover:text-primary transition-colors" />
          </Link>
        )}

        {isMaster && (
          <Link
            href="/settings/logs"
            className="flex items-center justify-between rounded-2xl border bg-card p-5 shadow-sm hover:border-primary/30 hover:shadow-md transition-all group"
          >
            <div className="flex items-center gap-4">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
                <ScrollText className="h-5 w-5" />
              </div>
              <div>
                <p className="font-semibold">로그 관리</p>
                <p className="text-sm text-muted-foreground">출석/달란트/예산/학생 등록 등 전체 활동 이력을 조회합니다.</p>
              </div>
            </div>
            <ChevronRight className="h-5 w-5 text-muted-foreground group-hover:text-primary transition-colors" />
          </Link>
        )}
      </div>
    </div>
  );
}
