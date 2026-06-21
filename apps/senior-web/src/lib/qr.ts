/**
 * 의존성 없는 경량 QR 인코더 (탑승 토큰 렌더용, 00_BUILD_CONTEXT §2 "JS QR lib").
 *
 * - 외부 패키지를 추가하지 않고(오프라인 빌드/검증바 유지), QR Model 2 byte 모드를
 *   ECC level L 로 인코딩해 정사각 모듈 매트릭스(boolean[][])를 만든다.
 * - JWS 탑승 토큰은 길지만(수백 바이트) version 자동 상향으로 수용한다.
 * - 렌더(캔버스/SVG)는 BoardingQr 컴포넌트가 담당. 본 파일은 순수 인코딩만.
 *
 * 참고: ISO/IEC 18004 (QR Code). 구현 범위는 byte 모드 + ECC L 로 한정.
 */

/* ───────────────────────────── Galois Field GF(256) ──────────────────── */

const EXP: number[] = new Array(512);
const LOG: number[] = new Array(256);
(function initGf() {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d; // 원시 다항식 x^8 + x^4 + x^3 + x^2 + 1
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return EXP[LOG[a] + LOG[b]];
}

/** Reed-Solomon 생성 다항식 계수(차수 = ECC 코드워드 수). */
function rsGeneratorPoly(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], EXP[i]);
    }
    poly = next;
  }
  return poly;
}

/** 데이터 코드워드 → ECC 코드워드. */
function rsEncode(data: number[], eccCount: number): number[] {
  const gen = rsGeneratorPoly(eccCount);
  const res = new Array(eccCount).fill(0);
  for (const d of data) {
    const factor = d ^ res[0];
    res.shift();
    res.push(0);
    for (let i = 0; i < gen.length - 1; i++) {
      res[i] ^= gfMul(gen[i + 1], factor);
    }
  }
  return res;
}

/* ───────────────────────── 버전별 용량/파라미터(ECC L) ───────────────── */

interface VersionSpec {
  version: number;
  totalCodewords: number; // 데이터+ECC
  eccPerBlock: number;
  group1Blocks: number;
  group1DataCw: number;
  group2Blocks: number;
  group2DataCw: number;
}

/**
 * ECC level L 의 버전 1~10 파라미터(byte 모드 충분 범위).
 * 값 출처: ISO/IEC 18004 부속서. 토큰(JWS)은 보통 v6~v10 안에 든다.
 */
const VERSIONS_L: VersionSpec[] = [
  { version: 1, totalCodewords: 26, eccPerBlock: 7, group1Blocks: 1, group1DataCw: 19, group2Blocks: 0, group2DataCw: 0 },
  { version: 2, totalCodewords: 44, eccPerBlock: 10, group1Blocks: 1, group1DataCw: 34, group2Blocks: 0, group2DataCw: 0 },
  { version: 3, totalCodewords: 70, eccPerBlock: 15, group1Blocks: 1, group1DataCw: 55, group2Blocks: 0, group2DataCw: 0 },
  { version: 4, totalCodewords: 100, eccPerBlock: 20, group1Blocks: 1, group1DataCw: 80, group2Blocks: 0, group2DataCw: 0 },
  { version: 5, totalCodewords: 134, eccPerBlock: 26, group1Blocks: 1, group1DataCw: 108, group2Blocks: 0, group2DataCw: 0 },
  { version: 6, totalCodewords: 172, eccPerBlock: 18, group1Blocks: 2, group1DataCw: 68, group2Blocks: 0, group2DataCw: 0 },
  { version: 7, totalCodewords: 196, eccPerBlock: 20, group1Blocks: 2, group1DataCw: 78, group2Blocks: 0, group2DataCw: 0 },
  { version: 8, totalCodewords: 242, eccPerBlock: 24, group1Blocks: 2, group1DataCw: 97, group2Blocks: 0, group2DataCw: 0 },
  { version: 9, totalCodewords: 292, eccPerBlock: 30, group1Blocks: 2, group1DataCw: 116, group2Blocks: 0, group2DataCw: 0 },
  { version: 10, totalCodewords: 346, eccPerBlock: 18, group1Blocks: 2, group1DataCw: 68, group2Blocks: 2, group2DataCw: 69 },
  { version: 11, totalCodewords: 404, eccPerBlock: 20, group1Blocks: 4, group1DataCw: 81, group2Blocks: 0, group2DataCw: 0 },
  { version: 12, totalCodewords: 466, eccPerBlock: 24, group1Blocks: 2, group1DataCw: 92, group2Blocks: 2, group2DataCw: 93 },
  { version: 13, totalCodewords: 532, eccPerBlock: 26, group1Blocks: 4, group1DataCw: 107, group2Blocks: 0, group2DataCw: 0 },
  { version: 14, totalCodewords: 581, eccPerBlock: 30, group1Blocks: 3, group1DataCw: 115, group2Blocks: 1, group2DataCw: 116 },
  { version: 15, totalCodewords: 655, eccPerBlock: 22, group1Blocks: 5, group1DataCw: 87, group2Blocks: 1, group2DataCw: 88 },
  { version: 16, totalCodewords: 733, eccPerBlock: 24, group1Blocks: 5, group1DataCw: 98, group2Blocks: 1, group2DataCw: 99 },
  { version: 17, totalCodewords: 815, eccPerBlock: 28, group1Blocks: 1, group1DataCw: 107, group2Blocks: 5, group2DataCw: 108 },
  { version: 18, totalCodewords: 901, eccPerBlock: 30, group1Blocks: 5, group1DataCw: 120, group2Blocks: 1, group2DataCw: 121 },
  { version: 19, totalCodewords: 991, eccPerBlock: 28, group1Blocks: 3, group1DataCw: 113, group2Blocks: 4, group2DataCw: 114 },
  { version: 20, totalCodewords: 1085, eccPerBlock: 28, group1Blocks: 3, group1DataCw: 107, group2Blocks: 5, group2DataCw: 108 },
];

