import { Injectable } from '@nestjs/common';
import type { MetricsExporterPort } from '../ports/metrics-exporter.port';

/**
 * InMemoryMetricsExporterAdapter (03_IMPL §M9.10 테스트 하네스) — 카운터/게이지를 메모리에 누적.
 * 강제 실패/성공 주입 시 지표 변화(T-12)를 결정적으로 단언하기 위한 구현.
 */
@Injectable()
export class InMemoryMetricsExporterAdapter implements MetricsExporterPort {
  readonly counters = new Map<string, number>();
  readonly gauges = new Map<string, number>();

  addCounter(name: string, value: number, labels: Record<string, string> = {}): void {
    const key = withLabels(name, labels);
    this.counters.set(key, (this.counters.get(key) ?? 0) + value);
  }

  recordGauge(name: string, value: number, labels: Record<string, string> = {}): void {
    this.gauges.set(withLabels(name, labels), value);
  }

  /** name(+선택 labels) 으로 누적 카운터 합을 조회(테스트 편의). */
  counterTotal(name: string): number {
    let sum = 0;
    for (const [k, v] of this.counters.entries()) {
      if (k === name || k.startsWith(`${name}{`)) sum += v;
    }
    return sum;
  }

  gauge(name: string, labels: Record<string, string> = {}): number | undefined {
    return this.gauges.get(withLabels(name, labels));
  }

  reset(): void {
    this.counters.clear();
    this.gauges.clear();
  }
}

function withLabels(name: string, labels: Record<string, string>): string {
  const keys = Object.keys(labels).sort();
  if (keys.length === 0) return name;
  return `${name}{${keys.map((k) => `${k}=${labels[k]}`).join(',')}}`;
}
