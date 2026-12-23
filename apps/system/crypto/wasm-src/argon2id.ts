/* ==========================================================================
   apps/system/crypto/wasm-src/argon2id.ts
   AssemblyScript implementation of RFC 9106 Argon2id (v19 / 0x13) + BLAKE2b.
   Compiled twice by build.sh:
     - scalar WASM (native 64-bit u64 math)
     - SIMD128 WASM (i64x2 / v128 in compressBlock BlaMka permutation)
   Uses a flat, GC-free linear memory layout (compile with --runtime stub).
   Zeroes all internal blocks and scratch buffers before returning.
   ========================================================================== */

const VERSION: u32 = 19; // 0x13
const TYPE_ID: u32 = 2;  // Argon2id
const SYNC_POINTS: u32 = 4;
const BLOCK_BYTES: usize = 1024;
const BLOCK_U64: usize = 128;

// Fixed scratch layout inside linear memory (offset 0..16384):
//   0..1023     scratchR   (1024 bytes)
//   1024..2047  scratchZ   (1024 bytes)
//   2048..3071  zeroBlock  (1024 bytes)
//   3072..4095  inputBlock (1024 bytes)
//   4096..5119  addrBlock  (1024 bytes)
//   5120..6143  tmpBlock   (1024 bytes)
//   6144..7167  outBlock   (1024 bytes)
//   7168..7239  seedBuf    (72 bytes)
//   7296..7423  b2h        (64 bytes, 8 x u64)
//   7424..7551  b2v        (128 bytes, 16 x u64)
//   7552..7679  b2m        (128 bytes, 16 x u64)
//   7680..7807  b2buf      (128 bytes)
//   7808..7871  b2tmp      (64 bytes)
//   7936..8959  hpBuf      (1028 bytes for hashPrime input)
//   9088..9151  hpV        (64 bytes)
//   9216..10239 reserved
// Host supplies pointer `workBase` (>= 16384) holding:
//   [workBase .. workBase + h0InputLen)           H0 input buffer (filled by host)
//   [workBase + h0Aligned .. + tagLength)         output tag buffer
//   [blocksBase .. blocksBase + mPrime * 1024)    Argon2 memory matrix

const OFF_BASE: usize = 16384; // Leave 0..16383 untouched for AssemblyScript static data (SIGMA)
const OFF_SCRATCH_R: usize = OFF_BASE + 0;
const OFF_SCRATCH_Z: usize = OFF_BASE + 1024;
const OFF_ZERO_BLK: usize = OFF_BASE + 2048;
const OFF_INPUT_BLK: usize = OFF_BASE + 3072;
const OFF_ADDR_BLK: usize = OFF_BASE + 4096;
const OFF_TMP_BLK: usize = OFF_BASE + 5120;
const OFF_OUT_BLK: usize = OFF_BASE + 6144;
const OFF_SEED_BUF: usize = OFF_BASE + 7168;
const OFF_B2_H: usize = OFF_BASE + 7296;
const OFF_B2_V: usize = OFF_BASE + 7424;
const OFF_B2_M: usize = OFF_BASE + 7552;
const OFF_B2_BUF: usize = OFF_BASE + 7680;
const OFF_HP_V: usize = OFF_BASE + 7936;
const OFF_HP_BUF: usize = OFF_BASE + 8064; // needs 1024 + 4 = 1028 bytes -> ends at 25476

@inline
function iv(i: i32): u64 {
  switch (i) {
    case 0: return 0x6a09e667f3bcc908;
    case 1: return 0xbb67ae8584caa73b;
    case 2: return 0x3c6ef372fe94f82b;
    case 3: return 0xa54ff53a5f1d36f1;
    case 4: return 0x510e527fade682d1;
    case 5: return 0x9b05688c2b3e6c1f;
    case 6: return 0x1f83d9abfb41bd6b;
    default: return 0x5be0cd19137e2179;
  }
}

