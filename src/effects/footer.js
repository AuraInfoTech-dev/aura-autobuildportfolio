// Footer: how the page was built (from this session's real numbers), and a live
// Toronto clock that only ticks while it can be seen.

export function init(footer, { onBuilt }) {
  const built = footer.querySelector('#foot-built');
  onBuilt?.((stats) => {
    if (!built || !stats) return;
    const agents = `Built by ${stats.agents} agents`;
    // A skipped build has no honest duration: leave it out.
    built.replaceChildren(stats.skipped || !stats.seconds ? agents : `${agents} in ${stats.seconds.toFixed(1)}s`);
  });

  const clock = footer.querySelector('#clock');
  if (!clock) return;
  const zone = 'America/Toronto';
  const time = new Intl.DateTimeFormat('en-CA', { timeZone: zone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  const name = new Intl.DateTimeFormat('en-CA', { timeZone: zone, timeZoneName: 'short' });
  const zoneName = () => name.formatToParts(new Date()).find((p) => p.type === 'timeZoneName')?.value ?? '';
  const paint = () => clock.replaceChildren(`${time.format(new Date())} ${zoneName()}`);

  let visible = false;
  let timer = 0;
  const sync = () => {
    clearInterval(timer);
    if (visible && !document.hidden) {
      paint();
      timer = setInterval(paint, 1000);
    }
  };
  paint();
  new IntersectionObserver((entries) => {
    visible = entries.some((e) => e.isIntersecting);
    sync();
  }).observe(footer);
  document.addEventListener('visibilitychange', sync);
}
