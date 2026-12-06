// Typing without touching the DOM: the text is already on the page, and the part
// not yet typed is hidden with the CSS Custom Highlight API (::highlight(unbuilt)
// in agents.css). A character appearing is one Range boundary moving, so layout
// never changes and bold spans are bold the moment they show.

/** Flatten text node contents into characters. Whitespace the layout collapses is marked `skip`. */
export function listCharacters(texts) {
  const chars = [];
  let spaceBefore = true;
  texts.forEach((text, n) => {
    for (let offset = 0; offset < text.length; offset++) {
      const space = /\s/.test(text[offset]);
      chars.push({ n, offset, ch: space ? ' ' : text[offset], skip: space && spaceBefore });
      spaceBefore = space;
    }
  });
  // Trailing whitespace is collapsed too.
  for (let i = chars.length - 1; i >= 0 && chars[i].ch === ' '; i--) chars[i].skip = true;
  return chars;
}

/**
 * When each character appears, in ms from the start: roughly `cps` characters a
 * second, uneven like a person, with a breath after punctuation.
 */
export function typingSchedule(chars, cps, random = Math.random) {
  const base = 1000 / cps;
  let time = 0;
  let previous = '';
  return chars.map((c) => {
    if (!c.skip) {
      let gap = base * (0.55 + random() * 0.9);
      if (/[,.;:]/.test(previous)) gap += base * 2.2;
      else if (previous === ' ') gap += base * 0.25;
      time += gap;
      previous = c.ch;
    }
    return time;
  });
}

export const supportsHighlight = () => typeof globalThis.Highlight === 'function' && !!globalThis.CSS?.highlights;

let registry = null;
function unbuiltHighlight() {
  if (!registry) {
    registry = new Highlight();
    CSS.highlights.set('unbuilt', registry);
  }
  return registry;
}

/** The typing state of one element. */
export function createTypeJob(el) {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) if (walker.currentNode.data.length) nodes.push(walker.currentNode);
  const chars = listCharacters(nodes.map((n) => n.data));
  const highlighted = supportsHighlight();
  const probe = document.createRange();
  let hidden = null; // live Range over everything not yet typed
  let typed = 0;

  function show(count) {
    typed = Math.max(0, Math.min(chars.length, count));
    if (!highlighted) return;
    if (typed >= chars.length) {
      if (hidden) unbuiltHighlight().delete(hidden);
      hidden = null;
      return;
    }
    const first = chars[typed];
    if (!hidden) {
      hidden = document.createRange();
      const last = nodes[nodes.length - 1];
      hidden.setEnd(last, last.data.length);
      hidden.setStart(nodes[first.n], first.offset);
      unbuiltHighlight().add(hidden);
    } else hidden.setStart(nodes[first.n], first.offset);
  }

  function charRect(i) {
    const c = chars[i];
    probe.setStart(nodes[c.n], c.offset);
    probe.setEnd(nodes[c.n], c.offset + 1);
    const rects = probe.getClientRects();
    return rects[rects.length - 1];
  }

  /** Where the caret sits after `count` characters, in viewport coordinates. */
  function caretRect(count = typed) {
    for (let i = count - 1; i >= 0; i--) {
      const r = charRect(i);
      if (r && r.width > 0) return { x: r.right, y: r.top, h: r.height };
    }
    for (let i = 0; i < chars.length; i++) {
      const r = charRect(i);
      if (r && r.width > 0) return { x: r.left, y: r.top, h: r.height };
    }
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, h: r.height };
  }

  return {
    el,
    chars,
    highlighted,
    show,
    hide: () => show(0),
    finish: () => show(chars.length),
    caretRect,
    get typed() {
      return typed;
    },
    get pending() {
      return !!hidden;
    },
  };
}

/**
 * The I-beam that marks where an agent is typing. Stem and serifs are separate
 * pieces moved with transforms: changing a height would count as layout shift.
 */
export function createCaret(overlay, color) {
  const node = document.createElement('div');
  node.className = 'caret';
  node.style.setProperty('--c', color);
  node.innerHTML = '<i class="caret__stem"></i><i class="caret__serif"></i><i class="caret__serif"></i>';
  const [stem, top, bottom] = node.children;
  overlay.layer.appendChild(node);
  const s = { x: 0, y: 0, h: 16, fixed: false, on: false, ttl: null, dirty: false, height: 0 };

  return {
    place(x, y, h, fixed = false) {
      Object.assign(s, { x, y, h, fixed, dirty: true });
    },
    /** Solid while typing. */
    show() {
      s.on = true;
      s.ttl = null;
      node.classList.add('is-on');
      node.classList.remove('is-blinking');
    },
    /** Blink for a moment, then go. */
    linger(ms) {
      if (!s.on) return;
      s.ttl = ms;
      node.classList.add('is-blinking');
    },
    hide() {
      s.on = false;
      s.ttl = null;
      node.classList.remove('is-on', 'is-blinking');
    },
    get active() {
      return s.on;
    },
    render(dt, scrollX, scrollY) {
      if (!s.on) return;
      if (s.ttl !== null && (s.ttl -= dt) <= 0) {
        this.hide();
        return;
      }
      if (!s.dirty && !s.fixed) return;
      s.dirty = false;
      const h = Math.round(s.h * 0.92);
      if (h !== s.height) {
        s.height = h;
        stem.style.transform = `scaleY(${h})`;
        bottom.style.transform = `translateY(${h - 1}px)`;
        top.style.transform = 'translateY(-1px)';
      }
      node.style.transform = `translate(${s.x + (s.fixed ? scrollX : 0)}px, ${s.y + s.h * 0.04 + (s.fixed ? scrollY : 0)}px)`;
    },
    destroy() {
      node.remove();
    },
  };
}
