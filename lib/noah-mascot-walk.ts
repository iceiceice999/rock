type Point = readonly [x: number, y: number];
type Sample = { x: number; y: number; distance: number };
type Path = { samples: Sample[]; length: number };

const FRAME_COUNT = 16;
const MASCOTS = [
  {
    name: 'byakko',
    frame: [112, 108],
    facesRight: false,
    size: [60, 80],
    speed: 84,
    stop: 0.29,
    waypoints: [[.13, .45], [.43, .33], [.81, .30], [.91, .62], [.73, .85], [.43, .77], [.13, .73]],
  },
  {
    name: 'eve',
    frame: [152, 184],
    facesRight: true,
    size: [52, 66],
    speed: 63,
    stop: 0.61,
    waypoints: [[.84, .62], [.82, .85], [.56, .81], [.26, .62], [.17, .35], [.42, .45], [.67, .55]],
  },
] as const;

function spline(a: number, b: number, c: number, d: number, t: number) {
  return b + .5 * t * ((c - a) + t * ((2 * a - 5 * b + 4 * c - d) + t * (3 * (b - c) - a + d)));
}

function clamp(value: number) {
  return Math.min(1, Math.max(0, value));
}

function trace(points: readonly Point[], width: number, height: number, spriteWidth: number, spriteHeight: number): Path {
  const samples: Sample[] = [];
  const edge = spriteWidth / 2 + 8;
  const top = spriteHeight + 4;
  const innerWidth = Math.max(1, width - 2 * edge);
  const innerHeight = Math.max(1, height - top - 24);
  let distance = 0;
  for (let leg = 0; leg < points.length; leg++) {
    const [a, b, c, d] = [-1, 0, 1, 2].map(offset => points[(leg + offset + points.length) % points.length]);
    for (let i = 0; i < 20; i++) {
      const t = i / 20;
      const x = edge + innerWidth * clamp(spline(a[0], b[0], c[0], d[0], t));
      const y = top + innerHeight * clamp(spline(a[1], b[1], c[1], d[1], t));
      const previous = samples.at(-1);
      if (previous) distance += Math.hypot(x - previous.x, y - previous.y);
      samples.push({ x, y, distance });
    }
  }
  const first = samples[0];
  const last = samples[samples.length - 1];
  const length = last.distance + Math.hypot(first.x - last.x, first.y - last.y);
  samples.push({ ...first, distance: length });
  return { samples, length };
}

function positionOnPath(path: Path, progress: number) {
  const distance = path.length * progress;
  const end = path.samples.findIndex(point => point.distance > distance);
  const left = path.samples[end - 1];
  const right = path.samples[end];
  const ratio = (distance - left.distance) / (right.distance - left.distance);
  return { x: left.x + (right.x - left.x) * ratio, y: left.y + (right.y - left.y) * ratio, dx: right.x - left.x };
}

type Walker = {
  spec: (typeof MASCOTS)[number];
  element: HTMLElement;
  sprite: HTMLElement;
  path: Path | null;
  width: number;
  height: number;
  right: boolean;
  progress: number;
  step: number;
  wait: number;
};

function advance(walker: Walker, path: Path, dt: number, compact: boolean) {
  if (walker.wait > 0) {
    walker.wait = Math.max(0, walker.wait - dt);
    return 0;
  }
  const travel = walker.spec.speed * (compact ? .78 : 1) * dt;
  const next = (walker.progress + travel / path.length) % 1;
  const stop = walker.spec.stop;
  if (walker.progress < stop && next >= stop) {
    const covered = (stop - walker.progress) * path.length;
    walker.progress = stop;
    walker.wait = .55;
    return covered;
  }
  walker.progress = next;
  return travel;
}

/** Move the two small sprite elements without rerendering the home. */
export function startNoahMascotWalk(layer: HTMLDivElement, still = false) {
  const walkers: Walker[] = MASCOTS.flatMap(spec => {
    const element = layer.querySelector<HTMLElement>(`[data-noah-mascot="${spec.name}"]`);
    const sprite = element?.querySelector<HTMLElement>('[data-noah-mascot-art]');
    return element && sprite ? [{
      spec, element, sprite, path: null, width: 0, height: 0,
      right: spec.facesRight, progress: .02, step: 0, wait: 0,
    }] : [];
  });

  let width = 0, height = 0;
  let pending: number | null = null, last: number | null = null;
  let elapsed = 0;
  const canHover = typeof matchMedia === 'function' && matchMedia('(hover: hover)').matches;

  function schedule() {
    if (!still && !document.hidden && width >= 120 && height >= 112 && pending === null) {
      pending = requestAnimationFrame(draw);
    }
  }

  function stop() {
    if (pending !== null) cancelAnimationFrame(pending);
    pending = null;
    last = null;
  }

  function resize() {
    width = layer.clientWidth;
    height = layer.clientHeight;
    const visible = width >= 120 && height >= 112;
    for (const walker of walkers) {
      const [small, large] = walker.spec.size;
      const [sourceWidth, sourceHeight] = walker.spec.frame;
      walker.width = Math.round(Math.min(large, Math.max(small, width * .075), height * .43));
      walker.height = Math.round(walker.width * sourceHeight / sourceWidth);
      walker.path = trace(walker.spec.waypoints, width, height, walker.width, walker.height);
      walker.element.style.width = `${walker.width}px`;
      walker.element.style.height = `${walker.height}px`;
      walker.sprite.style.backgroundSize = `${walker.width * FRAME_COUNT}px ${walker.height * 2}px`;
      walker.element.hidden = !visible;
    }
    if (visible && still) draw(0);
    else if (visible) schedule();
    else stop();
  }

  function draw(timestamp: number) {
    pending = null;
    const dt = last === null ? 0 : Math.min(.05, (timestamp - last) / 1000);
    last = timestamp;
    elapsed += dt;
    for (const walker of walkers) {
      if (!walker.path) continue;
      const paused = still || walker.element.matches(':focus-visible, :active, [data-noah-guide-active]') || (canHover && walker.element.matches(':hover'));
      const travel = paused ? 0 : advance(walker, walker.path, dt, width < 540);
      walker.step = (walker.step + travel / (walker.width * .66)) % 1;
      const point = positionOnPath(walker.path, walker.progress);
      if (Math.abs(point.dx) > .7) walker.right = point.dx > 0;
      const moving = !paused && (travel > 0 || walker.wait === 0);
      const pose = Math.floor((moving ? walker.step : (elapsed / 2.4) % 1) * FRAME_COUNT);
      const x = point.x - walker.width / 2;
      const y = point.y - walker.height;
      const direction = walker.right === walker.spec.facesRight ? 1 : -1;
      walker.element.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      walker.sprite.style.transform = `scaleX(${direction})`;
      walker.sprite.style.backgroundPosition = `${-pose * walker.width}px ${moving ? 0 : -walker.height}px`;
    }
    schedule();
  }

  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
  const visibility = () => { if (document.hidden) stop(); else schedule(); };
  observer?.observe(layer);
  if (!observer) window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', visibility);
  resize();

  return () => {
    stop();
    observer?.disconnect();
    if (!observer) window.removeEventListener('resize', resize);
    document.removeEventListener('visibilitychange', visibility);
  };
}
