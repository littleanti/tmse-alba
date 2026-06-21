'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import MatchFlow from '@/components/MatchFlow';
import {
  isAuthenticated,
  type AutoSearchRequest,
  type AutoSearchCriteria,
  type MatchWorkType,
} from '@/lib/api';
import { restoreA11y, getStoredHighContrast } from '@/lib/a11y';

/**
 * M4 시니어 매칭 화면 라우트 (/match).
 * 두 가지 진입:
 *  1) 음성 흐름 연계: /voice 에서 슬롯→조건을 sessionStorage('tmse_match_request')에 담아 이동.
 *     쿼리 ?auto=1 이면 마운트 시 자동 검색.
 *  2) 명시 조건: 이 화면의 큰 조건 선택(작업·시간·픽업)으로 검색.
 * 어느 경로든 결과는 큰 카드 + 원터치 신청(MatchFlow)으로 관통한다.
 */

const SESSION_KEY = 'tmse_match_request';

export default function MatchPage() {
  return (
    <Suspense fallback={null}>
      <MatchPageInner />
    </Suspense>
  );
}

function MatchPageInner() {
  const params = useSearchParams();
  const [authed, setAuthed] = useState(false);
  const [ready, setReady] = useState(false);
  const [ttsOn, setTtsOn] = useState(true);

  // 음성 흐름이 넘긴 조건(sessionStorage) — 있으면 자동 검색.
  const [voiceRequest, setVoiceRequest] = useState<AutoSearchRequest | null>(null);
  const [searchRequest, setSearchRequest] = useState<AutoSearchRequest | null>(null);

  useEffect(() => {
    restoreA11y();
    setAuthed(isAuthenticated());
    setTtsOn(getStoredHighContrast() ? true : true);
    setReady(true);

    if (typeof window !== 'undefined') {
      const raw = window.sessionStorage.getItem(SESSION_KEY);
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as AutoSearchRequest;
          setVoiceRequest(parsed);
          // 1회성: 읽은 뒤 비운다(새로고침 반복 검색 방지)
          window.sessionStorage.removeItem(SESSION_KEY);
          if (params.get('auto') === '1') setSearchRequest(parsed);
        } catch {
          /* 무시 */
        }
      }
    }
    // params 는 안정적이지 않을 수 있어 1회만.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <main style={{ maxWidth: '40rem', margin: '0 auto', padding: '1.5rem 1.25rem' }}>
      <p style={{ marginBottom: '1rem' }}>
        <Link
          href="/"
          className="touch-btn secondary"
          style={{ width: 'auto', display: 'inline-flex' }}
        >
          ← 처음으로
        </Link>
      </p>

      {!ready ? (
        <p role="status" aria-live="polite" style={{ fontSize: '1.3rem' }}>
          준비 중입니다…
        </p>
      ) : !authed ? (
        <div className="panel">
          <p style={{ fontSize: '1.4rem', fontWeight: 700, marginTop: 0 }}>
            먼저 본인인증이 필요합니다.
          </p>
          <Link href="/" className="touch-btn">
            본인인증 하러 가기
          </Link>
        </div>
      ) : searchRequest ? (
        <MatchFlow
          request={searchRequest}
          ttsEnabled={ttsOn}
          autoStart
          onRestart={() => setSearchRequest(null)}
        />
      ) : (
        <ConditionForm
          initial={voiceRequest}
          onSearch={(req) => setSearchRequest(req)}
        />
      )}
    </main>
  );
}

/* ── 명시 조건 선택(큰 버튼) ── */

const WORK_CHOICES: { value: MatchWorkType; label: string; icon: string }[] = [
  { value: 'harvest', label: '수확', icon: '🍎' },
  { value: 'sorting', label: '선별', icon: '🫙' },
  { value: 'cleaning', label: '청소', icon: '🧹' },
  { value: 'dishwashing', label: '설거지', icon: '🍽️' },
  { value: 'packing', label: '포장', icon: '📦' },
];

const TIME_CHOICES: { value: 'morning' | 'afternoon' | 'any'; label: string; icon: string }[] = [
  { value: 'morning', label: '오전', icon: '🌅' },
  { value: 'afternoon', label: '오후', icon: '🌇' },
  { value: 'any', label: '아무때나', icon: '🕒' },
];

function toDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function tomorrowStr(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return toDateStr(d);
}

