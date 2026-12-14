import { headers } from "next/headers";
import { ONBOARD_KEY, SPLASH_KEY } from "./keys";

/*
 * Decide, antes da primeira pintura, se a abertura aparece (sem isso a página
 * piscaria antes da tela vermelha). Marca o <html>:
 * - data-splash: tela vermelha com o logotipo. No app instalado, uma vez por
 *   abertura (sessão); no navegador do celular, só no primeiro acesso à home.
 * - data-onboard: telas de boas-vindas, no primeiro acesso à home pelo celular.
 * "?intro=1" força as duas (para rever). Robôs de busca nunca veem a abertura.
 */
const SCRIPT = `(function(){try{
var d=document.documentElement,f=/[?&]intro=1(&|$)/.test(location.search);
if(!f&&/bot|crawl|spider|slurp|lighthouse|headless|preview/i.test(navigator.userAgent))return;
var mob=matchMedia("(max-width: 1023px)").matches,
app=matchMedia("(display-mode: standalone)").matches||navigator.standalone===true,
first=mob&&location.pathname==="/"&&!localStorage.getItem("${ONBOARD_KEY}");
if(f||first)d.setAttribute("data-onboard","");
if(f||first||(app&&!sessionStorage.getItem("${SPLASH_KEY}"))){
d.setAttribute("data-splash","");sessionStorage.setItem("${SPLASH_KEY}","1");
var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content","#EB3B25");}
}catch(e){}})();`;

export async function IntroScript() {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return <script nonce={nonce} dangerouslySetInnerHTML={{ __html: SCRIPT }} />;
}
