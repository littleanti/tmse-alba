/**
 * OpenTelemetry 초기화 (03_IMPL §M0.7).
 *
 * 이 파일은 main.ts 보다 "먼저" 로드되어야 자동 계측이 동작한다.
 *   - dev      : 빌드 후 `node -r ./dist/instrumentation.js dist/main.js`
 *   - dev(watch): `nest start --watch -e "node -r ./src/instrumentation.ts"`
 * exporter 분기:
 *   - dev            : ConsoleSpanExporter (콘솔)
 *   - staging/prod   : OTLPTraceExporter (collector, OTEL_EXPORTER_OTLP_ENDPOINT)
 */
import { NodeSDK } from '@opentelemetry/sdk-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { ConsoleSpanExporter, SpanExporter } from '@opentelemetry/sdk-trace-node';
import { Resource } from '@opentelemetry/resources';
import { ATTR_SERVICE_NAME, ATTR_SERVICE_VERSION } from '@opentelemetry/semantic-conventions';

const isProdLike = process.env.NODE_ENV === 'production' || process.env.NODE_ENV === 'staging';

const traceExporter: SpanExporter =
  isProdLike && process.env.OTEL_EXPORTER_OTLP_ENDPOINT
    ? new OTLPTraceExporter({ url: process.env.OTEL_EXPORTER_OTLP_ENDPOINT })
    : new ConsoleSpanExporter();

const sdk = new NodeSDK({
  resource: new Resource({
    [ATTR_SERVICE_NAME]: 'tmse-backend',
    [ATTR_SERVICE_VERSION]: process.env.APP_VERSION ?? '3.0.0',
  }),
  traceExporter,
  instrumentations: [getNodeAutoInstrumentations()],
});

sdk.start();

process.on('SIGTERM', () => {
  void sdk.shutdown().finally(() => process.exit(0));
});
