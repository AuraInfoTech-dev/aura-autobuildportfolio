// What each step type does on screen. Every op reveals something that is already
// in its final place: only opacity, transforms, clip-path, paint properties and
// the overlay ever change. Elements are measured once as a step starts.
//
// Reveals run as native (WAAPI) animations, which leave nothing behind when
// cancelled; motion supplies the spring curve.

import { spring } from 'motion';
import { arc, clamp, easeInOut, easeOut, follow, lerp, moveDuration, overshootEase } from './math.js';
import { anchor } from './overlay.js';
import { typingSchedule } from './typer.js';
import { counterParts, describe, modesOn } from './unbuilt.js';

/** A motion spring, as a duration and CSS linear() easing for element.animate(). */
function springCurve(options) {
  const [time, ...curve] = String(spring({ keyframes: [0, 1], ...options })).split(' ');
  const easing = curve.join(' ');
  const supported = globalThis.CSS?.supports?.('animation-timing-function', easing);
  return { duration: parseFloat(time), easing: supported ? easing : 'cubic-bezier(0.34, 1.56, 0.64, 1)' };
}
const POP = springCurve({ stiffness: 520, damping: 24 });
const WIPE = 'cubic-bezier(0.65, 0, 0.25, 1)';

const px = (n) => Math.round(n);
const sizeOf = (r) => `${px(r.w)}×${px(r.h)}`;
const dragMs = (r) => clamp(170 + Math.hypot(r.w, r.h) * 0.22, 210, 520);
const tidyText = (text) => text.replace(/\s+/g, ' ').trim();
const shorten = (text, max = 26) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const radiusOf = (el, r) => Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, r.w / 2, r.h / 2);
const camel = (prop) => prop.replace(/-(\w)/g, (_, c) => c.toUpperCase());

const viewportPoint = (vx, vy) => ({
  x: window.scrollX + vx * window.innerWidth,
  y: window.scrollY + vy * window.innerHeight,
  fixed: false,
});

/** Move the cursor to a point along a slightly curved path that settles with a tiny overshoot. */
export async function glide(ctx, dest, { duration, curve } = {}) {
  const { cursor } = ctx;
  cursor.show();
  cursor.toSpace(!!dest.fixed);
  const from = { x: cursor.x, y: cursor.y };
  const distance = Math.hypot(dest.x - from.x, dest.y - from.y);
  const ms = duration ?? moveDuration(distance);
  if (distance < 3 || ms <= 0) {
    cursor.set(dest.x, dest.y);
    return;
  }
  const bend = curve ?? (0.07 + ctx.random() * 0.1) * (ctx.random() < 0.5 ? -1 : 1);
  const path = arc(from, dest, bend);
  const ease = overshootEase(Math.min(3.5, distance * 0.05) / distance);
  await ctx.tween(ms, (p) => {
    const q = path(ease(p));
    cursor.set(q.x, q.y);
  });
  cursor.set(dest.x, dest.y);
}

/** Drag out a selection from the top-left corner of a rect to its bottom-right. */
async function dragBox(ctx, r, ms, onFrame) {
  ctx.cursor.press(true);
  await ctx.tween(ms, (p) => {
    const e = easeInOut(p);
    const w = r.w * e;
    const h = r.h * e;
    ctx.selection.set(r.x, r.y, w, h, r.fixed);
    ctx.cursor.set(r.x + w, r.y + h);
    onFrame?.(w, h);
  });
  ctx.cursor.press(false);
}

/** Fade an element's contents in, leaving anything still unbuilt hidden. */
function revealContents(ctx, el) {
  el.classList.remove('is-drawing');
  for (const child of el.children) {
    // A single keyframe: from transparent to whatever the stylesheet says.
    ctx.native(child, [{ opacity: 0, offset: 0 }], { duration: 220, easing: 'ease-out' });
  }
}

