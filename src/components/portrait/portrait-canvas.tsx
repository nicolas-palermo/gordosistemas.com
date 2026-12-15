"use client";

import { startPortrait } from "./glitch";
import type { PortraitGrids } from "./glitch";

interface PortraitCanvasProps {
  className: string;
  grids: PortraitGrids;
}

export const PortraitCanvas = ({ className, grids }: PortraitCanvasProps) => (
  <canvas
    aria-hidden="true"
    className={className}
    ref={(canvas) => (canvas ? startPortrait(canvas, grids) : undefined)}
  />
);
