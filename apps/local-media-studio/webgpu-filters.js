/* ==========================================================================
   apps/local-media-studio/webgpu-filters.js
   WebGPU render pipeline for multi-box redaction (solid black, pixelate,
   Gaussian blur), normalized crop, and brightness/contrast with full
   device.lost recovery back to Canvas 2D.
   UMD: window.MediaWebGpuFilters / module.exports.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(
    root && root.MediaCanvasFallback
      ? root.MediaCanvasFallback
      : (typeof require === 'function' ? require('./canvas-fallback.js') : null)
  );
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.MediaWebGpuFilters = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (CanvasFallback) {
  'use strict';

  const MAX_REDACTION_BOXES = 32;
  const UNIFORM_FLOATS = 16 + MAX_REDACTION_BOXES * 8; // header(16) + 32 boxes * 2 vec4s(8)

  // WGSL shader supporting crop, brightness/contrast, solid black, pixelate & Gaussian blur
  const REDACTION_WGSL = /* wgsl */ `
struct Box {
  rect : vec4f,   // x, y, w, h in source normalized [0..1]
  meta : vec4f,   // mode (0=solid, 1=pixelate, 2=blur), strength(px), active, pad
};

struct Params {
  crop     : vec4f, // x, y, w, h        (bytes 0..15,  floats 0..3)
  size     : vec4f, // srcW, srcH, outW, outH (bytes 16..31, floats 4..7)
  adjust   : vec4f, // brightness, contrast, boxCount, pad (bytes 32..47, floats 8..11)
  pad      : vec4f, // explicit 16-byte alignment padding   (bytes 48..63, floats 12..15)
  boxes    : array<Box, 32>, // starts at byte 64, float 16
};

@group(0) @binding(0) var<uniform> params : Params;
@group(0) @binding(1) var srcTex : texture_2d<f32>;
@group(0) @binding(2) var srcSampler : sampler;

struct VsOut {
  @builtin(position) pos : vec4f,
  @location(0) uv : vec2f,
};

@vertex
fn vs_main(@builtin(vertex_index) idx : u32) -> VsOut {
  var positions = array<vec2f, 3>(
    vec2f(-1.0, -1.0),
    vec2f( 3.0, -1.0),
    vec2f(-1.0,  3.0)
  );
  var out : VsOut;
  let p = positions[idx];
  out.pos = vec4f(p, 0.0, 1.0);
  out.uv = vec2f(p.x * 0.5 + 0.5, 1.0 - (p.y * 0.5 + 0.5));
  return out;
}

fn adjustColor(c : vec3f) -> vec3f {
  let b = c * params.adjust.x;
  let k = params.adjust.y;
  return clamp((b - vec3f(0.5)) * k + vec3f(0.5), vec3f(0.0), vec3f(1.0));
}

@fragment
fn fs_main(in : VsOut) -> @location(0) vec4f {
  let srcUv = params.crop.xy + in.uv * params.crop.zw;
  var col = textureSampleLevel(srcTex, srcSampler, clamp(srcUv, vec2f(0.0), vec2f(1.0)), 0.0);
  let count = i32(params.adjust.z);
  let texel = vec2f(1.0 / max(1.0, params.size.x), 1.0 / max(1.0, params.size.y));

  for (var i = 0; i < 32; i++) {
    if (i >= count) { break; }
    let box = params.boxes[i];
    if (box.meta.z < 0.5) { continue; }
    let minP = box.rect.xy;
    let maxP = box.rect.xy + box.rect.zw;
    if (srcUv.x >= minP.x && srcUv.x <= maxP.x && srcUv.y >= minP.y && srcUv.y <= maxP.y) {
      let mode = i32(box.meta.x + 0.5);
      if (mode == 0) {
        // Solid black — mathematically irreversible PII removal
        return vec4f(0.0, 0.0, 0.0, 1.0);
      } else if (mode == 1) {
        // Pixelate block snapping
        let blockPx = max(4.0, box.meta.y);
        let stepUv = blockPx * texel;
        let snapped = floor(srcUv / stepUv) * stepUv + stepUv * 0.5;
        col = textureSampleLevel(srcTex, srcSampler, clamp(snapped, minP, maxP), 0.0);
      } else {
        // Multi-tap Gaussian blur kernel within box bounds
        let radius = max(2.0, box.meta.y * 0.35);
        var acc = vec3f(0.0);
        var wsum = 0.0;
        for (var oy = -2; oy <= 2; oy++) {
          for (var ox = -2; ox <= 2; ox++) {
            let d2 = f32(ox * ox + oy * oy);
            let w = exp(-d2 * 0.35);
            let sampleUv = clamp(srcUv + vec2f(f32(ox), f32(oy)) * texel * radius, minP, maxP);
            acc += textureSampleLevel(srcTex, srcSampler, sampleUv, 0.0).rgb * w;
            wsum += w;
          }
        }
        col = vec4f(acc / max(0.001, wsum), col.a);
      }
    }
  }

  return vec4f(adjustColor(col.rgb), col.a);
}
`;

  function buildUniformData(srcW, srcH, outW, outH, filterSpec) {
    const spec = filterSpec || {};
    const crop = CanvasFallback
      ? CanvasFallback.normalizeCrop(spec.crop)
      : (spec.crop || { x: 0, y: 0, w: 1, h: 1 });
    const active = CanvasFallback
      ? CanvasFallback.getActiveBoxes(spec.redactions || [], spec.timeSec || 0)
      : [];
    const count = Math.min(MAX_REDACTION_BOXES, active.length);

    const data = new Float32Array(UNIFORM_FLOATS);
    // crop
    data[0] = crop.x;
    data[1] = crop.y;
    data[2] = crop.w;
    data[3] = crop.h;
    // size
    data[4] = Math.max(1, srcW);
    data[5] = Math.max(1, srcH);
    data[6] = Math.max(1, outW);
    data[7] = Math.max(1, outH);
    // adjust
    data[8] = Number.isFinite(Number(spec.brightness)) ? Number(spec.brightness) : 1;
    data[9] = Number.isFinite(Number(spec.contrast)) ? Number(spec.contrast) : 1;
    data[10] = count;
    data[11] = 0;

    for (let i = 0; i < count; i++) {
      const box = active[i];
      const base = 16 + i * 8;
      data[base] = box.x;
      data[base + 1] = box.y;
      data[base + 2] = box.w;
      data[base + 3] = box.h;
      data[base + 4] = box.mode === 'pixelate' ? 1 : (box.mode === 'blur' ? 2 : 0);
      data[base + 5] = box.strength || 16;
      data[base + 6] = 1;
      data[base + 7] = 0;
    }

    return { data, activeCount: count };
  }

  function createWebGpuFilterBackend(options) {
    const opts = options || {};
    const gpuApi = opts.gpu || (typeof navigator !== 'undefined' ? navigator.gpu : null);

    let device = null;
    let adapter = null;
    let context = null;
    let canvas = opts.canvas || null;
    let pipeline = null;
    let sampler = null;
    let uniformBuffer = null;
    let srcTexture = null;
    let srcTexW = 0;
    let srcTexH = 0;
    let lost = false;
    let disposed = false;
    let lostListeners = [];
    let format = 'bgra8unorm';

    function notifyLost(info) {
      if (lost) return;
      lost = true;
      disposeResources();
      for (let i = 0; i < lostListeners.length; i++) {
        try { lostListeners[i](info || { reason: 'device-lost' }); } catch (_) { /* ignore */ }
      }
    }

    function disposeResources() {
      try { if (srcTexture) srcTexture.destroy(); } catch (_) { /* ignore */ }
      try { if (uniformBuffer) uniformBuffer.destroy(); } catch (_) { /* ignore */ }
      srcTexture = null;
      uniformBuffer = null;
      srcTexW = 0;
      srcTexH = 0;
      pipeline = null;
      sampler = null;
    }

    function ensureCanvas(w, h) {
      if (!canvas) {
        if (typeof OffscreenCanvas !== 'undefined') canvas = new OffscreenCanvas(w, h);
        else if (typeof document !== 'undefined') {
          canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
        }
      }
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
    }

    async function init() {
      if (!gpuApi || typeof gpuApi.requestAdapter !== 'function') {
        throw new Error('WebGPU not available in this browser');
      }
      adapter = await gpuApi.requestAdapter({ powerPreference: 'high-performance' });
      if (!adapter) {
        throw new Error('No WebGPU adapter found');
      }
      device = await adapter.requestDevice();

      // Subscribe to device.lost for seamless fallback while preserving user edits
      if (device.lost && typeof device.lost.then === 'function') {
        device.lost.then((info) => {
          if (!disposed) notifyLost(info);
        });
      }
      if (typeof device.addEventListener === 'function') {
        device.addEventListener('uncapturederror', () => {
          if (!disposed) notifyLost({ reason: 'uncapturederror' });
        });
      }

      format = typeof gpuApi.getPreferredCanvasFormat === 'function'
        ? gpuApi.getPreferredCanvasFormat()
        : 'bgra8unorm';

      ensureCanvas(opts.width || 1280, opts.height || 720);
      context = canvas.getContext('webgpu');
      if (!context) {
        throw new Error('Failed to create WebGPU canvas context');
      }
      context.configure({
        device,
        format,
        alphaMode: 'opaque'
      });

      const shaderModule = device.createShaderModule({ code: REDACTION_WGSL });
      pipeline = device.createRenderPipeline({
        layout: 'auto',
        vertex: { module: shaderModule, entryPoint: 'vs_main' },
        fragment: {
          module: shaderModule,
          entryPoint: 'fs_main',
          targets: [{ format }]
        },
        primitive: { topology: 'triangle-list' }
      });

      sampler = device.createSampler({
        magFilter: 'linear',
        minFilter: 'linear',
        addressModeU: 'clamp-to-edge',
        addressModeV: 'clamp-to-edge'
      });

      uniformBuffer = device.createBuffer({
        size: UNIFORM_FLOATS * 4,
        usage: 0x0040 | 0x0008 // GPUBufferUsage.UNIFORM | COPY_DST
      });

      lost = false;
      return { backend: 'webgpu', format };
    }

    function ensureSrcTexture(w, h) {
      if (srcTexture && srcTexW === w && srcTexH === h) return;
      if (srcTexture) {
        try { srcTexture.destroy(); } catch (_) { /* ignore */ }
      }
      srcTexture = device.createTexture({
        size: [w, h, 1],
        format: 'rgba8unorm',
        usage: 0x0004 | 0x0002 | 0x0010 // TEXTURE_BINDING | COPY_DST | RENDER_ATTACHMENT
      });
      srcTexW = w;
      srcTexH = h;
    }

    function renderFrame(source, outW, outH, filterSpec) {
      if (lost || disposed || !device || !pipeline || !context) {
        return { canvas: null, backend: 'webgpu', lost: true, activeCount: 0 };
      }

      const srcW = source.displayWidth || source.videoWidth || source.width || outW;
      const srcH = source.displayHeight || source.videoHeight || source.height || outH;

      try {
        ensureCanvas(outW, outH);
        ensureSrcTexture(srcW, srcH);

        device.queue.copyExternalImageToTexture(
          { source },
          { texture: srcTexture },
          [srcW, srcH]
        );

        const packed = buildUniformData(srcW, srcH, outW, outH, filterSpec);
        device.queue.writeBuffer(uniformBuffer, 0, packed.data);

        const bindGroup = device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: uniformBuffer } },
            { binding: 1, resource: srcTexture.createView() },
            { binding: 2, resource: sampler }
          ]
        });

        const encoder = device.createCommandEncoder();
        const pass = encoder.beginRenderPass({
          colorAttachments: [{
            view: context.getCurrentTexture().createView(),
            clearValue: { r: 0, g: 0, b: 0, a: 1 },
            loadOp: 'clear',
            storeOp: 'store'
          }]
        });
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, bindGroup);
        pass.draw(3);
        pass.end();
        device.queue.submit([encoder.finish()]);

        return { canvas, backend: 'webgpu', lost: false, activeCount: packed.activeCount };
      } catch (err) {
        notifyLost({ reason: (err && err.message) || 'render-error' });
        return { canvas: null, backend: 'webgpu', lost: true, activeCount: 0 };
      }
    }

    function dispose() {
      disposed = true;
      disposeResources();
      if (device && typeof device.destroy === 'function') {
        try { device.destroy(); } catch (_) { /* ignore */ }
      }
      device = null;
      adapter = null;
      context = null;
    }

    return {
      name: 'webgpu',
      init,
      renderFrame,
      isLost() { return lost; },
      onDeviceLost(cb) {
        if (typeof cb === 'function') lostListeners.push(cb);
      },
      // Exposed for tests / debugging
      _simulateDeviceLost(info) { notifyLost(info); },
      dispose
    };
  }

  return {
    MAX_REDACTION_BOXES,
    REDACTION_WGSL,
    buildUniformData,
    createWebGpuFilterBackend
  };
});
