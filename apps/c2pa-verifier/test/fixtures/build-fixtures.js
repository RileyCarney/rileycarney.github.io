'use strict';

const JUMBF = require('../../jumbf-parse.js');
const CBOR = require('../../cbor-cose.js');
const VERIFY = require('../../verify-crypto.js');

const subtle = globalThis.crypto.subtle;

function derLen(n) {
  if (n < 128) return new Uint8Array([n]);
  if (n < 256) return new Uint8Array([0x81, n]);
  return new Uint8Array([0x82, (n >> 8) & 0xff, n & 0xff]);
}

function derTlv(tag, body) {
  const l = derLen(body.length);
  const out = new Uint8Array(1 + l.length + body.length);
  out[0] = tag;
  out.set(l, 1);
  out.set(body, 1 + l.length);
  return out;
}

function derName(cn, org) {
  const te = new TextEncoder();
  return derTlv(0x30, JUMBF.concatBytes([
    derTlv(0x31, derTlv(0x30, JUMBF.concatBytes([derTlv(0x06, new Uint8Array([0x55, 0x04, 0x03])), derTlv(0x0c, te.encode(cn))]))),
    derTlv(0x31, derTlv(0x30, JUMBF.concatBytes([derTlv(0x06, new Uint8Array([0x55, 0x04, 0x0a])), derTlv(0x0c, te.encode(org))]))),
  ]));
}

function utcTimeBytes(d) {
  const pad = (x) => String(x).padStart(2, '0');
  const s = String(d.getUTCFullYear()).slice(-2) + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) +
    pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds()) + 'Z';
  return derTlv(0x17, new TextEncoder().encode(s));
}

function rawSigToDer(raw) {
  const intPart = (b) => {
    let s = 0;
    while (s < b.length - 1 && b[s] === 0) s++;
    let sl = b.subarray(s);
    if (sl[0] & 0x80) {
      const p = new Uint8Array(sl.length + 1);
      p.set(sl, 1);
      sl = p;
    }
    return derTlv(0x02, sl);
  };
  const half = raw.length / 2;
  return derTlv(0x30, JUMBF.concatBytes([intPart(raw.subarray(0, half)), intPart(raw.subarray(half))]));
}

async function buildEcCert(keyPair, cn, org, opts = {}) {
  const spki = new Uint8Array(await subtle.exportKey('spki', keyPair.publicKey));
  const sigAlg = derTlv(0x30, derTlv(0x06, new Uint8Array([0x2a, 0x86, 0x48, 0xce, 0x3d, 0x04, 0x03, 0x02])));
  const now = new Date();
  const notBefore = opts.notBefore || new Date(now.getTime() - 86400000);
  const notAfter = opts.notAfter || new Date(now.getTime() + 365 * 86400000);
  const issuerName = derName(opts.issuerCN || cn, opts.issuerOrg || org);
  const subjectName = derName(cn, org);

  const tbs = derTlv(0x30, JUMBF.concatBytes([
    derTlv(0xa0, derTlv(0x02, new Uint8Array([2]))),
    derTlv(0x02, new Uint8Array([0x11, 0x22, 0x33])),
    sigAlg,
    issuerName,
    derTlv(0x30, JUMBF.concatBytes([utcTimeBytes(notBefore), utcTimeBytes(notAfter)])),
    subjectName,
    spki,
  ]));

  const signerKey = opts.issuerPrivateKey || keyPair.privateKey;
  const rawSig = new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, signerKey, tbs));
  const derSig = rawSigToDer(rawSig);
  const bitStr = new Uint8Array(1 + derSig.length);
  bitStr.set(derSig, 1);
  return derTlv(0x30, JUMBF.concatBytes([tbs, sigAlg, derTlv(0x03, bitStr)]));
}

