-- Roots 193 | 전체 커뮤니티와 그룹 상세의 최신 묵상 조회
-- Supabase SQL Editor에서 새 쿼리를 열고 이 파일만 한 번 실행하세요.
-- CONCURRENTLY는 트랜잭션 밖에서 실행해야 합니다. 다른 SQL과 함께 실행하지 마세요.
-- 앱의 조회 조건, 공유 범위, 접근 정책과 기존 인덱스는 그대로 유지합니다.
-- 동명의 인덱스가 있으면 생성을 건너뜁니다. 실행 후 정의와 유효 상태를 확인하세요.
-- 오류가 나거나 실행이 중단되면 재실행 전에 인덱스 상태를 먼저 확인하세요.

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_qt_records_community_feed_order
    ON public.qt_records USING btree
    (is_draft, completed_at DESC NULLS LAST, created_at DESC);
