import { stepAt } from "./cells";
import type { Cells } from "./cells";

const SLIP_CHANCE = 0.4;
const SWAP_CHANCE = 0.15;
const FLASH_MIN_MS = 450;
const FLASH_MAX_MS = 1300;
const AMBIENT_MIN_MS = 900;
const AMBIENT_MAX_MS = 3000;
const SOURCE_TRIES = 4;

export interface Band {
  cols: number;
  rows: number;
  shift: number;
  split: boolean;
  startCol: number;
  startRow: number;
  until: number;
}

export interface Swap {
  sourceCol: number;
  until: number;
}

export interface Pointer {
  col: number;
  row: number;
}

export interface Glitch {
  bands: Band[];
  isIdle: () => boolean;
  press: (pointer: Pointer, now: number) => void;
  reset: () => void;
  step: (cells: Cells, pointer: Pointer | null, now: number) => void;
  swaps: Map<number, Swap>;
}

type Area = Pick<Band, "cols" | "rows" | "startCol" | "startRow" | "until">;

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

const inkedColumn = (cells: Cells, row: number): number | null => {
  for (let attempt = 0; attempt < SOURCE_TRIES; attempt += 1) {
    const col = randomInt(0, cells.cols);
    if (stepAt(cells, col, row) >= 0) {
      return col;
    }
  }
  return null;
};

export const createGlitch = (): Glitch => {
  const bands: Band[] = [];
  const swaps = new Map<number, Swap>();
  let nextFlash = 0;
  let nextAmbient = 0;
  let hovering = false;

  const swapLetters = (cells: Cells, area: Area, share: number): void => {
    for (let row = area.startRow; row < area.startRow + area.rows; row += 1) {
      for (let col = area.startCol; col < area.startCol + area.cols; col += 1) {
        const sourceCol =
          stepAt(cells, col, row) >= 0 && random() <= share
            ? inkedColumn(cells, row)
            : null;
        if (sourceCol !== null) {
          swaps.set(row * cells.cols + col, {
            sourceCol,
            until: area.until + between(0, 180),
          });
        }
      }
    }
  };

  const slip = (pointer: Pointer, now: number): void => {
    const cols = randomInt(10, 50);
    bands.push({
      cols,
      rows: 1 + Math.floor(random() * random() * 3),
      shift: randomSign() * randomInt(1, 6),
      split: false,
      startCol: Math.round(pointer.col - cols / 2 + between(-8, 8)),
      startRow: Math.round(pointer.row + between(-7, 7)),
      until: now + between(100, 250),
    });
  };

  const flash = (cells: Cells, pointer: Pointer, now: number): void => {
    const rows = randomInt(3, 9);
    const cols = randomInt(40, 120);
    const startRow = Math.round(pointer.row - rows / 2 + between(-7, 7));
    const startCol = Math.round(pointer.col - cols / 2 + between(-20, 20));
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
    swapLetters(cells, { cols, rows, startCol, startRow, until }, 0.18);
  };

  const ambient = (cells: Cells, now: number): void => {
    const index = cells.inked[randomInt(0, cells.inked.length)] ?? 0;
    const col = index % cells.cols;
    const row = Math.floor(index / cells.cols);
    flash(cells, { col, row }, now);
    for (let count = randomInt(1, 4); count > 0; count -= 1) {
      slip(
        { col: col + between(-10, 10), row: row + between(-4, 4) },
        now + count * 40
      );
    }
    nextAmbient = now + between(AMBIENT_MIN_MS, AMBIENT_MAX_MS);
  };

  const follow = (cells: Cells, pointer: Pointer, now: number): void => {
    if (!hovering) {
      nextFlash = now + between(200, 600);
    }
    if (random() < SLIP_CHANCE) {
      slip(pointer, now);
    }
    if (random() < SWAP_CHANCE) {
      swapLetters(
        cells,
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
      flash(cells, pointer, now);
      nextFlash = now + between(FLASH_MIN_MS, FLASH_MAX_MS);
    }
  };

  const expire = (now: number): void => {
    for (let index = bands.length - 1; index >= 0; index -= 1) {
      if ((bands[index]?.until ?? 0) < now) {
        bands.splice(index, 1);
      }
    }
    for (const [index, swap] of swaps) {
      if (swap.until < now) {
        swaps.delete(index);
      }
    }
  };

  let pressed: Pointer | null = null;

  return {
    bands,
    isIdle: () => bands.length === 0 && swaps.size === 0,
    press: (pointer, now) => {
      pressed = pointer;
      hovering = true;
      nextFlash = now + between(200, 500);
    },
    reset: () => {
      bands.length = 0;
      swaps.clear();
    },
    step: (cells, pointer, now) => {
      expire(now);
      if (pressed) {
        flash(cells, pressed, now);
        pressed = null;
      }
      if (pointer) {
        follow(cells, pointer, now);
      } else if (now >= nextAmbient) {
        ambient(cells, now);
      }
      hovering = pointer !== null;
    },
    swaps,
  };
};
