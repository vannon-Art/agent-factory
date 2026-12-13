// Atmosphäre als WebGL. Nur Regen, Dunst und Vignette; keine Figuren, keine
// Daten. Ohne WebGL bleibt die Bühne vollständig nutzbar (Canvas + CSS).
const VERT = `
attribute vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }
`

const FRAG = `
precision mediump float;
uniform vec2 u_res;
uniform float u_time;
uniform float u_intensity;

float hash(float n) { return fract(sin(n) * 43758.5453123); }

void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  float rain = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float column = fract(uv.x * (14.0 + fi * 5.0) + fi * 0.37);
    float speed = 0.10 + fi * 0.035;
    float y = fract(uv.y + u_time * speed + hash(fi * 7.0));
    float streak = smoothstep(0.982, 1.0, column) * smoothstep(0.0, 0.18, y) * (1.0 - smoothstep(0.0, 0.55, y));
    rain += streak * (0.5 + 0.5 * hash(floor(uv.x * 40.0) + fi));
  }
  float fog = smoothstep(0.55, 1.0, uv.y) * 0.055;
  float vignette = (1.0 - smoothstep(0.35, 0.95, distance(uv, vec2(0.5, 0.45)))) * 0.10;
  vec3 color = mix(vec3(0.55, 0.72, 0.92), vec3(0.85, 0.9, 1.0), rain);
  float alpha = (rain * 0.16 + fog + vignette) * u_intensity;
  gl_FragColor = vec4(color, alpha);
}
`

export function createRainLayer(canvas) {
  if (!canvas) return null
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: false })
  if (!gl) return null

  const compile = (type, source) => {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader)
      return null
    }
    return shader
  }
  const vs = compile(gl.VERTEX_SHADER, VERT)
  const fs = compile(gl.FRAGMENT_SHADER, FRAG)
  if (!vs || !fs) return null
  const program = gl.createProgram()
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null
  gl.useProgram(program)

  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const pos = gl.getAttribLocation(program, 'a_pos')
  gl.enableVertexAttribArray(pos)
  gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0)

  const uRes = gl.getUniformLocation(program, 'u_res')
  const uTime = gl.getUniformLocation(program, 'u_time')
  const uIntensity = gl.getUniformLocation(program, 'u_intensity')
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
  gl.clearColor(0, 0, 0, 0)

  return {
    resize(width, height) {
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const w = Math.max(1, Math.round(width * dpr))
      const h = Math.max(1, Math.round(height * dpr))
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      gl.viewport(0, 0, w, h)
      gl.uniform2f(uRes, w, h)
    },
    render(time, intensity = 1) {
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.uniform1f(uTime, time / 1000)
      gl.uniform1f(uIntensity, intensity)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    },
    dispose() {
      gl.deleteBuffer(buffer)
      gl.deleteProgram(program)
      gl.deleteShader(vs)
      gl.deleteShader(fs)
    },
  }
}
