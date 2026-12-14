/**
 * Digital Asset Links: prova para o Android que o app da Play Store (TWA) é deste site.
 * Com ele, o app abre o Vitraa em tela cheia, sem a barra de endereço do Chrome.
 * ANDROID_PACKAGE_NAME (ex.: br.com.vitraa.app) e ANDROID_CERT_SHA256 (impressões
 * SHA-256 do certificado de assinatura da Play, separadas por vírgula).
 */
export function GET() {
  const pkg = process.env.ANDROID_PACKAGE_NAME?.trim();
  const prints = (process.env.ANDROID_CERT_SHA256 ?? "")
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter((s) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s));
  const body = pkg && prints.length
    ? [{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: pkg, sha256_cert_fingerprints: prints } }]
    : [];
  return Response.json(body, { headers: { "Cache-Control": "public, max-age=3600" } });
}