const SIGMA = StaticArray.fromArray<u8>([
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15,
  14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3,
  11, 8, 12, 0, 5, 2, 15, 13, 10, 14, 3, 6, 7, 1, 9, 4,
  7, 9, 3, 1, 13, 12, 11, 14, 2, 6, 5, 10, 4, 0, 15, 8,
  9, 0, 5, 7, 2, 4, 10, 15, 14, 1, 11, 12, 6, 8, 3, 13,
  2, 12, 6, 10, 0, 11, 8, 3, 4, 13, 7, 5, 15, 14, 1, 9,
  12, 5, 1, 15, 14, 13, 4, 10, 0, 7, 6, 3, 9, 2, 8, 11,
  13, 11, 7, 14, 12, 1, 3, 9, 5, 0, 15, 4, 8, 6, 2, 10,
  6, 15, 14, 9, 11, 3, 0, 8, 12, 2, 13, 7, 1, 4, 10, 5,
  10, 2, 8, 4, 7, 6, 1, 5, 15, 11, 9, 14, 3, 12, 13, 0,
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15,
  14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3
]);

@inline
function zeroMem(ptr: usize, len: usize): void {
  memory.fill(ptr, 0, len);
}

// --- BLAKE2b (RFC 7693, unkeyed, 1..64 bytes) ---

@inline
function b2G(a: usize, b: usize, c: usize, d: usize, x: u64, y: u64): void {
  let va = load<u64>(OFF_B2_V + a);
  let vb = load<u64>(OFF_B2_V + b);
  let vc = load<u64>(OFF_B2_V + c);
  let vd = load<u64>(OFF_B2_V + d);

  va = va + vb + x;
  vd = rotr<u64>(vd ^ va, 32);
  vc = vc + vd;
  vb = rotr<u64>(vb ^ vc, 24);
  va = va + vb + y;
  vd = rotr<u64>(vd ^ va, 16);
  vc = vc + vd;
  vb = rotr<u64>(vb ^ vc, 63);

  store<u64>(OFF_B2_V + a, va);
  store<u64>(OFF_B2_V + b, vb);
  store<u64>(OFF_B2_V + c, vc);
  store<u64>(OFF_B2_V + d, vd);
}

function b2Compress(blockPtr: usize, tLo: u64, tHi: u64, last: bool): void {
  for (let i: usize = 0; i < 16; i++) {
    store<u64>(OFF_B2_M + (i << 3), load<u64>(blockPtr + (i << 3)));
  }
  for (let i: i32 = 0; i < 8; i++) {
    store<u64>(OFF_B2_V + (<usize>i << 3), load<u64>(OFF_B2_H + (<usize>i << 3)));
    store<u64>(OFF_B2_V + (<usize>(i + 8) << 3), iv(i));
  }
  store<u64>(OFF_B2_V + (12 << 3), load<u64>(OFF_B2_V + (12 << 3)) ^ tLo);
  store<u64>(OFF_B2_V + (13 << 3), load<u64>(OFF_B2_V + (13 << 3)) ^ tHi);
  if (last) {
    store<u64>(OFF_B2_V + (14 << 3), ~load<u64>(OFF_B2_V + (14 << 3)));
  }

  for (let r: i32 = 0; r < 12; r++) {
    const s = r << 4;
    b2G(0 << 3, 4 << 3, 8 << 3, 12 << 3, load<u64>(OFF_B2_M + (<usize>unchecked(SIGMA[s + 0]) << 3)), load<u64>(OFF_B2_M + (<usize>unchecked(SIGMA[s + 1]) << 3)));
    b2G(1 << 3, 5 << 3, 9 << 3, 13 << 3, load<u64>(OFF_B2_M + (<usize>unchecked(SIGMA[s + 2]) << 3)), load<u64>(OFF_B2_M + (<usize>unchecked(SIGMA[s + 3]) << 3)));
    b2G(2 << 3, 6 << 3, 10 << 3, 14 << 3, load<u64>(OFF_B2_M + (<usize>unchecked(SIGMA[s + 4]) << 3)), load<u64>(OFF_B2_M + (<usize>unchecked(SIGMA[s + 5]) << 3)));
    b2G(3 << 3, 7 << 3, 11 << 3, 15 << 3, load<u64>(OFF_B2_M + (<usize>unchecked(SIGMA[s + 6]) << 3)), load<u64>(OFF_B2_M + (<usize>unchecked(SIGMA[s + 7]) << 3)));
    b2G(0 << 3, 5 << 3, 10 << 3, 15 << 3, load<u64>(OFF_B2_M + (<usize>unchecked(SIGMA[s + 8]) << 3)), load<u64>(OFF_B2_M + (<usize>unchecked(SIGMA[s + 9]) << 3)));
    b2G(1 << 3, 6 << 3, 11 << 3, 12 << 3, load<u64>(OFF_B2_M + (<usize>unchecked(SIGMA[s + 10]) << 3)), load<u64>(OFF_B2_M + (<usize>unchecked(SIGMA[s + 11]) << 3)));
    b2G(2 << 3, 7 << 3, 8 << 3, 13 << 3, load<u64>(OFF_B2_M + (<usize>unchecked(SIGMA[s + 12]) << 3)), load<u64>(OFF_B2_M + (<usize>unchecked(SIGMA[s + 13]) << 3)));
    b2G(3 << 3, 4 << 3, 9 << 3, 14 << 3, load<u64>(OFF_B2_M + (<usize>unchecked(SIGMA[s + 14]) << 3)), load<u64>(OFF_B2_M + (<usize>unchecked(SIGMA[s + 15]) << 3)));
  }

  for (let i: usize = 0; i < 8; i++) {
    const off = i << 3;
    store<u64>(OFF_B2_H + off, load<u64>(OFF_B2_H + off) ^ load<u64>(OFF_B2_V + off) ^ load<u64>(OFF_B2_V + off + 64));
  }
}

