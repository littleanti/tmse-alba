'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  createJob,
  getJob,
  closeJob,
  saveLastWage,
  loadLastWage,
  loadEmployerProfileLocal,
  ApiError,
  type CreateJobInput,
  type JobResponse,
  type JobWorkType,
  type JobIntensity,
  type JobPosture,
  type JobLoadWeight,
} from '@/lib/api';
import ConfirmModal from './ConfirmModal';

/**
 * 구인자 공고 등록 폼 (03_IMPL §M2.6 / 00_BUILD_CONTEXT §2 PWA 전환).
 *
 * 1분 등록 동선: 기본값 프리필(기본 작업지·보통 강도·인원 1·전일 일당 기억값)
 * → 아이콘 1탭 + 날짜 1탭 + 등록. 한 화면 스크롤로 완결.
 * 단계: 아이콘 그리드(작업유형) → 날짜 → 시간 → 인원/일당 스텝퍼
 *      → 강도/자세/짐무게/접근성 칩 → 픽업 토글 → 위치 핀(좌표 직접 입력, 지도 Stub).
 *
 * 접근성: 색+아이콘 이중표기(색맹 대응), 큰 터치영역, ARIA, 완료 피드백(햅틱/토스트).
 * 지도는 Stub(좌표 직접 입력) — 00_BUILD_CONTEXT §4. POST/GET/close 는 실제 백엔드 연동.
 */

/* ── 선택지 정의 (아이콘 + 색 이중표기) ── */

interface Choice<T> {
  value: T;
  label: string;
  icon: string;
}

const WORK_TYPES: Choice<JobWorkType>[] = [
  { value: 'harvest', label: '수확', icon: '🍎' },
  { value: 'sorting', label: '선별', icon: '🫙' },
  { value: 'cleaning', label: '청소', icon: '🧹' },
  { value: 'dishwashing', label: '설거지', icon: '🍽️' },
  { value: 'packing', label: '포장', icon: '📦' },
  { value: 'etc', label: '기타', icon: '🧰' },
];

const INTENSITIES: Choice<JobIntensity>[] = [
  { value: 'low', label: '낮음', icon: '🟢' },
  { value: 'medium', label: '보통', icon: '🟡' },
  { value: 'high', label: '높음', icon: '🔴' },
];

const POSTURES: Choice<JobPosture>[] = [
  { value: 'sitting', label: '앉아서', icon: '🪑' },
  { value: 'standing', label: '서서', icon: '🧍' },
  { value: 'mixed', label: '혼합', icon: '🔁' },
  { value: 'bending', label: '허리굽힘', icon: '🙇' },
];

const LOAD_WEIGHTS: Choice<JobLoadWeight>[] = [
  { value: 'none', label: '없음', icon: '🆓' },
  { value: 'light', label: '가벼움', icon: '🪶' },
  { value: 'medium', label: '보통', icon: '🎒' },
  { value: 'heavy', label: '무거움', icon: '🏋️' },
];

const ACCESSIBILITY_TAGS: { value: string; label: string; icon: string }[] = [
  { value: 'shade_provided', label: '그늘 제공', icon: '⛱️' },
  { value: 'restroom_near', label: '화장실 인접', icon: '🚻' },
  { value: 'no_stairs', label: '계단 없음', icon: '♿' },
  { value: 'rest_area', label: '휴게 공간', icon: '🛋️' },
];

/** 기본 작업유형별 추천 제목(타이핑 없이 1분 등록). */
const TITLE_BY_TYPE: Record<JobWorkType, string> = {
  harvest: '수확 도와주실 분',
  sorting: '선별 작업 도와주실 분',
  cleaning: '청소 도와주실 분',
  dishwashing: '설거지 도와주실 분',
  packing: '포장 작업 도와주실 분',
  etc: '단기 일손 구합니다',
};

/* ── 날짜/시간 유틸 ── */

function toDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function todayStr(): string {
  return toDateStr(new Date());
}

