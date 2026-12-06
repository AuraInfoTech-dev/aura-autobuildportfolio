// Runs inside Chromium (loaded by gen-halftone.mjs). Draws a stylised bust of a
// fictional person: a signed-distance model (head, curly hair, black shirt) lit
// like a studio portrait, then printed as a black-and-white halftone cutout on a
// transparent background. Coordinates are in a 420 × 520 frame, y up, z towards
// the camera.

(() => {
  const W = 420;
  const H = 520;
  const { sqrt, abs, min, max, sin, cos, hypot, floor, PI } = Math;

  const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
  const smin = (a, b, k) => {
    const h = clamp(0.5 + (0.5 * (b - a)) / k);
    return b + (a - b) * h - k * h * (1 - h);
  };
  const scut = (d, cut, k) => -smin(-d, cut, k);
  const sphere = (x, y, z, r) => hypot(x, y, z) - r;
  const ellipsoid = (x, y, z, a, b, c) => {
    const k0 = hypot(x / a, y / b, z / c);
    const k1 = hypot(x / (a * a), y / (b * b), z / (c * c)) || 1e-6;
    return (k0 * (k0 - 1)) / k1;
  };
  const capsule = (px, py, pz, ax, ay, az, bx, by, bz, ra, rb = ra) => {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const t = clamp(((px - ax) * dx + (py - ay) * dy + (pz - az) * dz) / (dx * dx + dy * dy + dz * dz));
    return hypot(px - ax - dx * t, py - ay - dy * t, pz - az - dz * t) - (ra + (rb - ra) * t);
  };

  let seed = 11;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // ------------------------------------------------------------------ curls
  const curls = [];
  while (curls.length < 330) {
    const u = random() * 2 - 1;
    const a = random() * PI * 2;
    const ring = sqrt(1 - u * u);
    const dir = [ring * cos(a), u, ring * sin(a)];
    const x = dir[0] * 117;
    const y = 40 + dir[1] * 122;
    const z = -14 + dir[2] * 120;
    const hairline = 92 + 9 * sin(x * 0.11) + 5 * sin(x * 0.29 + 1.3) - (abs(x) > 74 ? (abs(x) - 74) * 1.5 : 0);
    const onTop = y > hairline && z > 28;
    const crown = y > 70 && z <= 28;
    const sides = abs(x) > 86 && y > 6 && y <= 72 && z < 22;
    const back = z < -55 && y > -26;
    if (!(onTop || crown || sides || back)) continue;
    const lift = 1.0 + random() * 0.075 + (y > 100 ? 0.05 : 0);
    const r = (sides ? 9 : 11) + random() * (sides ? 5 : 9);
    curls.push([x * lift, 40 + (y - 40) * lift, -14 + (z + 14) * lift, r]);
  }
  // A few loose curls falling over the forehead.
  for (const c of [[-46, 90, 100, 12], [-26, 100, 108, 13], [10, 104, 108, 12], [-60, 76, 90, 10], [34, 101, 104, 11], [-8, 108, 108, 12]]) curls.push(c);

  const CELL = 20;
  const REACH = 16;
  const cells = new Map();
  const key = (i, j, k) => (i + 40) * 10000 + (j + 40) * 100 + (k + 40);
  for (const c of curls) {
    const span = c[3] + REACH;
    for (let i = floor((c[0] - span) / CELL); i <= floor((c[0] + span) / CELL); i++)
      for (let j = floor((c[1] - span) / CELL); j <= floor((c[1] + span) / CELL); j++)
        for (let k = floor((c[2] - span) / CELL); k <= floor((c[2] + span) / CELL); k++) {
          const id = key(i, j, k);
          if (!cells.has(id)) cells.set(id, []);
          cells.get(id).push(c);
        }
  }

  function hairDistance(x, y, z) {
    const bound = hypot(x, y - 44, z + 14) - 168;
    if (bound > 14) return bound;
    let d = ellipsoid(x, y - 38, z + 18, 112, 116, 116);
    d = scut(d, ellipsoid(x - 2, y + 34, z - 84, 98, 128, 92), 10); // face opening
    d = scut(d, ellipsoid(x, y + 110, z - 10, 170, 100, 170), 8); // nothing below the ears
    const list = cells.get(key(floor(x / CELL), floor(y / CELL), floor(z / CELL)));
    let near = REACH;
    if (list) for (const c of list) near = min(near, sphere(x - c[0], y - c[1], z - c[2], c[3]));
    d = smin(d, near, 4);
    return d + 1.7 * sin(x * 0.52) * sin(y * 0.49) * sin(z * 0.55);
  }

  // ------------------------------------------------------------------ scene
  const YAW = 0.34; // turned towards the viewer's right
  const ROLL = -0.045;
  let material = 'skin';
  let local = [0, 0, 0];

  function toHead(x, y, z) {
    const py = y + 70;
    const rx = x * cos(ROLL) + py * sin(ROLL);
    const ry = -x * sin(ROLL) + py * cos(ROLL);
    return [rx * cos(YAW) - z * sin(YAW), ry - 70, rx * sin(YAW) + z * cos(YAW)];
  }

  function headDistance(x, y, z) {
    let d = ellipsoid(x, y - 14, z + 4, 99, 126, 110); // skull
    d = smin(d, ellipsoid(x, y + 44, z - 18, 83, 82, 84), 28); // face mass
    d = smin(d, ellipsoid(x - 3, y + 100, z - 62, 36, 26, 32), 26); // chin
    d = smin(d, ellipsoid(x + 54, y + 24, z - 60, 32, 24, 32), 22); // cheekbones
    d = smin(d, ellipsoid(x - 60, y + 24, z - 58, 31, 24, 32), 22);
    d = smin(d, capsule(x, y, z, -58, 18, 84, 0, 20, 96, 14), 18); // brow ridge
    d = smin(d, capsule(x, y, z, 6, 20, 96, 66, 17, 80, 14), 18);
    d = scut(d, ellipsoid(x + 35, y + 3, z - 117, 24, 15, 23), 14); // sockets
    d = scut(d, ellipsoid(x - 43, y + 3, z - 114, 23, 15, 23), 14);
    d = smin(d, capsule(x, y, z, 5, 8, 100, 8, -40, 126, 6.5, 10.5), 11); // nose
    d = smin(d, sphere(x - 8, y + 43, z - 123, 12), 6);
    d = smin(d, sphere(x + 6, y + 47, z - 109, 9), 7);
    d = smin(d, sphere(x - 22, y + 47, z - 107, 9), 7);
    d = scut(d, sphere(x + 1, y + 55, z - 119, 4), 2.5); // nostrils
    d = scut(d, sphere(x - 17, y + 55, z - 118, 4), 2.5);
    d = smin(d, capsule(x, y, z, -20, -73, 101, 4, -69, 110, 3, 6), 6); // upper lip
    d = smin(d, capsule(x, y, z, 4, -69, 110, 31, -73, 99, 6, 3), 6);
    d = smin(d, capsule(x, y, z, -14, -84, 99, 25, -84, 97, 6.5), 6); // lower lip
    d = scut(d, capsule(x, y, z, -24, -77.5, 106, 5, -76.4, 117, 1.3), 1.5); // mouth line
    d = scut(d, capsule(x, y, z, 5, -76.4, 117, 35, -77.5, 104, 1.3), 1.5);
    // ear on the near side
    let ear = ellipsoid(x + 101, y + 18, z + 8, 13, 29, 19);
    ear = scut(ear, ellipsoid(x + 113, y + 18, z + 3, 7, 18, 11), 4);
    d = smin(d, ear, 6);
    d = smin(d, ellipsoid(x - 99, y + 18, z + 8, 11, 27, 18), 6);
    return d;
  }

  function scene(x, y, z) {
    local = toHead(x, y, z);
    const [hx, hy, hz] = local;
    const near = hypot(hx, hy, hz) - 200;
    let head = near > 10 ? near : headDistance(hx, hy, hz);
    const neck = capsule(x, y, z, 2, -70, -6, -4, -205, -18, 53, 60);
    let skin = smin(head, neck, 17);

    let eyes = 1e5;
    let brows = 1e5;
    if (near <= 10) {
      eyes = min(sphere(hx + 35, hy + 4, hz - 88, 17), sphere(hx - 43, hy + 4, hz - 86, 17));
      brows = min(
        capsule(hx, hy, hz, -59, 19, 101, -39, 27, 108, 2.2, 4.1),
        capsule(hx, hy, hz, -39, 27, 108, -13, 23, 109, 4.1, 3),
        capsule(hx, hy, hz, 22, 23, 109, 45, 27, 106, 3, 4.1),
        capsule(hx, hy, hz, 45, 27, 106, 66, 18, 91, 4.1, 2),
      );
    }

    // torso and collar
    let shirt = ellipsoid(x + 6, y + 352, z + 46, 232, 134, 108);
    shirt = smin(shirt, capsule(x, y, z, -128, -262, -42, 120, -264, -48, 52), 46);
    shirt = smin(shirt, ellipsoid(x + 4, y + 214, z + 22, 80, 40, 66), 22);
    // open V at the throat
    const vee = max(abs(x - 6 - (y + 262) * 0.0) - max(0, (y + 250) * 0.72), -(z - 6));
    shirt = scut(shirt, vee, 3);
    const collar = min(
      capsule(x, y, z, -62, -168, 22, -50, -190, 52, 8, 11),
      capsule(x, y, z, -50, -190, 52, -2, -248, 62, 12, 4),
      capsule(x, y, z, 58, -170, 20, 52, -192, 50, 8, 11),
      capsule(x, y, z, 52, -192, 50, 12, -248, 62, 12, 4),
    );
    shirt = min(shirt, collar);
    shirt += 1.1 * sin(x * 0.07 + sin(y * 0.045) * 2.4) * sin(y * 0.031 + x * 0.02); // folds

    const hair = near <= 24 ? hairDistance(hx, hy, hz) : near;

    let d = skin;
    material = 'skin';
    if (hair < d) [d, material] = [hair, 'hair'];
    if (shirt < d) [d, material] = [shirt, collar <= shirt + 1.4 ? 'collar' : 'shirt'];
    if (eyes < d) [d, material] = [eyes, 'eye'];
    if (brows < d) [d, material] = [brows, 'brow'];
    return d;
  }

  const norm = (v) => {
    const l = hypot(...v);
    return v.map((c) => c / l);
  };
  const KEY = norm([-0.62, 0.52, 0.6]);
  const FILL = norm([0.7, 0.05, 0.72]);
  const RIM = norm([0.86, 0.34, -0.38]);

  function normalAt(x, y, z) {
    const e = 0.6;
    const a = scene(x + e, y - e, z - e);
    const b = scene(x - e, y - e, z + e);
    const c = scene(x - e, y + e, z - e);
    const d = scene(x + e, y + e, z + e);
    return norm([a - b - c + d, -a - b + c + d, -a + b - c + d]);
  }

  function shadow(x, y, z) {
    let lit = 1;
    for (let t = 3, i = 0; i < 22 && t < 190; i++) {
      const d = scene(x + KEY[0] * t, y + KEY[1] * t, z + KEY[2] * t);
      if (d < 0.2) return 0.2;
      lit = min(lit, (5 * d) / t);
      t += max(2.5, min(d, 22));
    }
    return 0.2 + 0.8 * clamp(lit);
  }

  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  function shade(x, y, z) {
    scene(x, y, z);
    const mat = material;
    const [hx, hy, hz] = local;
    const n = normalAt(x, y, z);
    let albedo = { skin: 0.875, hair: 0.18, shirt: 0.12, collar: 0.19, eye: 0.84, brow: 0.14 }[mat];
    if (mat === 'eye') {
      const side = hx < 4 ? -35 : 43;
      const iris = hypot(hx - side - 4.5, hy + 5);
      if (iris < 7.4) albedo = 0.07;
      if (hypot(hx - side - 2, hy + 1) < 2.1) albedo = 1.35; // catchlight
      const lid = hy + 4 - (6.2 - 0.02 * (hx - side) ** 2);
      if (lid > 0) albedo = lid < 2.6 ? 0.12 : 0.62; // lash line, then the lid
      if (hy + 4 < -6.5) albedo = 0.55;
    }
    if (mat === 'skin') {
      const lips = hz > 80 && hy < -66 && hy > -92 && hx > -24 && hx < 35;
      if (lips) albedo = hy > -76.5 ? 0.6 : 0.86;
      if (lips && abs(hy + 76.6) < 1.5 && hx > -21 && hx < 31) albedo = 0.2;
      // stubble along the jaw and upper lip
      const jaw = clamp((-52 - hy) / 22) * clamp((hz - 20) / 30) * clamp((hy + 150) / 18);
      const grain = 0.5 + 0.5 * sin(hx * 2.1 + hy * 1.3) * sin(hy * 2.4 - hz * 1.7);
      if (!lips) albedo *= 1 - jaw * (0.11 + 0.12 * grain);
      // eyelid line
      for (const side of [-35, 43]) {
        const crease = abs(hy - (8 - 0.012 * (hx - side) ** 2));
        if (abs(hx - side) < 18 && crease < 1.2 && hz > 80) albedo *= 0.68;
      }
    }
    let ao = 0;
    for (let i = 1; i <= 4; i++) ao += max(0, i * 5 - scene(x + n[0] * i * 5, y + n[1] * i * 5, z + n[2] * i * 5)) / (i * 5) / (i + 1);
    ao = clamp(1 - ao * 0.82, mat === 'eye' || (mat === 'skin' && hz > 80 && hy < -60) ? 0.72 : 0.2, 1);
    let lit = shadow(x + n[0] * 1.5, y + n[1] * 1.5, z + n[2] * 1.5);
    if (mat === 'eye') lit = max(lit, 0.6);
    const key = max(0, dot(n, KEY)) * lit;
    let light = 0.25 * ao + 0.98 * key + 0.42 * max(0, dot(n, FILL)) * ao;
    const rim = max(0, dot(n, RIM)) ** 3;
    const half = norm([KEY[0], KEY[1], KEY[2] + 1]);
    const spec = max(0, dot(n, half)) ** (mat === 'hair' ? 14 : 30) * lit;
    const gloss = { skin: 0.13, hair: 0.5, shirt: 0.16, collar: 0.26, eye: 0.2, brow: 0.05 }[mat];
    const edge = { skin: 0.42, hair: 0.66, shirt: 0.46, collar: 0.5, eye: 0, brow: 0.1 }[mat];
    let out = albedo * light + spec * gloss + rim * edge;
    // the shirt fades into solid black at the bottom edge
    if (mat === 'shirt') out *= 1 - 0.35 * clamp((-250 - y) / 80);
    return clamp(out);
  }

  // ----------------------------------------------------------------- render
  function render(scale) {
    const w = W * scale;
    const h = H * scale;
    const lum = new Float32Array(w * h);
    const alpha = new Float32Array(w * h);
    for (let py = 0; py < h; py++) {
      const y = 192 - (py + 0.5) / scale;
      for (let px = 0; px < w; px++) {
        const x = (px + 0.5) / scale - W / 2;
        let z = 230;
        let closest = 1e9;
        let closestZ = 0;
        let hit = false;
        for (let i = 0; i < 130 && z > -190; i++) {
          const d = scene(x, y, z);
          if (d < closest) [closest, closestZ] = [d, z];
          if (d < 0.22) {
            hit = true;
            break;
          }
          z -= max(0.28, d * 0.78);
        }
        const i = py * w + px;
        if (hit) {
          lum[i] = shade(x, y, z);
          alpha[i] = 1;
        } else if (closest < 0.9 / scale) {
          lum[i] = shade(x, y, closestZ);
          alpha[i] = clamp(1 - closest * scale);
        }
      }
    }
    return { w, h, lum, alpha };
  }

  /** Print the render as a halftone: ink dots on paper, clipped to the figure. */
  function print(source, width, pitch) {
    const k = source.w / width;
    const height = Math.round(source.h / k);
    const sample = (arr, x, y) => {
      const sx = clamp(floor(x * k), 0, source.w - 1);
      const sy = clamp(floor(y * k), 0, source.h - 1);
      return arr[sy * source.w + sx];
    };
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const g = canvas.getContext('2d');

    const paper = g.createImageData(width, height);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        let a = 0;
        for (const [ox, oy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) a += sample(source.alpha, x + ox, y + oy) / 4;
        const i = (y * width + x) * 4;
        paper.data.set([241, 237, 231, Math.round(a * 255)], i);
      }
    g.putImageData(paper, 0, 0);
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = '#100e10';

    const angle = PI / 4;
    const reach = hypot(width, height);
    for (let v = -reach; v < reach; v += pitch)
      for (let u = -reach; u < reach; u += pitch) {
        const x = u * cos(angle) - v * sin(angle) + width / 2;
        const y = u * sin(angle) + v * cos(angle) + height / 2;
        if (x < -pitch || y < -pitch || x > width + pitch || y > height + pitch) continue;
        let l = 0;
        let a = 0;
        for (let j = -1; j <= 1; j++)
          for (let i = -1; i <= 1; i++) {
            const al = sample(source.alpha, x + (i * pitch) / 3, y + (j * pitch) / 3);
            l += sample(source.lum, x + (i * pitch) / 3, y + (j * pitch) / 3) * al;
            a += al;
          }
        if (a < 0.4) continue;
        l /= a;
        // an editorial S-curve: deep blacks, clean highlights
        const t = clamp((l - 0.035) / 0.84) ** 0.86;
        const tone = t * t * (3 - 2 * t) * 0.66 + t * 0.34;
        const dark = clamp(1 - tone);
        if (dark < 0.035) continue;
        g.beginPath();
        g.arc(x, y, pitch * 0.715 * sqrt(dark), 0, PI * 2);
        g.fill();
      }
    return canvas;
  }

  window.drawPortrait = (detail = 2) => {
    const source = render(detail);
    return {
      large: print(source, 840, 7.4).toDataURL('image/webp', 0.86),
      small: print(source, 420, 4.3).toDataURL('image/webp', 0.9),
    };
  };
})();
