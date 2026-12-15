import type { Grid } from "./grid";

const CELL_W = 4.8;
const CELL_H = 8;
const STEP_MS = 33;
const SLIP_CHANCE = 0.4;
const SWAP_CHANCE = 0.15;
const FLASH_MIN_MS = 450;
const FLASH_MAX_MS = 1300;
const AMBIENT_MIN_MS = 900;
const AMBIENT_MAX_MS = 3000;
const INKED_STEP = 6;
const HEAVY_STEP = 12;
const MAX_PIXEL_RATIO = 3;
const GHOST_ALPHA = 0.75;
const GHOST_OFFSET = 2;
const SOURCE_OVER = "source-over";
const LIGHT_QUERY = "(prefers-color-scheme: light)";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const OPACITY = [
  0.04, 0.07, 0.1, 0.14, 0.18, 0.23, 0.28, 0.33, 0.4, 0.47, 0.55, 0.64, 0.72,
  0.81, 0.91, 1,
] as const;
const HEAVY_FONTS = ["600 8px", "700 8px", "800 9px", "900 10px"] as const;

type ThemeName = "dark" | "light";

interface Theme {
  background: string;
  foreground: string;
  ghost: GlobalCompositeOperation;
  ghostA: string;
  ghostB: string;
}

const THEMES: Record<ThemeName, Theme> = {
  dark: {
    background: "#000",
    foreground: "#ededed",
    ghost: "lighter",
    ghostA: "#ff3b3b",
    ghostB: "#00e5ff",
  },
  light: {
    background: "#fff",
    foreground: "#000",
    ghost: "multiply",
    ghostA: "#e0001b",
    ghostB: "#0096c7",
  },
};

interface Band {
  cols: number;
  rows: number;
  shift: number;
  split: boolean;
  startCol: number;
  startRow: number;
  until: number;
}

interface Swap {
  letter: string;
  until: number;
}

interface Cells {
  cols: number;
  inked: number[];
  letters: string[];
  rows: number;
  steps: Int8Array;
}

export type PortraitGrids = Record<ThemeName, Grid>;

const UINT32_RANGE = 2 ** 32;
const randomBuffer = new Uint32Array(1);

const random = (): number => {
  crypto.getRandomValues(randomBuffer);
  return (randomBuffer[0] ?? 0) / UINT32_RANGE;
};

const between = (min: number, max: number): number =>
  min + random() * (max - min);

const randomInt = (min: number, max: number): number =>
  Math.floor(between(min, max));

const randomSign = (): number => (random() < 0.5 ? -1 : 1);

const toCells = ({ letters, levels }: Grid): Cells => {
  const rows = letters.length;
  const cols = letters[0]?.length ?? 0;
  const steps = new Int8Array(rows * cols).fill(-1);
  const inked: number[] = [];
  for (const [row, line] of letters.entries()) {
    for (const [col, letter] of [...line].entries()) {
      if (letter !== " ") {
        const step = Number.parseInt(levels[row]?.[col] ?? "0", 16);
        const index = row * cols + col;
        steps[index] = step;
        if (step >= INKED_STEP) {
          inked.push(index);
        }
      }
    }
  }
  return { cols, inked, letters, rows, steps };
};

const layer = (): HTMLCanvasElement => document.createElement("canvas");