function tomorrowStr(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return toDateStr(d);
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

type Mode = 'form' | 'created';

export default function JobPostForm() {
  // 진입 시각(1분 등록 UX 계측 — FR-E-01 KPI)
  const enteredAtRef = useRef<number>(Date.now());

  const [workType, setWorkType] = useState<JobWorkType | null>(null);
  const [title, setTitle] = useState('');
  const [titleEdited, setTitleEdited] = useState(false);
  const [workDate, setWorkDate] = useState(tomorrowStr());
  const [startTime, setStartTime] = useState('07:00');
  const [endTime, setEndTime] = useState('12:00');
  const [headcount, setHeadcount] = useState(1);
  const [wagePerDay, setWagePerDay] = useState(90000);
  const [intensity, setIntensity] = useState<JobIntensity>('medium');
  const [posture, setPosture] = useState<JobPosture>('mixed');
  const [loadWeight, setLoadWeight] = useState<JobLoadWeight>('light');
  const [tags, setTags] = useState<string[]>([]);

  // 위치 핀(작업지) — 기본값은 EmployerProfile 기본 작업지 프리필
  const [siteLat, setSiteLat] = useState('');
  const [siteLng, setSiteLng] = useState('');
  const [siteAddress, setSiteAddress] = useState('');

  // 픽업
  const [pickupRequired, setPickupRequired] = useState(false);
  const [pickupLat, setPickupLat] = useState('');
  const [pickupLng, setPickupLng] = useState('');
  const [pickupAddress, setPickupAddress] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<Mode>('form');
  const [created, setCreated] = useState<JobResponse | null>(null);
  const [elapsedSec, setElapsedSec] = useState<number | null>(null);
  const [closing, setClosing] = useState(false);
  const [closeMsg, setCloseMsg] = useState('');
  const [closeModalOpen, setCloseModalOpen] = useState(false);

  // 프리필: 기본 작업지 + 마지막 일당
  useEffect(() => {
    const prof = loadEmployerProfileLocal();
    if (prof) {
      if (typeof prof.defaultSiteLat === 'number') setSiteLat(String(prof.defaultSiteLat));
      if (typeof prof.defaultSiteLng === 'number') setSiteLng(String(prof.defaultSiteLng));
    }
    const lastWage = loadLastWage();
    if (lastWage) setWagePerDay(lastWage);
  }, []);

  // 작업유형 선택 시(아직 직접 수정 안 했으면) 추천 제목 자동 채움
  useEffect(() => {
    if (workType && !titleEdited) setTitle(TITLE_BY_TYPE[workType]);
  }, [workType, titleEdited]);

  function toggleTag(tag: string) {
    setTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
  }

  function coordValid(latStr: string, lngStr: string): boolean {
    const la = Number(latStr);
    const ln = Number(lngStr);
    return (
      latStr.trim() !== '' &&
      lngStr.trim() !== '' &&
      !Number.isNaN(la) &&
      !Number.isNaN(ln) &&
      la >= -90 &&
      la <= 90 &&
      ln >= -180 &&
      ln <= 180
    );
  }

  // 등록 버튼 활성 조건(인라인 검증 — 03_IMPL §M2.6 검증 UX)
  const validation = useMemo(() => {
    const problems: string[] = [];
    if (!workType) problems.push('작업 종류를 선택해 주세요.');
    if (!title.trim()) problems.push('제목을 입력해 주세요.');
    if (!TIME_RE.test(startTime) || !TIME_RE.test(endTime))
      problems.push('시간 형식을 확인해 주세요. (예: 07:00)');
    else if (endTime <= startTime) problems.push('종료 시간이 시작 시간보다 늦어야 합니다.');
    if (headcount < 1 || headcount > 100) problems.push('인원은 1~100명 사이여야 합니다.');
    if (wagePerDay <= 0) problems.push('일당은 0원보다 커야 합니다.');
    if (!coordValid(siteLat, siteLng)) problems.push('작업 위치 좌표를 입력해 주세요.');
    if (pickupRequired && !coordValid(pickupLat, pickupLng))
      problems.push('픽업 제공 시 집결지 좌표가 필요합니다.');
    return problems;
  }, [
    workType,
    title,
    startTime,
    endTime,
    headcount,
    wagePerDay,
    siteLat,
    siteLng,
    pickupRequired,
    pickupLat,
    pickupLng,
  ]);

  const canSubmit = validation.length === 0;

  function vibrate(pattern: number | number[]) {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!canSubmit || !workType) {
      setError(validation[0] ?? '입력 정보를 확인해 주세요.');
      return;
    }
    const input: CreateJobInput = {
      title: title.trim(),
      workType,
      intensity,
      posture,
      loadWeight,
      accessibilityTags: tags,
      wagePerDay,
      workDate,
      startTime,
      endTime,
      headcount,
      site: {
        lat: Number(siteLat),
        lng: Number(siteLng),
        address: siteAddress.trim() || null,
      },
      pickupRequired,
      ...(pickupRequired
        ? {
            pickup: {
              lat: Number(pickupLat),
              lng: Number(pickupLng),
              address: pickupAddress.trim() || null,
            },
          }
        : {}),
    };
    setBusy(true);
    try {
      const job = await createJob(input);
      // 등록 후 GET 으로 재조회(03_IMPL 데모 산출물) — 서버 저장 확인
      const fetched = await getJob(job.id).catch(() => job);
      saveLastWage(wagePerDay);
      const secs = Math.round((Date.now() - enteredAtRef.current) / 1000);
      setElapsedSec(secs);
      setCreated(fetched);
      setMode('created');
      vibrate([40, 30, 40]); // 완료 햅틱
    } catch (err) {
      vibrate(200); // 실패 햅틱
      setError(err instanceof ApiError ? err.message : '공고 등록에 실패했습니다.');
    } finally {
      setBusy(false);
    }
  }

  async function handleClose() {
    if (!created) return;
    setCloseMsg('');
    setClosing(true);
    try {
      const res = await closeJob(created.id);
      setCreated({ ...created, status: res.status });
      setCloseMsg('공고를 종료했습니다.');
      vibrate(60);
    } catch (err) {
      setCloseMsg(err instanceof ApiError ? err.message : '공고 종료에 실패했습니다.');
    } finally {
      setClosing(false);
      setCloseModalOpen(false);
    }
  }

  function handleNewPost() {
    // 새 공고 — 작업유형/제목/날짜만 초기화하고 기본 작업지/일당은 유지(반복 등록 편의)
    enteredAtRef.current = Date.now();
    setWorkType(null);
    setTitle('');
    setTitleEdited(false);
    setWorkDate(tomorrowStr());
    setTags([]);
    setPickupRequired(false);
    setPickupLat('');
    setPickupLng('');
    setPickupAddress('');
    setCreated(null);
    setElapsedSec(null);
    setCloseMsg('');
    setError('');
    setMode('form');
  }

  if (mode === 'created' && created) {
    return (
      <CreatedView
        job={created}
        elapsedSec={elapsedSec}
        closing={closing}
        closeMsg={closeMsg}
        closeModalOpen={closeModalOpen}
        onAskClose={() => setCloseModalOpen(true)}
        onCancelClose={() => setCloseModalOpen(false)}
        onClose={handleClose}
        onNew={handleNewPost}
      />
    );
  }

  return (
    <form onSubmit={handleSubmit} aria-describedby="post-intro">
      <p id="post-intro" className="field-hint">
        아이콘을 누르고 날짜만 고르면 1분 안에 공고를 낼 수 있어요.
      </p>

      {/* 1) 작업 종류 아이콘 그리드 */}
      <section className="card" aria-labelledby="wt-heading">
        <h2 id="wt-heading" className="section-title">
          <span aria-hidden="true">①</span> 무슨 일인가요?
        </h2>
        <div className="icon-grid" role="radiogroup" aria-label="작업 종류">
          {WORK_TYPES.map((c) => {
            const selected = workType === c.value;
            return (
              <button
                key={c.value}
                type="button"
                role="radio"
                aria-checked={selected}
                className={`icon-tile${selected ? ' selected' : ''}`}
                onClick={() => {
                  setWorkType(c.value);
                  vibrate(15);
                }}
              >
                <span className="icon-tile-emoji" aria-hidden="true">
                  {c.icon}
                </span>
                <span className="icon-tile-label">{c.label}</span>
                {selected && (
                  <span className="icon-tile-check" aria-hidden="true">
                    ✓
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="field" style={{ marginTop: '1rem', marginBottom: 0 }}>
          <label className="field-label" htmlFor="title">
            제목
          </label>
          <input
            id="title"
            className="text-input"
            value={title}
            placeholder="작업을 고르면 자동으로 채워져요"
            onChange={(e) => {
              setTitle(e.target.value);
              setTitleEdited(true);
            }}
            maxLength={120}
          />
        </div>
      </section>

      {/* 2) 날짜 + 시간 */}
      <section className="card" aria-labelledby="date-heading">
        <h2 id="date-heading" className="section-title">
          <span aria-hidden="true">②</span> 언제 하나요?
        </h2>
        <div className="quick-row" role="group" aria-label="빠른 날짜 선택">
          <button
            type="button"
            className={`chip${workDate === todayStr() ? ' selected' : ''}`}
            aria-pressed={workDate === todayStr()}
            onClick={() => setWorkDate(todayStr())}
          >
            <span aria-hidden="true">📅</span> 오늘
          </button>
          <button
            type="button"
            className={`chip${workDate === tomorrowStr() ? ' selected' : ''}`}
            aria-pressed={workDate === tomorrowStr()}
            onClick={() => setWorkDate(tomorrowStr())}
          >
            <span aria-hidden="true">🌅</span> 내일
          </button>
        </div>
        <div className="field" style={{ marginTop: '0.75rem' }}>
          <label className="field-label" htmlFor="workDate">
            작업 날짜
          </label>
          <input
            id="workDate"
            className="text-input"
            type="date"
            value={workDate}
            min={todayStr()}
            onChange={(e) => setWorkDate(e.target.value)}
          />
        </div>
        <div className="row-2">
          <div className="field" style={{ marginBottom: 0 }}>
            <label className="field-label" htmlFor="startTime">
              시작 시간
            </label>
            <input
              id="startTime"
              className="text-input"
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
            />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label className="field-label" htmlFor="endTime">
              종료 시간
            </label>
            <input
              id="endTime"
              className="text-input"
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
            />
          </div>
        </div>
      </section>

      {/* 3) 인원 / 일당 스텝퍼 */}
      <section className="card" aria-labelledby="num-heading">
        <h2 id="num-heading" className="section-title">
          <span aria-hidden="true">③</span> 몇 명, 얼마인가요?
        </h2>

        <div className="field">
          <span className="field-label" id="headcount-label">
            모집 인원
          </span>
          <div className="stepper" role="group" aria-labelledby="headcount-label">
            <button
              type="button"
              className="stepper-btn"
              aria-label="인원 줄이기"
              onClick={() => setHeadcount((n) => Math.max(1, n - 1))}
              disabled={headcount <= 1}
            >
              −
            </button>
            <output className="stepper-value" aria-live="polite">
              {headcount}명
            </output>
            <button
              type="button"
              className="stepper-btn"
              aria-label="인원 늘리기"
              onClick={() => setHeadcount((n) => Math.min(100, n + 1))}
              disabled={headcount >= 100}
            >
              ＋
            </button>
          </div>
        </div>

        <div className="field" style={{ marginBottom: 0 }}>
          <span className="field-label" id="wage-label">
            일당 (하루 기준, 세전)
          </span>
          <div className="stepper" role="group" aria-labelledby="wage-label">
            <button
              type="button"
              className="stepper-btn"
              aria-label="일당 1천원 줄이기"
              onClick={() => setWagePerDay((w) => Math.max(1000, w - 1000))}
              disabled={wagePerDay <= 1000}
            >
              −
            </button>
            <output className="stepper-value" aria-live="polite">
              {wagePerDay.toLocaleString('ko-KR')}원
            </output>
            <button
              type="button"
              className="stepper-btn"
              aria-label="일당 1천원 늘리기"
              onClick={() => setWagePerDay((w) => w + 1000)}
            >
              ＋
            </button>
          </div>
          <input
            className="text-input"
            style={{ marginTop: '0.5rem' }}
            type="number"
            inputMode="numeric"
            aria-label="일당 직접 입력(원)"
            min={1000}
            step={1000}
            value={wagePerDay}
            onChange={(e) => setWagePerDay(Math.max(0, Number(e.target.value) || 0))}
          />
        </div>
      </section>

      {/* 4) 작업 조건 칩(강도/자세/짐무게/접근성) — 기본값 프리필, 생략 가능 */}
      <section className="card" aria-labelledby="cond-heading">
        <h2 id="cond-heading" className="section-title">
          <span aria-hidden="true">④</span> 작업 조건{' '}
          <span className="field-hint" style={{ fontWeight: 400 }}>
            (그대로 둬도 돼요)
          </span>
        </h2>

        <ChipGroup
          label="작업 강도"
          choices={INTENSITIES}
          value={intensity}
          onChange={setIntensity}
        />
        <ChipGroup label="작업 자세" choices={POSTURES} value={posture} onChange={setPosture} />
        <ChipGroup
          label="짐 무게"
          choices={LOAD_WEIGHTS}
          value={loadWeight}
          onChange={setLoadWeight}
        />

        <div className="field" style={{ marginBottom: 0 }}>
          <span className="field-label">편의 시설 (여러 개 선택 가능)</span>
          <div className="quick-row" role="group" aria-label="편의 시설">
            {ACCESSIBILITY_TAGS.map((t) => {
              const on = tags.includes(t.value);
              return (
                <button
                  key={t.value}
                  type="button"
                  className={`chip${on ? ' selected' : ''}`}
                  aria-pressed={on}
                  onClick={() => toggleTag(t.value)}
                >
                  <span aria-hidden="true">{t.icon}</span> {t.label}
                  {on && (
                    <span className="chip-check" aria-hidden="true">
                      ✓
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5) 픽업 토글 + 집결지 */}
      <section className="card" aria-labelledby="pickup-heading">
        <h2 id="pickup-heading" className="section-title">
          <span aria-hidden="true">⑤</span> 픽업(차량 제공)
        </h2>
        <button
          type="button"
          className={`toggle${pickupRequired ? ' on' : ''}`}
          role="switch"
          aria-checked={pickupRequired}
          onClick={() => {
            setPickupRequired((v) => !v);
            vibrate(15);
          }}
        >
          <span className="toggle-track" aria-hidden="true">
            <span className="toggle-thumb" />
          </span>
          <span className="toggle-text">
            <span aria-hidden="true">{pickupRequired ? '🚐' : '🚶'}</span>{' '}
            {pickupRequired ? '픽업 제공함' : '픽업 없음'}
          </span>
        </button>

        {pickupRequired && (
          <div style={{ marginTop: '0.75rem' }}>
            <MapPin
              title="집결지(픽업 위치)"
              lat={pickupLat}
              lng={pickupLng}
              address={pickupAddress}
              latId="pickupLat"
              lngId="pickupLng"
              addrId="pickupAddr"
              onLat={setPickupLat}
              onLng={setPickupLng}
              onAddr={setPickupAddress}
            />
          </div>
        )}
      </section>

      {/* 6) 작업 위치 핀 */}
      <section className="card" aria-labelledby="site-heading">
        <h2 id="site-heading" className="section-title">
          <span aria-hidden="true">⑥</span> 작업 위치
        </h2>
        <MapPin
          title="작업지"
          lat={siteLat}
          lng={siteLng}
          address={siteAddress}
          latId="siteLat"
          lngId="siteLng"
          addrId="siteAddr"
          onLat={setSiteLat}
          onLng={setSiteLng}
          onAddr={setSiteAddress}
        />
      </section>

      {/* 인라인 검증 안내 */}
      {validation.length > 0 && (
        <ul className="validation-list" aria-live="polite">
          {validation.map((v) => (
            <li key={v}>{v}</li>
          ))}
        </ul>
      )}

      <button
        type="submit"
        className="btn btn-lg"
        disabled={!canSubmit || busy}
        aria-busy={busy}
      >
        {busy ? '등록 중…' : '공고 등록하기'}
      </button>

      <p
        role="alert"
        aria-live="assertive"
        className="status-err"
        style={{ minHeight: '1.2rem', marginTop: '0.75rem' }}
      >
        {error}
      </p>
    </form>
  );
}

/* ── 칩 그룹(단일 선택) ── */
function ChipGroup<T extends string>({
  label,
  choices,
  value,
  onChange,
}: {
  label: string;
  choices: Choice<T>[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="quick-row" role="radiogroup" aria-label={label}>
        {choices.map((c) => {
          const selected = value === c.value;
          return (
            <button
              key={c.value}
              type="button"
              role="radio"
              aria-checked={selected}
              className={`chip${selected ? ' selected' : ''}`}
              onClick={() => onChange(c.value)}
            >
              <span aria-hidden="true">{c.icon}</span> {c.label}
              {selected && (
                <span className="chip-check" aria-hidden="true">
                  ✓
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ── 지도 Stub + 좌표 직접 입력 핀 ── */
function MapPin({
  title,
  lat,
  lng,
  address,
  latId,
  lngId,
  addrId,
  onLat,
  onLng,
  onAddr,
}: {
  title: string;
  lat: string;
  lng: string;
  address: string;
  latId: string;
  lngId: string;
  addrId: string;
  onLat: (v: string) => void;
  onLng: (v: string) => void;
  onAddr: (v: string) => void;
}) {
  const hasPin = lat.trim() !== '' && lng.trim() !== '';
  return (
    <div>
      <div
        className="map-stub"
        role="img"
        aria-label={`${title} 지도 영역(준비 중). 좌표를 직접 입력하세요.`}
      >
        <span aria-hidden="true" style={{ fontSize: '2rem' }}>
          {hasPin ? '📍' : '🗺️'}
        </span>
        <span>지도 (Stub) — 좌표 직접 입력</span>
        {hasPin ? (
          <strong aria-live="polite">
            핀: {Number(lat).toFixed(5)}, {Number(lng).toFixed(5)}
          </strong>
        ) : (
          <span>아직 핀이 없습니다.</span>
        )}
      </div>
      <div className="row-2" style={{ marginTop: '0.75rem' }}>
        <div className="field" style={{ marginBottom: 0 }}>
          <label className="field-label" htmlFor={latId}>
            위도(lat)
          </label>
          <input
            id={latId}
            className="text-input"
            inputMode="decimal"
            placeholder="36.123"
            value={lat}
            onChange={(e) => onLat(e.target.value)}
          />
        </div>
        <div className="field" style={{ marginBottom: 0 }}>
          <label className="field-label" htmlFor={lngId}>
            경도(lng)
          </label>
          <input
            id={lngId}
            className="text-input"
            inputMode="decimal"
            placeholder="127.456"
            value={lng}
            onChange={(e) => onLng(e.target.value)}
          />
        </div>
      </div>
      <div className="field" style={{ marginTop: '0.75rem', marginBottom: 0 }}>
        <label className="field-label" htmlFor={addrId}>
          주소 (선택)
        </label>
        <input
          id={addrId}
          className="text-input"
          placeholder="예: 충북 영동군 ..."
          value={address}
          maxLength={200}
          onChange={(e) => onAddr(e.target.value)}
        />
      </div>
    </div>
  );
}

/* ── 등록 완료 화면(조회 + 종료) ── */

const WORK_TYPE_LABEL: Record<JobWorkType, string> = {
  harvest: '수확',
  sorting: '선별',
  cleaning: '청소',
  dishwashing: '설거지',
  packing: '포장',
  etc: '기타',
};

const STATUS_LABEL: Record<string, { label: string; icon: string }> = {
  open: { label: '모집 중', icon: '🟢' },
  matching: { label: '매칭 중', icon: '🔵' },
  filled: { label: '정원 충족', icon: '🟣' },
  done: { label: '완료', icon: '⚫' },
  cancelled: { label: '종료됨', icon: '🔴' },
};

function CreatedView({
  job,
  elapsedSec,
  closing,
  closeMsg,
  closeModalOpen,
  onAskClose,
  onCancelClose,
  onClose,
  onNew,
}: {
  job: JobResponse;
  elapsedSec: number | null;
  closing: boolean;
  closeMsg: string;
  closeModalOpen: boolean;
  onAskClose: () => void;
  onCancelClose: () => void;
  onClose: () => void;
  onNew: () => void;
}) {
  const closed = job.status === 'cancelled' || job.status === 'done';
  const st = STATUS_LABEL[job.status] ?? { label: job.status, icon: '•' };
  const badgeCls = `badge-${job.status}`;

  // 종료됨 상태(목업 "공고 종료됨"): 회색 히어로 + 간단 요약.
  if (closed) {
    return (
      <section aria-labelledby="closed-heading">
        <div className="status-hero" role="status" aria-live="assertive">
          <div className="status-hero-icon muted" aria-hidden="true">
            🔴
          </div>
          <h2 id="closed-heading" className="status-hero-title">
            공고를 종료했습니다
          </h2>
          <p className="status-hero-sub">
            더 이상 신청을 받지 않아요.
            <br />
            확정된 인원은 그대로 유지됩니다.
          </p>
        </div>

        <section
          className="card"
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}
        >
          <span style={{ fontSize: '1.05rem', fontWeight: 800 }}>
            {job.title} · {job.workDate}
          </span>
          <span className={`status-badge ${badgeCls}`}>
            <span aria-hidden="true">{st.icon}</span> {st.label}
          </span>
        </section>

        <button type="button" className="btn" onClick={onNew}>
          <span aria-hidden="true">📝</span> 새 공고 등록
        </button>

        <p role="status" aria-live="polite" className="status-ok" style={{ minHeight: '1.2rem', marginTop: '0.75rem' }}>
          {closeMsg}
        </p>
      </section>
    );
  }

  // 등록 완료 상태(목업 "등록 완료"): 녹색 히어로 + 요약 카드 + 종료/새 공고.
  return (
    <section aria-labelledby="done-heading">
      <div className="status-hero" role="status" aria-live="assertive">
        <div className="status-hero-icon" aria-hidden="true">
          ✅
        </div>
        <h2 id="done-heading" className="status-hero-title">
          공고가 등록되었어요!
        </h2>
        {elapsedSec != null && (
          <p className="status-hero-sub accent">
            등록 소요 시간 {elapsedSec}초{elapsedSec <= 60 ? ' (1분 이내 ✓)' : ''}
          </p>
        )}
      </div>

      <section className="card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.5rem',
            marginBottom: '0.75rem',
          }}
        >
          <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800 }}>{job.title}</h3>
          <span className={`status-badge ${badgeCls}`}>
            <span aria-hidden="true">{st.icon}</span> {st.label}
          </span>
        </div>
        <ul className="detail-list">
          <li>
            <span className="dl-label">작업 종류</span>
            <span className="dl-value">{WORK_TYPE_LABEL[job.workType]}</span>
          </li>
          <li>
            <span className="dl-label">날짜</span>
            <span className="dl-value">
              {job.workDate} {job.startTime}~{job.endTime}
            </span>
          </li>
          <li>
            <span className="dl-label">인원 · 일당</span>
            <span className="dl-value">
              {job.headcount}명 · {job.wagePerDay.toLocaleString('ko-KR')}원
            </span>
          </li>
          <li>
            <span className="dl-label">픽업</span>
            <span className="dl-value">
              {job.pickupRequired && job.pickup
                ? `제공 (${job.pickup.lat.toFixed(5)}, ${job.pickup.lng.toFixed(5)})`
                : '없음'}
            </span>
          </li>
          <li>
            <span className="dl-label">공고 ID</span>
            <span className="dl-value faint" style={{ fontFamily: 'monospace', fontSize: '0.85rem' }}>
              {job.id}
            </span>
          </li>
        </ul>
      </section>

      <button
        type="button"
        className="btn danger"
        style={{ marginBottom: '0.75rem' }}
        onClick={onAskClose}
        disabled={closing}
        aria-busy={closing}
      >
        {closing ? '종료 중…' : '공고 종료하기'}
      </button>

      <button type="button" className="btn" onClick={onNew}>
        <span aria-hidden="true">📝</span> 새 공고 등록
      </button>

      <p role="status" aria-live="polite" className="status-ok" style={{ minHeight: '1.2rem', marginTop: '0.75rem' }}>
        {closeMsg}
      </p>

      {/* 공고 종료 확인 모달(파괴적 — 적색) */}
      <ConfirmModal
        open={closeModalOpen}
        title="공고를 종료할까요?"
        description="종료하면 더 이상 신청을 받지 않아요. 이미 확정된 인원은 그대로 유지됩니다."
        confirmLabel="공고 종료"
        destructive
        busy={closing}
        onCancel={onCancelClose}
        onConfirm={onClose}
      />
    </section>
  );
}
