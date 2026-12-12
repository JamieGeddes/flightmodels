// With a logarithmic depth buffer, built-in materials write log depth but a hand-written
// ShaderMaterial does not, so it would be depth-tested against the wrong values. This adds
// three's log-depth chunks to every ShaderMaterial in the scene that lacks them. Shaders that pin
// their depth to the far plane (gl_Position.z = gl_Position.w, as the sky does) are left alone.
// Call it once after the scene is built; materials created later must include the chunks themselves.
const MAIN = /void\s+main\s*\(\s*(void)?\s*\)\s*\{/;

function patch(m) {
  if (!m.isShaderMaterial || m.userData.logDepth) return;
  const vs = m.vertexShader, fs = m.fragmentShader;
  m.userData.logDepth = true;
  if (vs.includes('logdepthbuf') || /gl_Position\.z\s*=\s*gl_Position\.w/.test(vs)) return;
  const end = vs.lastIndexOf('}');
  if (!MAIN.test(vs) || !MAIN.test(fs) || end < 0) return;
  const common = vs.includes('#include <common>') ? '' : '#include <common>\n';
  m.vertexShader = `${common}#include <logdepthbuf_pars_vertex>\n${vs.slice(0, end)}\n#include <logdepthbuf_vertex>\n${vs.slice(end)}`;
  m.fragmentShader = `#include <logdepthbuf_pars_fragment>\n${fs.replace(MAIN, (s) => `${s}\n#include <logdepthbuf_fragment>\n`)}`;
  m.needsUpdate = true;
}

export function addLogDepthToShaders(scene) {
  scene.traverse((o) => {
    if (!o.material) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) patch(m);
  });
}