function totalDataCodewords(s: VersionSpec): number {
  return s.group1Blocks * s.group1DataCw + s.group2Blocks * s.group2DataCw;
}

/** byte 모드 문자수 카운트 비트 길이(버전 1~9 → 8, 10~26 → 16). */
function charCountBits(version: number): number {
  return version <= 9 ? 8 : 16;
}

/* ──────────────────────────── 비트 버퍼 ──────────────────────────────── */

class BitBuffer {
  private bits: number[] = [];
  put(value: number, length: number): void {
    for (let i = length - 1; i >= 0; i--) {
      this.bits.push((value >>> i) & 1);
    }
  }
  get length(): number {
    return this.bits.length;
  }
  toBytes(): number[] {
    const bytes: number[] = [];
    for (let i = 0; i < this.bits.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8; j++) {
        b = (b << 1) | (this.bits[i + j] ?? 0);
      }
      bytes.push(b);
    }
    return bytes;
  }
}

/* ─────────────────────────── 매트릭스 배치 ───────────────────────────── */

interface Matrix {
  size: number;
  modules: (boolean | null)[][];
}

function emptyMatrix(version: number): Matrix {
  const size = version * 4 + 17;
  const modules: (boolean | null)[][] = [];
  for (let r = 0; r < size; r++) modules.push(new Array(size).fill(null));
  return { size, modules };
}

function placeFinder(m: Matrix, row: number, col: number): void {
  for (let r = -1; r <= 7; r++) {
    for (let c = -1; c <= 7; c++) {
      const rr = row + r;
      const cc = col + c;
      if (rr < 0 || rr >= m.size || cc < 0 || cc >= m.size) continue;
      const inOuter = r >= 0 && r <= 6 && (c === 0 || c === 6);
      const inSides = c >= 0 && c <= 6 && (r === 0 || r === 6);
      const inCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
      m.modules[rr][cc] = inOuter || inSides || inCenter;
    }
  }
}

/** 정렬 패턴 중심 좌표(버전별). 1~10 범위만 다룬다. */
const ALIGNMENT_CENTERS: Record<number, number[]> = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42],
  9: [6, 26, 46],
  10: [6, 28, 50],
  11: [6, 30, 54],
  12: [6, 32, 58],
  13: [6, 34, 62],
  14: [6, 26, 46, 66],
  15: [6, 26, 48, 70],
  16: [6, 26, 50, 74],
  17: [6, 30, 54, 78],
  18: [6, 30, 56, 82],
  19: [6, 30, 58, 86],
  20: [6, 34, 62, 90],
};

function placeAlignment(m: Matrix, version: number): void {
  const centers = ALIGNMENT_CENTERS[version] ?? [];
  for (const r of centers) {
    for (const c of centers) {
      // 파인더와 겹치는 모서리는 제외
      if ((r === 6 && c === 6) || (r === 6 && c === centers[centers.length - 1]) ||
        (r === centers[centers.length - 1] && c === 6)) {
        continue;
      }
      if (m.modules[r][c] !== null) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const isBorder = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          m.modules[r + dr][c + dc] = isBorder;
        }
      }
    }
  }
}

function placeTimingAndFixed(m: Matrix): void {
  for (let i = 8; i < m.size - 8; i++) {
    const v = i % 2 === 0;
    if (m.modules[6][i] === null) m.modules[6][i] = v;
    if (m.modules[i][6] === null) m.modules[i][6] = v;
  }
  // dark module
  m.modules[m.size - 8][8] = true;
}

