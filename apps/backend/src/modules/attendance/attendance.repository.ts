import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { AttendanceMethod, AttendanceType } from '../mobility/enums/mobility.enums';

/**
 * AttendanceEvent 도메인 뷰. 라이브 DB 는 좌표를 geography `geo` 컬럼에 저장하고 lat/lng 스칼라가
 * 없으므로(스키마 드리프트), 좌표 R/W 는 raw SQL 로 ST_MakePoint/ST_Y/ST_X 를 사용한다.
 */
export interface AttendanceRow {
  id: string;
  applicationId: string;
  type: AttendanceType;
  method: AttendanceMethod;
  confidence: unknown;
  eventTime: Date | string;
  geoLat: number | null;
  geoLng: number | null;
}

export interface CreateAttendanceInput {
  applicationId: string;
  type: AttendanceType;
  method: AttendanceMethod;
  confidence: number;
  eventTime: Date;
  geoLat: number | null;
  geoLng: number | null;
  actorId: string | null;
}

/**
 * AttendanceRepository (스키마 드리프트 대응) — attendance_event 의 geography `geo` 컬럼을 raw SQL 로
 * R/W 한다. Prisma 는 Unsupported 컬럼을 default SELECT 에서 제외하므로 모든 INSERT 와 좌표가 필요한
 * 읽기(collectSignals)는 여기서 처리한다. employer_confirm 존재 확인은 좌표가 불필요하므로 Prisma 유지 가능.
 */
@Injectable()
export class AttendanceRepository {
  constructor(private readonly prisma: PrismaService) {}

  async createEvent(input: CreateAttendanceInput): Promise<{ id: string }> {
    const hasGeo = input.geoLat != null && input.geoLng != null;
    const geoExpr = hasGeo
      ? Prisma.sql`ST_SetSRID(ST_MakePoint(${input.geoLng}, ${input.geoLat}), 4326)::geography`
      : Prisma.sql`NULL`;
    const rows = (await this.prisma.$queryRaw(Prisma.sql`
      INSERT INTO attendance_event (application_id, type, method, confidence, event_time, geo, actor_id)
      VALUES (
        ${input.applicationId}::uuid,
        ${input.type}::"AttendanceType",
        ${input.method}::"AttendanceMethod",
        ${input.confidence},
        ${input.eventTime},
        ${geoExpr},
        ${input.actorId}::uuid
      )
      RETURNING id
    `)) as { id: string }[];
    return rows[0];
  }

  async findFirstEmployerConfirm(applicationId: string): Promise<{ id: string } | null> {
    const row = (await this.prisma.attendanceEvent.findFirst({
      where: { applicationId, method: 'employer_confirm' },
    })) as { id: string } | null;
    return row ? { id: row.id } : null;
  }

  async findEventsByApplication(applicationId: string): Promise<AttendanceRow[]> {
    const rows = (await this.prisma.$queryRaw(Prisma.sql`
      SELECT
        id,
        application_id        AS "applicationId",
        type,
        method,
        confidence,
        event_time            AS "eventTime",
        ST_Y(geo::geometry)   AS "geoLat",
        ST_X(geo::geometry)   AS "geoLng"
      FROM attendance_event
      WHERE application_id = ${applicationId}::uuid
      ORDER BY event_time ASC
    `)) as AttendanceRow[];
    return rows;
  }
}
