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

/** cor da barra durante a abertura (a tela vermelha com o logotipo) */
export const SPLASH_BAR = "#EB3B25";
/** só aqui a capa da loja encosta na barra; em tela maior ela vira um cartão abaixo do cabeçalho */
export const COVER_BAR_MEDIA = "(max-width: 767.98px)";

const isThemeBar = (c: string) => [THEME_BAR.light, THEME_BAR.dark].some((b) => b.toLowerCase() === c.toLowerCase());

/**
 * A cor da barra do sistema agora. Só esta regra decide; quem pinta é components/theme/bar-color.
 * 1. abertura vermelha no ar; 2. tela "Carregando" por cima de tudo: o fundo do app; 3. capa da
 * loja na página: a cor dela enquanto aparece, o fundo do app depois que rola para fora; 4. cor
 * própria da página (viewport.themeColor, ex.: Entrar); 5. fundo do app no tema atual.
 */
export function barColor(s: { splash: boolean; loading: boolean; dark: boolean; cover: { color: string; visible: boolean } | null; page: string | null }): string {
  const base = s.dark ? THEME_BAR.dark : THEME_BAR.light;
  if (s.splash) return SPLASH_BAR;
  if (s.loading) return base;
  if (s.cover) return s.cover.visible ? s.cover.color : base;
  return s.page && !isThemeBar(s.page) ? s.page : base;
}

export function parseTheme(raw: string | null | undefined): ThemeChoice {
  return raw === "escuro" || raw === "sistema" ? raw : "claro";
}

export function resolveTheme(choice: ThemeChoice, prefersDark: boolean): "light" | "dark" {
  if (choice === "escuro") return "dark";
  if (choice === "sistema") return prefersDark ? "dark" : "light";
  return "light";
}

/** aplica no <html>; a barra do sistema acompanha sozinha (components/theme/bar-color observa o data-theme) */
export function applyTheme(choice: ThemeChoice) {
  const dark = resolveTheme(choice, window.matchMedia("(prefers-color-scheme: dark)").matches) === "dark";
  const d = document.documentElement;
  if (dark) d.setAttribute("data-theme", "dark");
  else d.removeAttribute("data-theme");
}

/** o tema salvo neste aparelho */
export function savedTheme(): ThemeChoice {
  try {
    return parseTheme(localStorage.getItem(THEME_KEY));
  } catch {
    return "claro";
  }
}

/**
 * O tema salvo, de novo no <html>. Quando a página termina em notFound() ou em erro no servidor, o Next manda
 * um HTML vazio e monta tudo no navegador, onde o script abaixo não roda. No resto, não muda nada.
 */
export function keepTheme() {
  applyTheme(savedTheme());
}

/** Com "do celular", acompanha a troca do aparelho em qualquer tela. Uma vez no app inteiro (theme/bar-color). Devolve como parar */
export function followPhone(): () => void {
  const q = window.matchMedia("(prefers-color-scheme: dark)");
  const on = () => {
    if (savedTheme() === "sistema") applyTheme("sistema");
  };
  q.addEventListener("change", on);
  return () => q.removeEventListener("change", on);
}

/**
 * Roda no <head>/<body> antes de pintar; com "do celular", acompanha a troca do aparelho.
 * Na barra, só troca o fundo do app: página com cor própria (capa da loja, Entrar) fica com a dela.
 * Depois que o app carrega (window.__vitraaBarra), a barra é do bar-color.
 */
export function themeScript(): string {
  return `(function(){try{
var c=localStorage.getItem("${THEME_KEY}");if(c!=="escuro"&&c!=="sistema")return;
var q=matchMedia("(prefers-color-scheme: dark)");
function a(){var k=c==="escuro"||q.matches,d=document.documentElement;
if(k)d.setAttribute("data-theme","dark");else d.removeAttribute("data-theme");
if(window.__vitraaBarra)return;
document.querySelectorAll('meta[name="theme-color"]').forEach(function(m){var n=m.hasAttribute("data-c")?"data-c":"content";
if(/^(${THEME_BAR.light}|${THEME_BAR.dark})$/i.test(m.getAttribute(n)||""))m.setAttribute(n,k?"${THEME_BAR.dark}":"${THEME_BAR.light}")});}
a();if(c==="sistema"&&q.addEventListener)q.addEventListener("change",function(){if(localStorage.getItem("${THEME_KEY}")==="sistema")a();});
}catch(e){}})();`;
}
