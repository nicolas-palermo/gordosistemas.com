import type { Frame, Renderer, Scene } from "./renderer";
import { GHOST_ALPHA, GHOST_OFFSET_COLS } from "./theme";

const SOURCE_OVER = "source-over";

const tinted = (mask: HTMLCanvasElement, color: string): HTMLCanvasElement => {
  const layer = document.createElement("canvas");
  layer.width = mask.width;
  layer.height = mask.height;
  const paint = layer.getContext("2d");
  if (paint) {
    paint.drawImage(mask, 0, 0);
    paint.globalCompositeOperation = "source-in";
    paint.fillStyle = color;
    paint.fillRect(0, 0, layer.width, layer.height);
  }
  return layer;
};

interface Layers {
  ghostA: HTMLCanvasElement;
  ghostB: HTMLCanvasElement;
  ink: HTMLCanvasElement;
  scene: Scene;
}

export const createRenderer2d = (canvas: HTMLCanvasElement): Renderer => {
  const context = canvas.getContext("2d");
  let layers: Layers | null = null;

  const drawBands = (
    target: CanvasRenderingContext2D,
    { ghostA, ghostB, ink, scene }: Layers,
    frame: Frame
  ): void => {
    const cellW = canvas.width / scene.cells.cols;
    const cellH = canvas.height / scene.cells.rows;
    for (const band of frame.bands) {
      const x = band.startCol * cellW;
      const y = band.startRow * cellH;
      const w = band.cols * cellW;
      const h = band.rows * cellH;
      target.fillRect(x, y, w, h);
      target.drawImage(ink, x - band.shift * cellW, y, w, h, x, y, w, h);
      if (band.split) {
        const offsetA = (band.shift + GHOST_OFFSET_COLS) * cellW;
        const offsetB = (band.shift - GHOST_OFFSET_COLS) * cellW;
        target.globalCompositeOperation = scene.theme.ghost;
        target.globalAlpha = GHOST_ALPHA;
        target.drawImage(ghostA, x - offsetA, y, w, h, x, y, w, h);
        target.drawImage(ghostB, x - offsetB, y, w, h, x, y, w, h);
        target.globalCompositeOperation = SOURCE_OVER;
        target.globalAlpha = 1;
      }
    }
  };

  const drawSwaps = (
    target: CanvasRenderingContext2D,
    { ink, scene }: Layers,
    frame: Frame
  ): void => {
    const { cols, rows } = scene.cells;
    const cellW = canvas.width / cols;
    const cellH = canvas.height / rows;
    for (const [index, swap] of frame.swaps) {
      const x = (index % cols) * cellW;
      const y = Math.floor(index / cols) * cellH;
      const sourceX = swap.sourceCol * cellW;
      target.fillRect(x, y, cellW, cellH);
      target.drawImage(ink, sourceX, y, cellW, cellH, x, y, cellW, cellH);
    }
  };

  return {
    destroy: () => {
      layers = null;
    },
    draw: (frame) => {
      if (!(context && layers)) {
        return;
      }
      context.globalCompositeOperation = SOURCE_OVER;
      context.globalAlpha = 1;
      context.fillStyle = layers.scene.theme.background;
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(layers.ink, 0, 0);
      drawBands(context, layers, frame);
      drawSwaps(context, layers, frame);
    },
    load: (scene) => {
      canvas.width = scene.mask.width;
      canvas.height = scene.mask.height;
      layers = {
        ghostA: tinted(scene.mask, scene.theme.ghostA),
        ghostB: tinted(scene.mask, scene.theme.ghostB),
        ink: tinted(scene.mask, scene.theme.foreground),
        scene,
      };
    },
  };
};