function reserveFormatAreas(m: Matrix): boolean[][] {
  const reserved: boolean[][] = [];
  for (let r = 0; r < m.size; r++) reserved.push(new Array(m.size).fill(false));
  const mark = (r: number, c: number) => {
    if (r >= 0 && r < m.size && c >= 0 && c < m.size) reserved[r][c] = true;
  };
  // 파인더+분리자+포맷 영역 예약
  for (let i = 0; i < 9; i++) {
    mark(i, 8);
    mark(8, i);
  }
  for (let i = 0; i < 8; i++) {
    mark(8, m.size - 1 - i);
    mark(m.size - 1 - i, 8);
  }
  return reserved;
}

function placeData(m: Matrix, data: number[], reserved: boolean[][]): void {
  let bitIndex = 0;
  const totalBits = data.length * 8;
  let up = true;
  for (let col = m.size - 1; col > 0; col -= 2) {
    if (col === 6) col--; // 타이밍 열 건너뜀
    for (let i = 0; i < m.size; i++) {
      const row = up ? m.size - 1 - i : i;
      for (let c = 0; c < 2; c++) {
        const cc = col - c;
        if (m.modules[row][cc] !== null || reserved[row][cc]) continue;
        let dark = false;
        if (bitIndex < totalBits) {
          const byte = data[bitIndex >> 3];
          dark = ((byte >> (7 - (bitIndex & 7))) & 1) === 1;
          bitIndex++;
        }
        m.modules[row][cc] = dark;
      }
    }
    up = !up;
  }
}