function ConditionForm({
  initial,
  onSearch,
}: {
  initial: AutoSearchRequest | null;
  onSearch: (req: AutoSearchRequest) => void;
}) {
  const initCriteria = initial?.criteria;
  const [workType, setWorkType] = useState<string | null>(
    initCriteria?.work_types?.[0] ?? null,
  );
  const [timeWindow, setTimeWindow] = useState<'morning' | 'afternoon' | 'any'>(
    initCriteria?.time_window ?? 'any',
  );
  const [needsPickup, setNeedsPickup] = useState<boolean>(
    initCriteria?.needs_pickup ?? false,
  );
  const [workDate, setWorkDate] = useState<string>(
    initCriteria?.work_date ?? tomorrowStr(),
  );

  const summary = useMemo(() => {
    const wt = WORK_CHOICES.find((c) => c.value === workType)?.label ?? '모든 작업';
    const tw = TIME_CHOICES.find((c) => c.value === timeWindow)?.label ?? '아무때나';
    return `${workDate} · ${tw} · ${wt}${needsPickup ? ' · 픽업 필요' : ''}`;
  }, [workType, timeWindow, needsPickup, workDate]);

  function handleSearch() {
    const criteria: AutoSearchCriteria = {
      work_date: workDate,
      time_window: timeWindow,
      needs_pickup: needsPickup,
    };
    if (workType) {
      criteria.work_types = [workType as NonNullable<AutoSearchCriteria['work_types']>[number]];
    }
    onSearch({
      // 음성 흐름이 넘긴 voice_intent_id 가 있으면 그대로 전달(KPI 추적)
      ...(initial?.voice_intent_id ? { voice_intent_id: initial.voice_intent_id } : {}),
      criteria,
      limit: 3,
    });
  }

  return (
    <section aria-labelledby="cond-heading">
      <h1 id="cond-heading" style={{ fontSize: '1.7rem', margin: '0 0 1.25rem' }}>
        일자리 찾기
      </h1>

      <div className="field">
        <span className="field-label">언제 일하시겠어요?</span>
        <input
          className="text-input"
          type="date"
          value={workDate}
          min={toDateStr(new Date())}
          aria-label="일하실 날짜"
          onChange={(e) => setWorkDate(e.target.value)}
        />
      </div>

      <fieldset className="field" style={{ border: 'none', padding: 0, margin: '0 0 1.5rem' }}>
        <legend className="field-label">시간대</legend>
        <div className="chip-group" role="radiogroup" aria-label="시간대">
          {TIME_CHOICES.map((c) => (
            <button
              key={c.value}
              type="button"
              role="radio"
              aria-checked={timeWindow === c.value}
              className="chip"
              onClick={() => setTimeWindow(c.value)}
            >
              <span aria-hidden="true">{c.icon}</span> {c.label}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="field" style={{ border: 'none', padding: 0, margin: '0 0 1.5rem' }}>
        <legend className="field-label">무슨 일을 찾으세요?</legend>
        <div className="chip-group" role="radiogroup" aria-label="작업 종류">
          <button
            type="button"
            role="radio"
            aria-checked={workType === null}
            className="chip"
            onClick={() => setWorkType(null)}
          >
            <span aria-hidden="true">🌟</span> 다 좋아요
          </button>
          {WORK_CHOICES.map((c) => (
            <button
              key={c.value}
              type="button"
              role="radio"
              aria-checked={workType === c.value}
              className="chip"
              onClick={() => setWorkType(c.value)}
            >
              <span aria-hidden="true">{c.icon}</span> {c.label}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="switch-row">
        <span>차로 데리러 와야 해요 (픽업)</span>
        <button
          type="button"
          className="switch-btn"
          role="switch"
          aria-checked={needsPickup}
          aria-label={needsPickup ? '픽업 필요 끄기' : '픽업 필요 켜기'}
          onClick={() => setNeedsPickup((v) => !v)}
        >
          {needsPickup ? '켜짐' : '꺼짐'}
        </button>
      </div>

      <p className="field-hint" aria-live="polite" style={{ marginTop: '1rem' }}>
        선택한 조건: {summary}
      </p>

      <button type="button" className="touch-btn" onClick={handleSearch}>
        <span aria-hidden="true">🔎</span> 일자리 찾기
      </button>

      <p style={{ textAlign: 'center', marginTop: '1.25rem' }}>
        <Link
          href="/voice"
          className="touch-btn secondary"
          style={{ width: 'auto', display: 'inline-flex' }}
        >
          🎙️ 말로 찾기
        </Link>
      </p>
    </section>
  );
}
