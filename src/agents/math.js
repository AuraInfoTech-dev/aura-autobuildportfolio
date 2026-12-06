// Small maths used by the cursors and the typer. Pure functions, unit-tested.

export const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const easeOut = (t) => 1 - (1 - t) ** 3;
export const easeInOut = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/** Frame-rate independent smoothing factor: how far to close a gap in dt ms. */
export const follow = (dt, tau) => 1 - Math.exp(-dt / tau);

/** Seeded random numbers (mulberry32), so the build looks the same every time. */
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Ease-out that runs a little past the end and settles back. `amount` is how far
 * past, as a fraction of the whole move (0 gives a plain cubic ease-out).
 */
export function overshootEase(amount) {
  if (amount <= 0) return easeOut;
  // The peak of back-out with constant c is 4c³ / 27(c+1)². Solve for c.
  let lo = 0;
  let hi = 6;
  for (let i = 0; i < 40; i++) {
    const c = (lo + hi) / 2;
    if ((4 * c ** 3) / (27 * (c + 1) ** 2) > amount) hi = c;
    else lo = c;
  }
  const c = lo;
  return (t) => 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
}

/**
 * A slightly curved path from a to b: a quadratic Bézier whose control point
 * sits `bend` × distance to one side. t may run a little past 1 (overshoot).
 */
export function arc(a, b, bend) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const c = { x: (a.x + b.x) / 2 - dy * bend, y: (a.y + b.y) / 2 + dx * bend };
  return (t) => {
    const u = 1 - t;
    return {
      x: u * u * a.x + 2 * u * t * c.x + t * t * b.x,
      y: u * u * a.y + 2 * u * t * c.y + t * t * b.y,
    };
  };
}

/** How long a human-ish move over `distance` px takes, in ms. */
export const moveDuration = (distance) => clamp(190 + distance * 0.3, 200, 620);
