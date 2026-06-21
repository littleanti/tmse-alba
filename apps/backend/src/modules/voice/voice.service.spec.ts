import { BadRequestException, NotFoundException } from '@nestjs/common';
import { VoiceService } from './voice.service';
import { RuleBasedNluProvider } from './nlu/rule-based-nlu.provider';
import type { SeniorProfilePort } from './senior-profile.port';
import type { CreateVoiceIntentDto } from './dto/create-voice-intent.dto';
import type { NluContext } from './nlu/nlu.provider';

const USER_ID = '11111111-1111-1111-1111-111111111111';
const INTENT_ID = '22222222-2222-2222-2222-222222222222';
const OTHER_USER_ID = '33333333-3333-3333-3333-333333333333';

const EMPTY_CTX: NluContext = {
  homeLat: null,
  homeLng: null,
  preferredTimeWindows: [],
  avoidWorkTypes: [],
};

const auditMock = { record: jest.fn(async () => undefined) };
const profilesMock: SeniorProfilePort = { loadNluContext: jest.fn(async () => EMPTY_CTX) };

/** Prisma 모킹: 인메모리 voiceIntent create/update/findFirst. */
function makePrisma(opts: { existing?: Record<string, unknown> | null } = {}) {
  const store = new Map<string, Record<string, unknown>>();
  if (opts.existing) store.set(opts.existing.id as string, opts.existing);
  return {
    _store: store,
    voiceIntent: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: INTENT_ID,
          createdAt: new Date('2026-06-21T00:00:00Z'),
          audioRef: null,
          ...data,
        };
        store.set(row.id as string, row);
        return row;
      }),
      findFirst: jest.fn(async ({ where }: { where: { id: string; userId: string } }) => {
        const row = store.get(where.id);
        if (!row) return null;
        if (row.userId !== where.userId) return null;
        return row;
      }),
      update: jest.fn(
        async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const row = { ...(store.get(where.id) as Record<string, unknown>), ...data };
          store.set(where.id, row);
          return row;
        },
      ),
    },
  };
}

