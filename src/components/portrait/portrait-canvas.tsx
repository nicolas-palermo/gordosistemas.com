"use client";

import { useState } from "react";

import { startPortrait } from "./start-portrait";
import type { PortraitGrids } from "./start-portrait";

interface PortraitCanvasProps {
  className: string;
  grids: PortraitGrids;
}

export const PortraitCanvas = ({ className, grids }: PortraitCanvasProps) => {
  const [useGpu, setUseGpu] = useState(true);
  const onGpuLost = () => setUseGpu(false);
  return (
    <canvas
      aria-hidden="true"
      className={className}
      key={useGpu ? "gpu" : "2d"}
      ref={(canvas) =>
        canvas ? startPortrait(canvas, { grids, onGpuLost, useGpu }) : undefined
      }
    />
  );
};
