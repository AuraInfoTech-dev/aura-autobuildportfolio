// Drives a run with a fake clock: tick, then let every resolved promise carry on.
const settle = () => new Promise((resolve) => setImmediate(resolve));

export async function advance(run, ms, frame = 16) {
  for (let t = 0; t < ms; t += frame) {
    run.tick(Math.min(frame, ms - t));
    await settle();
  }
}

export { settle };
