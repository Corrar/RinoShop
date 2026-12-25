import { headers } from "next/headers";
import { SPLASH_BAR } from "@/lib/theme";
import { ONBOARD_KEY, SPLASH_KEY } from "./keys";

/*
 * Decide, antes da primeira pintura, se a abertura aparece (sem isso a página
 * piscaria antes da tela vermelha). Marca o <html>:
 * - data-splash: tela vermelha com o logotipo. No app instalado, uma vez por
 *   abertura (sessão); no navegador, só no primeiro acesso à home.
 * - data-onboard: telas de boas-vindas, no primeiro acesso à home (celular ou
 *   computador; cada um tem o seu desenho, escolhido pelo AppIntro).
 * A barra do sistema fica vermelha junto; a cor da página espera em data-c (components/theme/bar-color).
 * "?intro=1" força as duas (para rever). Robôs de busca nunca veem a abertura.
 */
const SCRIPT = `(function(){try{
var d=document.documentElement,f=/[?&]intro=1(&|$)/.test(location.search);
if(!f&&/bot|crawl|spider|slurp|lighthouse|headless|preview/i.test(navigator.userAgent))return;
var app=matchMedia("(display-mode: standalone)").matches||navigator.standalone===true,
first=location.pathname==="/"&&!localStorage.getItem("${ONBOARD_KEY}");
if(f||first)d.setAttribute("data-onboard","");
if(f||first||(app&&!sessionStorage.getItem("${SPLASH_KEY}"))){
d.setAttribute("data-splash","");sessionStorage.setItem("${SPLASH_KEY}","1");
document.querySelectorAll('meta[name="theme-color"]').forEach(function(m){m.setAttribute("data-c",m.getAttribute("content")||"");m.setAttribute("content","${SPLASH_BAR}")});}
}catch(e){}})();`;

export async function IntroScript() {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return <script nonce={nonce} dangerouslySetInnerHTML={{ __html: SCRIPT }} />;
}