function makeService(prisma: ReturnType<typeof makePrisma>) {
  return new VoiceService(
    prisma as never,
    auditMock as never,
    new RuleBasedNluProvider(),
    profilesMock,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('VoiceService.parseVoice (M3.6)', () => {
  it('데모 발화: 5슬롯 추출 + needsConfirmation=false (confidence >= 0.7)', async () => {
    const prisma = makePrisma();
    const svc = makeService(prisma);
    const res = await svc.parseVoice(USER_ID, {
      rawText: '내일 오전에 가까운 사과 따기 찾아줘',
    } as CreateVoiceIntentDto);

    expect(res.intentType).toBe('job_search');
    expect(res.needsConfirmation).toBe(false);
    expect(res.confidence).toBeGreaterThanOrEqual(0.7);
    expect(res.slots.dateTime.relativeDay).toBe('tomorrow');
    expect(res.slots.dateTime.timeOfDay).toBe('morning');
    expect(res.slots.distance.preference).toBe('near');
    expect(res.slots.workType.code).toBe('harvest');
    expect(res.slots.workType.crop).toBe('apple');
    expect(res.confirmation).toBeUndefined();
  });

  it('사투리 발화도 정규화 후 동일 5슬롯을 추출한다', async () => {
    const svc = makeService(makePrisma());
    const res = await svc.parseVoice(USER_ID, {
      rawText: '낼 아적에 가찹은 사과 따기 좀 찾아주이소',
    } as CreateVoiceIntentDto);
    expect(res.needsConfirmation).toBe(false);
    expect(res.slots.workType.code).toBe('harvest');
    expect(res.slots.workType.crop).toBe('apple');
    expect(res.slots.dateTime.timeOfDay).toBe('morning');
  });

  it('잡음/모호 발화(작업 누락): needsConfirmation=true + workType 질문', async () => {
    const svc = makeService(makePrisma());
    const res = await svc.parseVoice(USER_ID, {
      rawText: '가까운 일 찾아줘',
    } as CreateVoiceIntentDto);
    expect(res.needsConfirmation).toBe(true);
    expect(res.confidence).toBeLessThan(0.7);
    expect(res.confirmation).toBeDefined();
    expect(res.confirmation?.questions.some((q) => q.slot === 'workType')).toBe(true);
  });

  it('미인식 발화 → unknown + confidence <= 0.2', async () => {
    const svc = makeService(makePrisma());
    const res = await svc.parseVoice(USER_ID, {
      rawText: '오늘 날씨 어때',
    } as CreateVoiceIntentDto);
    expect(res.intentType).toBe('unknown');
    expect(res.confidence).toBeLessThanOrEqual(0.2);
  });

  it('rawText 누락/공백은 400', async () => {
    const svc = makeService(makePrisma());
    await expect(
      svc.parseVoice(USER_ID, { rawText: '   ' } as CreateVoiceIntentDto),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('음성 비저장: audioConsent 미지정 시 audio_stored=false, audio_ref=null', async () => {
    const prisma = makePrisma();
    const svc = makeService(prisma);
    await svc.parseVoice(USER_ID, { rawText: '내일 사과 따기' } as CreateVoiceIntentDto);
    const createArg = prisma.voiceIntent.create.mock.calls[0][0].data;
    expect(createArg.audioStored).toBe(false);
    expect(createArg.audioRef).toBeNull();
    // raw_text(STT 텍스트)만 저장됨
    expect(createArg.rawText).toBe('내일 사과 따기');
  });

  it('audioConsent=true 면 audio_stored=true 이나 audio_ref 는 여전히 null(별도 파이프라인)', async () => {
    const prisma = makePrisma();
    const svc = makeService(prisma);
    await svc.parseVoice(USER_ID, {
      rawText: '내일 사과 따기',
      audioConsent: true,
    } as CreateVoiceIntentDto);
    const createArg = prisma.voiceIntent.create.mock.calls[0][0].data;
    expect(createArg.audioStored).toBe(true);
    expect(createArg.audioRef).toBeNull();
  });

  it('생성 시 audit 이벤트 훅을 남기되 원문은 포함하지 않는다', async () => {
    const svc = makeService(makePrisma());
    await svc.parseVoice(USER_ID, { rawText: '내일 사과 따기' } as CreateVoiceIntentDto);
    expect(auditMock.record).toHaveBeenCalledWith(
      'voice.intent.created',
      'voice_intent',
      INTENT_ID,
      expect.objectContaining({ rawTextLen: expect.any(Number) }),
      USER_ID,
    );
    const payload = auditMock.record.mock.calls[0][3] as Record<string, unknown>;
    expect(JSON.stringify(payload)).not.toContain('사과');
  });
});

describe('VoiceService.parseVoice 재확인 확정 경로 (M3.6/M3.8)', () => {
  function priorRow(over: Record<string, unknown> = {}) {
    return {
      id: INTENT_ID,
      userId: USER_ID,
      rawText: '가까운 일 찾아줘',
      intentType: 'job_search',
      extractedSlotsJson: {
        dateTime: { relativeDay: null, weekday: null, timeOfDay: null, matchedTokens: [] },
        workType: { code: null, crop: null, matchedTokens: [] },
        distance: { preference: 'near', matchedTokens: ['가까운'] },
        workIntensity: { posture: null, noHeavyLoad: false, matchedTokens: [] },
        payoutPreference: { timing: null, method: null, matchedTokens: [] },
      },
      confidence: 0.2,
      needsConfirmation: true,
      nluProvider: 'rule_based',
      audioStored: false,
      audioRef: null,
      createdAt: new Date('2026-06-21T00:00:00Z'),
      ...over,
    };
  }

  it('resolvedSlots 머지 → confidence=1.0, needsConfirmation=false, 동일 id 갱신', async () => {
    const prisma = makePrisma({ existing: priorRow() });
    const svc = makeService(prisma);
    const res = await svc.parseVoice(USER_ID, {
      rawText: '가까운 일 찾아줘',
      confirmIntentId: INTENT_ID,
      resolvedSlots: { workType: { code: 'harvest' }, dateTime: { relativeDay: 'tomorrow' } },
    } as CreateVoiceIntentDto);

    expect(res.id).toBe(INTENT_ID);
    expect(res.confidence).toBe(1);
    expect(res.needsConfirmation).toBe(false);
    expect(res.slots.workType.code).toBe('harvest');
    expect(res.slots.dateTime.relativeDay).toBe('tomorrow');
    expect(res.slots.distance.preference).toBe('near'); // 기존값 보존
  });

  it('남의 의도 id(confirmIntentId) 는 404', async () => {
    const prisma = makePrisma({ existing: priorRow({ userId: OTHER_USER_ID }) });
    const svc = makeService(prisma);
    await expect(
      svc.parseVoice(USER_ID, {
        rawText: 'x',
        confirmIntentId: INTENT_ID,
        resolvedSlots: { workType: { code: 'harvest' } },
      } as CreateVoiceIntentDto),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('resolvedSlots 누락 시 400', async () => {
    const prisma = makePrisma({ existing: priorRow() });
    const svc = makeService(prisma);
    await expect(
      svc.parseVoice(USER_ID, {
        rawText: 'x',
        confirmIntentId: INTENT_ID,
      } as CreateVoiceIntentDto),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
