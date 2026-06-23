import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { MobilityStatus, BoardingMethod } from './enums/mobility.enums';

/**
 * MobilityPlan 도메인 뷰. 라이브 DB 는 좌표를 geography(Point,4326) `pickup_point` 컬럼에 저장하고
 * lat/lng 스칼라가 없으므로(스키마 드리프트), 좌표 R/W 는 raw SQL 로 ST_MakePoint/ST_Y/ST_X 를 사용한다.
 */
export interface PlanRow {
  id: string;
  applicationId: string;
  pickupLat: number;
  pickupLng: number;
  pickupTime: Date | string;
  vehicleRef: string | null;
  routeSeq: number | null;
  status: MobilityStatus;
  arrivedAt: Date | string | null;
}

export interface CreatePlanInput {
  applicationId: string;
  pickupLat: number;
  pickupLng: number;
  pickupTime: Date;
  status: MobilityStatus;
}

export interface CreateBoardingInput {
  mobilityPlanId: string;
  seniorId: string;
  method: BoardingMethod;
  confidence: number;
  eventTime: Date;
  geoLat: number | null;
  geoLng: number | null;
  tokenJti: string | null;
}

const PLAN_SELECT = Prisma.sql`
  id,
  application_id        AS "applicationId",
  ST_Y(pickup_point::geometry) AS "pickupLat",
  ST_X(pickup_point::geometry) AS "pickupLng",
  pickup_time           AS "pickupTime",
  vehicle_ref           AS "vehicleRef",
  route_seq             AS "routeSeq",
  status,
  arrived_at            AS "arrivedAt"
`;

/**
 * MobilityRepository (스키마 드리프트 대응) — mobility_plan / boarding_event 의 geography 컬럼을
 * raw SQL 로 R/W 한다. Prisma 는 Unsupported 컬럼을 default SELECT 에서 제외하므로, 좌표가 필요한
 * 읽기와 모든 INSERT 는 여기서 처리한다. 좌표 표현식: ST_SetSRID(ST_MakePoint(lng, lat),4326)::geography.
 */
@Injectable()
export class MobilityRepository {
  constructor(private readonly prisma: PrismaService) {}

  async createPlan(input: CreatePlanInput): Promise<PlanRow> {
    const rows = (await this.prisma.$queryRaw(Prisma.sql`
      INSERT INTO mobility_plan (application_id, pickup_point, pickup_time, status)
      VALUES (
        ${input.applicationId}::uuid,
        ST_SetSRID(ST_MakePoint(${input.pickupLng}, ${input.pickupLat}), 4326)::geography,
        ${input.pickupTime},
        ${input.status}::"MobilityStatus"
      )
      RETURNING ${PLAN_SELECT}
    `)) as PlanRow[];
    return rows[0];
  }

  async findPlanByApplicationId(applicationId: string): Promise<PlanRow | null> {
    const rows = (await this.prisma.$queryRaw(Prisma.sql`
      SELECT ${PLAN_SELECT} FROM mobility_plan WHERE application_id = ${applicationId}::uuid LIMIT 1
    `)) as PlanRow[];
    return rows[0] ?? null;
  }

  async findPlanById(id: string): Promise<PlanRow | null> {
    const rows = (await this.prisma.$queryRaw(Prisma.sql`
      SELECT ${PLAN_SELECT} FROM mobility_plan WHERE id = ${id}::uuid LIMIT 1
    `)) as PlanRow[];
    return rows[0] ?? null;
  }
}

/**
 * BoardingRepository — boarding_event INSERT(geo geography). token_jti UNIQUE 위반 시
 * raw 쿼리는 PrismaClientKnownRequestError(code 'P2010', meta.code '23505') 를 던지므로,
 * 호출부(서비스)의 isUniqueViolation 가 이를 409 로 매핑한다. 여기서는 잡지 않고 전파한다.
 */
@Injectable()
export class BoardingRepository {
  constructor(private readonly prisma: PrismaService) {}

  async createBoardingEvent(
    input: CreateBoardingInput,
  ): Promise<{ id: string; eventTime: Date | string }> {
    const hasGeo = input.geoLat != null && input.geoLng != null;
    const geoExpr = hasGeo
      ? Prisma.sql`ST_SetSRID(ST_MakePoint(${input.geoLng}, ${input.geoLat}), 4326)::geography`
      : Prisma.sql`NULL`;
    const rows = (await this.prisma.$queryRaw(Prisma.sql`
      INSERT INTO boarding_event (mobility_plan_id, senior_id, method, confidence, event_time, geo, token_jti)
      VALUES (
        ${input.mobilityPlanId}::uuid,
        ${input.seniorId}::uuid,
        ${input.method}::"BoardingMethod",
        ${input.confidence},
        ${input.eventTime},
        ${geoExpr},
        ${input.tokenJti}
      )
      RETURNING id, event_time AS "eventTime"
    `)) as { id: string; eventTime: Date | string }[];
    return rows[0];
  }
}
