import { readFileSync } from "node:fs";
import path from "node:path";

export interface Grid {
  letters: string[];
  levels: string[];
}

export interface InkBox {
  cols: number;
  left: number;
  rows: number;
  top: number;
}

const GRID_DIR = path.join(process.cwd(), "src/components/portrait");

const readRows = (name: string): string[] => {
  const text = readFileSync(path.join(GRID_DIR, name), "utf-8");
  return text.endsWith("\n") ? text.slice(0, -1).split("\n") : text.split("\n");
};

export const inkBox = (names: string[]): InkBox => {
  let top = Number.POSITIVE_INFINITY;
  let bottom = -1;
  let left = Number.POSITIVE_INFINITY;
  let right = -1;
  for (const name of names) {
    for (const [row, letters] of readRows(`${name}.txt`).entries()) {
      const first = letters.search(/\S/u);
      if (first !== -1) {
        top = Math.min(top, row);
        bottom = Math.max(bottom, row);
        left = Math.min(left, first);
        right = Math.max(right, letters.trimEnd().length - 1);
      }
    }
  }
  return { cols: right - left + 1, left, rows: bottom - top + 1, top };
};

const crop = (rows: string[], box: InkBox): string[] =>
  rows
    .slice(box.top, box.top + box.rows)
    .map((row) => row.slice(box.left, box.left + box.cols).padEnd(box.cols));

export const readGrid = (name: string, box: InkBox): Grid => ({
  letters: crop(readRows(`${name}.txt`), box),
  levels: crop(readRows(`${name}-levels.txt`), box),
});
