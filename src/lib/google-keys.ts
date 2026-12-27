/** Chaves do Google Maps. O mapa só liga com as duas: a rota do Google só pode aparecer num mapa do Google */
const env = (name: string) => process.env[name]?.trim() || null;

export function googleKeys(): { routes: string; browser: string } | null {
  const [routes, browser] = [env("GOOGLE_ROUTES_KEY"), env("GOOGLE_MAPS_BROWSER_KEY")];
  return routes && browser ? { routes, browser } : null;
}
