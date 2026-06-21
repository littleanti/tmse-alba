'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * 의존성 없는 폴링 쿼리 훅 (React Query/SWR 대체).
 *
 * 03_IMPL §M8.8 은 "React Query 5분 폴링"을 요구하지만, BUILD_CONTEXT §8(외부 의존성
 * 최소화·정적 build 통과)에 맞춰 외부 패키지 없이 동일 동작을 구현한다:
 *   - 마운트 시 1회 fetch + refetchInterval(기본 5분=300_000ms) 주기 재요청.
 *   - 탭 비활성 시 폴링 정지, 재활성 시 즉시 1회 재요청(불필요한 호출 방지).
 *   - keepPreviousData: 재요청 중에도 이전 데이터를 유지해 화면 깜빡임 방지.
 */
export interface PolledQueryResult<T> {
  data: T | null;
  error: Error | null;
  isLoading: boolean; // 최초 로딩(데이터 없음)
  isFetching: boolean; // 백그라운드 재요청 중
  refetch: () => void;
}

export function usePolledQuery<T>(
  fetcher: () => Promise<T>,
  options: { intervalMs?: number; enabled?: boolean; deps?: unknown[] } = {},
): PolledQueryResult<T> {
  const { intervalMs = 300_000, enabled = true, deps = [] } = options;

  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [isFetching, setIsFetching] = useState(false);

  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const mountedRef = useRef(true);
  const reqIdRef = useRef(0);

  const run = useCallback(async () => {
    const id = ++reqIdRef.current;
    setIsFetching(true);
    try {
      const result = await fetcherRef.current();
      if (mountedRef.current && id === reqIdRef.current) {
        setData(result);
        setError(null);
      }
    } catch (err) {
      if (mountedRef.current && id === reqIdRef.current) {
        setError(err instanceof Error ? err : new Error('unknown error'));
      }
    } finally {
      if (mountedRef.current && id === reqIdRef.current) {
        setIsFetching(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    if (!enabled) return;

    // 의존성 변경 시 데이터 초기화 → 최초 로딩 상태 재진입.
    setData(null);
    void run();

    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (timer) return;
      timer = setInterval(() => {
        if (document.visibilityState === 'visible') void run();
      }, intervalMs);
    };
    const stop = () => {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void run();
        start();
      } else {
        stop();
      }
    };

    start();
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      mountedRef.current = false;
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, intervalMs, run, ...deps]);

  return {
    data,
    error,
    isLoading: data === null && error === null,
    isFetching,
    refetch: run,
  };
}

/** 표준 폴링 주기(5분) — 배치 롤업 주기와 정합(03_IMPL §M8.8). */
export const POLL_INTERVAL_MS = 300_000;