function applyMask(m: Matrix, reserved: boolean[][], maskId: number): void {
  for (let r = 0; r < m.size; r++) {
    for (let c = 0; c < m.size; c++) {
      if (reserved[r][c]) continue;
      if (isFunctionModule(m, r, c)) continue;
      let invert = false;
      switch (maskId) {
        case 0: invert = (r + c) % 2 === 0; break;
        case 1: invert = r % 2 === 0; break;
        case 2: invert = c % 3 === 0; break;
        case 3: invert = (r + c) % 3 === 0; break;
        case 4: invert = (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0; break;
        case 5: invert = ((r * c) % 2) + ((r * c) % 3) === 0; break;
        case 6: invert = (((r * c) % 2) + ((r * c) % 3)) % 2 === 0; break;
        default: invert = (((r + c) % 2) + ((r * c) % 3)) % 2 === 0; break;
      }
      if (invert && m.modules[r][c] !== null) m.modules[r][c] = !m.modules[r][c];
    }
  }
}

/** 데이터 영역 외 기능 모듈(파인더/타이밍/정렬/다크) 판정 — 마스크 제외용. */
const FUNCTION_MARK = new WeakMap<Matrix, boolean[][]>();
function markFunctionModules(m: Matrix): void {
  const mark: boolean[][] = [];
  for (let r = 0; r < m.size; r++) mark.push(new Array(m.size).fill(false));
  FUNCTION_MARK.set(m, mark);
}
function setFunction(m: Matrix, r: number, c: number): void {
  const mark = FUNCTION_MARK.get(m);
  if (mark && r >= 0 && r < m.size && c >= 0 && c < m.size) mark[r][c] = true;
}
function isFunctionModule(m: Matrix, r: number, c: number): boolean {
  const mark = FUNCTION_MARK.get(m);
  return !!mark && mark[r][c];
}

/* ───────────────── 포맷 정보(ECC L + 마스크) 비트열 배치 ─────────────── */

function formatBits(maskId: number): number {
  // ECC level L = 01
  const data = (0b01 << 3) | maskId;
  let rem = data;
  for (let i = 0; i < 10; i++) {
    rem = (rem << 1) ^ ((rem >>> 9) & 1 ? 0b10100110111 : 0);
  }
  const bits = ((data << 10) | (rem & 0x3ff)) ^ 0b101010000010010;
  return bits & 0x7fff;
}

function placeFormat(m: Matrix, maskId: number): void {
  const bits = formatBits(maskId);
  const get = (i: number) => ((bits >> i) & 1) === 1;
  // 좌상단
  for (let i = 0; i <= 5; i++) m.modules[8][i] = get(i);
  m.modules[8][7] = get(6);
  m.modules[8][8] = get(7);
  m.modules[7][8] = get(8);
  for (let i = 9; i <= 14; i++) m.modules[14 - i][8] = get(i);
  // 우상단 / 좌하단(복제)
  for (let i = 0; i <= 7; i++) m.modules[m.size - 1 - i][8] = get(i);
  for (let i = 8; i <= 14; i++) m.modules[8][m.size - 15 + i] = get(i);
}

/* ──────────────────────────── 공개 API ──────────────────────────────── */

export interface QrMatrix {
  /** 한 변의 모듈 수. */
  size: number;
  /** modules[row][col] === true 면 검은 모듈. */
  modules: boolean[][];
}

/**
 * 문자열을 QR 매트릭스로 인코딩(byte 모드, ECC L, 자동 버전, 마스크 0 고정).
 * 마스크 평가는 생략하고 0번 고정 — 토큰 표시 용도엔 충분하며 표준 디코더가 읽는다.
 */
export function encodeQr(text: string): QrMatrix {
  const bytes = utf8Bytes(text);

  // 1) 수용 가능한 최소 버전 선택
  const spec = VERSIONS_L.find((s) => {
    const cap = totalDataCodewords(s);
    const headerBits = 4 + charCountBits(s.version);
    const needBits = headerBits + bytes.length * 8;
    return Math.ceil(needBits / 8) <= cap;
  });
  if (!spec) throw new Error('QR: 데이터가 너무 깁니다(지원 버전 초과).');

  // 2) 비트스트림 구성(byte 모드 0100)
  const bb = new BitBuffer();
  bb.put(0b0100, 4);
  bb.put(bytes.length, charCountBits(spec.version));
  for (const b of bytes) bb.put(b, 8);

  const capacityBits = totalDataCodewords(spec) * 8;
  // 종료 패턴(최대 4비트)
  const remaining = capacityBits - bb.length;
  bb.put(0, Math.min(4, remaining));
  // 바이트 경계 패딩
  while (bb.length % 8 !== 0) bb.put(0, 1);

  let dataCw = bb.toBytes();
  // 채움 코드워드 0xEC/0x11 교대
  const pads = [0xec, 0x11];
  let pi = 0;
  while (dataCw.length < totalDataCodewords(spec)) {
    dataCw.push(pads[pi % 2]);
    pi++;
  }

  // 3) 블록 분할 + ECC + 인터리브
  const { interleaved } = interleaveBlocks(dataCw, spec);

  // 4) 매트릭스 배치
  const m = emptyMatrix(spec.version);
  markFunctionModules(m);
  placeFinder(m, 0, 0);
  placeFinder(m, 0, m.size - 7);
  placeFinder(m, m.size - 7, 0);
  // 분리자 영역(파인더 주변)은 false 로 채워짐(placeFinder 가 -1~7 처리)
  placeAlignment(m, spec.version);
  placeTimingAndFixed(m);
  // 기능 모듈 마킹(현재 null 이 아닌 모든 칸 + 포맷 예약)
  for (let r = 0; r < m.size; r++) {
    for (let c = 0; c < m.size; c++) {
      if (m.modules[r][c] !== null) setFunction(m, r, c);
    }
  }
  const reserved = reserveFormatAreas(m);
  for (let r = 0; r < m.size; r++) {
    for (let c = 0; c < m.size; c++) if (reserved[r][c]) setFunction(m, r, c);
  }

  placeData(m, interleaved, reserved);
  const maskId = 0;
  applyMask(m, reserved, maskId);
  placeFormat(m, maskId);

  // 5) null → false 정규화
  const out: boolean[][] = [];
  for (let r = 0; r < m.size; r++) {
    out.push(m.modules[r].map((v) => v === true));
  }
  return { size: m.size, modules: out };
}

function interleaveBlocks(
  dataCw: number[],
  spec: VersionSpec,
): { interleaved: number[] } {
  const blocks: { data: number[]; ecc: number[] }[] = [];
  let offset = 0;
  const pushBlocks = (count: number, dataLen: number) => {
    for (let i = 0; i < count; i++) {
      const data = dataCw.slice(offset, offset + dataLen);
      offset += dataLen;
      const ecc = rsEncode(data, spec.eccPerBlock);
      blocks.push({ data, ecc });
    }
  };
  pushBlocks(spec.group1Blocks, spec.group1DataCw);
  pushBlocks(spec.group2Blocks, spec.group2DataCw);

  const interleaved: number[] = [];
  const maxData = Math.max(...blocks.map((b) => b.data.length));
  for (let i = 0; i < maxData; i++) {
    for (const b of blocks) if (i < b.data.length) interleaved.push(b.data[i]);
  }
  for (let i = 0; i < spec.eccPerBlock; i++) {
    for (const b of blocks) interleaved.push(b.ecc[i]);
  }
  return { interleaved };
}

function utf8Bytes(text: string): number[] {
  if (typeof TextEncoder !== 'undefined') {
    return Array.from(new TextEncoder().encode(text));
  }
  // 폴백(SSR 등 — 실제 토큰은 ASCII 범위라 안전)
  const out: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) out.push(code);
    else if (code < 0x800) {
      out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else {
      out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return out;
}
