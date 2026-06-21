'use client';

import type { MatchRecommendation } from '@/lib/api';

/**
 * 큰 카드 추천 UI (03_IMPL §M4.8.1).
 * 노출 정보 6종: 일당 / 근무 시간 / 작업 / 통근(픽업·거리) / 작업 강도 / 지급일.
 * 접근성: 카드 전체를 한 문장으로 읽는 aria-label(스크린리더), 큰 글씨(rem), 고대비, 48px+.
 * 원터치 신청은 카드 하단 풀폭 대형 버튼. 실제 신청 호출은 부모(MatchFlow)가 처리.
 */

const WORK_TYPE_LABEL: Record<string, string> = {
  harvest: '수확',
  sorting: '선별',
  cleaning: '청소',
  dishwashing: '설거지',
  packing: '포장',
  etc: '기타',
};

const INTENSITY_LABEL: Record<string, { label: string; icon: string }> = {
  low: { label: '가벼움', icon: '🟢' },
  medium: { label: '보통', icon: '🟡' },
  high: { label: '힘듦', icon: '🔴' },
};

function workTypeLabel(code?: string): string {
  if (!code) return '일자리';
  return WORK_TYPE_LABEL[code] ?? code;
}

/** 거리(m)를 시니어가 이해하기 쉬운 문구로. */
function distanceLabel(distanceM: number, pickup?: boolean): string {
  const km = distanceM / 1000;
  const dist = km >= 1 ? `${km.toFixed(1)}km` : `${distanceM}m`;
  return pickup ? `${dist} · 차로 데리러 와요` : `${dist} · 직접 이동`;
}

function timeLabel(start?: string, end?: string): string {
  if (start && end) return `${start} ~ ${end}`;
  if (start) return `${start} 시작`;
  return '시간 미정';
}

function wageLabel(wage?: number): string {
  if (typeof wage !== 'number') return '협의';
  return `${wage.toLocaleString('ko-KR')}원`;
}

function payoutLabel(payout?: string, workDate?: string): string {
  const day = payout ?? workDate;
  if (!day) return '근무 후 지급';
  // 당일 지급 강조(시니어 핵심 관심)
  if (workDate && day === workDate) return `${day} (당일 지급)`;
  return day;
}

/** 카드 전체를 한 문장으로 읽는 스크린리더용 라벨(03_IMPL §M4.8.1 TalkBack). */
function buildAriaSentence(rec: MatchRecommendation): string {
  const j = rec.job;
  const parts: string[] = [];
  parts.push(`추천 ${rec.rank}번`);
  parts.push(j.title ?? `${workTypeLabel(j.work_type)} 일자리`);
  parts.push(`일당 ${wageLabel(j.wage_per_day)}`);
  if (j.start_time && j.end_time) {
    parts.push(`근무 시간 ${j.start_time}부터 ${j.end_time}까지`);
  }
  parts.push(`작업은 ${workTypeLabel(j.work_type)}`);
  parts.push(`거리 ${distanceLabel(j.distance_m, j.pickup_required)}`);
  if (j.work_intensity) {
    parts.push(`작업 강도 ${INTENSITY_LABEL[j.work_intensity]?.label ?? j.work_intensity}`);
  }
  parts.push(`지급일 ${payoutLabel(j.payout_day, j.work_date)}`);
  parts.push('신청하려면 아래 큰 버튼을 누르세요');
  return parts.join(', ') + '.';
}

interface InfoRow {
  icon: string;
  label: string;
  value: string;
  valueClass?: string;
}

export default function BigJobCard({
  rec,
  applying,
  onApply,
  total,
}: {
  rec: MatchRecommendation;
  applying: boolean;
  onApply: () => void;
  total: number;
}) {
  const j = rec.job;
  const intensity = j.work_intensity ? INTENSITY_LABEL[j.work_intensity] : undefined;

  const rows: InfoRow[] = [
    { icon: '💰', label: '일당', value: wageLabel(j.wage_per_day), valueClass: 'wage' },
    { icon: '🕖', label: '시간', value: timeLabel(j.start_time, j.end_time) },
    { icon: '🧺', label: '작업', value: workTypeLabel(j.work_type) },
    { icon: '🚐', label: '통근', value: distanceLabel(j.distance_m, j.pickup_required) },
    {
      icon: intensity?.icon ?? '💪',
      label: '강도',
      value: intensity?.label ?? '보통',
    },
    { icon: '📅', label: '지급일', value: payoutLabel(j.payout_day, j.work_date) },
  ];

  return (
    <article
      className="job-card"
      aria-label={buildAriaSentence(rec)}
      tabIndex={0}
    >
      <span className="job-card-rank">
        추천 {rec.rank}{total > 1 ? ` / ${total}` : ''}
      </span>
      <h3 className="job-card-title">{j.title ?? `${workTypeLabel(j.work_type)} 일자리`}</h3>

      {/* 6정보 — 스크린리더는 카드 전체 aria-label 한 문장으로 읽으므로 내부는 숨김 */}
      <ul className="job-info-list" aria-hidden="true">
        {rows.map((r) => (
          <li className="job-info-row" key={r.label}>
            <span className="job-info-icon">{r.icon}</span>
            <span className="job-info-label">{r.label}</span>
            <span className={`job-info-value${r.valueClass ? ` ${r.valueClass}` : ''}`}>
              {r.value}
            </span>
          </li>
        ))}
      </ul>

      {/* 원터치 신청 대형 버튼(풀폭, 64px+) */}
      <button
        type="button"
        className="touch-btn apply-btn"
        onClick={onApply}
        disabled={applying}
        aria-busy={applying}
      >
        <span className="apply-icon" aria-hidden="true">
          ✋
        </span>
        {applying ? '신청 중…' : '이 일 신청하기'}
      </button>
    </article>
  );
}
