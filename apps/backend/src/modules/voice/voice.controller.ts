import { Body, Controller, HttpCode, Post, UnauthorizedException } from '@nestjs/common';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { VoiceService } from './voice.service';
import { CreateVoiceIntentDto } from './dto/create-voice-intent.dto';

/**
 * /v3/voice 컨트롤러 (03_IMPL §M3.4).
 * RBAC: Senior(본인) + System(내부 호출). Employer/AgencyAdmin 은 RolesGuard 가 403.
 * user_id 는 JWT 토큰에서 도출(요청 바디로 위조 불가).
 */
@Controller('voice')
export class VoiceController {
  constructor(private readonly voice: VoiceService) {}

  /**
   * POST /v3/voice/intents — STT 텍스트 → 의도/슬롯/신뢰도.
   * confidence < threshold 면 needsConfirmation + confirmation 페이로드 반환.
   * confirmIntentId + resolvedSlots 면 같은 id 갱신(재확인 확정).
   */
  @Post('intents')
  @HttpCode(200)
  @Roles('senior', 'system')
  async createIntent(
    @CurrentUser() user: AuthUser | undefined,
    @Body() dto: CreateVoiceIntentDto,
  ) {
    if (!user) throw new UnauthorizedException();
    return this.voice.parseVoice(user.id, dto);
  }
}