async function buildRsaOrEdCert(keyPair, kind, cn, org) {
  const spki = new Uint8Array(await subtle.exportKey('spki', keyPair.publicKey));
  const sigOid = kind === 'ed25519'
    ? new Uint8Array([0x2b, 0x65, 0x70])
    : new Uint8Array([0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x0b]);
  const sigAlg = derTlv(0x30, kind === 'ed25519' ? derTlv(0x06, sigOid) : JUMBF.concatBytes([derTlv(0x06, sigOid), new Uint8Array([0x05, 0x00])]));
  const now = new Date();
  const name = derName(cn, org);
  const tbs = derTlv(0x30, JUMBF.concatBytes([
    derTlv(0xa0, derTlv(0x02, new Uint8Array([2]))),
    derTlv(0x02, new Uint8Array([0x09, 0x08])),
    sigAlg, name,
    derTlv(0x30, JUMBF.concatBytes([utcTimeBytes(new Date(now.getTime() - 86400000)), utcTimeBytes(new Date(now.getTime() + 365 * 86400000))])),
    name, spki,
  ]));
  const sigBytes = kind === 'ed25519'
    ? new Uint8Array(await subtle.sign({ name: 'Ed25519' }, keyPair.privateKey, tbs))
    : new Uint8Array(await subtle.sign({ name: 'RSA-PSS', saltLength: 32 }, keyPair.privateKey, tbs));
  const bitStr = new Uint8Array(1 + sigBytes.length);
  bitStr.set(sigBytes, 1);
  return derTlv(0x30, JUMBF.concatBytes([tbs, sigAlg, derTlv(0x03, bitStr)]));
}

function makeBox(type, payload) {
  const out = new Uint8Array(8 + payload.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, out.length, false);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(payload, 8);
  return out;
}

function makeJumd(uuidHex, label) {
  const uuid = VERIFY.hexToBytes(uuidHex);
  const lbl = label ? new TextEncoder().encode(label) : null;
  const p = new Uint8Array(17 + (lbl ? lbl.length + 1 : 0));
  p.set(uuid, 0);
  p[16] = lbl ? 0x03 : 0x01;
  if (lbl) p.set(lbl, 17);
  return makeBox('jumd', p);
}

function makeApp11Packets(jumbfBytes, maxPayloadPerPacket, en = 1, order = null) {
  const chunks = [];
  for (let i = 0; i < jumbfBytes.length; i += maxPayloadPerPacket) {
    chunks.push(jumbfBytes.subarray(i, Math.min(jumbfBytes.length, i + maxPayloadPerPacket)));
  }
  const packets = chunks.map((payload, idx) => {
    const z = idx + 1;
    const segLen = 2 + 8 + payload.length;
    const out = new Uint8Array(2 + segLen);
    const dv = new DataView(out.buffer);
    out[0] = 0xff; out[1] = 0xeb;
    dv.setUint16(2, segLen, false);
    out[4] = 0x4a; out[5] = 0x50;
    dv.setUint16(6, en, false);
    dv.setUint32(8, z, false);
    out.set(payload, 12);
    return out;
  });
  if (order) return order.map((idx) => packets[idx]);
  return packets;
}

function makePngChunk(type, payload) {
  const out = new Uint8Array(12 + payload.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, payload.length, false);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(payload, 8);
  dv.setUint32(8 + payload.length, JUMBF.crc32(out, 4, 4 + payload.length), false);
  return out;
}

function makeWebpChunk(fourcc, payload) {
  const paddedLen = payload.length + (payload.length & 1);
  const out = new Uint8Array(8 + paddedLen);
  for (let i = 0; i < 4; i++) out[i] = fourcc.charCodeAt(i);
  new DataView(out.buffer).setUint32(4, payload.length, true);
  out.set(payload, 8);
  return out;
}

function makeWebpFile(chunks) {
  const body = JUMBF.concatBytes(chunks);
  const hdr = new Uint8Array(12);
  hdr.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  new DataView(hdr.buffer).setUint32(4, 4 + body.length, true);
  hdr.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  return JUMBF.concatBytes([hdr, body]);
}

