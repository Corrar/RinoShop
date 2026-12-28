/** Quem pede menos transparência, mais contraste ou economia de dados fica com o vidro em CSS */
export const PLAIN = ["(prefers-reduced-transparency: reduce)", "(prefers-contrast: more)", "(forced-colors: active)"];

export const liquidAllowed = ({ webgl2, saveData, matches }: { webgl2: boolean; saveData: boolean; matches: (query: string) => boolean }) => webgl2 && !saveData && !PLAIN.some(matches);

/** Placa de vídeo de verdade. Com WebGL por software a primeira pintura do motor trava a tela por segundos */
export function hasGpu(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: true });
  if (!gl) return false;
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
}
