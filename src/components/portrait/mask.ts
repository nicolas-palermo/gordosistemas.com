import { CELL_H, CELL_W } from "./cells";
import type { Cells } from "./cells";
import type { ThemeName } from "./theme";

const HEAVY_STEP = 12;
const HEAVY_FONTS = ["600 8px", "700 8px", "800 9px", "900 10px"] as const;
const OPACITY = [
  0.04, 0.07, 0.1, 0.14, 0.18, 0.23, 0.28, 0.33, 0.4, 0.47, 0.55, 0.64, 0.72,
  0.81, 0.91, 1,
] as const;

export interface MaskOptions {
  cells: Cells;
  family: string;
  height: number;
  theme: ThemeName;
  width: number;
}

export const fontFor = (
  step: number,
  theme: ThemeName,
  family: string
): string => {
  const heavy = theme === "light" ? HEAVY_FONTS[step - HEAVY_STEP] : undefined;
  return `${heavy ?? "500 8px"} ${family}`;
};

const baselineOf = (context: CanvasRenderingContext2D): number => {
  const metrics = context.measureText("M");
  const ascent = metrics.fontBoundingBoxAscent;
  const descent = metrics.fontBoundingBoxDescent;
  return ascent && descent ? (CELL_H - ascent - descent) / 2 + ascent : 6;
};

const groupByStep = (cells: Cells): number[][] => {
  const groups: number[][] = OPACITY.map(() => []);
  for (const [index, step] of cells.steps.entries()) {
    groups[step]?.push(index);
  }
  return groups;
};

export const paintMask = (
  mask: HTMLCanvasElement,
  { cells, family, height, theme, width }: MaskOptions
): void => {
  mask.width = width;
  mask.height = height;
  const context = mask.getContext("2d");
  if (!context) {
    return;
  }
  const zoom = width / (cells.cols * CELL_W);
  context.setTransform(zoom, 0, 0, zoom, 0, 0);
  context.font = fontFor(0, theme, family);
  const baseline = baselineOf(context);
  context.fillStyle = "#fff";
  for (const [step, indexes] of groupByStep(cells).entries()) {
    context.font = fontFor(step, theme, family);
    context.globalAlpha = OPACITY[step] ?? 1;
    for (const index of indexes) {
      const col = index % cells.cols;
      const row = Math.floor(index / cells.cols);
      const letter = cells.letters[row]?.[col] ?? " ";
      context.fillText(letter, col * CELL_W, row * CELL_H + baseline);
    }
  }
};