async function popIn(ctx, el, s) {
  const r = ctx.rect(el);
  await glide(ctx, anchor(r, [0.55, 0.62]), { duration: s.approach });
  ctx.selection.release();
  ctx.cursor.click();
  ctx.markBuilt(el, 'create');
  ctx.native(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 140, easing: 'ease-out' });
  ctx.native(el, [{ scale: 0.8 }, { scale: 1 }], POP);
  await ctx.sleep(s.duration ?? 160);
}

function makeGhost(source, r) {
  const ghost = source.cloneNode(true);
  for (const n of [ghost, ...ghost.querySelectorAll('*')]) {
    // A clone must never answer to a script target or take focus.
    for (const attr of ['id', 'data-b', 'data-build', 'href', 'tabindex', 'aria-labelledby', 'style']) n.removeAttribute(attr);
    for (const c of [...n.classList]) if (c.startsWith('b-') || c === 'is-drawing') n.classList.remove(c);
  }
  ghost.classList.add('ghost');
  ghost.style.cssText = `width:${r.w}px;height:${r.h}px;transform:translate(${r.x}px,${r.y}px)`;
  return ghost;
}

export const ops = {
  async move(ctx, s) {
    let dest;
    if (typeof s.target === 'object') {
      dest = viewportPoint(s.target.vx, s.target.vy);
      ctx.log('move → canvas');
    } else {
      const el = ctx.find(s.target);
      dest = anchor(ctx.rect(el), s.at ?? [0.8, 0.65]);
      ctx.log(`move → ${describe(el)}`);
    }
    await glide(ctx, dest, s);
  },

  async select(ctx, s) {
    const el = ctx.find(s.target);
    const r = ctx.rect(el);
    ctx.log(`select ${describe(el)} ${sizeOf(r)}`);
    ctx.selection.release();
    if (s.drag === false) {
      await glide(ctx, anchor(r, [1, 1], 1, 1), { duration: s.approach });
      ctx.cursor.click();
    } else {
      await glide(ctx, anchor(r, [0, 0]), { duration: s.approach });
      await dragBox(ctx, r, s.duration ?? dragMs(r));
    }
    ctx.selection.attach(el);
    if (s.hold !== undefined) {
      await ctx.sleep(s.hold);
      ctx.selection.release();
    }
  },

  async deselect(ctx) {
    ctx.selection.release();
  },

  async create(ctx, s) {
    const el = ctx.find(s.target);
    ctx.log(`create ${describe(el)}`);
    if (s.from === 'pop') return popIn(ctx, el, s);
    ctx.selection.release();
    await glide(ctx, anchor(ctx.rect(el), [0, 0]), { duration: s.approach });
    const r = ctx.rect(el);
    const radius = radiusOf(el, r);
    const clip = (w, h) => `inset(0px ${Math.max(0, r.w - w)}px ${Math.max(0, r.h - h)}px 0px round ${radius}px)`;
    ctx.touch(el, 'clip-path');
    el.classList.add('is-drawing');
    el.style.clipPath = clip(0, 0);
    ctx.markBuilt(el, 'create');
    await dragBox(ctx, r, s.duration ?? dragMs(r), (w, h) => (el.style.clipPath = clip(w, h)));
    el.style.clipPath = '';
    revealContents(ctx, el);
    ctx.selection.attach(el);
    ctx.selection.releaseAfter(s.keep ?? 320);
  },

  async type(ctx, s) {
    const el = ctx.find(s.target);
    const text = tidyText(el.textContent);
    if (s.text !== undefined && tidyText(s.text) !== text) {
      console.warn(`[agents] script text "${s.text}" differs from the page: "${text}"`);
    }
    const job = ctx.typeJob(el);
    ctx.releaseGhost(el);
    ctx.log(`type '${shorten(text)}'`);

    const pinned = ctx.overlay.isFixed(el);
    const caretAt = (count) => {
      const c = job.caretRect(count);
      return { x: c.x + (pinned ? 0 : window.scrollX), y: c.y + (pinned ? 0 : window.scrollY), h: c.h, fixed: pinned };
    };
    const rest = (c) => ({ x: c.x + 12, y: c.y + c.h * 0.78, fixed: c.fixed });
    const start = caretAt(0);
    if (!ctx.selection.element?.contains(el)) ctx.selection.releaseAfter(160);
    await glide(ctx, rest(start), { duration: s.approach ?? 200 });

    const times = typingSchedule(job.chars, s.cps ?? 28, ctx.random);
    const total = times.at(-1) ?? 0;
    if (!job.highlighted) {
      ctx.touch(el, 'opacity');
      ctx.markBuilt(el, 'type');
      ctx.native(el, [{ opacity: 0 }, { opacity: 1 }], { duration: total, fill: 'backwards' });
    }
    ctx.caret.place(start.x, start.y, start.h, pinned);
    ctx.caret.show();
    let shown = 0;
    let goal = rest(start);
    await ctx.tween(total, (p, dt) => {
      const now = p * total;
      let next = shown;
      while (next < times.length && times[next] <= now) next += 1;
      if (p === 1) next = times.length;
      if (next !== shown) {
        shown = next;
        job.show(shown);
        const c = caretAt(shown);
        ctx.caret.place(c.x, c.y, c.h, pinned);
        goal = rest(c);
      }
      // The pointer drifts along behind the caret.
      const k = follow(dt, 130);
      ctx.cursor.set(ctx.cursor.x + (goal.x - ctx.cursor.x) * k, ctx.cursor.y + (goal.y - ctx.cursor.y) * k);
    });
    job.finish();
    ctx.markBuilt(el, 'type');
    ctx.caret.linger(s.linger ?? 240);
  },

  async fill(ctx, s) {
    const frame = ctx.find(s.target);
    const img = frame.matches('img') ? frame : frame.querySelector('img');
    if (s.src && !img.getAttribute('src')) img.src = s.src;
    const r = ctx.rect(frame);
    ctx.log(`fill ${describe(img)} ${sizeOf(r)}`);
    await glide(ctx, anchor(r, [0.62, 0.58]), { duration: s.approach });
    ctx.selection.attach(frame);
    await ctx.sleep(110);
    ctx.cursor.click();
    // Layers over the image wipe away downwards: the empty frame first, then the colour.
    const layers = (n) => frame.querySelectorAll(`[data-wipe="${n}"]`);
    const wipe = (n, duration) => {
      for (const layer of layers(n)) {
        ctx.native(layer, [{ clipPath: 'inset(0% 0% 0% 0%)' }, { clipPath: 'inset(100% 0% 0% 0%)' }], { duration, easing: WIPE, fill: 'forwards' });
      }
    };
    wipe(1, 360);
    await ctx.sleep(250);
    wipe(2, 500);
    await ctx.sleep(s.duration ?? 520);
    ctx.markBuilt(frame, 'fill');
    ctx.selection.releaseAfter(280);
  },

  async duplicate(ctx, s) {
    const source = ctx.find(s.target);
    const targets = s.into.slice(0, s.count).map((t) => ctx.find(t));
    const r0 = ctx.rect(source);
    ctx.log(`duplicate ${describe(source)} ×${targets.length}`);
    await glide(ctx, anchor(r0, [0.62, 0.5]), { duration: s.approach });
    ctx.selection.attach(source);
    await ctx.sleep(90);
    ctx.cursor.press(true);

    const grab = { x: ctx.cursor.x - r0.x, y: ctx.cursor.y - r0.y };
    const flights = targets.map((target) => {
      const node = makeGhost(source, r0);
      ctx.layer.appendChild(node);
      ctx.cleanup(() => ctx.dropGhost(node));
      return { target, node, to: ctx.rect(target), landed: false };
    });
    const each = s.duration ?? 340;
    const stagger = s.stagger ?? 150;
    const total = each + stagger * (flights.length - 1);
    const ease = overshootEase(0.025);

    function land(f) {
      f.landed = true;
      ctx.markBuilt(f.target, 'dup');
      f.node.classList.add('ghost--landed');
      // The copy's text stays on top until someone types the real text under it.
      let waiting = 0;
      for (const real of f.target.querySelectorAll('[data-part]')) {
        const part = f.node.querySelector(`[data-part="${real.dataset.part}"]`);
        if (part && modesOn(real).includes('type')) {
          ctx.addGhost(real, part, f.node);
          waiting += 1;
        }
      }
      if (!waiting) ctx.dropGhost(f.node);
    }

    await ctx.tween(total, (p) => {
      const now = p * total;
      let lead = null;
      flights.forEach((f, i) => {
        const t = clamp((now - i * stagger) / each);
        if (t <= 0 || f.landed) return;
        const e = ease(t);
        const x = lerp(r0.x, f.to.x, e);
        const y = lerp(r0.y, f.to.y, e);
        f.node.style.transform = `translate(${x}px, ${y}px)`;
        lead = { x, y, w: f.to.w, h: f.to.h };
        if (t >= 1) land(f);
      });
      if (lead) {
        ctx.selection.set(lead.x, lead.y, lead.w, lead.h, r0.fixed);
        ctx.cursor.set(lead.x + grab.x, lead.y + grab.y);
      }
    });
    for (const f of flights) if (!f.landed) land(f);
    ctx.cursor.press(false);
    ctx.selection.releaseAfter(220);
  },

  async nudge(ctx, s) {
    const el = ctx.find(s.target);
    const off = ctx.rect(el); // where it sits before the nudge
    ctx.log(`nudge ${describe(el)} ${s.dx},${s.dy}`);
    await glide(ctx, anchor(off, [0.68, 0.58]), { duration: s.approach });
    ctx.selection.attach(el);
    await ctx.sleep(110);
    ctx.cursor.press(true);
    ctx.touch(el, 'translate');
    el.style.translate = `${-s.dx}px ${-s.dy}px`;
    ctx.markBuilt(el, 'nudge');
    const home = { x: off.x + s.dx, y: off.y + s.dy };
    const grab = { x: ctx.cursor.x - off.x, y: ctx.cursor.y - off.y };
    const back = overshootEase(0.12);
    // Two taps, like arrow keys.
    const hops = (p) => (p < 0.42 ? 0.55 * easeOut(p / 0.42) : p < 0.56 ? 0.55 : 0.55 + 0.45 * back((p - 0.56) / 0.44));
    await ctx.tween(s.duration ?? 380, (p) => {
      const left = 1 - hops(p);
      const x = -s.dx * left;
      const y = -s.dy * left;
      el.style.translate = `${x}px ${y}px`;
      ctx.selection.set(home.x + x, home.y + y, off.w, off.h, off.fixed);
      ctx.cursor.set(home.x + x + grab.x, home.y + y + grab.y);
    });
    el.style.translate = '';
    ctx.cursor.press(false);
    ctx.selection.attach(el);
    ctx.selection.releaseAfter(240);
  },

  async recolor(ctx, s) {
    const el = ctx.find(s.target);
    const r = ctx.rect(el);
    ctx.log(`recolor ${describe(el)} → ${s.value}`);
    await glide(ctx, anchor(r, [1, 0.25], 6, 0), { duration: s.approach });
    ctx.selection.attach(el);
    // A little colour picker pops up beside the pointer.
    const swatch = document.createElement('div');
    swatch.className = 'swatch';
    swatch.style.setProperty('--c', s.value);
    swatch.innerHTML = '<i></i><span></span>';
    swatch.lastChild.textContent = s.value;
    swatch.style.translate = `${ctx.cursor.x + 18}px ${ctx.cursor.y - 34 + (ctx.cursor.fixed ? window.scrollY : 0)}px`;
    ctx.layer.appendChild(swatch);
    const drop = ctx.cleanup(() => swatch.remove());
    await ctx.sleep(s.pick ?? 260);
    ctx.cursor.click();
    const from = getComputedStyle(el).getPropertyValue(s.prop);
    ctx.markBuilt(el, 'recolor');
    ctx.native(el, [{ [camel(s.prop)]: from }, { [camel(s.prop)]: s.value }], { duration: 280, easing: 'ease-out' });
    await ctx.sleep(300);
    swatch.remove();
    drop();
    ctx.selection.releaseAfter(220);
  },

  async stroke(ctx, s) {
    const el = ctx.find(s.target);
    // The wordmark (letters) or any group of paths marked .draw-lines (edges).
    const lines = el.matches('.draw-lines') ? el : el.querySelector('.wm-lines');
    const svg = lines.ownerSVGElement ?? lines;
    const paths = [...lines.querySelectorAll('path')];
    const glow = el.querySelector('.wm-glow');
    const r = ctx.rect(svg);
    const box = svg.viewBox.baseVal;
    const toPage = (p) => ({ x: r.x + (p.x * r.w) / box.width, y: r.y + (p.y * r.h) / box.height, fixed: r.fixed });
    const lengths = paths.map((p) => p.getTotalLength());
    ctx.log(`create ${describe(el)} · ${paths.length} ${lines === el ? 'edges' : 'glyphs'}`);
    await glide(ctx, toPage(paths[0].getPointAtLength(0)), { duration: s.approach });

    for (const p of paths) {
      ctx.touch(p, 'stroke-dasharray', 'stroke-dashoffset');
      p.style.strokeDasharray = '1 1';
      p.style.strokeDashoffset = '1';
    }
    if (glow) {
      ctx.touch(glow, 'opacity');
      glow.style.opacity = '0';
    }
    ctx.markBuilt(el, 'stroke');
    ctx.cursor.press(true);

    const each = s.each ?? 420;
    const stagger = s.stagger ?? 150;
    const total = each + stagger * (paths.length - 1);
    const drawn = new Array(paths.length).fill(0);
    await ctx.tween(total, (p, dt) => {
      const now = p * total;
      paths.forEach((path, i) => {
        if (drawn[i] === 1) return;
        const t = easeInOut(clamp((now - i * stagger) / each));
        if (t === drawn[i]) return;
        drawn[i] = t;
        path.style.strokeDashoffset = String(1 - t);
      });
      // The pointer traces the outline of the letter that started most recently.
      const lead = Math.min(paths.length - 1, Math.floor(now / stagger));
      const tip = toPage(paths[lead].getPointAtLength(lengths[lead] * drawn[lead]));
      const k = follow(dt, 45);
      ctx.cursor.set(ctx.cursor.x + (tip.x - ctx.cursor.x) * k, ctx.cursor.y + (tip.y - ctx.cursor.y) * k);
    });
    for (const p of paths) {
      p.style.strokeDasharray = '';
      p.style.strokeDashoffset = '';
    }
    ctx.cursor.press(false);
    if (glow) {
      glow.style.opacity = '';
      ctx.native(glow, [{ opacity: 0, offset: 0 }], { duration: 600, easing: 'ease-out' });
    }
  },

  async count(ctx, s) {
    const el = ctx.find(s.target);
    const counter = counterParts(el);
    ctx.log(`count ${describe(el)} → ${counter.final}`);
    await glide(ctx, anchor(ctx.rect(el), [0.16, 0.74]), { duration: s.approach });
    ctx.cursor.click();
    counter.live.textContent = counter.format(0);
    ctx.markBuilt(el, 'count');
    ctx.native(el, [{ opacity: 0, offset: 0 }], { duration: 160 });
    let shown = 0;
    await ctx.tween(s.duration ?? 520, (p) => {
      const n = Math.round(counter.value * easeOut(p));
      if (n !== shown) counter.live.textContent = counter.format((shown = n));
    });
    counter.live.textContent = counter.final;
  },

  async scatter(ctx, s) {
    ctx.selection.release();
    ctx.caret.hide();
    // Favour the edges of the viewport, out of the way of the words.
    const side = ctx.random() < 0.5 ? 0.04 + ctx.random() * 0.14 : 0.8 + ctx.random() * 0.14;
    const dest = viewportPoint(s.vx ?? side, s.vy ?? 0.14 + ctx.random() * 0.72);
    ctx.log('scatter');
    await glide(ctx, dest, { duration: s.duration ?? 620 + ctx.random() * 280, curve: s.curve });
  },
};