function makeExifWithGpsAndThumb() {
  const te = new TextEncoder();
  const make = te.encode('TestCam\0');
  const model = te.encode('TC-99\0');
  // IFD0: 4 entries (Make, Model, GPS pointer, Orientation), nextIFD -> IFD1 thumbnail
  const strStart = 8 + 2 + 4 * 12 + 4;
  const gpsIfdOff = strStart + make.length + model.length;
  const gpsDataOff = gpsIfdOff + 2 + 4 * 12 + 4;
  const ifd1Off = gpsDataOff + 48;
  const total = ifd1Off + 2 + 12 + 4;
  const tiff = new Uint8Array(total);
  const dv = new DataView(tiff.buffer);
  tiff[0] = 0x49; tiff[1] = 0x49; dv.setUint16(2, 42, true); dv.setUint32(4, 8, true);
  let p = 8;
  dv.setUint16(p, 4, true); p += 2;
  const wr = (t, ty, c, v) => { dv.setUint16(p, t, true); dv.setUint16(p + 2, ty, true); dv.setUint32(p + 4, c, true); dv.setUint32(p + 8, v, true); p += 12; };
  wr(0x010f, 2, make.length, strStart);
  wr(0x0110, 2, model.length, strStart + make.length);
  wr(0x8825, 4, 1, gpsIfdOff);
  wr(0x0112, 3, 1, 1);
  dv.setUint32(p, ifd1Off, true); // IFD1 thumbnail present!
  tiff.set(make, strStart);
  tiff.set(model, strStart + make.length);
  // GPS IFD
  let g = gpsIfdOff;
  dv.setUint16(g, 4, true); g += 2;
  const wrG = (t, ty, c, v) => { dv.setUint16(g, t, true); dv.setUint16(g + 2, ty, true); dv.setUint32(g + 4, c, true); dv.setUint32(g + 8, v, true); g += 12; };
  wrG(1, 2, 2, 0x4e); // 'N'
  wrG(2, 5, 3, gpsDataOff);
  wrG(3, 2, 2, 0x57); // 'W'
  wrG(4, 5, 3, gpsDataOff + 24);
  const wDms = (off, d, m, s) => {
    dv.setUint32(off, d, true); dv.setUint32(off + 4, 1, true);
    dv.setUint32(off + 8, m, true); dv.setUint32(off + 12, 1, true);
    dv.setUint32(off + 16, s, true); dv.setUint32(off + 20, 100, true);
  };
  wDms(gpsDataOff, 37, 46, 2964);
  wDms(gpsDataOff + 24, 122, 25, 984);
  // IFD1 with 1 entry (Compression)
  dv.setUint16(ifd1Off, 1, true);
  dv.setUint16(ifd1Off + 2, 0x0103, true);
  dv.setUint16(ifd1Off + 4, 3, true);
  dv.setUint32(ifd1Off + 6, 1, true);
  dv.setUint32(ifd1Off + 10, 6, true);
  return tiff;
}

function makeJpegApp1(prefix, payload) {
  const te = new TextEncoder();
  const hdr = te.encode(prefix);
  const segLen = 2 + hdr.length + payload.length;
  const out = new Uint8Array(2 + segLen);
  out[0] = 0xff; out[1] = 0xe1;
  out[2] = (segLen >> 8) & 0xff; out[3] = segLen & 0xff;
  out.set(hdr, 4);
  out.set(payload, 4 + hdr.length);
  return out;
}

function makeMinimalJpegBase() {
  // SOI + SOS (with minimal dummy scan bytes) + EOI
  return new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0xff, 0xd9]);
}