export function blake2b(inPtr: usize, inLen: usize, outPtr: usize, outLen: u32): void {
  for (let i: i32 = 0; i < 8; i++) {
    store<u64>(OFF_B2_H + (<usize>i << 3), iv(i));
  }
  store<u64>(OFF_B2_H, load<u64>(OFF_B2_H) ^ (<u64>0x01010000 ^ <u64>outLen));

  let pos: usize = 0;
  let tLo: u64 = 0;
  let tHi: u64 = 0;

  while (inLen - pos > 128) {
    tLo += 128;
    if (tLo < 128) tHi += 1;
    b2Compress(inPtr + pos, tLo, tHi, false);
    pos += 128;
  }

  const rem = inLen - pos;
  zeroMem(OFF_B2_BUF, 128);
  if (rem > 0) {
    memory.copy(OFF_B2_BUF, inPtr + pos, rem);
  }
  tLo += <u64>rem;
  if (tLo < <u64>rem) tHi += 1;
  b2Compress(OFF_B2_BUF, tLo, tHi, true);

  memory.copy(outPtr, OFF_B2_H, <usize>outLen);
  zeroMem(OFF_B2_H, 64);
  zeroMem(OFF_B2_V, 128);
  zeroMem(OFF_B2_M, 128);
  zeroMem(OFF_B2_BUF, 128);
}

// --- Variable-length hash H'(X, tau) (RFC 9106 §3.3) ---

function hashPrime(inPtr: usize, inLen: usize, outPtr: usize, tau: u32): void {
  store<u32>(OFF_HP_BUF, tau);
  memory.copy(OFF_HP_BUF + 4, inPtr, inLen);

  if (tau <= 64) {
    blake2b(OFF_HP_BUF, inLen + 4, outPtr, tau);
    zeroMem(OFF_HP_BUF, inLen + 4);
    return;
  }

  blake2b(OFF_HP_BUF, inLen + 4, OFF_HP_V, 64);
  memory.copy(outPtr, OFF_HP_V, 32);
  const r = ((tau + 31) / 32) - 2;
  let offset: usize = 32;
  for (let i: u32 = 2; i <= r; i++) {
    blake2b(OFF_HP_V, 64, OFF_HP_V, 64);
    memory.copy(outPtr + offset, OFF_HP_V, 32);
    offset += 32;
  }
  blake2b(OFF_HP_V, 64, outPtr + offset, tau - <u32>offset);
  zeroMem(OFF_HP_V, 64);
  zeroMem(OFF_HP_BUF, inLen + 4);
}

// --- Argon2id Compression Function G(X, Y) ---

@inline
function fBlaMka(x: u64, y: u64): u64 {
  const m = (x & 0xffffffff) * (y & 0xffffffff);
  return x + y + (m << 1);
}

