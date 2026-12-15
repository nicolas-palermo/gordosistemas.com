import type { Cells } from "./cells";
import type { Band, Swap } from "./glitch";
import type { Theme } from "./theme";

export interface Scene {
  cells: Cells;
  mask: HTMLCanvasElement;
  theme: Theme;
}

export interface Frame {
  bands: readonly Band[];
  swaps: ReadonlyMap<number, Swap>;
}

export interface Renderer {
  destroy: () => void;
  draw: (frame: Frame) => void;
  load: (scene: Scene) => void;
}
