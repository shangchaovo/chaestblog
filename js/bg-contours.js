const attributes = {
  alpha: true, premultipliedAlpha: true, antialias: false,
  depth: false, stencil: false, powerPreference: "low-power",
};
const triangle = new Float32Array([-1, -1, 3, -1, -1, 3]);

function vertexSource(webgl2) {
  return `${webgl2 ? "#version 300 es\nin" : "attribute"} vec2 position;
    ${webgl2 ? "out" : "varying"} highp vec2 uv;
    void main() {
      uv = position * vec2(0.5, -0.5) + 0.5;
      gl_Position = vec4(position, 0.0, 1.0);
    }`;
}

function fragmentSource(webgl2) {
  return `${webgl2 ? "#version 300 es" : "#extension GL_OES_standard_derivatives : enable"}
    precision highp float;
    ${webgl2 ? "in" : "varying"} highp vec2 uv;
    ${webgl2 ? "out vec4 color;" : ""}
    uniform vec3 viewport; // CSS width, height, backing pixels per CSS pixel
    uniform vec3 light;    // CSS x, y, strength
    uniform vec4 paint;    // progress, reveal, ink, alpha
    uniform vec3 column; // left, right, transient vertical stretch

    float valueNoise(vec2 p) {
      vec2 cell = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      vec4 h = fract((dot(cell, vec2(1.0, 71.0)) + vec4(0.0, 1.0, 71.0, 72.0)) * 0.1031);
      h *= h + 33.33;
      h = fract(h * (h + h));
      return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
    }

    void main() {
      vec2 pixel = uv * viewport.xy;
      vec2 sampleAt = pixel;
      float glow = 0.0;
      if (light.z > 0.0) {
        vec2 delta = pixel - light.xy;
        float radius = length(delta);
        glow = light.z * (1.0 - smoothstep(0.0, 220.0, radius));
        // Sampling toward the lamp moves the visible contours outward.
        sampleAt -= delta * (12.0 * glow / max(radius, 12.0));
      }
      sampleAt.y = (sampleAt.y - viewport.y * 0.5) / (1.0 + column.z) + viewport.y * 0.5;
      vec2 p = sampleAt * (1.0 / 320.0) + vec2(3.7, 8.1);
      p += mix(0.28, 0.85, paint.x) * sin(p.yx + vec2(1.3, 4.6));
      const mat2 octave = mat2(1.6, 1.2, -1.2, 1.6);
      float field = 0.57 * valueNoise(p);
      p = octave * p + 9.3;
      field += 0.29 * valueNoise(p);
      field += 0.14 * valueNoise(octave * p + 3.2);

      float level = field * mix(14.0, 22.0, paint.x);
      float distancePx = abs(fract(level + 0.5) - 0.5) / max(fwidth(level), 0.00001);
      // Coverage of a one-CSS-pixel line inside a single backing pixel.
      float line = clamp(0.5 * (viewport.z + 1.0) - distancePx, 0.0, min(viewport.z, 1.0));
      float inside = step(column.x, pixel.x) * (1.0 - step(column.y, pixel.x));
      float opacity = line * paint.w * mix(1.0, 0.35, inside) * (1.0 + 2.0 * glow);
      if (paint.y < 1.0) {
        vec2 center = 0.5 * viewport.xy;
        float front = (length(center) + 48.0) * paint.y;
        opacity *= smoothstep(0.0, 48.0, front - length(pixel - center));
      }
      opacity = min(opacity, 1.0);
      ${webgl2 ? "color" : "gl_FragColor"} = vec4(vec3(paint.z * opacity), opacity);
    }`;
}

function context(canvas, type) {
  try { return canvas.getContext(type, attributes); } catch { return null; }
}

export function createContours(canvas) {
  const gl2 = context(canvas, "webgl2");
  const gl = gl2 || context(canvas, "webgl");
  if (!gl) return null;

  const viewport = new Float32Array(3);
  const light = new Float32Array(3);
  const paint = new Float32Array(4);
  const column = new Float32Array(3);
  let program, buffer, uniforms;

  function release() {
    if (program) {
      gl.useProgram(null);
      gl.deleteProgram(program);
    }
    if (buffer) gl.deleteBuffer(buffer);
    program = buffer = uniforms = null;
  }

  function initialize() {
    try {
      if (!gl2 && !gl.getExtension("OES_standard_derivatives")) return false;
      program = gl.createProgram();
      buffer = gl.createBuffer();
      if (!program || !buffer) return false;
      const vertex = gl.createShader(gl.VERTEX_SHADER);
      const fragment = gl.createShader(gl.FRAGMENT_SHADER);
      try {
        if (!vertex || !fragment) return false;
        gl.shaderSource(vertex, vertexSource(gl2));
        gl.shaderSource(fragment, fragmentSource(gl2));
        gl.compileShader(vertex);
        gl.compileShader(fragment);
        gl.attachShader(program, vertex);
        gl.attachShader(program, fragment);
        gl.bindAttribLocation(program, 0, "position");
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
        gl.detachShader(program, vertex);
        gl.detachShader(program, fragment);
      } finally {
        if (vertex) gl.deleteShader(vertex);
        if (fragment) gl.deleteShader(fragment);
      }
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, triangle, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      uniforms = {};
      for (const name of ["viewport", "light", "paint", "column"]) {
        uniforms[name] = gl.getUniformLocation(program, name);
      }
      return !gl.isContextLost() && gl.getError() === gl.NO_ERROR;
    } catch {
      return false;
    }
  }

  function resize(width, height, pixelRatio) {
    viewport[0] = width;
    viewport[1] = height;
    if (!uniforms) return;
    const w = Math.max(1, Math.round(width * pixelRatio));
    const h = Math.max(1, Math.round(height * pixelRatio));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const backingWidth = gl.drawingBufferWidth;
    gl.viewport(0, 0, backingWidth, gl.drawingBufferHeight);
    viewport[2] = width > 0 ? backingWidth / width : 0;
    gl.uniform3fv(uniforms.viewport, viewport);
  }

  function render() {
    if (!uniforms) return;
    if (!paint[1] || !paint[3] || viewport[0] <= 0 || viewport[1] <= 0) {
      gl.clear(gl.COLOR_BUFFER_BIT);
      return;
    }
    gl.uniform3fv(uniforms.light, light);
    gl.uniform4fv(uniforms.paint, paint);
    gl.uniform3fv(uniforms.column, column);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function draw(x, y, lamp, progress, reveal, ink, alpha, left, right, stretch) {
    light[0] = x;
    light[1] = y;
    light[2] = lamp;
    paint[0] = progress;
    paint[1] = reveal;
    paint[2] = ink;
    paint[3] = alpha;
    column[0] = left;
    column[1] = right;
    column[2] = stretch;
    render();
  }

  function dispose() {
    release();
    if (!gl.isContextLost()) gl.getExtension("WEBGL_lose_context")?.loseContext();
  }

  if (!initialize()) {
    release();
    return null;
  }
  return { resize, draw, dispose };
}
