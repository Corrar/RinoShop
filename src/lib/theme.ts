/*
 * Tema do app. O Vitraa é claro por padrão; quem quiser escolhe Escuro ou "Do celular"
 * no Perfil. A escolha fica neste aparelho (localStorage) e vale antes da primeira pintura:
 * o script abaixo marca <html data-theme="dark"> e a cor da barra do sistema.
 */

export const THEME_KEY = "vitraa:tema";

export type ThemeChoice = "claro" | "escuro" | "sistema";

export const THEME_OPTIONS: { value: ThemeChoice; label: string }[] = [
  { value: "claro", label: "Claro" },
  { value: "escuro", label: "Escuro" },
  { value: "sistema", label: "Do celular" },
];

/** cor da barra do sistema (igual ao fundo do app) em cada tema */
export const THEME_BAR = { light: "#F4F4F2", dark: "#151514" } as const;

export function parseTheme(raw: string | null | undefined): ThemeChoice {
  return raw === "escuro" || raw === "sistema" ? raw : "claro";
}

export function resolveTheme(choice: ThemeChoice, prefersDark: boolean): "light" | "dark" {
  if (choice === "escuro") return "dark";
  if (choice === "sistema") return prefersDark ? "dark" : "light";
  return "light";
}

/** aplica no <html> e na barra do sistema (a abertura guarda a cor em data-c para devolver depois) */
export function applyTheme(choice: ThemeChoice) {
  const dark = resolveTheme(choice, window.matchMedia("(prefers-color-scheme: dark)").matches) === "dark";
  const d = document.documentElement;
  if (dark) d.setAttribute("data-theme", "dark");
  else d.removeAttribute("data-theme");
  const bar = dark ? THEME_BAR.dark : THEME_BAR.light;
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    if (m.hasAttribute("data-c")) m.setAttribute("data-c", bar);
    else m.setAttribute("content", bar);
  });
}

/** roda no <head>/<body> antes de pintar; com "do celular", acompanha a troca do aparelho */
export function themeScript(): string {
  return `(function(){try{
var c=localStorage.getItem("${THEME_KEY}");if(c!=="escuro"&&c!=="sistema")return;
var q=matchMedia("(prefers-color-scheme: dark)");
function a(){var k=c==="escuro"||q.matches,d=document.documentElement;
if(k)d.setAttribute("data-theme","dark");else d.removeAttribute("data-theme");
document.querySelectorAll('meta[name="theme-color"]').forEach(function(m){m.setAttribute(m.hasAttribute("data-c")?"data-c":"content",k?"${THEME_BAR.dark}":"${THEME_BAR.light}")});}
a();if(c==="sistema"&&q.addEventListener)q.addEventListener("change",function(){if(localStorage.getItem("${THEME_KEY}")==="sistema")a();});
}catch(e){}})();`;
}