function makeMinimalPngBase() {
  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = new Uint8Array(13);
  new DataView(ihdr.buffer).setUint32(0, 1, false);
  new DataView(ihdr.buffer).setUint32(4, 1, false);
  ihdr[8] = 8; ihdr[9] = 2;
  const idat = new Uint8Array([0x78, 0x9c, 0x63, 0x00, 0x00, 0x00, 0x02, 0x00, 0x01]);
  return JUMBF.concatBytes([sig, makePngChunk('IHDR', ihdr), makePngChunk('IDAT', idat), makePngChunk('IEND', new Uint8Array(0))]);
}

async function buildSignedManifest(opts) {
  const { keyPair, certChain, alg, actions, generator, hashBytes, exclusions, formatMime } = opts;
  const hashMap = new Map([
    ['alg', 'sha256'],
    ['hash', hashBytes],
    ['exclusions', exclusions.map((e) => new Map([['start', e.start], ['length', e.length]]))],
  ]);
  const actMap = new Map([
    ['actions', actions.map((a) => {
      const m = new Map([['action', a.action]]);
      if (a.softwareAgent) m.set('softwareAgent', a.softwareAgent);
      if (a.digitalSourceType) m.set('digitalSourceType', a.digitalSourceType);
      return m;
    })],
  ]);
  const hashAsrt = makeBox('jumb', JUMBF.concatBytes([makeJumd('63626f7200110010800000aa00389b71', 'c2pa.hash.data'), makeBox('cbor', CBOR.encode(hashMap))]));
  const actAsrt = makeBox('jumb', JUMBF.concatBytes([makeJumd('63626f7200110010800000aa00389b71', 'c2pa.actions'), makeBox('cbor', CBOR.encode(actMap))]));
  const asrtStore = makeBox('jumb', JUMBF.concatBytes([makeJumd('6332617300110010800000aa00389b71', 'c2pa.assertions'), hashAsrt, actAsrt]));
  const claimBytes = CBOR.encode(new Map([['claim_generator', generator || 'FixtureGen/1.0'], ['dc:format', formatMime || 'image/jpeg'], ['alg', 'sha256']]));
  const claimBox = makeBox('jumb', JUMBF.concatBytes([makeJumd('6332636c00110010800000aa00389b71', 'c2pa.claim'), makeBox('cbor', claimBytes)]));

  const coseAlg = alg === 'ed25519' ? -8 : alg === 'ps256' ? -37 : -7;
  const prot = CBOR.encode(new Map([[1, coseAlg]]));
  const sigInput = CBOR.buildSigStructure(prot, claimBytes, new Uint8Array(0));
  let sigBytes;
  if (alg === 'ed25519') {
    sigBytes = new Uint8Array(await subtle.sign({ name: 'Ed25519' }, keyPair.privateKey, sigInput));
  } else if (alg === 'ps256') {
    sigBytes = new Uint8Array(await subtle.sign({ name: 'RSA-PSS', saltLength: 32 }, keyPair.privateKey, sigInput));
  } else {
    sigBytes = new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keyPair.privateKey, sigInput));
  }
  const cose = CBOR.encode(new CBOR.CborTag(18, [prot, new Map([[33, certChain]]), null, sigBytes]));
  const sigBox = makeBox('jumb', JUMBF.concatBytes([makeJumd('6332637300110010800000aa00389b71', 'c2pa.signature'), makeBox('cbor', cose)]));
  const manifest = makeBox('jumb', JUMBF.concatBytes([makeJumd('63326d6100110010800000aa00389b71', 'urn:uuid:fixture-manifest'), asrtStore, claimBox, sigBox]));
  return makeBox('jumb', JUMBF.concatBytes([makeJumd('6332706100110010800000aa00389b71', 'c2pa'), manifest]));
}

module.exports = {
  buildEcCert,
  buildRsaOrEdCert,
  buildSignedManifest,
  makeBox,
  makeJumd,
  makeApp11Packets,
  makePngChunk,
  makeWebpChunk,
  makeWebpFile,
  makeExifWithGpsAndThumb,
  makeJpegApp1,
  makeMinimalJpegBase,
  makeMinimalPngBase,
};
