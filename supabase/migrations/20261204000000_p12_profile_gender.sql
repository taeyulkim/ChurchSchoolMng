-- 교사 성별 (온톨로지 내보내기용)
-- 교사 계정에는 성별 정보가 없어서, 마스터 관리자가 내보내기 화면에서 한 번 골라 저장해 둡니다.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS gender text;

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_gender_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_gender_check CHECK (gender IS NULL OR gender IN ('male', 'female'));

-- 성별 변경도 마스터 관리자만 할 수 있게 합니다.
-- (profiles는 로그인한 모든 교사가 수정할 수 있어서, 다른 교사의 성별을 API로 바꾸지 못하도록 막습니다.)
CREATE OR REPLACE FUNCTION public.enforce_master_admin_permission_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (NEW.status IS DISTINCT FROM OLD.status
      OR NEW.permissions IS DISTINCT FROM OLD.permissions
      OR NEW.role IS DISTINCT FROM OLD.role
      OR NEW.gender IS DISTINCT FROM OLD.gender)
     AND COALESCE(auth.jwt() ->> 'email', '') <> 'mykty276@gmail.com' THEN
    RAISE EXCEPTION '승인 상태/권한/역할/성별 변경은 마스터 관리자만 가능합니다.';
  END IF;
  RETURN NEW;
END;
$$;
