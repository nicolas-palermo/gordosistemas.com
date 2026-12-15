import { CELL_H, CELL_W, toCells } from "./cells";
import { createGlitch } from "./glitch";
import type { Pointer } from "./glitch";
import type { Grid } from "./grid";
import { fontFor, paintMask } from "./mask";
import type { Renderer } from "./renderer";
import { createRenderer2d } from "./renderer-2d";
import { createRendererGpu, requestGpuDevice } from "./renderer-gpu";
import { THEMES } from "./theme";
import type { ThemeName } from "./theme";

const STEP_MS = 33;
const MAX_PIXEL_RATIO = 3;
const LIGHT_QUERY = "(prefers-color-scheme: light)";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const RELEASES = ["pointerup", "pointercancel", "pointerleave"] as const;

export type PortraitGrids = Record<ThemeName, Grid>;

export interface PortraitOptions {
  grids: PortraitGrids;
  onGpuLost: () => void;
  useGpu: boolean;
}

export const startPortrait = (
  canvas: HTMLCanvasElement,
  { grids, onGpuLost, useGpu }: PortraitOptions
): (() => void) => {
  const lightQuery = matchMedia(LIGHT_QUERY);
  const moving = !matchMedia(REDUCED_MOTION_QUERY).matches;
  const family = getComputedStyle(canvas).fontFamily;
  const cells = { dark: toCells(grids.dark), light: toCells(grids.light) };
  const glitch = createGlitch();
  let renderer: Renderer | null = null;
  let themeName: ThemeName = "dark";
  let width = 0;
  let pointer: Pointer | null = null;
  let lastStep = 0;
  let frameRequest = 0;
  let needsDraw = false;
  let stopped = false;

  const build = (): void => {
    if (!renderer) {
      return;
    }
    themeName = lightQuery.matches ? "light" : "dark";
    const grid = cells[themeName];
    const pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    const pixels = Math.round(canvas.clientWidth * pixelRatio);
    const mask = document.createElement("canvas");
    paintMask(mask, {
      cells: grid,
      family,
      height: Math.round((pixels * grid.rows * CELL_H) / (grid.cols * CELL_W)),
      theme: themeName,
      width: pixels,
    });
    renderer.load({ cells: grid, mask, theme: THEMES[themeName] });
    mask.width = 0;
    renderer.draw(glitch);
    needsDraw = !glitch.isIdle();
  };

  const tick = (now: number): void => {
    frameRequest = requestAnimationFrame(tick);
    if (now - lastStep < STEP_MS) {
      return;
    }
    lastStep = now;
    glitch.step(cells[themeName], pointer, now);
    const idle = glitch.isIdle();
    if (needsDraw || !idle) {
      renderer?.draw(glitch);
      needsDraw = !idle;
    }
  };

  const toCell = (event: PointerEvent): Pointer => {
    const box = canvas.getBoundingClientRect();
    const grid = cells[themeName];
    return {
      col: ((event.clientX - box.left) / box.width) * grid.cols,
      row: ((event.clientY - box.top) / box.height) * grid.rows,
    };
  };

  const onDown = (event: PointerEvent): void => {
    pointer = toCell(event);
    glitch.press(pointer, performance.now());
  };

  const onMove = (event: PointerEvent): void => {
    if (event.pointerType === "mouse" || pointer) {
      pointer = toCell(event);
    }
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

  const watchGpu = async (device: GPUDevice): Promise<void> => {
    const { reason } = await device.lost;
    if (reason !== "destroyed" && !stopped) {
      onGpuLost();
    }
  };

  const createRenderer = (device: GPUDevice | null): Renderer => {
    const gpu = device ? createRendererGpu(canvas, device) : null;
    if (device && gpu) {
      watchGpu(device);
    }
    return gpu ?? createRenderer2d(canvas);
  };

  const start = async (): Promise<void> => {
    const [device] = await Promise.all([
      useGpu ? requestGpuDevice() : null,
      Promise.allSettled([document.fonts.load(fontFor(0, "dark", family))]),
    ]);
    if (stopped) {
      device?.destroy();
      return;
    }
    renderer = createRenderer(device);
    width = canvas.clientWidth;
    build();
    resize.observe(canvas);
    lightQuery.addEventListener("change", build);
    if (!moving) {
      return;
    }
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    for (const type of RELEASES) {
      canvas.addEventListener(type, onRelease);
    }
    frameRequest = requestAnimationFrame(tick);
  };

  start();

  return () => {
    stopped = true;
    cancelAnimationFrame(frameRequest);
    resize.disconnect();
    lightQuery.removeEventListener("change", build);
    canvas.removeEventListener("pointerdown", onDown);
    canvas.removeEventListener("pointermove", onMove);
    for (const type of RELEASES) {
      canvas.removeEventListener(type, onRelease);
    }
    renderer?.destroy();
  };
};
