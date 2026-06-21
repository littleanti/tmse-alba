/**
 * MetricsExporterPort (03_IMPL §M9.6 ports) — OTel Meter 추상화.
 * 실 운영은 @opentelemetry/api Meter 를 주입하고, 테스트는 인메모리 스텁으로 카운터 변화를 검증한다.
 * 비즈니스 계측 코드(MetricsService)는 익스포터 교체와 무관하게 동일하다(§M9.11).
 */
export const METRICS_EXPORTER_PORT = Symbol('METRICS_EXPORTER_PORT');

export interface MetricsExporterPort {
  /** 누적 카운터 증가(label 차원 포함). */
  addCounter(name: string, value: number, labels?: Record<string, string>): void;
  /** 게이지 관측값 기록(파생 비율 등). */
  recordGauge(name: string, value: number, labels?: Record<string, string>): void;
}
