/* APEX physics — maths for the new bike model.
   PM: sine, cosine and arctangent of our own, built from plus, minus, times and divide only. Browsers may differ in the last digit of
   Math.sin and friends; these do not, so the same inputs give the same ride everywhere (replays, best times).
   V: vectors as arrays of three numbers. Every function writes into the array it is given - nothing is allocated while riding. */
(function (root) {
  'use strict';
  const AX = root.AX;
  const PI = 3.141592653589793, HALF_PI = 1.5707963267948966, QUARTER_PI = 0.7853981633974483;
  const TAN_PI_8 = 0.41421356237309503;

  function sinPoly(r) { const r2 = r * r; return r * (1 + r2 * (-1 / 6 + r2 * (1 / 120 + r2 * (-1 / 5040 + r2 * (1 / 362880 + r2 * (-1 / 39916800 + r2 / 6227020800)))))); }
  function cosPoly(r) { const r2 = r * r; return 1 + r2 * (-1 / 2 + r2 * (1 / 24 + r2 * (-1 / 720 + r2 * (1 / 40320 + r2 * (-1 / 3628800 + r2 * (1 / 479001600 - r2 / 87178291200)))))); }
  function sin(x) {
    const k = Math.round(x / HALF_PI), r = x - k * HALF_PI, q = ((k % 4) + 4) % 4;
    return q === 0 ? sinPoly(r) : q === 1 ? cosPoly(r) : q === 2 ? -sinPoly(r) : -cosPoly(r);
  }
  function cos(x) { return sin(x + HALF_PI); }
  function atanSmall(x) { const x2 = x * x; let s = 0; for (let n = 33; n >= 1; n -= 2) s = 1 / n - x2 * s; return x * s; }   // |x| <= tan(pi/8)
  function atan(x) {
    if (x < 0) return -atan(-x);
    if (x > 1) return HALF_PI - atan(1 / x);
    return x > TAN_PI_8 ? QUARTER_PI + atanSmall((x - 1) / (x + 1)) : atanSmall(x);
  }
  function atan2(y, x) {
    if (x > 0) return atan(y / x);
    if (x < 0) return y >= 0 ? atan(y / x) + PI : atan(y / x) - PI;
    return y > 0 ? HALF_PI : y < 0 ? -HALF_PI : 0;
  }
  function asin(x) { return x >= 1 ? HALF_PI : x <= -1 ? -HALF_PI : atan2(x, Math.sqrt(1 - x * x)); }
  AX.PM = { PI, sin, cos, tan: (x) => sin(x) / cos(x), atan, atan2, asin, sqrt: Math.sqrt };

  const V = {
    set(o, x, y, z) { o[0] = x; o[1] = y; o[2] = z; return o; },
    copy(o, a) { o[0] = a[0]; o[1] = a[1]; o[2] = a[2]; return o; },
    add(o, a, b) { o[0] = a[0] + b[0]; o[1] = a[1] + b[1]; o[2] = a[2] + b[2]; return o; },
    sub(o, a, b) { o[0] = a[0] - b[0]; o[1] = a[1] - b[1]; o[2] = a[2] - b[2]; return o; },
    /* o = a + b * s */
    addS(o, a, b, s) { o[0] = a[0] + b[0] * s; o[1] = a[1] + b[1] * s; o[2] = a[2] + b[2] * s; return o; },
    scale(o, a, s) { o[0] = a[0] * s; o[1] = a[1] * s; o[2] = a[2] * s; return o; },
    dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; },
    cross(o, a, b) { const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0]; o[0] = x; o[1] = y; o[2] = z; return o; },
    len(a) { return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]); },
    norm(o, a) { const l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1; o[0] = a[0] / l; o[1] = a[1] / l; o[2] = a[2] / l; return o; },
    /* R is a rotation as nine numbers, row by row: world = R * body */
    rot(o, R, a) { const x = R[0] * a[0] + R[1] * a[1] + R[2] * a[2], y = R[3] * a[0] + R[4] * a[1] + R[5] * a[2], z = R[6] * a[0] + R[7] * a[1] + R[8] * a[2]; o[0] = x; o[1] = y; o[2] = z; return o; },
    /* the other way: body = R^T * world */
    rotT(o, R, a) { const x = R[0] * a[0] + R[3] * a[1] + R[6] * a[2], y = R[1] * a[0] + R[4] * a[1] + R[7] * a[2], z = R[2] * a[0] + R[5] * a[1] + R[8] * a[2]; o[0] = x; o[1] = y; o[2] = z; return o; },
    /* turn a about the unit axis u by the angle with sine s and cosine c (Rodrigues) */
    turn(o, a, u, s, c) {
      const d = (u[0] * a[0] + u[1] * a[1] + u[2] * a[2]) * (1 - c);
      const x = a[0] * c + (u[1] * a[2] - u[2] * a[1]) * s + u[0] * d, y = a[1] * c + (u[2] * a[0] - u[0] * a[2]) * s + u[1] * d, z = a[2] * c + (u[0] * a[1] - u[1] * a[0]) * s + u[2] * d;
      o[0] = x; o[1] = y; o[2] = z; return o;
    },
    /* rotation matrix from a unit quaternion [w, x, y, z] */
    quatToMat(R, q) {
      const w = q[0], x = q[1], y = q[2], z = q[3];
      R[0] = 1 - 2 * (y * y + z * z); R[1] = 2 * (x * y - w * z); R[2] = 2 * (x * z + w * y);
      R[3] = 2 * (x * y + w * z); R[4] = 1 - 2 * (x * x + z * z); R[5] = 2 * (y * z - w * x);
      R[6] = 2 * (x * z - w * y); R[7] = 2 * (y * z + w * x); R[8] = 1 - 2 * (x * x + y * y);
      return R;
    }
  };
  AX.V = V;
  if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof globalThis !== 'undefined' ? globalThis : window);
