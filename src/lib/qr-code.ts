/**
 * Компактный QR (byte mode, ECC L, версии 1–4).
 * Достаточно для URL платформы в колонтитуле счёта/акта.
 */

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);

(function initGf() {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) EXP[i] = EXP[i - 255];
})();

function gfMul(a: number, b: number) {
  if (!a || !b) return 0;
  return EXP[LOG[a] + LOG[b]];
}

function rsGenerator(ecCount: number) {
  let poly = [1];
  for (let i = 0; i < ecCount; i += 1) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= gfMul(poly[j], EXP[i]);
      next[j + 1] ^= poly[j];
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data: number[], ecCount: number) {
  const gen = rsGenerator(ecCount);
  const ecc = new Array(ecCount).fill(0);
  for (const byte of data) {
    const factor = byte ^ ecc[0];
    ecc.shift();
    ecc.push(0);
    if (!factor) continue;
    for (let i = 0; i < gen.length - 1; i += 1) {
      ecc[i] ^= gfMul(gen[i + 1], factor);
    }
  }
  return ecc;
}

/** Версия → размер, число data-codewords ECC L, EC-codewords, alignment, remainder bits. */
const VERSIONS_L = [
  { version: 1, size: 21, data: 19, ec: 7, align: [] as number[], remainder: 0 },
  { version: 2, size: 25, data: 34, ec: 10, align: [18], remainder: 7 },
  { version: 3, size: 29, data: 55, ec: 15, align: [22], remainder: 7 },
  { version: 4, size: 33, data: 80, ec: 20, align: [26], remainder: 7 },
];

function pickVersion(byteLen: number) {
  for (const spec of VERSIONS_L) {
    // 4 mode + 8 count + 8*bytes + 4 terminator, округление до байта
    const needed = Math.ceil((4 + 8 + byteLen * 8 + 4) / 8);
    if (needed <= spec.data) return spec;
  }
  return null;
}

class BitBuf {
  bits: number[] = [];
  put(value: number, len: number) {
    for (let i = len - 1; i >= 0; i -= 1) this.bits.push((value >>> i) & 1);
  }
  toBytes() {
    const out: number[] = [];
    for (let i = 0; i < this.bits.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8; j += 1) b = (b << 1) | (this.bits[i + j] || 0);
      out.push(b);
    }
    return out;
  }
}

function placeFinder(grid: number[][], row: number, col: number) {
  for (let r = -1; r <= 7; r += 1) {
    for (let c = -1; c <= 7; c += 1) {
      const rr = row + r;
      const cc = col + c;
      if (rr < 0 || cc < 0 || rr >= grid.length || cc >= grid.length) continue;
      const in7 = r >= 0 && r <= 6 && c >= 0 && c <= 6;
      const ring = r === 0 || r === 6 || c === 0 || c === 6;
      const core = r >= 2 && r <= 4 && c >= 2 && c <= 4;
      grid[rr][cc] = in7 && (ring || core) ? 1 : 0;
    }
  }
}

function placeAlignment(grid: number[][], row: number, col: number) {
  for (let r = -2; r <= 2; r += 1) {
    for (let c = -2; c <= 2; c += 1) {
      const ring = r === -2 || r === 2 || c === -2 || c === 2;
      const core = r === 0 && c === 0;
      grid[row + r][col + c] = ring || core ? 1 : 0;
    }
  }
}

function maskBit(mask: number, row: number, col: number) {
  switch (mask) {
    case 0:
      return (row + col) % 2 === 0;
    case 1:
      return row % 2 === 0;
    case 2:
      return col % 3 === 0;
    case 3:
      return (row + col) % 3 === 0;
    case 4:
      return (Math.floor(row / 2) + Math.floor(col / 3)) % 2 === 0;
    case 5:
      return ((row * col) % 2) + ((row * col) % 3) === 0;
    case 6:
      return (((row * col) % 2) + ((row * col) % 3)) % 2 === 0;
    default:
      return (((row + col) % 2) + ((row * col) % 3)) % 2 === 0;
  }
}

