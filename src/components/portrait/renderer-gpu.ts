import type { Frame, Renderer, Scene } from "./renderer";
import {
  BAND_FLOATS,
  HEADER_FLOATS,
  MAX_BANDS,
  NO_SWAP,
  SHADER,
} from "./shader";

const HEX_CHANNELS = [1, 3, 5] as const;
const BYTE_MAX = 255;
const SIZE_OFFSET = 0;
const GRID_OFFSET = 2;
const BACKGROUND_OFFSET = 4;
const FOREGROUND_OFFSET = 8;
const GHOST_A_OFFSET = 12;
const GHOST_B_OFFSET = 16;
const MULTIPLY_OFFSET = 20;
const BAND_COUNT_OFFSET = 21;

interface Resources {
  bindGroup: GPUBindGroup;
  cols: number;
  maskTexture: GPUTexture;
  rows: number;
  swapData: Uint8Array<ArrayBuffer>;
  swapTexture: GPUTexture;
}

const rgb = (hex: string): number[] =>
  HEX_CHANNELS.map(
    (start) => Number.parseInt(hex.slice(start, start + 2), 16) / BYTE_MAX
  );

export const requestGpuDevice = async (): Promise<GPUDevice | null> => {
  if (!("gpu" in navigator)) {
    return null;
  }
  try {
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter || adapter.info.isFallbackAdapter) {
      return null;
    }
    return await adapter.requestDevice();
  } catch {
    return null;
  }
};

export const createRendererGpu = (
  canvas: HTMLCanvasElement,
  device: GPUDevice
): Renderer | null => {
  const context = canvas.getContext("webgpu");
  if (!(context instanceof GPUCanvasContext)) {
    device.destroy();
    return null;
  }
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ alphaMode: "opaque", device, format });
  const shader = device.createShaderModule({ code: SHADER });
  const pipeline = device.createRenderPipeline({
    fragment: { module: shader, targets: [{ format }] },
    layout: "auto",
    vertex: { module: shader },
  });
  const sampler = device.createSampler({
    magFilter: "linear",
    minFilter: "linear",
  });
  const uniforms = new Float32Array(HEADER_FLOATS + MAX_BANDS * BAND_FLOATS);
  const uniformBuffer = device.createBuffer({
    size: uniforms.byteLength,
    usage: GPUBufferUsage.UNIFORM + GPUBufferUsage.COPY_DST,
  });
  let resources: Resources | null = null;
  let swapsShown = false;

  const release = (): void => {
    resources?.maskTexture.destroy();
    resources?.swapTexture.destroy();
    resources = null;
  };

  const writeBands = (frame: Frame): void => {
    const bands = frame.bands.slice(-MAX_BANDS);
    uniforms[BAND_COUNT_OFFSET] = bands.length;
    for (const [index, band] of bands.entries()) {
      uniforms.set(
        [
          band.startCol,
          band.startRow,
          band.startCol + band.cols,
          band.startRow + band.rows,
          band.shift,
          band.split ? 1 : 0,
        ],
        HEADER_FLOATS + index * BAND_FLOATS
      );
    }
    device.queue.writeBuffer(uniformBuffer, 0, uniforms);
  };

  const writeSwaps = (frame: Frame, target: Resources): void => {
    if (frame.swaps.size === 0 && !swapsShown) {
      return;
    }
    swapsShown = frame.swaps.size > 0;
    target.swapData.fill(NO_SWAP);
    for (const [index, swap] of frame.swaps) {
      target.swapData[index] = swap.sourceCol;
    }
    device.queue.writeTexture(
      { texture: target.swapTexture },
      target.swapData,
      { bytesPerRow: target.cols },
      [target.cols, target.rows]
    );
  };

  return {
    destroy: () => {
      release();
      context.unconfigure();
      device.destroy();
    },
    draw: (frame) => {
      if (!resources) {
        return;
      }
      writeBands(frame);
      writeSwaps(frame, resources);
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            loadOp: "clear",
            storeOp: "store",
            view: context.getCurrentTexture().createView(),
          },
        ],
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, resources.bindGroup);
      pass.draw(3);
      pass.end();
      device.queue.submit([encoder.finish()]);
    },
    load: ({ cells, mask, theme }: Scene) => {
      release();
      const { cols, rows } = cells;
      const size = [mask.width, mask.height];
      canvas.width = mask.width;
      canvas.height = mask.height;
      const maskTexture = device.createTexture({
        format: "rgba8unorm",
        size,
        usage:
          GPUTextureUsage.TEXTURE_BINDING +
          GPUTextureUsage.COPY_DST +
          GPUTextureUsage.RENDER_ATTACHMENT,
      });
      device.queue.copyExternalImageToTexture(
        { source: mask },
        { premultipliedAlpha: true, texture: maskTexture },
        size
      );
      const swapTexture = device.createTexture({
        format: "r8uint",
        size: [cols, rows],
        usage: GPUTextureUsage.TEXTURE_BINDING + GPUTextureUsage.COPY_DST,
      });
      const bindGroup = device.createBindGroup({
        entries: [
          { binding: 0, resource: { buffer: uniformBuffer } },
          { binding: 1, resource: maskTexture.createView() },
          { binding: 2, resource: sampler },
          { binding: 3, resource: swapTexture.createView() },
        ],
        layout: pipeline.getBindGroupLayout(0),
      });
      uniforms.set(size, SIZE_OFFSET);
      uniforms.set([cols, rows], GRID_OFFSET);
      uniforms.set(rgb(theme.background), BACKGROUND_OFFSET);
      uniforms.set(rgb(theme.foreground), FOREGROUND_OFFSET);
      uniforms.set(rgb(theme.ghostA), GHOST_A_OFFSET);
      uniforms.set(rgb(theme.ghostB), GHOST_B_OFFSET);
      uniforms[MULTIPLY_OFFSET] = theme.ghost === "multiply" ? 1 : 0;
      resources = {
        bindGroup,
        cols,
        maskTexture,
        rows,
        swapData: new Uint8Array(cols * rows),
        swapTexture,
      };
      swapsShown = true;
    },
  };
};
