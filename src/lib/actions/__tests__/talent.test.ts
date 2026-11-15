import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getTalentTransactions, createTalentTransaction, grantTalentToMany } from '../talent';

vi.mock('@/lib/supabase/server', () => {
  const mockSupabase = {
    from: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    insert: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    single: vi.fn().mockReturnThis(),
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'teacher-user-id' } } }),
    },
  };
  return {
    createClient: vi.fn(() => Promise.resolve(mockSupabase)),
  };
});

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

describe('Talent Actions', () => {
  let mockSupabase: any;

  beforeEach(async () => {
    vi.clearAllMocks();
    // Force real Supabase path (not mock branch)
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://localhost:54321';

    const { createClient } = await import('@/lib/supabase/server');
    mockSupabase = await (createClient as any)();
  });

  // T-01: 전체 달란트 거래 내역 조회
  it('T-01: getTalentTransactions - studentId 없이 전체 내역을 조회한다', async () => {
    const mockData = [
      { id: 1, student_id: 1, type: 'grant', amount: 100, reason: '출석' },
      { id: 2, student_id: 2, type: 'deduct', amount: 50, reason: '마켓' },
    ];
    mockSupabase.order.mockResolvedValueOnce({ data: mockData, error: null });

    const result = await getTalentTransactions();

    expect(result.success).toBe(true);
    expect(result.data).toEqual(mockData);
    expect(mockSupabase.from).toHaveBeenCalledWith('talent_transactions');
    expect(mockSupabase.order).toHaveBeenCalledWith('created_at', { ascending: false });
  });

  // T-02: 특정 학생 달란트 거래 내역 조회 (studentId 필터)
  it('T-02: getTalentTransactions - studentId 필터로 특정 학생 내역을 조회한다', async () => {
    const mockData = [{ id: 1, student_id: 5, type: 'grant', amount: 200, reason: '암송' }];
    mockSupabase.eq.mockResolvedValueOnce({ data: mockData, error: null });

    const result = await getTalentTransactions(5);

    expect(result.success).toBe(true);
    expect(result.data).toEqual(mockData);
    expect(mockSupabase.eq).toHaveBeenCalledWith('student_id', 5);
  });

  // T-03: 달란트 거래 내역 조회 실패
  it('T-03: getTalentTransactions - DB 오류 시 에러 응답을 반환한다', async () => {
    const mockError = { message: '달란트 조회 실패', code: 'DB_ERR' };
    mockSupabase.order.mockResolvedValueOnce({ data: null, error: mockError });

    const result = await getTalentTransactions();

    expect(result.success).toBe(false);
    expect(result.error).toBe('달란트 조회 실패');
  });

  // T-04: 달란트 부여 트랜잭션 생성 성공
  it('T-04: createTalentTransaction - 달란트 부여(grant) 트랜잭션을 생성한다', async () => {
    const { revalidatePath } = await import('next/cache');
    const tx = { student_id: 1, type: 'grant' as const, amount: 100, reason: '출석' };
    const mockResult = { id: 1, ...tx, recorded_by: 'teacher-user-id' };

    mockSupabase.single.mockResolvedValueOnce({ data: mockResult, error: null });

    const result = await createTalentTransaction(tx);

    expect(result.success).toBe(true);
    expect(result.data).toEqual(mockResult);
    expect(mockSupabase.insert).toHaveBeenCalledWith({ ...tx, recorded_by: 'teacher-user-id' });
    expect(revalidatePath).toHaveBeenCalledWith('/talent');
    expect(revalidatePath).toHaveBeenCalledWith('/dashboard');
  });

  // T-05: 달란트 차감 트랜잭션 생성 성공
  it('T-05: createTalentTransaction - 달란트 차감(deduct) 트랜잭션을 생성한다', async () => {
    const tx = { student_id: 2, type: 'deduct' as const, amount: 50, reason: '마켓 차감' };
    const mockResult = { id: 2, ...tx, recorded_by: 'teacher-user-id' };

    // 첫 번째 single()은 잔액 확인용 학생 조회, 두 번째는 트랜잭션 insert 결과
    mockSupabase.single
      .mockResolvedValueOnce({ data: { id: 2, total_talents: 100 }, error: null })
      .mockResolvedValueOnce({ data: mockResult, error: null });

    const result = await createTalentTransaction(tx);

    expect(result.success).toBe(true);
    expect(result.data?.type).toBe('deduct');
    expect(result.data?.amount).toBe(50);
  });

  // T-07: 보유 달란트보다 많은 수량을 차감하려 하면 거부한다
  it('T-07: createTalentTransaction - 보유 달란트를 초과하는 차감을 거부한다', async () => {
    const tx = { student_id: 2, type: 'deduct' as const, amount: 999, reason: '마켓 차감' };

    mockSupabase.single.mockResolvedValueOnce({ data: { id: 2, total_talents: 10 }, error: null });

    const result = await createTalentTransaction(tx);

    expect(result.success).toBe(false);
    expect(result.error).toContain('10');
    expect(mockSupabase.insert).not.toHaveBeenCalled();
  });

  // T-06: 달란트 생성 실패
  it('T-06: createTalentTransaction - DB 오류 시 에러 응답을 반환한다', async () => {
    const mockError = { message: '달란트 트랜잭션 실패', code: 'DB_ERR' };
    mockSupabase.single.mockResolvedValueOnce({ data: null, error: mockError });

    const tx = { student_id: 1, type: 'grant' as const, amount: 100, reason: '테스트' };
    const result = await createTalentTransaction(tx);

    expect(result.success).toBe(false);
    expect(result.error).toBe('달란트 트랜잭션 실패');
  });

  // T-08: 여러 학생에게 같은 항목을 한 번에 부여한다 (규정 금액, 중복 학생 제거)
  it('T-08: grantTalentToMany - 선택한 학생 전원에게 규정 금액으로 부여 행을 만든다', async () => {
    const { revalidatePath } = await import('next/cache');

    const result = await grantTalentToMany([3, 5, 5, 9], { category: 'evangelism' });

    expect(result.success).toBe(true);
    expect(result.data).toEqual({ count: 3, perStudent: 5 });
    expect(mockSupabase.insert).toHaveBeenCalledWith([
      { student_id: 3, type: 'grant', amount: 5, reason: '전도', category: 'evangelism', recorded_by: 'teacher-user-id' },
      { student_id: 5, type: 'grant', amount: 5, reason: '전도', category: 'evangelism', recorded_by: 'teacher-user-id' },
      { student_id: 9, type: 'grant', amount: 5, reason: '전도', category: 'evangelism', recorded_by: 'teacher-user-id' },
    ]);
    expect(revalidatePath).toHaveBeenCalledWith('/talent');
  });

  // T-09: 출석 항목은 여기서 부여할 수 없다
  it('T-09: grantTalentToMany - 출석 항목은 거부한다', async () => {
    const result = await grantTalentToMany([1, 2], { category: 'attendance' });

    expect(result.success).toBe(false);
    expect(result.error).toContain('출석');
    expect(mockSupabase.insert).not.toHaveBeenCalled();
  });

  // T-10: 학생을 선택하지 않으면 거부한다
  it('T-10: grantTalentToMany - 선택한 학생이 없으면 거부한다', async () => {
    const result = await grantTalentToMany([], { category: 'verse' });

    expect(result.success).toBe(false);
    expect(mockSupabase.insert).not.toHaveBeenCalled();
  });

  // T-11: 기타 항목은 수량과 사유를 직접 받고, 잘못된 수량은 거부한다
  it('T-11: grantTalentToMany - 기타 항목은 입력한 수량/사유로 부여하고 잘못된 수량은 거부한다', async () => {
    const ok = await grantTalentToMany([7], { category: 'other', amount: 3, memo: '  특송 참여  ' });

    expect(ok.success).toBe(true);
    expect(mockSupabase.insert).toHaveBeenCalledWith([
      { student_id: 7, type: 'grant', amount: 3, reason: '특송 참여', category: 'other', recorded_by: 'teacher-user-id' },
    ]);

    mockSupabase.insert.mockClear();
    const bad = await grantTalentToMany([7], { category: 'other', amount: 0 });

    expect(bad.success).toBe(false);
    expect(mockSupabase.insert).not.toHaveBeenCalled();
  });
});
