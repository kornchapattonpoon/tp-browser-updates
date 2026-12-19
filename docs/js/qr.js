'use strict';
/* TP Browser: QR codes for sharing a page with someone nearby (they scan it with their camera).
 * Byte mode, error correction level M (or L when the link is long), versions 1-40.
 * TP QR: drawn in TP's colours with the TP logo, and only TP Browser's scanner can open it: the code holds
 * "Scan with TP Browser" and the link (and who made it) scrambled, so other camera apps can't open or show
 * the link. (Scrambled, not secret-grade encryption: it keeps TP QRs TP-only, it doesn't hide passwords.)
 * TP QRs from 2.4.3 / 2.5.3 were plain links with a note hidden in the padding; the scanner still knows them. */
(function (global) {
  // Error correction codewords per block and number of blocks, by level (L, M, Q, H) and version.
  const ECC_PER_BLOCK = [
    [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
    [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  ];
  const NUM_BLOCKS = [
    [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
    [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
    [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
    [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
  ];
  const FORMAT_BITS = [1, 0, 3, 2]; // L, M, Q, H

  function rawModules(ver) {
    let n = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      const align = Math.floor(ver / 7) + 2;
      n -= (25 * align - 10) * align - 55;
      if (ver >= 7) n -= 36;
    }
    return n;
  }

  function dataCodewords(ver, ecl) {
    return Math.floor(rawModules(ver) / 8) - ECC_PER_BLOCK[ecl][ver] * NUM_BLOCKS[ecl][ver];
  }

  // Reed-Solomon over GF(256), polynomial 0x11D.
  function gfMul(x, y) {
    let z = 0;
    for (let i = 7; i >= 0; i--) {
      z = (z << 1) ^ ((z >>> 7) * 0x11d);
      z ^= ((y >>> i) & 1) * x;
    }
    return z & 0xff;
  }

  function rsDivisor(degree) {
    const r = new Array(degree).fill(0);
    r[degree - 1] = 1;
    let root = 1;
    for (let i = 0; i < degree; i++) {
      for (let j = 0; j < degree; j++) {
        r[j] = gfMul(r[j], root);
        if (j + 1 < degree) r[j] ^= r[j + 1];
      }
      root = gfMul(root, 2);
    }
    return r;
  }

  function rsRemainder(data, divisor) {
    const r = new Array(divisor.length).fill(0);
    for (const b of data) {
      const factor = b ^ r.shift();
      r.push(0);
      for (let i = 0; i < divisor.length; i++) r[i] ^= gfMul(divisor[i], factor);
    }
    return r;
  }

  function utf8(text) {
    const out = [];
    const s = unescape(encodeURIComponent(String(text)));
    for (let i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
    return out;
  }

  /** Returns { size, modules } where modules[y][x] is true for dark. */
  function make(text, opts) {
    opts = opts || {};
    const bytes = utf8(text);
    const hidden = opts.hidden || [];
    // The end marker, then the hidden bytes, start on a whole byte.
    const need = (v) => {
      const bits = 4 + (v <= 9 ? 8 : 16) + bytes.length * 8;
      return hidden.length ? Math.ceil((bits + 4) / 8) * 8 + hidden.length * 8 : bits;
    };
    let ecl = opts.ecl != null ? opts.ecl : 1;
    let ver = 0;
    for (let v = 1; v <= 40; v++) {
      if (need(v) <= dataCodewords(v, ecl) * 8) {
        ver = v;
        break;
      }
    }
    if (!ver && hidden.length) return make(text, { ecl: opts.ecl });
    if (!ver && ecl > 0) return make(text, { ecl: 0 });
    if (!ver) throw new Error('Too long for a QR code');
    // A long link stays easier to scan as a smaller code with level L.
    if (opts.ecl == null && ver > 10) {
      for (let v = 1; v < ver; v++) {
        if (4 + (v <= 9 ? 8 : 16) + bytes.length * 8 <= dataCodewords(v, 0) * 8) {
          ver = v;
          ecl = 0;
          break;
        }
      }
    }

    // Data bits: mode (byte), length, bytes, terminator, padding.
    const bits = [];
    const put = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    };
    put(4, 4);
    put(bytes.length, ver <= 9 ? 8 : 16);
    bytes.forEach((b) => put(b, 8));
    const capacity = dataCodewords(ver, ecl) * 8;
    put(0, Math.min(4, capacity - bits.length));
    put(0, (8 - (bits.length % 8)) % 8);
    hidden.forEach((b) => put(b & 0xff, 8));
    for (let pad = 0xec; bits.length < capacity; pad ^= 0xec ^ 0x11) put(pad, 8);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      data.push(b);
    }

    // Split into blocks, add error correction, interleave.
    const numBlocks = NUM_BLOCKS[ecl][ver];
    const eccLen = ECC_PER_BLOCK[ecl][ver];
    const rawCodewords = Math.floor(rawModules(ver) / 8);
    const numShort = numBlocks - (rawCodewords % numBlocks);
    const shortLen = Math.floor(rawCodewords / numBlocks);
    const divisor = rsDivisor(eccLen);
    const blocks = [];
    for (let i = 0, k = 0; i < numBlocks; i++) {
      const dat = data.slice(k, k + shortLen - eccLen + (i < numShort ? 0 : 1));
      k += dat.length;
      const ecc = rsRemainder(dat, divisor);
      if (i < numShort) dat.push(0);
      blocks.push(dat.concat(ecc));
    }
    const codewords = [];
    for (let i = 0; i < blocks[0].length; i++) {
      blocks.forEach((b, j) => {
        if (i !== shortLen - eccLen || j >= numShort) codewords.push(b[i]);
      });
    }

    // Draw.
    const size = ver * 4 + 17;
    const modules = [];
    const fn = [];
    for (let y = 0; y < size; y++) {
      modules.push(new Array(size).fill(false));
      fn.push(new Array(size).fill(false));
    }
    const set = (x, y, dark) => {
      modules[y][x] = dark;
      fn[y][x] = true;
    };
    for (let i = 0; i < size; i++) {
      set(6, i, i % 2 === 0);
      set(i, 6, i % 2 === 0);
    }
    const finder = (cx, cy) => {
      for (let dy = -4; dy <= 4; dy++) {
        for (let dx = -4; dx <= 4; dx++) {
          const x = cx + dx;
          const y = cy + dy;
          const d = Math.max(Math.abs(dx), Math.abs(dy));
          if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4);
        }
      }
    };
    finder(3, 3);
    finder(size - 4, 3);
    finder(3, size - 4);
    if (ver > 1) {
      const n = Math.floor(ver / 7) + 2;
      const step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2;
      const pos = [6];
      for (let p = size - 7; pos.length < n; p -= step) pos.splice(1, 0, p);
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) continue;
          for (let dy = -2; dy <= 2; dy++) {
            for (let dx = -2; dx <= 2; dx++) set(pos[i] + dx, pos[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
          }
        }
      }
    }
    const drawFormat = (mask) => {
      const d = (FORMAT_BITS[ecl] << 3) | mask;
      let rem = d;
      for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      const b = ((d << 10) | rem) ^ 0x5412;
      const bit = (i) => ((b >>> i) & 1) !== 0;
      for (let i = 0; i <= 5; i++) set(8, i, bit(i));
      set(8, 7, bit(6));
      set(8, 8, bit(7));
      set(7, 8, bit(8));
      for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
      for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
      for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
      set(8, size - 8, true);
    };
    drawFormat(0);
    if (ver >= 7) {
      let rem = ver;
      for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
      const b = (ver << 12) | rem;
      for (let i = 0; i < 18; i++) {
        const dark = ((b >>> i) & 1) !== 0;
        const a = size - 11 + (i % 3);
        const c = Math.floor(i / 3);
        set(a, c, dark);
        set(c, a, dark);
      }
    }
    let i = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) {
        for (let j = 0; j < 2; j++) {
          const x = right - j;
          const upward = ((right + 1) & 2) === 0;
          const y = upward ? size - 1 - vert : vert;
          if (!fn[y][x] && i < codewords.length * 8) {
            modules[y][x] = ((codewords[i >>> 3] >>> (7 - (i & 7))) & 1) !== 0;
            i++;
          }
        }
      }
    }

    // Try the 8 masks and keep the easiest one to scan.
    const masks = [
      (x, y) => (x + y) % 2 === 0,
      (x, y) => y % 2 === 0,
      (x) => x % 3 === 0,
      (x, y) => (x + y) % 3 === 0,
      (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
      (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
      (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
      (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
    ];
    const applyMask = (m) => {
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) if (!fn[y][x] && masks[m](x, y)) modules[y][x] = !modules[y][x];
      }
    };
    let bestMask = 0;
    let bestPenalty = Infinity;
    for (let m = 0; m < 8; m++) {
      applyMask(m);
      drawFormat(m);
      const p = penalty(modules, size);
      if (p < bestPenalty) {
        bestPenalty = p;
        bestMask = m;
      }
      applyMask(m);
    }
    applyMask(bestMask);
    drawFormat(bestMask);
    return { size, modules, version: ver, ecl, mask: bestMask, tp: hidden.length > 0 };
  }

  function penalty(m, size) {
    let p = 0;
    const line = (get) => {
      let run = 1;
      let s = '';
      for (let i = 0; i < size; i++) {
        const v = get(i);
        s += v ? '1' : '0';
        if (i > 0 && v === get(i - 1)) {
          run++;
          if (run === 5) p += 3;
          else if (run > 5) p += 1;
        } else run = 1;
      }
      let k = -1;
      while ((k = s.indexOf('1011101', k + 1)) >= 0) {
        const before = s.slice(Math.max(0, k - 4), k);
        const after = s.slice(k + 7, k + 11);
        if ((k >= 4 && before === '0000') || (k + 11 <= size && after === '0000')) p += 40;
      }
    };
    let dark = 0;
    for (let y = 0; y < size; y++) {
      line((x) => m[y][x]);
      line((x) => m[x][y]);
      for (let x = 0; x < size; x++) {
        if (m[y][x]) dark++;
        if (x < size - 1 && y < size - 1 && m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) p += 3;
      }
    }
    p += Math.floor(Math.abs((dark * 100) / (size * size) - 50) / 5) * 10;
    return p;
  }

  /** An SVG string with a 4-module quiet zone. */
  function svg(text, opts) {
    opts = opts || {};
    const q = make(text);
    const n = q.size + 8;
    let d = '';
    for (let y = 0; y < q.size; y++) {
      for (let x = 0; x < q.size; x++) if (q.modules[y][x]) d += 'M' + (x + 4) + ' ' + (y + 4) + 'h1v1h-1z';
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + n + ' ' + n + '" shape-rendering="crispEdges"' +
      (opts.label ? ' role="img" aria-label="' + String(opts.label).replace(/[<>&"]/g, '') + '"' : '') + '>' +
      '<rect width="' + n + '" height="' + n + '" fill="' + (opts.light || '#fff') + '"/>' +
      '<path d="' + d + '" fill="' + (opts.dark || '#000') + '"/></svg>';
  }

  /** A name as UTF-8, whole letters only, up to 24 bytes. */
  function nameBytes(name) {
    let n = [];
    for (const ch of String(name || '').replace(/[\u0000-\u001f\u007f]/g, '').trim()) {
      const b = utf8(ch);
      if (n.length + b.length > 24) break;
      n = n.concat(b);
    }
    return n;
  }

  /** The note hidden in a TP QR from 2.4.3 / 2.5.3: "TPQR", format 1, then who made it. */
  function tpMarker(name) {
    const n = nameBytes(name);
    return [0x54, 0x50, 0x51, 0x52, 1, n.length].concat(n);
  }

  // ---- TP-only TP QRs: "Scan with TP Browser" + TPQR1.<scrambled> ----
  const TP_HINT = 'Scan with TP Browser';
  const TP_TAG = 'TPQR1.';
  const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

  function fnv(bytes) {
    let h = 0x811c9dc5;
    for (const b of bytes) h = Math.imul(h ^ b, 0x01000193) >>> 0;
    return h >>> 0;
  }

  /** The same scramble both ways: XOR with a stream seeded by the code's own check number. */
  function scramble(bytes, seed) {
    let x = (seed ^ 0x54505152) >>> 0 || 0x9e3779b9;
    return bytes.map((b) => {
      x ^= x << 13;
      x >>>= 0;
      x ^= x >>> 17;
      x ^= x << 5;
      x >>>= 0;
      return b ^ (x >>> 24);
    });
  }

  function b64(bytes) {
    let out = '';
    for (let i = 0; i < bytes.length; i += 3) {
      const n = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0);
      const k = Math.min(3, bytes.length - i) + 1;
      for (let j = 0; j < k; j++) out += B64[(n >> (18 - 6 * j)) & 63];
    }
    return out;
  }

  function unb64(text) {
    const out = [];
    let n = 0;
    let bits = 0;
    for (const ch of text) {
      const v = B64.indexOf(ch);
      if (v < 0) return null;
      n = (n << 6) | v;
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        out.push((n >> bits) & 0xff);
      }
    }
    return out;
  }

  /** What a TP QR holds: the hint other apps show, then the scrambled link and name. */
  function tpEncode(url, name) {
    let u = String(url);
    let flags = 0;
    if (/^https:\/\//.test(u)) {
      flags |= 1;
      u = u.slice(8);
    }
    if ((flags & 1) && /^www\./.test(u)) {
      flags |= 2;
      u = u.slice(4);
    }
    const n = nameBytes(name);
    const plain = [flags, n.length].concat(n, utf8(u));
    const check = fnv(plain);
    const head = [check >>> 24, (check >>> 16) & 255, (check >>> 8) & 255, check & 255];
    return TP_HINT + '\n' + TP_TAG + b64(head.concat(scramble(plain, check)));
  }

  /** Reads a TP QR's text: { url, name }, or null if it isn't one (or was damaged or tampered with). */
  function tpDecode(text) {
    const m = /(?:^|\s)TPQR1\.([A-Za-z0-9_-]{8,})\s*$/.exec(String(text || ''));
    if (!m) return null;
    const bytes = unb64(m[1]);
    if (!bytes || bytes.length < 6) return null;
    const check = ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;
    const plain = scramble(bytes.slice(4), check);
    if (fnv(plain) !== check) return null;
    const flags = plain[0];
    const len = plain[1];
    if (len > 24 || 2 + len > plain.length) return null;
    const dec = (arr) => {
      try {
        return decodeURIComponent(escape(String.fromCharCode.apply(null, arr)));
      } catch (e) {
        return null;
      }
    };
    const name = dec(plain.slice(2, 2 + len));
    let url = dec(plain.slice(2 + len));
    if (name == null || url == null) return null;
    if (flags & 2) url = 'www.' + url;
    if (flags & 1) url = 'https://' + url;
    return { url, name: name.replace(/[\u0000-\u001f\u007f]/g, '').trim() };
  }

  // TP's logo: TP on the purple-to-blue square, with its orbit. Used in TP QR codes and the scan animation.
  function logoSvg(id) {
    const g = 'tplogo' + (id || '');
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" aria-hidden="true">' +
      '<defs><linearGradient id="' + g + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8b5cf6"/><stop offset="1" stop-color="#3b9cf5"/></linearGradient></defs>' +
      '<rect width="100" height="100" rx="24" fill="url(#' + g + ')"/>' +
      '<ellipse cx="51" cy="55" rx="41" ry="13" transform="rotate(-16 51 55)" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="3.2"/>' +
      '<text x="49" y="69" text-anchor="middle" font-family="system-ui,-apple-system,Roboto,Arial,sans-serif" font-weight="900" font-size="47" fill="#fff" letter-spacing="-2">TP</text>' +
      '<circle cx="81" cy="21" r="5.5" fill="#fff"/></svg>';
  }

  function roundRect(x, y, w, h, r) {
    if (!r) return 'M' + x + ' ' + y + 'h' + w + 'v' + h + 'h-' + w + 'z';
    return 'M' + (x + r) + ' ' + y + 'h' + (w - 2 * r) + 'a' + r + ' ' + r + ' 0 0 1 ' + r + ' ' + r + 'v' + (h - 2 * r) + 'a' + r + ' ' + r + ' 0 0 1-' + r + ' ' + r +
      'h-' + (w - 2 * r) + 'a' + r + ' ' + r + ' 0 0 1-' + r + '-' + r + 'v-' + (h - 2 * r) + 'a' + r + ' ' + r + ' 0 0 1 ' + r + '-' + r + 'z';
  }

  /** A TP QR as an SVG string: TP's colours, rounded modules and the logo in the middle. */
  function tpSvg(text, opts) {
    opts = opts || {};
    // Level Q: a quarter of the code can be covered (by the logo) and it still reads.
    const q = make(tpEncode(text, opts.name), { ecl: 2 });
    const n = q.size;
    const quiet = 4;
    const full = n + quiet * 2;
    // The logo's spot: an odd number of modules in the middle (other readers tested fine up to about a fifth).
    let box = Math.round(n * (opts._logo || 0.18));
    if (box % 2 === 0) box++;
    const lo = (n - box) / 2;
    const hi = lo + box;
    const inFinder = (x, y) => (x < 8 && y < 8) || (x >= n - 8 && y < 8) || (x < 8 && y >= n - 8);
    const inLogo = (x, y) => x >= lo && x < hi && y >= lo && y < hi;
    const dark = (x, y) => x >= 0 && y >= 0 && x < n && y < n && q.modules[y][x] && !inFinder(x, y) && !inLogo(x, y);
    // Modules touch (so scanners see solid runs); only corners with no dark neighbour beside them are rounded.
    const r = opts._r != null ? opts._r : 0.35;
    const k = (v) => Math.round(v * 1000) / 1000;
    let d = '';
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        if (!dark(x, y)) continue;
        const up = dark(x, y - 1);
        const dn = dark(x, y + 1);
        const lf = dark(x - 1, y);
        const rt = dark(x + 1, y);
        const tl = !up && !lf ? r : 0;
        const tr = !up && !rt ? r : 0;
        const br = !dn && !rt ? r : 0;
        const bl = !dn && !lf ? r : 0;
        const X = x + quiet;
        const Y = y + quiet;
        d += 'M' + k(X + tl) + ' ' + Y + 'H' + k(X + 1 - tr) + (tr ? 'a' + tr + ' ' + tr + ' 0 0 1 ' + tr + ' ' + tr : '') +
          'V' + k(Y + 1 - br) + (br ? 'a' + br + ' ' + br + ' 0 0 1-' + br + ' ' + br : '') +
          'H' + k(X + bl) + (bl ? 'a' + bl + ' ' + bl + ' 0 0 1-' + bl + '-' + bl : '') +
          'V' + k(Y + tl) + (tl ? 'a' + tl + ' ' + tl + ' 0 0 1 ' + tl + '-' + tl : '') + 'z';
      }
    }
    // Corner squares: a ring and a centre with gently rounded corners (scanners still see squares).
    const fr = opts._fr != null ? opts._fr : 0.3;
    let f = '';
    [[0, 0], [n - 7, 0], [0, n - 7]].forEach(([fx, fy]) => {
      const x = fx + quiet;
      const y = fy + quiet;
      f += '<path fill-rule="evenodd" fill="url(#tpq)" d="' + roundRect(x, y, 7, 7, fr) + roundRect(x + 1, y + 1, 5, 5, Math.max(0, fr - 0.6)) + '"/>' +
        '<path fill="url(#tpq)" d="' + roundRect(x + 2, y + 2, 3, 3, Math.max(0, fr * 0.6)) + '"/>';
    });
    const L = lo + quiet;
    const logo = '<rect x="' + (L - 0.4) + '" y="' + (L - 0.4) + '" width="' + (box + 0.8) + '" height="' + (box + 0.8) + '" rx="' + (box * 0.3) + '" fill="#fff"/>' +
      '<svg x="' + (L + 0.35) + '" y="' + (L + 0.35) + '" width="' + (box - 0.7) + '" height="' + (box - 0.7) + '" viewBox="0 0 100 100">' + logoSvg('q').replace(/^<svg[^>]*>/, '');
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + full + ' ' + full + '"' +
      (opts.label ? ' role="img" aria-label="' + String(opts.label).replace(/[<>&"]/g, '') + '"' : '') + '>' +
      '<defs><linearGradient id="tpq" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="' + full + '" y2="' + full + '"><stop offset="0" stop-color="#5b34e8"/><stop offset="1" stop-color="#2a6fd6"/></linearGradient></defs>' +
      '<rect width="' + full + '" height="' + full + '" rx="' + (quiet * 0.9) + '" fill="#fff"/>' +
      '<path d="' + d + '" fill="url(#tpq)"/>' + f + logo + '</svg>';
  }

  const api = { make, svg, tpSvg, tpMarker, tpEncode, tpDecode, logoSvg };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.TPQR = api;
})(typeof window !== 'undefined' ? window : globalThis);
