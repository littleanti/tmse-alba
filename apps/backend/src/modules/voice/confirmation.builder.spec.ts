import { buildConfirmation, MAX_CONFIRMATION_QUESTIONS } from './confirmation.builder';
import { emptySlots } from './nlu/slots.types';

describe('buildConfirmation (M3.8 큰 글씨 재확인 계약)', () => {
  it('작업종류 누락 시 workType 질문을 생성한다', () => {
    const slots = emptySlots();
    slots.dateTime.relativeDay = 'tomorrow';
    slots.distance.preference = 'near';
    const c = buildConfirmation(slots);
    expect(c.questions[0].slot).toBe('workType');
    expect(c.questions.length).toBe(1);
  });

  it('작업/날짜 모두 누락 시 두 질문(최대 2개)을 생성한다', () => {
    const c = buildConfirmation(emptySlots());
    expect(c.questions.length).toBe(MAX_CONFIRMATION_QUESTIONS);
    expect(c.questions.map((q) => q.slot)).toEqual(['workType', 'dateTime.relativeDay']);
  });

  it('각 choice 는 value/label/iconRef 를 항상 포함한다', () => {
    const c = buildConfirmation(emptySlots());
    for (const q of c.questions) {
      expect(q.choices.length).toBeGreaterThan(0);
      for (const choice of q.choices) {
        expect(choice.value).toBeTruthy();
        expect(choice.label).toBeTruthy();
        expect(choice.iconRef).toBeTruthy();
      }
    }
  });

  it('ttsPrompt 를 항상 포함한다', () => {
    const c = buildConfirmation(emptySlots());
    expect(typeof c.ttsPrompt).toBe('string');
    expect(c.ttsPrompt.length).toBeGreaterThan(0);
  });

  it('질문은 최대 2개로 제한된다(인지 부하 최소화)', () => {
    const c = buildConfirmation(emptySlots()); // 작업/날짜/거리 모두 비었어도
    expect(c.questions.length).toBeLessThanOrEqual(MAX_CONFIRMATION_QUESTIONS);
  });
});
