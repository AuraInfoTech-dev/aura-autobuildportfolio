# Dakshan Sounthararasa: agentic build portfolio

Template 06 of 10. A portfolio for **Dakshan Sounthararasa**, a fictional systems architect
and autonomous-agent engineer. On the first visit, five "agents" (multiplayer
cursors) build the hero in front of you in about seven and a half seconds, then
stay on the page and idle. Each section below it is then built the first time you
scroll to it, by one or two of the agents, in under a second and a half. Vite,
vanilla JavaScript, `motion` and `lenis`. No framework, no WebGL.

## Run it

Needs Node 20.19+ or 22.12+.

```sh
npm install
npm run dev              # http://localhost:5406
npm run build
npm run preview          # http://localhost:4406
```

| Command | What it does |
| --- | --- |
| `npm test` | Unit tests: runner, steps, scripts and section scripts against the page, typing, data |
| `npm run check` | The built site in a real browser (run `npm run build` first). Suites: `hero controls fallbacks phone sizes widths loading sections entry static`; name some to run only those |
| `npm run check:steps` | Each step type on its own, on `harness/steps.html` |
| `npm run shots` | Screenshots into `screenshots/` |
| `npm run lighthouse` | Lighthouse desktop and mobile |
| `npm run wordmark` | Regenerate the PORTFOLIO outlines |
| `npm run halftone` | Re-render the portrait (about a minute; `-- --draft` for a preview) |
| `npm run portrait` | Optional Gemini portrait (needs a key) |
| `npm run fallback-fonts` | Recompute the fallback font metrics |

The browser scripts use `/usr/bin/chromium`; set `CHROMIUM=/path/to/chrome` for another.

## How the build works

**Nothing is ever inserted or moved into place by layout.** Every element is in
the HTML, in its final position, readable without JavaScript.

1. A few lines in `<head>` add `is-unbuilt` to `<html>` (only with JavaScript,
   without reduced motion, and once per browser session).
2. At build time `scripts/site-markup.mjs` reads the choreography script and
   stamps each target with the ways it is still unbuilt, for example
   `data-build="create type"`. CSS hides exactly that until the matching
   `.b-create` / `.b-type` class is added.
3. The engine plays the script. Reveals use opacity, transforms, clip-path and
   paint properties only. Text is "typed" with the CSS Custom Highlight API: the
   untyped part is a `Range` painted transparent, so no character is ever added
   to the page.
4. Cursors, selection boxes, carets and sliding copies live in `#agents`, a
   document-sized layer that is `inert`, `aria-hidden`, click-through and moved
   with transforms.

| File | Role |
| --- | --- |
| `src/agents/script.js` | The choreography. Edit this to re-stage the build. |
| `src/agents/steps.js` | Step constructors (DOM-free) |
| `src/agents/engine.js` | The runner: parallel tracks, signals, virtual time (DOM-free) |
| `src/agents/ops.js` | What each step does on screen |
| `src/agents/stage.js` | The cast, and tidying up after a run |
| `src/agents/director.js` | Lifecycle: boot, build, skip, replay, phone sections, session |
| `src/agents/idle.js` | Behaviour after the build |
| `src/agents/console.js` | The log panel |
| `src/agents/cursor.js`, `selection.js`, `typer.js`, `overlay.js` | The visible parts |

All times come from one clock that only advances with animation frames, so a
hidden tab pauses the show.

## The sections and their mini-builds

The page after the hero is seven sections, each a "frame" with a small label
showing its live size. Content is in `src/data/*.json` (flagships, timeline,
stack, architecture) or in `index.html`, and is turned into markup at build time
(`src/effects/render.js`), so all of it reads without JavaScript.

