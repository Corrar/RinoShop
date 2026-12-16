/**
 * "Modo app Android": o Vitraa aberto pelo app da Play Store (TWA, que é o próprio Chrome).
 *
 * Regra da Google Play: compra de bem/serviço digital dentro do app precisa do faturamento da
 * Play. Plano e destaques são pagos por PIX, então dentro do app essas telas ficam
 * indisponíveis, sem link nem instrução para pagar por fora. O site continua igual.
 *
 * Como sabemos que é o app: o endereço de abertura configurado no app traz ?app=android, e o
 * Chrome manda referer android-app://<pacote>/ na primeira abertura. O proxy grava o cookie
 * APP_COOKIE (de sessão). Como o app e o Chrome dividem os cookies no celular, o componente
 * AppModeSync apaga o cookie quando a página roda numa aba comum do navegador.
 */
export const APP_COOKIE = "vt_app";
export const ANDROID_PACKAGE_DEFAULT = "br.com.vitraa.app";
/** Mensagem neutra quando uma compra é tentada dentro do app (sem indicar outro caminho). */
export const APP_PURCHASE_BLOCKED = "Contratar ou pagar não está disponível neste aplicativo.";

/** "on" quando a requisição veio do app Android; null quando não diz nada. */
export function androidAppSignal(url: URL, referer: string | null, pkg = ANDROID_PACKAGE_DEFAULT): "on" | null {
  if (url.searchParams.get("app") === "android") return "on";
  if (referer) {
    const prefix = `android-app://${pkg}`;
    if (referer === prefix || referer.startsWith(`${prefix}/`)) return "on";
  }
  return null;
}

export function androidPackage(): string {
  return process.env.ANDROID_PACKAGE_NAME?.trim() || ANDROID_PACKAGE_DEFAULT;
}
