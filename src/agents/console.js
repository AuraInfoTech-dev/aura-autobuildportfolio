// The build console: a live log of what the agents are doing, a status chip,
// Skip while building and Replay afterwards. Rows are fixed slots refilled in
// place, so nothing moves as lines arrive. Folded, the status chip carries the
// latest line while a build is running.

// The log only opens by itself where it would not sit on top of the hero.
const ROOMY = '(min-width: 721px) and (min-height: 860px)';

export function createConsole(root, { onSkip, onReplay } = {}) {
  const rows = [...root.querySelectorAll('.console__log li')].map((li) => {
    const who = document.createElement('b');
    const what = document.createElement('span');
    li.replaceChildren(who, what);
    return { li, who, what };
  });
  const status = root.querySelector('[data-status]');
  const toggle = root.querySelector('[data-toggle]');
  const skip = root.querySelector('[data-skip]');
  const replay = root.querySelector('[data-replay]');
  let lines = [];
  let open = false;
  let building = false;
  let summary = status.textContent;
  let userChose = false;
  let collapseTimer = 0;

  let shown = null; // the line the status chip is carrying, if any
  function paintStatus() {
    const latest = building && !open ? (lines.at(-1) ?? null) : null;
    if (!latest) {
      if (shown || status.textContent !== summary) status.textContent = summary;
    } else if (latest !== shown) {
      // Fresh nodes each time: text that is replaced does not count as having moved.
      const who = document.createElement('b');
      who.textContent = `${latest.who} →`;
      who.style.setProperty('--c', latest.color ?? '');
      status.replaceChildren(who, latest.what);
    }
    shown = latest;
  }

  function paint() {
    const start = lines.length - rows.length;
    rows.forEach((row, i) => {
      const line = lines[start + i];
      row.who.textContent = line ? `${line.who} →` : '';
      row.what.textContent = line?.what ?? '';
      row.li.style.setProperty('--c', line?.color ?? '');
      row.li.classList.toggle('is-quiet', !!line?.quiet);
    });
  }

  function setOpen(next) {
    open = next;
    root.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    if (open) paint();
    paintStatus();
  }

  toggle.addEventListener('click', () => {
    userChose = true;
    clearTimeout(collapseTimer);
    setOpen(!open);
  });
  skip.addEventListener('click', () => onSkip?.());
  replay.addEventListener('click', () => onReplay?.());

  setOpen(window.matchMedia(ROOMY).matches);

  return {
    log(who, what, color, { quiet = false } = {}) {
      lines.push({ who, what, color, quiet });
      if (lines.length > rows.length) lines = lines.slice(-rows.length);
      if (open) paint();
      paintStatus();
    },
    status(text) {
      summary = text;
      paintStatus();
    },
    setBuilding(next) {
      const focused = document.activeElement;
      building = next;
      root.classList.toggle('is-building', building);
      // Keep keyboard focus on whichever button took its place.
      if (focused === skip && !building) replay.focus({ preventScroll: true });
      if (focused === replay && building) skip.focus({ preventScroll: true });
      if (building) {
        clearTimeout(collapseTimer);
        if (!userChose) setOpen(window.matchMedia(ROOMY).matches);
      }
      paintStatus();
    },
    /** Fold the log away a little while after a build, unless someone has chosen otherwise. */
    settle(delay = 4200) {
      clearTimeout(collapseTimer);
      if (userChose) return;
      collapseTimer = setTimeout(() => !userChose && !root.matches(':hover, :focus-within') && setOpen(false), delay);
    },
    clear() {
      lines = [];
      paint();
      paintStatus();
    },
    get lines() {
      return lines.map((l) => `${l.who} → ${l.what}`);
    },
    contains: (node) => root.contains(node),
  };
}
