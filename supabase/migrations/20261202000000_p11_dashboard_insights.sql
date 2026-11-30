-- 대시보드 분석 추가: 새 친구 정착률, 달란트 항목별 구성
-- 모든 함수는 SECURITY INVOKER(기본값)입니다. 호출한 사용자의 RLS 권한이 그대로 적용됩니다.

-- 1) 새 친구 목록과 출석한 주
--    처음 시스템을 쓰기 시작할 때 한꺼번에 넣은 기존 학생을 빼기 위해,
--    첫 출석 체크 날짜보다 뒤에 등록한 학생만 새 친구로 봅니다.
--    비활성(졸업·이동 등)된 학생도 포함합니다 (정착하지 못한 경우로 세기 위해).
CREATE OR REPLACE FUNCTION public.analytics_new_students(p_since date)
RETURNS TABLE (student_id bigint, department text, registered_on date, present_weeks date[])
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  WITH first_check AS (
    SELECT min(attendance_date) AS first_date FROM public.attendance
  )
  SELECT
    s.id,
    s.department::text,
    (s.created_at AT TIME ZONE 'Asia/Seoul')::date AS registered_on,
    coalesce(
      array_agg(DISTINCT date_trunc('week', a.attendance_date::timestamp)::date) FILTER (WHERE a.is_present),
      '{}'::date[]
    ) AS present_weeks
  FROM public.students s
  CROSS JOIN first_check f
  LEFT JOIN public.attendance a ON a.student_id = s.id
  WHERE f.first_date IS NOT NULL
    AND (s.created_at AT TIME ZONE 'Asia/Seoul')::date >= p_since
    AND (s.created_at AT TIME ZONE 'Asia/Seoul')::date > f.first_date
  GROUP BY s.id, s.department, s.created_at;
$$;

-- 2) 부서별·주별·항목별 순 부여 달란트 (정정분은 원래 부여한 주·항목에서 뺍니다)
CREATE OR REPLACE FUNCTION public.analytics_talent_weekly_by_category(p_start date)
RETURNS TABLE (department text, week_start date, category text, net_granted integer)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  WITH entries AS (
    SELECT
      s.department::text AS department,
      date_trunc('week', coalesce(o.created_at, t.created_at) AT TIME ZONE 'Asia/Seoul')::date AS week_start,
      coalesce(o.category, t.category, 'other') AS category,
      CASE WHEN t.type = 'grant' THEN t.amount ELSE -t.amount END AS amount
    FROM public.talent_transactions t
    LEFT JOIN public.talent_transactions o ON o.id = t.corrects_id
    JOIN public.students s ON s.id = coalesce(o.student_id, t.student_id)
    WHERE (
        (t.type = 'grant' AND t.corrects_id IS NULL)
        OR (t.type = 'deduct' AND o.type = 'grant')
      )
      AND coalesce(o.created_at, t.created_at) >= (p_start::timestamp AT TIME ZONE 'Asia/Seoul')
  )
  SELECT department, week_start, category, sum(amount)::integer AS net_granted
  FROM entries
  GROUP BY 1, 2, 3;
$$;

GRANT EXECUTE ON FUNCTION public.analytics_new_students(date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_talent_weekly_by_category(date) TO authenticated;