@inline
function gB(w: usize, a: usize, b: usize, c: usize, d: usize): void {
  let va = load<u64>(w + a);
  let vb = load<u64>(w + b);
  let vc = load<u64>(w + c);
  let vd = load<u64>(w + d);

  va = fBlaMka(va, vb);
  vd = rotr<u64>(vd ^ va, 32);
  vc = fBlaMka(vc, vd);
  vb = rotr<u64>(vb ^ vc, 24);
  va = fBlaMka(va, vb);
  vd = rotr<u64>(vd ^ va, 16);
  vc = fBlaMka(vc, vd);
  vb = rotr<u64>(vb ^ vc, 63);

  store<u64>(w + a, va);
  store<u64>(w + b, vb);
  store<u64>(w + c, vc);
  store<u64>(w + d, vd);
}

@inline
function permute16Scalar(
  w: usize,
  i0: usize, i1: usize, i2: usize, i3: usize,
  i4: usize, i5: usize, i6: usize, i7: usize,
  i8: usize, i9: usize, i10: usize, i11: usize,
  i12: usize, i13: usize, i14: usize, i15: usize
): void {
  gB(w, i0, i4, i8,  i12);
  gB(w, i1, i5, i9,  i13);
  gB(w, i2, i6, i10, i14);
  gB(w, i3, i7, i11, i15);
  gB(w, i0, i5, i10, i15);
  gB(w, i1, i6, i11, i12);
  gB(w, i2, i7, i8,  i13);
  gB(w, i3, i4, i9,  i14);
}

// SIMD128 helpers (compiled only when --enable simd is passed)
@inline
function blaMkaV128(x: v128, y: v128): v128 {
  const sum = i64x2.add(x, y);
  const mask = i64x2.splat(0xffffffff);
  const prod = i64x2.mul(v128.and(x, mask), v128.and(y, mask));
  return i64x2.add(sum, i64x2.shl(prod, 1));
}

@inline
function rotr32V128(x: v128): v128 {
  return v128.or(i64x2.shr_u(x, 32), i64x2.shl(x, 32));
}

@inline
function rotr24V128(x: v128): v128 {
  return v128.or(i64x2.shr_u(x, 24), i64x2.shl(x, 40));
}

@inline
function rotr16V128(x: v128): v128 {
  return v128.or(i64x2.shr_u(x, 16), i64x2.shl(x, 48));
}

@inline
function rotr63V128(x: v128): v128 {
  return v128.or(i64x2.shr_u(x, 63), i64x2.shl(x, 1));
}

