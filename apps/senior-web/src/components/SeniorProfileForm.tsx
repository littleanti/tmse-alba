'use client';

import { useEffect, useState } from 'react';
import {
  getMe,
  updateSeniorProfile,
  ApiError,
  type AccessibilityNeeds,
  type MobilityPreference,
  type TimeWindow,
} from '@/lib/api';
import {
  applyFontScale,
  applyHighContrast,
  speak,
  MIN_FONT_SCALE,
  MAX_FONT_SCALE,
} from '@/lib/a11y';

/**
 * 시니어 프로필 설정 (03_IMPL §M1.7.1 SeniorProfileScreen):
 * 선호 시간 / 회피 작업 / 통근 / 접근성 / 글꼴배율 / TTS 의 6개 필드.
 * PUT /v3/me/senior-profile 저장. 접근성 옵션은 즉시 로컬 적용(미리보기).
 */

const DAYS: { value: TimeWindow['day']; label: string }[] = [
  { value: 'mon', label: '월' },
  { value: 'tue', label: '화' },
  { value: 'wed', label: '수' },
  { value: 'thu', label: '목' },
  { value: 'fri', label: '금' },
  { value: 'sat', label: '토' },
  { value: 'sun', label: '일' },
];

// 오전/오후 큰 토글 → 시간창으로 변환
const SLOTS: { key: 'am' | 'pm'; label: string; from: string; to: string }[] = [
  { key: 'am', label: '오전 (08:00~12:00)', from: '08:00', to: '12:00' },
  { key: 'pm', label: '오후 (13:00~17:00)', from: '13:00', to: '17:00' },
];

const WORK_TYPES: { value: string; label: string; icon: string }[] = [
  { value: 'heavy_lift', label: '무거운 짐', icon: '📦' },
  { value: 'climb', label: '높은 곳', icon: '🪜' },
  { value: 'cold', label: '추운 곳', icon: '❄️' },
  { value: 'hot', label: '더운 곳', icon: '🔥' },
  { value: 'standing', label: '오래 서기', icon: '🧍' },
  { value: 'driving', label: '운전', icon: '🚗' },
];

const MOBILITY: { value: MobilityPreference; label: string; icon: string }[] = [
  { value: 'walk', label: '걸어서 갈 수 있어요', icon: '🚶' },
  { value: 'pickup_ok', label: '픽업 받으면 좋아요', icon: '🚐' },
  { value: 'pickup_required', label: '꼭 픽업이 필요해요', icon: '🚌' },
];

interface SlotState {
  am: boolean;
  pm: boolean;
}

