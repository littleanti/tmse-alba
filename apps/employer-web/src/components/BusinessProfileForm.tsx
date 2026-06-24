'use client';

import { useEffect, useState } from 'react';
import {
  getMe,
  updateEmployerProfile,
  ApiError,
  saveEmployerProfileLocal,
  loadEmployerProfileLocal,
  type EmployerProfile,
  type PayoutMethod,
} from '@/lib/api';

/**
 * 구인자 사업자 정보 + 기본 작업지 핀 (03_IMPL §M1.7.2
 * BusinessProfileScreen + DefaultSitePinScreen).
 *
 * 지도는 Stub(좌표 직접 입력) — 00_BUILD_CONTEXT §4. 저장은 서버 쓰기
 * (PUT /v3/me/employer-profile) → GET /v3/me readback 으로 서버 저장값을 표시한다.
 * 로컬 보관(saveEmployerProfileLocal)은 다음 방문 프리필 캐시로만 유지한다.
 */

const PAYOUT_METHODS: { value: PayoutMethod; label: string }[] = [
  { value: 'bank_transfer', label: '계좌 이체' },
  { value: 'prepaid', label: '선불(충전)' },
  { value: 'agency_settle', label: '기관 정산' },
];

/** 입력 중 사업자등록번호 자동 하이픈(3-2-5, 최대 10자리). 숫자만 추출 후 포맷. */
function formatBizRegNo(raw: string): string {
  const d = raw.replace(/\D/g, '').slice(0, 10);
  if (d.length <= 3) return d;
  if (d.length <= 5) return `${d.slice(0, 3)}-${d.slice(3)}`;
  return `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}`;
}

