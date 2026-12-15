import type { Grid } from "./grid";

export const CELL_W = 4.8;
export const CELL_H = 8;

const INKED_STEP = 6;

export interface Cells {
  cols: number;
  inked: number[];
  letters: string[];
  rows: number;
  steps: Int8Array;
}

export const toCells = ({ letters, levels }: Grid): Cells => {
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

export const stepAt = (cells: Cells, col: number, row: number): number => {
  const outside = col < 0 || col >= cells.cols || row < 0 || row >= cells.rows;
  return outside ? -1 : (cells.steps[row * cells.cols + col] ?? -1);
};