export default function SeniorProfileForm({ onSaved }: { onSaved?: () => void }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [isError, setIsError] = useState(false);

  // 선호 시간: 요일별 오전/오후 선택
  const [slots, setSlots] = useState<Record<TimeWindow['day'], SlotState>>(() =>
    Object.fromEntries(DAYS.map((d) => [d.value, { am: false, pm: false }])) as Record<
      TimeWindow['day'],
      SlotState
    >,
  );
  const [avoid, setAvoid] = useState<string[]>([]);
  const [mobility, setMobility] = useState<MobilityPreference>('pickup_ok');
  const [a11y, setA11y] = useState<AccessibilityNeeds>({
    largeTouch: true,
    highContrast: false,
    talkback: false,
  });
  const [fontScale, setFontScale] = useState(1.0);
  const [tts, setTts] = useState(true);

  // 기존 프로필 로드
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const me = await getMe();
        if (cancelled) return;
        const p = me.seniorProfile;
        if (p) {
          if (p.avoidWorkTypes) setAvoid(p.avoidWorkTypes);
          if (p.mobilityPreference) setMobility(p.mobilityPreference);
          if (p.accessibilityNeeds) setA11y({ largeTouch: true, ...p.accessibilityNeeds });
          if (typeof p.fontScale === 'number') {
            setFontScale(p.fontScale);
            applyFontScale(p.fontScale);
          }
          if (typeof p.ttsEnabled === 'boolean') setTts(p.ttsEnabled);
          if (p.accessibilityNeeds?.highContrast) applyHighContrast(true);
          if (Array.isArray(p.preferredTimeWindows)) {
            setSlots((prev) => {
              const next = { ...prev };
              for (const w of p.preferredTimeWindows!) {
                if (!next[w.day]) continue;
                if (w.from < '12:00') next[w.day] = { ...next[w.day], am: true };
                else next[w.day] = { ...next[w.day], pm: true };
              }
              return next;
            });
          }
        }
      } catch (err) {
        if (!cancelled) {
          setIsError(true);
          setMessage(err instanceof ApiError ? err.message : '프로필을 불러오지 못했습니다.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function toggleSlot(day: TimeWindow['day'], key: 'am' | 'pm') {
    setSlots((prev) => ({ ...prev, [day]: { ...prev[day], [key]: !prev[day][key] } }));
  }

  function toggleAvoid(value: string) {
    setAvoid((prev) =>
      prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value],
    );
  }

  function changeFontScale(v: number) {
    setFontScale(v);
    applyFontScale(v); // 즉시 미리보기
  }

  function changeContrast(on: boolean) {
    setA11y((p) => ({ ...p, highContrast: on }));
    applyHighContrast(on);
  }

  function buildTimeWindows(): TimeWindow[] {
    const out: TimeWindow[] = [];
    for (const d of DAYS) {
      const s = slots[d.value];
      for (const slot of SLOTS) {
        if (s[slot.key]) out.push({ day: d.value, from: slot.from, to: slot.to });
      }
    }
    return out;
  }

  async function handleSave() {
    setSaving(true);
    setIsError(false);
    setMessage('');
    try {
      const res = await updateSeniorProfile({
        preferredTimeWindows: buildTimeWindows(),
        avoidWorkTypes: avoid,
        mobilityPreference: mobility,
        accessibilityNeeds: a11y,
        fontScale,
        ttsEnabled: tts,
      });
      setMessage('설정을 저장했습니다.');
      speak('설정을 저장했습니다.', tts);
      if (res.authStatus === 'verified') onSaved?.();
    } catch (err) {
      setIsError(true);
      setMessage(err instanceof ApiError ? err.message : '저장에 실패했습니다.');
      speak('저장에 실패했습니다.', tts);
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <p role="status" aria-live="polite" style={{ fontSize: '1.3rem' }}>
        설정을 불러오는 중입니다…
      </p>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        handleSave();
      }}
    >
      {/* 선호 시간 */}
      <fieldset className="panel" style={{ border: '3px solid var(--border)' }}>
        <legend style={{ fontSize: '1.4rem', fontWeight: 800 }}>언제 일하고 싶으세요?</legend>
        <p className="field-hint">요일과 시간을 누르세요. 여러 개 고를 수 있어요.</p>
        {DAYS.map((d) => (
          <div key={d.value} style={{ marginBottom: '0.75rem' }}>
            <span style={{ display: 'inline-block', width: '2.5rem', fontWeight: 800, fontSize: '1.3rem' }}>
              {d.label}
            </span>
            <span className="chip-group" style={{ display: 'inline-flex' }}>
              {SLOTS.map((slot) => (
                <button
                  key={slot.key}
                  type="button"
                  className="chip"
                  aria-pressed={slots[d.value][slot.key]}
                  aria-label={`${d.label}요일 ${slot.label}`}
                  onClick={() => toggleSlot(d.value, slot.key)}
                >
                  {slot.key === 'am' ? '오전' : '오후'}
                </button>
              ))}
            </span>
          </div>
        ))}
      </fieldset>

      {/* 회피 작업 */}
      <fieldset className="panel" style={{ border: '3px solid var(--border)' }}>
        <legend style={{ fontSize: '1.4rem', fontWeight: 800 }}>피하고 싶은 일</legend>
        <p className="field-hint">힘든 일은 미리 골라 두면 추천에서 빼드려요.</p>
        <div className="chip-group">
          {WORK_TYPES.map((w) => (
            <button
              key={w.value}
              type="button"
              className="chip"
              aria-pressed={avoid.includes(w.value)}
              onClick={() => toggleAvoid(w.value)}
            >
              <span aria-hidden="true">{w.icon}</span> {w.label}
            </button>
          ))}
        </div>
      </fieldset>

      {/* 통근 */}
      <fieldset className="panel" style={{ border: '3px solid var(--border)' }}>
        <legend style={{ fontSize: '1.4rem', fontWeight: 800 }}>일터까지 어떻게 가세요?</legend>
        <div role="radiogroup" aria-label="통근 방법">
          {MOBILITY.map((m) => (
            <div
              key={m.value}
              role="radio"
              tabIndex={0}
              aria-checked={mobility === m.value}
              className="radio-card"
              onClick={() => setMobility(m.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setMobility(m.value);
                }
              }}
            >
              <span aria-hidden="true" style={{ fontSize: '1.6rem' }}>
                {m.icon}
              </span>
              {m.label}
            </div>
          ))}
        </div>
      </fieldset>

      {/* 접근성 + 글꼴 + TTS */}
      <fieldset className="panel" style={{ border: '3px solid var(--border)' }}>
        <legend style={{ fontSize: '1.4rem', fontWeight: 800 }}>화면 보기 설정</legend>

        <div className="switch-row">
          <span>글씨 크게 보기</span>
        </div>
        <div className="field">
          <input
            className="range-input"
            type="range"
            min={MIN_FONT_SCALE}
            max={MAX_FONT_SCALE}
            step={0.1}
            value={fontScale}
            aria-label="글꼴 배율"
            aria-valuetext={`${Math.round(fontScale * 100)} 퍼센트`}
            onChange={(e) => changeFontScale(Number(e.target.value))}
          />
          <p className="field-hint" aria-live="polite">
            현재 크기 {Math.round(fontScale * 100)}%
          </p>
        </div>

        <ToggleSwitch
          label="고대비 (글씨를 또렷하게)"
          checked={!!a11y.highContrast}
          onChange={changeContrast}
        />
        <ToggleSwitch
          label="큰 터치 영역"
          checked={!!a11y.largeTouch}
          onChange={(on) => setA11y((p) => ({ ...p, largeTouch: on }))}
        />
        <ToggleSwitch
          label="스크린리더(토크백) 사용"
          checked={!!a11y.talkback}
          onChange={(on) => setA11y((p) => ({ ...p, talkback: on }))}
        />
        <ToggleSwitch
          label="음성 안내 (TTS)"
          checked={tts}
          onChange={(on) => {
            setTts(on);
            if (on) speak('음성 안내를 켰습니다.', true);
          }}
        />
      </fieldset>

      <button type="submit" className="touch-btn" disabled={saving} aria-busy={saving}>
        {saving ? '저장하는 중…' : '저장하기'}
      </button>

      <p
        role="status"
        aria-live="assertive"
        className={isError ? 'status-err' : 'status-ok'}
        style={{ minHeight: '1.5rem', fontSize: '1.3rem', fontWeight: 700, marginTop: '1rem' }}
      >
        {message}
      </p>
    </form>
  );
}

function ToggleSwitch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <div className="switch-row">
      <span>{label}</span>
      <button
        type="button"
        className="switch-btn"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
      >
        {checked ? '켜짐' : '꺼짐'}
      </button>
    </div>
  );
}