@inline
function permute16Simd(
  w: usize,
  o0: usize, o1: usize, o2: usize, o3: usize,
  o4: usize, o5: usize, o6: usize, o7: usize
): void {
  // Logical pairs: r0=(0,1), s0=(2,3), r1=(4,5), s1=(6,7), r2=(8,9), s2=(10,11), r3=(12,13), s3=(14,15)
  let r0 = v128.load(w + o0);
  let s0 = v128.load(w + o1);
  let r1 = v128.load(w + o2);
  let s1 = v128.load(w + o3);
  let r2 = v128.load(w + o4);
  let s2 = v128.load(w + o5);
  let r3 = v128.load(w + o6);
  let s3 = v128.load(w + o7);

  // Column step on r and s in parallel
  r0 = blaMkaV128(r0, r1); s0 = blaMkaV128(s0, s1);
  r3 = rotr32V128(v128.xor(r3, r0)); s3 = rotr32V128(v128.xor(s3, s0));
  r2 = blaMkaV128(r2, r3); s2 = blaMkaV128(s2, s3);
  r1 = rotr24V128(v128.xor(r1, r2)); s1 = rotr24V128(v128.xor(s1, s2));
  r0 = blaMkaV128(r0, r1); s0 = blaMkaV128(s0, s1);
  r3 = rotr16V128(v128.xor(r3, r0)); s3 = rotr16V128(v128.xor(s3, s0));
  r2 = blaMkaV128(r2, r3); s2 = blaMkaV128(s2, s3);
  r1 = rotr63V128(v128.xor(r1, r2)); s1 = rotr63V128(v128.xor(s1, s2));

  // Diagonalize:
  // Diag 0=(0,5,10,15), Diag 1=(1,6,11,12), Diag 2=(2,7,8,13), Diag 3=(3,4,9,14)
  let d1 = i64x2.shuffle(r1, s1, 1, 2); // (5, 6)
  let e1 = i64x2.shuffle(s1, r1, 1, 2); // (7, 4)
  let d2 = s2;                          // (10, 11)
  let e2 = r2;                          // (8, 9)
  let d3 = i64x2.shuffle(s3, r3, 1, 2); // (15, 12)
  let e3 = i64x2.shuffle(r3, s3, 1, 2); // (13, 14)

  // Diagonal step
  r0 = blaMkaV128(r0, d1); s0 = blaMkaV128(s0, e1);
  d3 = rotr32V128(v128.xor(d3, r0)); e3 = rotr32V128(v128.xor(e3, s0));
  d2 = blaMkaV128(d2, d3); e2 = blaMkaV128(e2, e3);
  d1 = rotr24V128(v128.xor(d1, d2)); e1 = rotr24V128(v128.xor(e1, e2));
  r0 = blaMkaV128(r0, d1); s0 = blaMkaV128(s0, e1);
  d3 = rotr16V128(v128.xor(d3, r0)); e3 = rotr16V128(v128.xor(e3, s0));
  d2 = blaMkaV128(d2, d3); e2 = blaMkaV128(e2, e3);
  d1 = rotr63V128(v128.xor(d1, d2)); e1 = rotr63V128(v128.xor(e1, e2));

  // Un-diagonalize back to (4,5),(6,7),(8,9),(10,11),(12,13),(14,15)
  r1 = i64x2.shuffle(e1, d1, 1, 2); // (4, 5)
  s1 = i64x2.shuffle(d1, e1, 1, 2); // (6, 7)
  r2 = e2;                          // (8, 9)
  s2 = d2;                          // (10, 11)
  r3 = i64x2.shuffle(d3, e3, 1, 2); // (12, 13)
  s3 = i64x2.shuffle(e3, d3, 1, 2); // (14, 15)

  v128.store(w + o0, r0);
  v128.store(w + o1, s0);
  v128.store(w + o2, r1);
  v128.store(w + o3, s1);
  v128.store(w + o4, r2);
  v128.store(w + o5, s2);
  v128.store(w + o6, r3);
  v128.store(w + o7, s3);
}

function compressBlock(dst: usize, srcA: usize, srcB: usize, xorInto: bool): void {
  if (ASC_FEATURE_SIMD) {
    for (let i: usize = 0; i < BLOCK_BYTES; i += 16) {
      const r = v128.xor(v128.load(srcA + i), v128.load(srcB + i));
      v128.store(OFF_SCRATCH_R + i, r);
      v128.store(OFF_SCRATCH_Z + i, r);
    }

    for (let row: usize = 0; row < BLOCK_BYTES; row += 128) {
      permute16Simd(
        OFF_SCRATCH_Z,
        row + 0, row + 16, row + 32, row + 48,
        row + 64, row + 80, row + 96, row + 112
      );
    }

    for (let col: usize = 0; col < 128; col += 16) {
      permute16Simd(
        OFF_SCRATCH_Z,
        col + 0, col + 128, col + 256, col + 384,
        col + 512, col + 640, col + 768, col + 896
      );
    }

    if (xorInto) {
      for (let i: usize = 0; i < BLOCK_BYTES; i += 16) {
        const v = v128.xor(v128.load(dst + i), v128.xor(v128.load(OFF_SCRATCH_Z + i), v128.load(OFF_SCRATCH_R + i)));
        v128.store(dst + i, v);
      }
    } else {
      for (let i: usize = 0; i < BLOCK_BYTES; i += 16) {
        const v = v128.xor(v128.load(OFF_SCRATCH_Z + i), v128.load(OFF_SCRATCH_R + i));
        v128.store(dst + i, v);
      }
    }
  } else {
    for (let i: usize = 0; i < BLOCK_BYTES; i += 8) {
      const r = load<u64>(srcA + i) ^ load<u64>(srcB + i);
      store<u64>(OFF_SCRATCH_R + i, r);
      store<u64>(OFF_SCRATCH_Z + i, r);
    }

    for (let row: usize = 0; row < BLOCK_BYTES; row += 128) {
      permute16Scalar(
        OFF_SCRATCH_Z,
        row + 0,  row + 8,  row + 16, row + 24,
        row + 32, row + 40, row + 48, row + 56,
        row + 64, row + 72, row + 80, row + 88,
        row + 96, row + 104, row + 112, row + 120
      );
    }

    for (let col: usize = 0; col < 128; col += 16) {
      permute16Scalar(
        OFF_SCRATCH_Z,
        col + 0,   col + 8,
        col + 128, col + 136,
        col + 256, col + 264,
        col + 384, col + 392,
        col + 512, col + 520,
        col + 640, col + 648,
        col + 768, col + 776,
        col + 896, col + 904
      );
    }

    if (xorInto) {
      for (let i: usize = 0; i < BLOCK_BYTES; i += 8) {
        const v = load<u64>(dst + i) ^ load<u64>(OFF_SCRATCH_Z + i) ^ load<u64>(OFF_SCRATCH_R + i);
        store<u64>(dst + i, v);
      }
    } else {
      for (let i: usize = 0; i < BLOCK_BYTES; i += 8) {
        const v = load<u64>(OFF_SCRATCH_Z + i) ^ load<u64>(OFF_SCRATCH_R + i);
        store<u64>(dst + i, v);
      }
    }
  }
}

