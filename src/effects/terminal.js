// The lab terminal. Every line of the run is already in the page (so it reads
// without JavaScript); streaming just shows them one after another. The command
// is typed by an agent through ctx.play, the same typing the agents use anywhere.
//
// First run: when the terminal is in view and its section has been built. If an
// agent is building the section (it types the command as part of that), the run
// here only streams the output.

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function init(section, { play, reduced }) {
  const term = section.querySelector('.term');
  if (!term) return;
  const lines = [...term.querySelectorAll('.term__line')];
  const state = term.querySelector('[data-state]');
  const again = term.querySelector('[data-again]');
  const setState = (value) => {
    state.dataset.state = value;
    state.replaceChildren(value);
  };

  if (reduced.matches) return; // the finished run stays on the page, nothing replays

  // Until it has run once the output is held back, so the label says so.
  term.classList.add('is-pending');
  setState('ready');
  const armedAtStart = section.classList.contains('is-unbuilt');
  let started = false;
  let running = false;
  let visible = false;
  let generation = 0;

  async function run({ typed }) {
    const mine = (generation += 1);
    running = true;
    again.disabled = true;
    setState('running');
    for (const line of lines) line.classList.remove('is-in');
    if (typed && play && !reduced.matches) await play();
    for (const line of lines) {
      if (mine !== generation) return;
      await pause(line.classList.contains('term__line--done') ? 420 : 110 + Math.random() * 190);
      line.classList.add('is-in');
    }
    await pause(200);
    if (mine !== generation) return;
    running = false;
    again.disabled = false;
    setState('finished');
  }

  function check() {
    if (started || !visible || section.classList.contains('is-unbuilt')) return;
    started = true;
    // The agent already typed the command if it built this section.
    run({ typed: !armedAtStart });
  }

  new IntersectionObserver(
    (entries) => {
      visible = entries.some((e) => e.isIntersecting);
      check();
    },
    { threshold: 0.55 },
  ).observe(term);
  section.addEventListener('mini:built', check);

  again.addEventListener('click', () => {
    if (!running) run({ typed: true });
  });
}