export const startPortrait = (
  canvas: HTMLCanvasElement,
  grids: PortraitGrids
): (() => void) => {
  const context = canvas.getContext("2d");
  const mask = layer();
  const mono = layer();
  const ghostA = layer();
  const ghostB = layer();
  const lightQuery = matchMedia(LIGHT_QUERY);
  const moving = !matchMedia(REDUCED_MOTION_QUERY).matches;
  const family = getComputedStyle(canvas).fontFamily;
  let themeName: ThemeName = "dark";
  let cells = toCells(grids.dark);
  let zoom = 1;
  let baseline = 6;
  let width = 0;
  let bands: Band[] = [];
  const swaps = new Map<number, Swap>();
  let pointer: { col: number; row: number } | null = null;
  let nextFlash = 0;
  let nextAmbient = 0;
  let lastStep = 0;
  let frameRequest = 0;
  let stopped = false;

  const fontFor = (step: number): string => {
    const heavy =
      themeName === "light" ? HEAVY_FONTS[step - HEAVY_STEP] : undefined;
    return `${heavy ?? "500 8px"} ${family}`;
  };

  const stepAt = (col: number, row: number): number => {
    const outside =
      col < 0 || col >= cells.cols || row < 0 || row >= cells.rows;
    return outside ? -1 : (cells.steps[row * cells.cols + col] ?? -1);
  };

  const tint = (target: HTMLCanvasElement, color: string): void => {
    const paint = target.getContext("2d");
    if (!paint) {
      return;
    }
    paint.globalCompositeOperation = SOURCE_OVER;
    paint.clearRect(0, 0, target.width, target.height);
    paint.drawImage(mask, 0, 0);
    paint.globalCompositeOperation = "source-in";
    paint.fillStyle = color;
    paint.fillRect(0, 0, target.width, target.height);
    paint.globalCompositeOperation = SOURCE_OVER;
  };

  const paintMask = (): void => {
    const paint = mask.getContext("2d");
    if (!paint) {
      return;
    }
    paint.setTransform(zoom, 0, 0, zoom, 0, 0);
    paint.font = fontFor(0);
    const metrics = paint.measureText("M");
    if (metrics.fontBoundingBoxAscent && metrics.fontBoundingBoxDescent) {
      baseline =
        (CELL_H -
          metrics.fontBoundingBoxAscent -
          metrics.fontBoundingBoxDescent) /
          2 +
        metrics.fontBoundingBoxAscent;
    }
    paint.fillStyle = "#fff";
    for (const [step, alpha] of OPACITY.entries()) {
      paint.font = fontFor(step);
      paint.globalAlpha = alpha;
      for (const [row, line] of cells.letters.entries()) {
        for (const [col, letter] of [...line].entries()) {
          if (cells.steps[row * cells.cols + col] === step) {
            paint.fillText(letter, col * CELL_W, row * CELL_H + baseline);
          }
        }
      }
    }
  };

  const draw = (): void => {
    if (!context) {
      return;
    }
    const theme = THEMES[themeName];
    const cellW = CELL_W * zoom;
    const cellH = CELL_H * zoom;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.globalAlpha = 1;
    context.globalCompositeOperation = SOURCE_OVER;
    context.fillStyle = theme.background;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(mono, 0, 0);
    for (const band of bands) {
      const x = band.startCol * cellW;
      const y = band.startRow * cellH;
      const w = band.cols * cellW;
      const h = band.rows * cellH;
      context.fillStyle = theme.background;
      context.fillRect(x, y, w, h);
      context.drawImage(mono, x - band.shift * cellW, y, w, h, x, y, w, h);
      if (band.split) {
        context.globalCompositeOperation = theme.ghost;
        context.globalAlpha = GHOST_ALPHA;
        const offsetA = (band.shift + GHOST_OFFSET) * cellW;
        const offsetB = (band.shift - GHOST_OFFSET) * cellW;
        context.drawImage(ghostA, x - offsetA, y, w, h, x, y, w, h);
        context.drawImage(ghostB, x - offsetB, y, w, h, x, y, w, h);
        context.globalCompositeOperation = SOURCE_OVER;
        context.globalAlpha = 1;
      }
    }
    context.setTransform(zoom, 0, 0, zoom, 0, 0);
    for (const [index, swap] of swaps) {
      const col = index % cells.cols;
      const row = Math.floor(index / cells.cols);
      const step = cells.steps[index] ?? 0;
      context.globalAlpha = 1;
      context.fillStyle = theme.background;
      context.fillRect(col * CELL_W, row * CELL_H, CELL_W, CELL_H);
      context.globalAlpha = OPACITY[step] ?? 1;
      context.font = fontFor(step);
      context.fillStyle = theme.foreground;
      context.fillText(swap.letter, col * CELL_W, row * CELL_H + baseline);
    }
    context.globalAlpha = 1;
  };

  const build = (): void => {
    themeName = lightQuery.matches ? "light" : "dark";
    cells = toCells(grids[themeName]);
    const pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    const pixels = Math.round(canvas.clientWidth * pixelRatio);
    zoom = pixels / (cells.cols * CELL_W);
    for (const target of [canvas, mask, mono, ghostA, ghostB]) {
      target.width = pixels;
      target.height = Math.round(cells.rows * CELL_H * zoom);
    }
    paintMask();
    const theme = THEMES[themeName];
    tint(mono, theme.foreground);
    tint(ghostA, theme.ghostA);
    tint(ghostB, theme.ghostB);
    draw();
  };

  const swapLetters = (band: Omit<Band, "shift" | "split">, share: number) => {
    for (let row = band.startRow; row < band.startRow + band.rows; row += 1) {
      for (let col = band.startCol; col < band.startCol + band.cols; col += 1) {
        if (stepAt(col, row) >= 0 && random() <= share) {
          const source = cells.letters[row]?.[randomInt(0, cells.cols)] ?? " ";
          swaps.set(row * cells.cols + col, {
            letter: source === " " ? "M" : source,
            until: band.until + between(0, 180),
          });
        }
      }
    }
  };

  const slip = (col: number, row: number, now: number): void => {
    const cols = randomInt(10, 50);
    bands.push({
      cols,
      rows: 1 + Math.floor(random() * random() * 3),
      shift: randomSign() * randomInt(1, 6),
      split: false,
      startCol: Math.round(col - cols / 2 + between(-8, 8)),
      startRow: Math.round(row + between(-7, 7)),
      until: now + between(100, 250),
    });
  };

  const flash = (col: number, row: number, now: number): void => {
    const rows = randomInt(3, 9);
    const cols = randomInt(40, 120);
    const startRow = Math.round(row - rows / 2 + between(-7, 7));
    const startCol = Math.round(col - cols / 2 + between(-20, 20));
    const shift = randomSign() * randomInt(4, 13);
    const until = now + between(90, 170);
    bands.push({ cols, rows, shift, split: true, startCol, startRow, until });
    if (random() < 0.5) {
      bands.push({
        cols: Math.round(cols * 0.6),
        rows: randomInt(1, 4),
        shift: -Math.round(shift / 2),
        split: false,
        startCol: startCol + Math.round(cols * 0.2),
        startRow: startRow + rows,
        until,
      });
    }
    swapLetters({ cols, rows, startCol, startRow, until }, 0.18);
  };

  const ambient = (now: number): void => {
    const index = cells.inked[randomInt(0, cells.inked.length)] ?? 0;
    const col = index % cells.cols;
    const row = Math.floor(index / cells.cols);
    flash(col, row, now);
    for (let count = randomInt(1, 4); count > 0; count -= 1) {
      slip(col + between(-10, 10), row + between(-4, 4), now + count * 40);
    }
    nextAmbient = now + between(AMBIENT_MIN_MS, AMBIENT_MAX_MS);
  };

  const spawn = (now: number): void => {
    if (!pointer) {
      if (now >= nextAmbient) {
        ambient(now);
      }
      return;
    }
    if (random() < SLIP_CHANCE) {
      slip(pointer.col, pointer.row, now);
    }
    if (random() < SWAP_CHANCE) {
      swapLetters(
        {
          cols: 12,
          rows: 4,
          startCol: Math.round(pointer.col - 6),
          startRow: Math.round(pointer.row - 2),
          until: now + 80,
        },
        0.25
      );
    }
    if (now >= nextFlash) {
      flash(pointer.col, pointer.row, now);
      nextFlash = now + between(FLASH_MIN_MS, FLASH_MAX_MS);
    }
  };

  const tick = (now: number): void => {
    frameRequest = requestAnimationFrame(tick);
    if (now - lastStep < STEP_MS) {
      return;
    }
    lastStep = now;
    bands = bands.filter((band) => band.until >= now);
    for (const [index, swap] of swaps) {
      if (swap.until < now) {
        swaps.delete(index);
      }
    }
    spawn(now);
    draw();
  };

  const toCell = (event: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    return {
      col: ((event.clientX - box.left) / box.width) * cells.cols,
      row: ((event.clientY - box.top) / box.height) * cells.rows,
    };
  };

  const onDown = (event: PointerEvent): void => {
    pointer = toCell(event);
    const now = performance.now();
    flash(pointer.col, pointer.row, now);
    nextFlash = now + between(200, 500);
  };

  const onMove = (event: PointerEvent): void => {
    if (event.pointerType !== "mouse" && !pointer) {
      return;
    }
    if (!pointer) {
      nextFlash = performance.now() + between(200, 600);
    }
    pointer = toCell(event);
  };

  const onRelease = (event: PointerEvent): void => {
    const hovering =
      event.type === "pointerup" && event.pointerType === "mouse";
    if (!hovering) {
      pointer = null;
    }
  };

  const onResize = (): void => {
    if (canvas.clientWidth && canvas.clientWidth !== width) {
      width = canvas.clientWidth;
      build();
    }
  };

  const resize = new ResizeObserver(onResize);
  const releases = ["pointerup", "pointercancel", "pointerleave"] as const;

  const start = (): void => {
    if (stopped) {
      return;
    }
    build();
    width = canvas.clientWidth;
    resize.observe(canvas);
    lightQuery.addEventListener("change", build);
    if (!moving) {
      return;
    }
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    for (const type of releases) {
      canvas.addEventListener(type, onRelease);
    }
    frameRequest = requestAnimationFrame(tick);
  };

  const startWhenFontLoads = async (): Promise<void> => {
    await Promise.allSettled([document.fonts.load(fontFor(0))]);
    start();
  };

  startWhenFontLoads();

  return () => {
    stopped = true;
    cancelAnimationFrame(frameRequest);
    resize.disconnect();
    lightQuery.removeEventListener("change", build);
    canvas.removeEventListener("pointerdown", onDown);
    canvas.removeEventListener("pointermove", onMove);
    for (const type of releases) {
      canvas.removeEventListener(type, onRelease);
    }
  };
};
