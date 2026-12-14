/**
 * Universal Links do iPhone: liga o domínio ao app da App Store (o login com Google
 * volta para dentro do app por aqui). APPLE_TEAM_ID + IOS_BUNDLE_ID (ex.: br.com.vitraa.app).
 */
export function GET() {
  const team = process.env.APPLE_TEAM_ID?.trim();
  const bundle = process.env.IOS_BUNDLE_ID?.trim();
  const appID = team && bundle ? `${team}.${bundle}` : null;
  const body = {
    applinks: { details: appID ? [{ appIDs: [appID], components: [{ "/": "/*" }] }] : [] },
    webcredentials: { apps: appID ? [appID] : [] },
  };
  return Response.json(body, { headers: { "Cache-Control": "public, max-age=3600" } });
}