export default function BusinessProfileForm() {
  const [businessName, setBusinessName] = useState('');
  const [businessRegNo, setBusinessRegNo] = useState('');
  const [bizType, setBizType] = useState('');
  const [payoutMethod, setPayoutMethod] = useState<PayoutMethod>('bank_transfer');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');

  const [serverProfile, setServerProfile] = useState<EmployerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [isError, setIsError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      // 로컬 보관값 먼저 채우기
      const local = loadEmployerProfileLocal();
      if (local) {
        setBusinessName(local.businessName ?? '');
        setBusinessRegNo(local.businessRegNo ?? '');
        setBizType(local.bizType ?? '');
        if (local.payoutMethod) setPayoutMethod(local.payoutMethod);
        if (typeof local.defaultSiteLat === 'number') setLat(String(local.defaultSiteLat));
        if (typeof local.defaultSiteLng === 'number') setLng(String(local.defaultSiteLng));
      }
      // 서버에서 읽어 표시(GET /v3/me) — 권한/토큰 주입 데모
      try {
        const me = await getMe();
        if (!cancelled && me.employerProfile) setServerProfile(me.employerProfile);
      } catch {
        /* 서버에 아직 없을 수 있음 — 무시 */
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function validCoords(): boolean {
    if (lat === '' && lng === '') return true; // 좌표는 선택
    const la = Number(lat);
    const ln = Number(lng);
    return (
      !Number.isNaN(la) &&
      !Number.isNaN(ln) &&
      la >= -90 &&
      la <= 90 &&
      ln >= -180 &&
      ln <= 180
    );
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setIsError(false);
    setMessage('');
    if (!businessName.trim()) {
      setIsError(true);
      setMessage('사업자명을 입력해 주세요.');
      return;
    }
    if (!validCoords()) {
      setIsError(true);
      setMessage('좌표 형식이 올바르지 않습니다. (위도 -90~90, 경도 -180~180)');
      return;
    }
    setSaving(true);
    const profile: EmployerProfile = {
      businessName: businessName.trim(),
      businessRegNo: businessRegNo.trim() || null,
      bizType: bizType.trim() || null,
      payoutMethod,
      defaultSiteLat: lat === '' ? null : Number(lat),
      defaultSiteLng: lng === '' ? null : Number(lng),
    };
    try {
      // 서버 쓰기(PUT /v3/me/employer-profile)
      await updateEmployerProfile({
        businessName: profile.businessName!,
        businessRegNo: profile.businessRegNo,
        bizType: profile.bizType,
        defaultSiteLat: profile.defaultSiteLat,
        defaultSiteLng: profile.defaultSiteLng,
        payoutMethod: profile.payoutMethod,
      });
      // 다음 방문 프리필 캐시 갱신
      saveEmployerProfileLocal(profile);
      // 서버 저장값을 readback 으로 표시(GET /v3/me)
      const me = await getMe();
      setServerProfile(me.employerProfile ?? profile);
      setMessage('사업자 정보와 작업지 핀을 저장했습니다.');
    } catch (err) {
      setIsError(true);
      setMessage(err instanceof ApiError ? err.message : '저장에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <p role="status" aria-live="polite">정보를 불러오는 중입니다…</p>;
  }

  return (
    <form onSubmit={handleSave}>
      <section className="card" aria-labelledby="biz-heading">
        <h2 id="biz-heading" className="section-title" style={{ marginTop: 0 }}>
          사업자 정보
        </h2>

        <div className="field">
          <label className="field-label" htmlFor="bizName">
            사업자명 <span aria-hidden="true">*</span>
          </label>
          <input
            id="bizName"
            className="text-input"
            value={businessName}
            onChange={(e) => setBusinessName(e.target.value)}
            required
          />
        </div>

        <div className="field">
          <label className="field-label" htmlFor="regNo">
            사업자등록번호 (선택)
          </label>
          <input
            id="regNo"
            className="text-input"
            inputMode="numeric"
            placeholder="000-00-00000"
            value={businessRegNo}
            onChange={(e) => setBusinessRegNo(formatBizRegNo(e.target.value))}
          />
        </div>

        <div className="field">
          <label className="field-label" htmlFor="bizType">
            업종 (선택)
          </label>
          <input
            id="bizType"
            className="text-input"
            placeholder="예: 과수원, 소상공인"
            value={bizType}
            onChange={(e) => setBizType(e.target.value)}
          />
        </div>

        <div className="field">
          <label className="field-label" htmlFor="payout">
            지급 방식
          </label>
          <select
            id="payout"
            className="select-input"
            value={payoutMethod}
            onChange={(e) => setPayoutMethod(e.target.value as PayoutMethod)}
          >
            {PAYOUT_METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </div>
      </section>

      <section className="card" aria-labelledby="site-heading">
        <h2 id="site-heading" className="section-title" style={{ marginTop: 0 }}>
          기본 작업지 핀
        </h2>
        <p className="field-hint">
          공고 등록 시 기본값으로 재사용됩니다. (지도 연동은 추후 — 현재 좌표 직접 입력)
        </p>

        <div className="map-stub" role="img" aria-label="지도 영역(준비 중). 좌표를 직접 입력하세요.">
          <span aria-hidden="true" style={{ fontSize: '2rem' }}>🗺️</span>
          <span>지도 (Stub) — 좌표 직접 입력</span>
          {lat && lng ? (
            <strong aria-live="polite">
              핀: {Number(lat).toFixed(5)}, {Number(lng).toFixed(5)}
            </strong>
          ) : (
            <span>아직 핀이 없습니다.</span>
          )}
        </div>

        <div className="row-2" style={{ marginTop: '0.75rem' }}>
          <div className="field" style={{ marginBottom: 0 }}>
            <label className="field-label" htmlFor="lat">
              위도(lat)
            </label>
            <input
              id="lat"
              className="text-input"
              inputMode="decimal"
              placeholder="36.123"
              value={lat}
              onChange={(e) => setLat(e.target.value)}
            />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label className="field-label" htmlFor="lng">
              경도(lng)
            </label>
            <input
              id="lng"
              className="text-input"
              inputMode="decimal"
              placeholder="127.456"
              value={lng}
              onChange={(e) => setLng(e.target.value)}
            />
          </div>
        </div>
      </section>

      <button type="submit" className="btn" disabled={saving} aria-busy={saving}>
        {saving ? '저장 중…' : '저장하기'}
      </button>

      <p
        role="status"
        aria-live="assertive"
        className={isError ? 'status-err' : 'status-ok'}
        style={{ minHeight: '1.2rem', marginTop: '0.75rem' }}
      >
        {message}
      </p>

      {serverProfile && (
        <section className="card" aria-labelledby="readback-heading" style={{ marginTop: '0.5rem' }}>
          <h3 id="readback-heading" style={{ marginTop: 0, fontSize: '1.1rem', fontWeight: 800 }}>
            저장된 정보
          </h3>
          <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '0.4rem 1rem' }}>
            <dt>사업자명</dt>
            <dd style={{ margin: 0 }}>{serverProfile.businessName ?? '-'}</dd>
            <dt>업종</dt>
            <dd style={{ margin: 0 }}>{serverProfile.bizType ?? '-'}</dd>
            <dt>지급 방식</dt>
            <dd style={{ margin: 0 }}>
              {PAYOUT_METHODS.find((m) => m.value === serverProfile.payoutMethod)?.label ?? '-'}
            </dd>
            <dt>작업지</dt>
            <dd style={{ margin: 0 }}>
              {serverProfile.defaultSiteLat != null && serverProfile.defaultSiteLng != null
                ? `${serverProfile.defaultSiteLat}, ${serverProfile.defaultSiteLng}`
                : '미설정'}
            </dd>
          </dl>
        </section>
      )}
    </form>
  );
}
