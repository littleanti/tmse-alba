import { Module } from '@nestjs/common';
import { VoiceController } from './voice.controller';
import { VoiceService } from './voice.service';
import { NLU_PROVIDER } from './nlu/nlu.provider';
import { RuleBasedNluProvider } from './nlu/rule-based-nlu.provider';
import { STT_PROVIDER } from './speech/stt.provider';
import { TTS_PROVIDER } from './speech/tts.provider';
import { NoOpSttProvider } from './speech/noop-stt.provider';
import { NoOpTtsProvider } from './speech/noop-tts.provider';
import { SENIOR_PROFILE_PORT, PrismaSeniorProfilePort } from './senior-profile.port';

/**
 * VoiceModule — Voice/NLU (M3, 03_IMPL §M3.5).
 *
 * 외부 의존성은 Port + DI 토큰으로 주입(00_BUILD_CONTEXT §4):
 * - NLU_PROVIDER  → RuleBasedNluProvider (사전+정규식; 실연동 시 Cloud NLU 교체)
 * - STT_PROVIDER  → NoOpSttProvider (앱 온디바이스 STT 우선; Cloud 폴백 격리)
 * - TTS_PROVIDER  → NoOpTtsProvider (앱 온디바이스 TTS 우선; Cloud 폴백 격리)
 * - SENIOR_PROFILE_PORT → PrismaSeniorProfilePort (M1 SeniorProfile read-only)
 *
 * PrismaService(글로벌 PrismaModule), AuditService(@Global AuditModule), JwtService(global)는 그대로 주입.
 */
@Module({
  controllers: [VoiceController],
  providers: [
    VoiceService,
    { provide: NLU_PROVIDER, useClass: RuleBasedNluProvider },
    { provide: STT_PROVIDER, useClass: NoOpSttProvider },
    { provide: TTS_PROVIDER, useClass: NoOpTtsProvider },
    { provide: SENIOR_PROFILE_PORT, useClass: PrismaSeniorProfilePort },
  ],
  exports: [VoiceService],
})
export class VoiceModule {}