| Section | What is in it | Mini-build (who, what) |
| --- | --- | --- |
| About | Pull quote, bio, facts | scout types the quote; pixel drags out the facts and recolours the availability pill |
| Flagships | Six rows; hovering one shows a generated diagram of that system | lint types the heading; forge drags out the list |
| Architecture | Seven parts as an SVG graph, packets travelling the edges, tooltip on hover or focus, the legend doubles as the text version | scout pops in the parts; router draws the connections |
| Lab | A terminal that types the command and streams a run, "Run again" | lint drags out the terminal and types the command |
| Timeline | 2016 to 2026; the line fills as you scroll | scout types the heading; pixel pops in the first dot |
| Stack | Chips by group, plus a marquee | pixel types the heading; forge drags out the grid and nudges the marquee |
| Contact | Outlined "LET'S BUILD", copyable address, a form that checks itself and sends nothing | pixel draws the headline; router pops in the address and drags out the form |
| Footer | Toronto clock, "Built by N agents in X.Xs", back to top | none |

Mini-builds are scripts in `src/agents/sections.js`, in the same step format as
the hero's. Each entry names its `scope` (the section), the `trigger` (the element
whose arrival starts it) and its steps. The rules:

- **A section is its own unbuilt scope.** While it waits it carries `is-unbuilt`
  and `is-armed` itself (the hero uses `<html>`), so the page opened part-way
  down never hides what is in view.
- **First time only.** A section plays once, when its trigger is in the upper
  86% of the screen. One plays at a time, and only after the hero is built or skipped. One
  the visitor scrolls past is simply finished: no show for an empty room.
- **At most 1.5 s, one or two agents.** A phone has three agents; a script that
  names one that is absent is moved onto one that is free (`fit()`).
- **Focus finishes it.** Tabbing into something a section has not built yet builds
  that section at once. A nav link is not that: it scrolls there and you get the
  show.
- **Each effect is its own chunk** (`src/effects/*.js`, each 0.3 to 3 kB), loaded
  when its section nears the screen. Under reduced motion, or with agents gone,
  every section shows its finished state.

## Script format

