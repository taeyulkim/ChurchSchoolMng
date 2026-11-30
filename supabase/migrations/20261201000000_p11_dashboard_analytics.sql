-- 대시보드 데이터 분석 집계를 DB에서 계산합니다.
-- 이전에는 출석·달란트 기록을 한 줄씩 모두 받아와 화면 서버에서 더했는데,
-- Supabase는 한 번에 1,000줄까지만 돌려주므로 기록이 쌓이면 오래된 주가 소리 없이 빠졌습니다.
-- 이제 DB가 부서·주 단위로 합계를 내서 몇십 줄만 돌려줍니다.
--
-- 모든 함수는 SECURITY INVOKER(기본값)입니다. 호출한 사용자의 RLS 권한이 그대로 적용됩니다.
-- 주는 월요일에 시작합니다. 시각(created_at)은 한국 시간 기준 날짜로 바꿔서 주를 나눕니다.

-- 1) 부서별·주별 출석 집계
CREATE OR REPLACE FUNCTION public.analytics_attendance_weekly(p_start date)
RETURNS TABLE (department text, week_start date, present integer, total integer)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT
    s.department::text,
    date_trunc('week', a.attendance_date::timestamp)::date AS week_start,
    (count(*) FILTER (WHERE a.is_present))::integer AS present,
    count(*)::integer AS total
  FROM public.attendance a
  JOIN public.students s ON s.id = a.student_id
  WHERE a.attendance_date >= p_start
  GROUP BY 1, 2;
$$;

-- 2) 부서별·주별 순 부여 달란트(정정분 차감)와 출석 인원
--    정정(차감)은 원래 부여한 주에서 뺍니다.
CREATE OR REPLACE FUNCTION public.analytics_talent_weekly(p_start date)
RETURNS TABLE (department text, week_start date, net_granted integer, attendees integer)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  WITH grants AS (
    SELECT
      s.department::text AS department,
      date_trunc('week', t.created_at AT TIME ZONE 'Asia/Seoul')::date AS week_start,
      t.amount AS amount
    FROM public.talent_transactions t
    JOIN public.students s ON s.id = t.student_id
    WHERE t.type = 'grant'
      AND t.corrects_id IS NULL
      AND t.created_at >= (p_start::timestamp AT TIME ZONE 'Asia/Seoul')
  ),
  corrections AS (
    SELECT
      s.department::text AS department,
      date_trunc('week', o.created_at AT TIME ZONE 'Asia/Seoul')::date AS week_start,
      -t.amount AS amount
    FROM public.talent_transactions t
    JOIN public.talent_transactions o ON o.id = t.corrects_id
    JOIN public.students s ON s.id = o.student_id
    WHERE t.type = 'deduct'
      AND o.type = 'grant'
      AND o.created_at >= (p_start::timestamp AT TIME ZONE 'Asia/Seoul')
  ),
  attendees AS (
    SELECT
      s.department::text AS department,
      date_trunc('week', a.attendance_date::timestamp)::date AS week_start,
      count(DISTINCT a.student_id)::integer AS attendees
    FROM public.attendance a
    JOIN public.students s ON s.id = a.student_id
    WHERE a.is_present
      AND a.attendance_date >= p_start
    GROUP BY 1, 2
  ),
  combined AS (
    SELECT department, week_start, amount, 0 AS attendees FROM grants
    UNION ALL
    SELECT department, week_start, amount, 0 AS attendees FROM corrections
    UNION ALL
    SELECT department, week_start, 0 AS amount, attendees FROM attendees
  )
  SELECT
    department,
    week_start,
    sum(amount)::integer AS net_granted,
    sum(attendees)::integer AS attendees
  FROM combined
  GROUP BY 1, 2;
$$;

-- 3) 재적 학생별 주별 출석 상태 (출석이 뜸해진 학생 찾기용)
--    present_weeks: 출석한 주, recorded_weeks: 출석 체크 기록이 있는 주, last_counseling_date: 가장 최근 상담일
CREATE OR REPLACE FUNCTION public.analytics_student_attendance_weeks(p_start date)
RETURNS TABLE (
  student_id bigint,
  name text,
  department text,
  present_weeks date[],
  recorded_weeks date[],
  last_counseling_date date
)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT
    s.id,
    s.name::text,
    s.department::text,
    coalesce(
      array_agg(DISTINCT date_trunc('week', a.attendance_date::timestamp)::date) FILTER (WHERE a.is_present),
      '{}'::date[]
    ) AS present_weeks,
    array_agg(DISTINCT date_trunc('week', a.attendance_date::timestamp)::date) AS recorded_weeks,
    (SELECT max(c.counseling_date) FROM public.counseling_records c WHERE c.student_id = s.id) AS last_counseling_date
  FROM public.attendance a
  JOIN public.students s ON s.id = a.student_id
  WHERE a.attendance_date >= p_start
    AND s.is_active
  GROUP BY s.id, s.name, s.department;
$$;

-- 4) 재적 학생별 기간 내 받은 달란트(정정분 차감)와 현재 잔액
--    정정은 원래 부여한 날짜 기준으로 뺍니다. 사용(차감)은 '받은 달란트'에 포함하지 않습니다.
CREATE OR REPLACE FUNCTION public.analytics_talent_earned(p_recent_start date, p_year_start date)
RETURNS TABLE (
  student_id bigint,
  name text,
  department text,
  balance integer,
  earned_recent integer,
  earned_year integer
)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  WITH bounds AS (
    SELECT
      (p_recent_start::timestamp AT TIME ZONE 'Asia/Seoul') AS recent_at,
      (p_year_start::timestamp AT TIME ZONE 'Asia/Seoul') AS year_at
  ),
  earned AS (
    SELECT
      coalesce(o.student_id, t.student_id) AS student_id,
      coalesce(o.created_at, t.created_at) AS effective_at,
      CASE WHEN t.type = 'grant' THEN t.amount ELSE -t.amount END AS amount
    FROM public.talent_transactions t
    LEFT JOIN public.talent_transactions o ON o.id = t.corrects_id
    CROSS JOIN bounds b
    WHERE t.created_at >= least(b.recent_at, b.year_at)
      AND (
        (t.type = 'grant' AND t.corrects_id IS NULL)
        OR (t.type = 'deduct' AND o.type = 'grant')
      )
  )
  SELECT
    s.id,
    s.name::text,
    s.department::text,
    coalesce(s.total_talents, 0)::integer AS balance,
    coalesce(sum(e.amount) FILTER (WHERE e.effective_at >= b.recent_at), 0)::integer AS earned_recent,
    coalesce(sum(e.amount) FILTER (WHERE e.effective_at >= b.year_at), 0)::integer AS earned_year
  FROM public.students s
  CROSS JOIN bounds b
  LEFT JOIN earned e ON e.student_id = s.id
  WHERE s.is_active
  GROUP BY s.id, s.name, s.department, s.total_talents, b.recent_at, b.year_at;
$$;

GRANT EXECUTE ON FUNCTION public.analytics_attendance_weekly(date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_talent_weekly(date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_student_attendance_weeks(date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_talent_earned(date, date) TO authenticated;

-- 1,000줄 제한 밖으로 나가지 않도록 결과는 (부서 수 × 주 수) 또는 (재적 학생 수) 줄입니다.
