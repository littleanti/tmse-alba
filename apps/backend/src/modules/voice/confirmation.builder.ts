/**
 * 재확인 페이로드 빌더 (03_IMPL §M3.8) — confidence < threshold 시 큰 글씨 선택지 계약.
 * 비어 있는 핵심 슬롯(workType → dateTime.relativeDay 순)에 대해 질문을 생성한다.
 * 계약 규칙: 질문은 최대 2개(시니어 인지 부하 최소화). 각 choice 는 value/label/iconRef 를 항상 포함.
 * 순수 함수 — Provider/DB 와 무관하게 고정된 서버/클라이언트 계약.
 */
import type { ExtractedSlots } from './nlu/slots.types';

export interface ConfirmationChoice {
  value: string;
  label: string;
  iconRef: string;
}

export interface ConfirmationQuestion {
  slot: string; // 'workType' | 'dateTime.relativeDay' | ...
  questionText: string;
  choices: ConfirmationChoice[];
}

export interface ConfirmationPayload {
  ttsPrompt: string;
  questions: ConfirmationQuestion[];
}

export const MAX_CONFIRMATION_QUESTIONS = 2;

const WORK_TYPE_QUESTION: ConfirmationQuestion = {
  slot: 'workType',
  questionText: '무슨 일을 찾으세요?',
  choices: [
    { value: 'harvest', label: '수확 (따기)', iconRef: 'ic_harvest' },
    { value: 'sorting', label: '선별 (고르기)', iconRef: 'ic_sorting' },
    { value: 'packing', label: '포장 (담기)', iconRef: 'ic_packing' },
  ],
};

const RELATIVE_DAY_QUESTION: ConfirmationQuestion = {
  slot: 'dateTime.relativeDay',
  questionText: '언제 가시겠어요?',
  choices: [
    { value: 'today', label: '오늘', iconRef: 'ic_today' },
    { value: 'tomorrow', label: '내일', iconRef: 'ic_tomorrow' },
  ],
};

const DISTANCE_QUESTION: ConfirmationQuestion = {
  slot: 'distance.preference',
  questionText: '어디로 가시겠어요?',
  choices: [
    { value: 'near', label: '가까운 곳', iconRef: 'ic_near' },
    { value: 'pickup_required', label: '차로 데리러 오는 곳', iconRef: 'ic_pickup' },
  ],
};

/**
 * 비어 있는 핵심 슬롯 기준으로 재확인 질문을 생성한다(최대 2개).
 * 우선순위: 작업종류 → 날짜 → 거리. 모두 채워졌으면 빈 질문(needsConfirmation 은 호출부 임계값이 결정).
 */
export function buildConfirmation(slots: ExtractedSlots): ConfirmationPayload {
  const questions: ConfirmationQuestion[] = [];

  if (!slots.workType.code) questions.push(WORK_TYPE_QUESTION);
  if (!slots.dateTime.relativeDay && !slots.dateTime.weekday && !slots.dateTime.timeOfDay) {
    questions.push(RELATIVE_DAY_QUESTION);
  }
  if (questions.length < MAX_CONFIRMATION_QUESTIONS && !slots.distance.preference) {
    questions.push(DISTANCE_QUESTION);
  }

  return {
    ttsPrompt: '어떤 일을 찾으시는지 골라 주세요.',
    questions: questions.slice(0, MAX_CONFIRMATION_QUESTIONS),
  };
}