A script is a flat array of steps. **Steps naming the same agent run in order
(that agent's track); different agents run in parallel.**

```js
import { b, create, signal, type, wait, waitFor } from './steps.js';

[
  wait('scout', 40),
  create('scout', b('nav'), { duration: 360 }),          // drag out a box, then reveal
  type('scout', b('nav-about'), { cps: 36 }),            // type the element's own text
  signal('scout', 'nav-ready'),
  waitFor('pixel', 'nav-ready'),                         // pixel starts after scout's signal
]
```

`b('nav')` means the element with `data-b="nav"` in `index.html`. Each `data-b`
id must appear exactly once; the build fails if a target is missing.

| Step | Effect | Options (all optional) |
| --- | --- | --- |
| `move(agent, target)` | Curved glide with a tiny overshoot. Target may be `{vx, vy}`, a spot in the viewport | `duration`, `curve`, `at: [fx, fy]` |
| `select(agent, target)` | Blue box, four handles, live `W × H` badge | `drag: false`, `duration`, `hold` |
| `deselect(agent)` | Drop the box | |
| `create(agent, target)` | `from: 'drag'` draws the box out, then the contents fade in; `from: 'pop'` springs in | `duration`, `keep` |
| `type(agent, target, text?)` | Types the text already in the HTML behind a blinking caret | `cps`, `linger` |
| `fill(agent, target, src?)` | Wipes the empty frame away to show the image | `duration` |
| `duplicate(agent, target, n, {into})` | Copies slide into the places in `into`; their text stays until someone types the real text | `duration`, `stagger` |
| `nudge(agent, target, dx, dy)` | The element starts that far off and is pushed into place | `duration` |
| `recolor(agent, target, prop, value, {from})` | Colour swatch, then the property changes | `pick` |
| `stroke(agent, target)` | Draws the wordmark letter by letter | `each`, `stagger` |
| `count(agent, target)` | Counts a number up (`[data-final]` / `[data-live]`) | `duration` |
| `scatter(agent)` | Wander off to an edge | `vx`, `vy`, `duration` |
| `wait(agent, ms)` | Pause that track | |
| `signal(agent, label)` / `waitFor(agent, label)` | Line tracks up | |

Every step takes `approach` (ms spent gliding to the target). `type` text lives
only in the HTML, so copy is edited in one place. `npm test` rejects a script
that can deadlock.

`script.js` exports `buildScript({ compact })` (desktop and phone versions),
`deferred({ compact })` (parts built when scrolled into view) and `agents`
(names, colours, entry edges).

## Rebrand or re-choreograph

| To change | Edit |
| --- | --- |
| Name, copy, links, cards, stats, section text | `index.html` |
| Flagships, timeline, stack, architecture | `src/data/*.json` (diagrams are drawn from each project's `seed` and node names) |
| Section mini-builds | `src/agents/sections.js`; then `npm test && npm run build && npm run check -- sections` |
| The giant word | `WORD` in `scripts/gen-wordmark.mjs`, then `npm run wordmark` |
| Portrait | Replace `public/img/portrait-{420,840}.webp` (21:26, 420 × 520 and 840 × 1040; the red background is part of the image, matched to `--red` `#e5383b`), or `npm run portrait` |
| Colours, type | `src/styles/tokens.css`, `src/styles/fonts.css` (then `npm run fallback-fonts`) |
| Agent names, colours, entry edges | `agents` in `src/agents/script.js` |
| Who does what, and when | `src/agents/script.js`; then `npm test && npm run build && npm run check -- hero` |

### Optional Gemini portrait

```sh
echo 'GEMINI_API_KEY=your-key' > .env.local   # gitignored
npm run portrait
```

The script sends the key only in a request header and never prints it. It cuts
the white background away and writes both sizes. The model defaults to
`gemini-3.1-flash-image` (looked up in Google's docs on 2026-12-05, which now
recommend `gemini-nano-banana-2.1` for new work); set `GEMINI_IMAGE_MODEL` to
change it. `npm run portrait -- --from photo.png` runs only the cut-out.

## Decisions

- **The script is the single source of truth.** What starts hidden is derived
  from it, so re-choreographing never means editing CSS or adding attributes.
- **Portrait: a supplied retro halftone on red.** It replaced the procedural
  halftone (2026-12-06); see `CREDITS.md`. The generator scripts
  (`npm run halftone`) would overwrite it, so do not run them unless you want the old one back.
- **The portrait loads under a cover.** The image is painted as soon as it
  arrives (so Largest Contentful Paint is early and honest) and only *appears*
  when an agent fills the frame.
- **PORTFOLIO is SVG paths**, not live text: it can be drawn letter by letter,
  fits any width and never waits for a font. The `<h1>` carries real text for
  screen readers.
- **The glow is stacked faint strokes** clipped to the letters, with no filter.
- **One build per session.** Return visits arrive built, with the agents idle.
  "Replay build" runs it again.
- **Console and accessibility.** The log and status text are `aria-hidden`; a
  live region says "Page built". Skip, Replay and the fold button are ordinary
  buttons (a focusable element inside `aria-hidden` would be a bug). Esc skips,
  and tabbing onto something not yet built finishes the page.
- **Short screens.** Below 900 px of height the hero tightens, and below 700 px
  its columns overlap the foot of the letters, so the whole build stays in view.
  PORTFOLIO gives up some width there. Below 860 px the log starts folded and
  its bar carries the latest line.
- **Phones** get three agents and a 4.6 s build; the cards and numbers below the
  fold are built when they scroll into view.
- **Timings shown are the agents' own clock**, so time spent in a hidden tab is
  not counted. A skipped build says "skipped" instead of inventing a time.
- **Safety nets.** If the app has not booted after 3 s the page shows itself
  built (it only drops `is-unbuilt` and hides the console; flipping `js`/`no-js`
  after first paint re-flowed the phone layout and cost 0.11 CLS, so that is
  never done). The cost: if the script never loads at all, the phone menu button
  does nothing. A build that has not finished after 20 s of animation is
  completed.
- **Sections build themselves, on arrival.** The hero's `is-unbuilt` lives on
  `<html>` and covers only the nav and hero; each section scopes its own. A page
  opened at `#contact` therefore shows it at once, and everything above it is
  simply there.
- **Flagships: forge drags out the list instead of duplicating row 1.** The plan
  said "duplicate row 1 down the list". A duplicate has to be retyped copy by copy
  (as the hero's cards are), and six rows cannot be retyped inside the 1.5 s limit
  on a section's build, so the rows are created in one go.
- **Run again** only types when no section is being built and the chosen agent is
  free; otherwise it just streams the output.
- **The timeline line is driven by the scroll position directly** (one
  `scaleY`, throttled with `requestAnimationFrame`) rather than a library, so it
  also works when Lenis is absent.
- **Rows are `li tabindex=0`** so keyboard users get the diagram preview. It is
  not a link: a row goes nowhere, because case studies would be invented.
- **The architecture graph scrolls sideways on phones** (660 px minimum) rather
  than shrinking its labels below readability; the legend below it carries the
  same information as text.
- **The contact form uses `method="dialog"`**: without JavaScript submitting it
  can never put an address in a URL. With JavaScript it validates, thanks the
  sender on the same footprint as the form, and sends nothing (it says so).
- **The footer omits the time when the build was skipped**, rather than showing
  a made-up one.
- **Lab output is held back until the terminal has run once**, labelled `ready`
  until then, so the "finished" label never sits over an empty screen.
- **Reveals are native Web Animations** (with a spring curve from `motion`):
  cancelling one leaves nothing behind, which Skip relies on.
- **Five preloaded fonts.** Inter 600 joined the list: without it the bold
  phrases arrived late and nudged the words after them.

## Last checked

2026-12-05, Chromium 157 on Linux Mint (system browser).

| Check | Result |
| --- | --- |
| `npm test` | 36 of 36 pass |
| `npm run check:steps` | 77 of 77 pass |
| `npm run check` | 217 of 217 pass, no browser console output (includes the whole finished page at ten widths from 1920 to 320: no sideways scroll) |
| Hero build, 1440 × 900 | 5 agents, 45 steps, 7.5 s; layout shift 0.00000 |
| Hero build, 390 × 844 | 3 agents, 23 steps, 4.6 s; layout shift 0.00000 |
| Mini-builds, desktop | 738 to 1270 ms each, one or two agents (about 1200 ms, flagships 936, architecture 1170, lab 1171, timeline 738, stack 1270, contact 990) |
| Scrolling through every section, desktop and phone | Layout shift 0.00000 |
| Cold cache, throttled (4 Mbps, 120 ms); slow phone (1.6 Mbps, 300 ms) | Layout shift 0.00008; 0.00000 |
| Script arriving after the 3 s failsafe, desktop and phone | Layout shift 0.00000 |
| Page opened at `#contact` and `#timeline` | Section in view is there at once, layout shift 0.00000 |
| Lighthouse desktop (whole page) | Performance 100, Accessibility 100, Best Practices 100, SEO 100; FCP 0.3 s, LCP 0.4 s, TBT 0 ms, CLS 0 |
| Lighthouse mobile (whole page) | Performance 98, Accessibility 100, Best Practices 100, SEO 100; FCP 1.2 s, LCP 2.3 s, TBT 30 ms, CLS 0 |
| Finished hero vs reduced motion and vs no JavaScript | 0.000% of pixels differ |

Lighthouse 13.7 also reports an "Agentic Browsing" category (it looks for an
`llms.txt` and an ARD manifest). It scores 50 and is not part of this brief; the
site has neither.

## Known issues & TODO

- Only Chromium has been tested. Without the Highlight API (older browsers)
  typed text fades in instead; that path has not been run on a real old browser.
- Between 721 and 1099 px wide, on short landscape screens, the cards and stats
  sit below the first screen and are built out of sight.
- A visitor who jumps with a nav link straight past the hero (on a phone) sees
  the numbers build later, when they scroll back up to them.
- On the first run of the lab terminal the output is hidden until the terminal is
  more than half on screen; a screenshot of the whole page taken before that
  shows the command with an empty body. The text is in the page and reads fine
  without JavaScript or with reduced motion.
- If the script never loads at all, the phone menu button does nothing (see
  Decisions).
- Main-thread work on mobile is about 3.2 s in Lighthouse's throttled run, which
  includes the agents' show. It does not block input (TBT 0 ms).
- The form sends nothing. Wiring a real endpoint is the obvious next step.
- `npm run portrait` has not been run against the live API (no key). Its cut-out
  step was tested on a synthetic image.
- The portrait's origin is not yet recorded in `CREDITS.md`.
- `public/img/Retro Halftone Portrait on Red.png` (2.3 MB) is still in `public/` and
  would be copied into the build; move it out of `public/` or delete it.