function formatBits(mask: number) {
  // ECC L = 01
  const data = (0b01 << 3) | mask;
  let rem = data << 10;
  for (let i = 14; i >= 10; i -= 1) {
    if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function placeFormat(grid: number[][], bits: number) {
  const size = grid.length;
  const bit = (i: number) => (bits >>> i) & 1;
  for (let i = 0; i <= 5; i += 1) grid[i][8] = bit(i);
  grid[7][8] = bit(6);
  grid[8][8] = bit(7);
  grid[8][7] = bit(8);
  for (let i = 9; i < 15; i += 1) grid[8][14 - i] = bit(i);
  for (let i = 0; i < 8; i += 1) grid[8][size - 1 - i] = bit(i);
  for (let i = 8; i < 15; i += 1) grid[size - 15 + i][8] = bit(i);
  grid[size - 8][8] = 1;
}

function penalty(grid: number[][]) {
  const size = grid.length;
  let score = 0;
  const runScore = (run: number) => (run >= 5 ? 3 + (run - 5) : 0);

  for (let r = 0; r < size; r += 1) {
    let run = 1;
    for (let c = 1; c < size; c += 1) {
      if (grid[r][c] === grid[r][c - 1]) run += 1;
      else {
        score += runScore(run);
        run = 1;
      }
    }
    score += runScore(run);
  }
  for (let c = 0; c < size; c += 1) {
    let run = 1;
    for (let r = 1; r < size; r += 1) {
      if (grid[r][c] === grid[r - 1][c]) run += 1;
      else {
        score += runScore(run);
        run = 1;
      }
    }
    score += runScore(run);
  }
  for (let r = 0; r < size - 1; r += 1) {
    for (let c = 0; c < size - 1; c += 1) {
      const v = grid[r][c];
      if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) score += 3;
    }
  }
  const finder = [1, 0, 1, 1, 1, 0, 1];
  const isFinder = (seq: number[], at: number) => finder.every((b, i) => seq[at + i] === b);
  for (let r = 0; r < size; r += 1) {
    const row = grid[r];
    for (let c = 0; c <= size - 7; c += 1) {
      if (isFinder(row, c)) {
        const left = c >= 4 && row.slice(c - 4, c).every((b) => b === 0);
        const right = c + 11 <= size && row.slice(c + 7, c + 11).every((b) => b === 0);
        if (left || right) score += 40;
      }
    }
  }
  for (let c = 0; c < size; c += 1) {
    const col = grid.map((row) => row[c]);
    for (let r = 0; r <= size - 7; r += 1) {
      if (isFinder(col, r)) {
        const up = r >= 4 && col.slice(r - 4, r).every((b) => b === 0);
        const down = r + 11 <= size && col.slice(r + 7, r + 11).every((b) => b === 0);
        if (up || down) score += 40;
      }
    }
  }
  let dark = 0;
  for (const row of grid) for (const cell of row) dark += cell;
  const percent = (dark * 100) / (size * size);
  score += Math.floor(Math.abs(percent - 50) / 5) * 10;
  return score;
}

function buildFunctionGrid(size: number, align: number[]) {
  const grid = Array.from({ length: size }, () => new Array<number>(size).fill(-1));
  placeFinder(grid, 0, 0);
  placeFinder(grid, 0, size - 7);
  placeFinder(grid, size - 7, 0);
  for (let i = 8; i < size - 8; i += 1) {
    grid[6][i] = i % 2 === 0 ? 1 : 0;
    grid[i][6] = i % 2 === 0 ? 1 : 0;
  }
  for (const a of align) {
    if (a <= 8 && a <= 8) continue;
    placeAlignment(grid, a, a);
  }
  // Резерв под format info
  for (let i = 0; i < 9; i += 1) {
    if (grid[8][i] < 0) grid[8][i] = 0;
    if (grid[i][8] < 0) grid[i][8] = 0;
  }
  for (let i = 0; i < 8; i += 1) {
    if (grid[8][size - 1 - i] < 0) grid[8][size - 1 - i] = 0;
    if (grid[size - 1 - i][8] < 0) grid[size - 1 - i][8] = 0;
  }
  return grid;
}

function placeData(base: number[][], bits: number[], mask: number, align: number[]) {
  const size = base.length;
  const grid = base.map((row) => row.slice());
  let bi = 0;
  let dir = -1;
  let row = size - 1;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col -= 1;
    for (;;) {
      for (const c of [col, col - 1]) {
        if (grid[row][c] !== -1) continue;
        const bit = bits[bi] || 0;
        bi += 1;
        const masked = maskBit(mask, row, c) ? bit ^ 1 : bit;
        grid[row][c] = masked;
      }
      row += dir;
      if (row < 0 || row >= size) {
        dir = -dir;
        row += dir;
        break;
      }
    }
  }
  // Незаполненные (не должно быть, но на всякий случай)
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (grid[r][c] < 0) grid[r][c] = 0;
    }
  }
  void align;
  return grid;
}

/**
 * Возвращает матрицу модулей (true = чёрный) без quiet zone.
 * При слишком длинной строке возвращает null.
 */
export function encodeQrMatrix(text: string): boolean[][] | null {
  const bytes = Array.from(new TextEncoder().encode(text));
  const spec = pickVersion(bytes.length);
  if (!spec) return null;

  const buf = new BitBuf();
  buf.put(0b0100, 4);
  buf.put(bytes.length, 8);
  for (const b of bytes) buf.put(b, 8);
  const remaining = spec.data * 8 - buf.bits.length;
  buf.put(0, Math.min(4, Math.max(0, remaining)));
  while (buf.bits.length % 8 !== 0) buf.put(0, 1);
  const data = buf.toBytes();
  const pads = [0xec, 0x11];
  let pi = 0;
  while (data.length < spec.data) {
    data.push(pads[pi % 2]);
    pi += 1;
  }
  const ecc = rsEncode(data, spec.ec);
  const codewords = data.concat(ecc);
  const stream = new BitBuf();
  for (const cw of codewords) stream.put(cw, 8);
  for (let i = 0; i < spec.remainder; i += 1) stream.put(0, 1);

  const base = buildFunctionGrid(spec.size, spec.align);
  let best: number[][] | null = null;
  let bestScore = Infinity;
  let bestMask = 0;
  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = placeData(base, stream.bits, mask, spec.align);
    placeFormat(candidate, formatBits(mask));
    const score = penalty(candidate);
    if (score < bestScore) {
      bestScore = score;
      best = candidate;
      bestMask = mask;
    }
  }
  void bestMask;
  if (!best) return null;
  return best.map((row) => row.map((cell) => cell === 1));
}

export const PLATFORM_QR_URL = "https://rusinvestcargo.ru";