@inline
function nextAddresses(): void {
  store<u64>(OFF_INPUT_BLK + 48, load<u64>(OFF_INPUT_BLK + 48) + 1);
  compressBlock(OFF_TMP_BLK, OFF_ZERO_BLK, OFF_INPUT_BLK, false);
  compressBlock(OFF_ADDR_BLK, OFF_ZERO_BLK, OFF_TMP_BLK, false);
}

@inline
function indexAlpha(pass: u32, slice: u32, index: u32, pseudoRandLo: u32, sameLane: bool, laneLength: u32, segmentLength: u32): u32 {
  let refAreaSize: u32;
  if (pass === 0) {
    if (slice === 0) {
      refAreaSize = index - 1;
    } else if (sameLane) {
      refAreaSize = slice * segmentLength + index - 1;
    } else {
      refAreaSize = slice * segmentLength + (index === 0 ? <u32>(-1) : 0);
    }
  } else {
    if (sameLane) {
      refAreaSize = laneLength - segmentLength + index - 1;
    } else {
      refAreaSize = laneLength - segmentLength + (index === 0 ? <u32>(-1) : 0);
    }
  }

  const r64 = <u64>pseudoRandLo;
  const x = (r64 * r64) >> 32;
  const y = (<u64>refAreaSize * x) >> 32;
  const relPos = refAreaSize - 1 - <u32>y;

  let startPos: u32 = 0;
  if (pass !== 0) {
    startPos = (slice === SYNC_POINTS - 1) ? 0 : (slice + 1) * segmentLength;
  }
  return (startPos + relPos) % laneLength;
}

/**
 * Computes Argon2id(v19) entirely inside WASM linear memory.
 * Host prepares H0 input bytes at `h0InPtr` of length `h0InLen` (see RFC 9106 §3.2),
 * ensures memory has room for `blocksPtr + mPrime * 1024` bytes, and reads `tagLength`
 * bytes from `outPtr` after return.
 * All working blocks and scratch buffers are zeroed before returning.
 */
