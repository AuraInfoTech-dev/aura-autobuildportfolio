// The runner. Takes a flat list of steps and plays them: steps that name the
// same agent run in order (that agent's track), different agents run in
// parallel. It knows nothing about the DOM; the "ops" it is given do the work.
//
// Time is virtual and only moves when tick(dt) is called, so a hidden tab pauses
// the show, tests can drive it by hand, and each track keeps an exact timeline:
// a step that wakes up a few milliseconds late does not push the next one back.

export const CANCELLED = Symbol('cancelled');

/** Steps the runner handles itself. They are not counted as operations. */
export const SYNC_OPS = new Set(['wait', 'signal', 'waitFor']);

export function groupTracks(steps) {
  const tracks = new Map();
  for (const step of steps) {
    if (!tracks.has(step.agent)) tracks.set(step.agent, []);
    tracks.get(step.agent).push(step);
  }
  return tracks;
}

/**
 * Static check for scripts that can never finish: a waitFor with no matching
 * signal, or two tracks waiting on each other. Returns a list of problems.
 */
export function validateSteps(steps) {
  const problems = [];
  const tracks = groupTracks(steps);
  const cursor = new Map([...tracks.keys()].map((a) => [a, 0]));
  const signalled = new Set();
  let progressed = true;
  while (progressed) {
    progressed = false;
    for (const [agent, list] of tracks) {
      let i = cursor.get(agent);
      while (i < list.length) {
        const s = list[i];
        if (s.op === 'waitFor' && !signalled.has(s.label)) break;
        if (s.op === 'signal') signalled.add(s.label);
        i += 1;
        progressed = true;
      }
      cursor.set(agent, i);
    }
  }
  for (const [agent, list] of tracks) {
    const i = cursor.get(agent);
    if (i < list.length) problems.push(`${agent} waits forever for "${list[i].label}"`);
  }
  return problems;
}

/**
 * @param {Array<object>} steps
 * @param {object} options
 * @param {Record<string, (ctx, step) => Promise<void>>} options.ops
 * @param {(agent: string, timing: object) => object} [options.context]  builds the ctx given to ops.
 *   Add to the timing object (Object.assign) rather than copying it: `time` is a live getter.
 * @param {(step: object) => void} [options.onStep]  called as each operation starts
 * @param {(error: Error, step: object) => void} [options.onError]
 */
export function createRun(steps, { ops, context = (agent, timing) => Object.assign(timing, { agent }), onStep, onError } = {}) {
  let now = 0;
  let cancelled = false;
  let finished = false;
  let started = false;
  let operations = 0;
  const jobs = new Set(); // pending sleeps and tweens
  const signals = new Map(); // label -> time it was raised
  const waiters = new Map(); // label -> [{ track, resolve, reject }]
  const tracks = [...groupTracks(steps)].map(([agent, list]) => ({ agent, list, time: 0 }));
  let resolveDone;
  const done = new Promise((resolve) => (resolveDone = resolve));

  function until(start, end, fn) {
    if (cancelled) return Promise.reject(CANCELLED);
    if (end <= now) {
      fn?.(1, 0);
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => jobs.add({ start, end, fn, resolve, reject }));
  }

  function timing(track) {
    return {
      /** Wait for ms of virtual time. */
      sleep(ms) {
        const start = track.time;
        track.time += Math.max(0, ms);
        return until(start, track.time, null);
      },
      /** Call fn(progress 0..1, dt) every tick for ms of virtual time. */
      tween(ms, fn) {
        const start = track.time;
        track.time += Math.max(0, ms);
        return until(start, track.time, fn);
      },
      signal(label) {
        if (!signals.has(label)) signals.set(label, track.time);
        for (const w of waiters.get(label) ?? []) {
          w.track.time = Math.max(w.track.time, signals.get(label));
          w.resolve();
        }
        waiters.delete(label);
      },
      waitFor(label) {
        if (cancelled) return Promise.reject(CANCELLED);
        if (signals.has(label)) {
          track.time = Math.max(track.time, signals.get(label));
          return Promise.resolve();
        }
        return new Promise((resolve, reject) => {
          if (!waiters.has(label)) waiters.set(label, []);
          waiters.get(label).push({ track, resolve, reject });
        });
      },
      get time() {
        return track.time;
      },
      get cancelled() {
        return cancelled;
      },
    };
  }

  async function play(track) {
    const t = timing(track);
    const ctx = context(track.agent, t);
    for (const step of track.list) {
      if (cancelled) throw CANCELLED;
      if (step.op === 'wait') await t.sleep(step.ms);
      else if (step.op === 'signal') t.signal(step.label);
      else if (step.op === 'waitFor') await t.waitFor(step.label);
      else {
        try {
          const op = ops[step.op];
          if (!op) throw new Error(`unknown op "${step.op}"`);
          operations += 1;
          onStep?.(step);
          await op(ctx, step);
        } catch (error) {
          if (error === CANCELLED) throw error;
          // One broken step must not leave the page half built.
          onError?.(error, step);
        }
      }
    }
  }

  return {
    steps,
    done,
    start() {
      if (started) return done;
      started = true;
      Promise.all(tracks.map(play)).then(
        () => {
          if (cancelled) return;
          finished = true;
          resolveDone('done');
        },
        (error) => {
          if (error !== CANCELLED) throw error;
        },
      );
      return done;
    },
    tick(dt) {
      if (!started || cancelled || finished) return;
      now += dt;
      for (const job of [...jobs]) {
        if (!jobs.has(job)) continue;
        if (job.fn) {
          const span = job.end - job.start;
          const p = span > 0 ? Math.min(1, Math.max(0, (now - job.start) / span)) : 1;
          try {
            job.fn(p, dt);
          } catch (error) {
            jobs.delete(job);
            job.reject(error);
            continue;
          }
        }
        if (now >= job.end) {
          jobs.delete(job);
          job.resolve();
        }
      }
    },
    cancel() {
      if (cancelled || finished) return;
      cancelled = true;
      for (const job of jobs) job.reject(CANCELLED);
      jobs.clear();
      for (const list of waiters.values()) for (const w of list) w.reject(CANCELLED);
      waiters.clear();
      resolveDone('cancelled');
    },
    get time() {
      return now;
    },
    /** Longest track timeline so far: how long the script really takes. */
    get duration() {
      return Math.max(0, ...tracks.map((t) => t.time));
    },
    get operations() {
      return operations;
    },
    get finished() {
      return finished;
    },
    get cancelled() {
      return cancelled;
    },
    get agents() {
      return tracks.map((t) => t.agent);
    },
  };
}