export function argon2idRun(
  h0InPtr: usize,
  h0InLen: usize,
  blocksPtr: usize,
  outPtr: usize,
  m: u32,
  t: u32,
  p: u32,
  tagLength: u32
): u32 {
  if (p < 1 || t < 1 || m < 8 * p || tagLength < 4) return 1;

  const segmentLength: u32 = m / (p * SYNC_POINTS);
  const laneLength: u32 = segmentLength * SYNC_POINTS;
  const mPrime: u32 = laneLength * p;

  zeroMem(OFF_ZERO_BLK, BLOCK_BYTES);

  // 1. H0 (64 bytes)
  blake2b(h0InPtr, h0InLen, OFF_SEED_BUF, 64);

  // 2. Initialize first two blocks per lane
  for (let lane: u32 = 0; lane < p; lane++) {
    const laneBase = blocksPtr + <usize>(lane * laneLength) * BLOCK_BYTES;
    store<u32>(OFF_SEED_BUF + 64, 0);
    store<u32>(OFF_SEED_BUF + 68, lane);
    hashPrime(OFF_SEED_BUF, 72, laneBase, 1024);

    store<u32>(OFF_SEED_BUF + 64, 1);
    hashPrime(OFF_SEED_BUF, 72, laneBase + BLOCK_BYTES, 1024);
  }

  // 3. Fill memory matrix
  for (let pass: u32 = 0; pass < t; pass++) {
    const xorInto = pass !== 0;
    for (let slice: u32 = 0; slice < SYNC_POINTS; slice++) {
      const dataIndependent = (pass === 0 && slice < 2);
      for (let lane: u32 = 0; lane < p; lane++) {
        const laneBaseIdx: u32 = lane * laneLength;
        const startIdx: u32 = (pass === 0 && slice === 0) ? 2 : 0;

        if (dataIndependent) {
          zeroMem(OFF_INPUT_BLK, BLOCK_BYTES);
          store<u64>(OFF_INPUT_BLK + 0, <u64>pass);
          store<u64>(OFF_INPUT_BLK + 8, <u64>lane);
          store<u64>(OFF_INPUT_BLK + 16, <u64>slice);
          store<u64>(OFF_INPUT_BLK + 24, <u64>mPrime);
          store<u64>(OFF_INPUT_BLK + 32, <u64>t);
          store<u64>(OFF_INPUT_BLK + 40, <u64>TYPE_ID);
          if (startIdx > 0) {
            nextAddresses();
          }
        }

        let currOffset: u32 = slice * segmentLength + startIdx;
        let prevOffset: u32 = (currOffset === 0) ? (laneLength - 1) : (currOffset - 1);

        for (let idx: u32 = startIdx; idx < segmentLength; idx++, currOffset++, prevOffset++) {
          if (currOffset % laneLength === 1) {
            prevOffset = currOffset - 1;
          }
          if (prevOffset >= laneLength) {
            prevOffset = 0;
          }

          let j1: u32;
          let j2: u32;
          if (dataIndependent) {
            const aIdx: u32 = idx & 127;
            if (aIdx === 0) {
              nextAddresses();
            }
            const aPtr = OFF_ADDR_BLK + (<usize>aIdx << 3);
            j1 = load<u32>(aPtr);
            j2 = load<u32>(aPtr + 4);
          } else {
            const pPtr = blocksPtr + <usize>(laneBaseIdx + prevOffset) * BLOCK_BYTES;
            j1 = load<u32>(pPtr);
            j2 = load<u32>(pPtr + 4);
          }

          const refLane: u32 = (pass === 0 && slice === 0) ? lane : (j2 % p);
          const refCol: u32 = indexAlpha(pass, slice, idx, j1, refLane === lane, laneLength, segmentLength);
          const refPtr = blocksPtr + <usize>(refLane * laneLength + refCol) * BLOCK_BYTES;
          const prevPtr = blocksPtr + <usize>(laneBaseIdx + prevOffset) * BLOCK_BYTES;
          const currPtr = blocksPtr + <usize>(laneBaseIdx + currOffset) * BLOCK_BYTES;

          compressBlock(currPtr, prevPtr, refPtr, xorInto);
        }
      }
    }
  }

  // 4. Finalization: XOR last block of each lane, then H'(C, tagLength)
  zeroMem(OFF_OUT_BLK, BLOCK_BYTES);
  for (let lane: u32 = 0; lane < p; lane++) {
    const lastPtr = blocksPtr + <usize>(lane * laneLength + laneLength - 1) * BLOCK_BYTES;
    for (let i: usize = 0; i < BLOCK_BYTES; i += 8) {
      store<u64>(OFF_OUT_BLK + i, load<u64>(OFF_OUT_BLK + i) ^ load<u64>(lastPtr + i));
    }
  }
  hashPrime(OFF_OUT_BLK, BLOCK_BYTES, outPtr, tagLength);

  // 5. Wipe sensitive state
  zeroMem(blocksPtr, <usize>mPrime * BLOCK_BYTES);
  zeroMem(OFF_SCRATCH_R, OFF_HP_BUF + 1028 - OFF_SCRATCH_R);
  zeroMem(h0InPtr, h0InLen);
  return 0;
}

export function getVersion(): u32 {
  return VERSION;
}
