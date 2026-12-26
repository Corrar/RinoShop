/** o navegador avisa em poucos milissegundos; isto só não deixa o toque preso se ele não avisar */
const GIVE_UP_MS = 1500;
/** o quanto o dedo pode ter rolado a página nesse instante */
const FINGER_PX = 24;

/**
 * A busca do Início abre por cima de uma página que não trava. Quando ela fecha, a entrada dela ainda vai
 * sair do histórico (lib/sheet-history): até lá, protege quem já está mexendo na página.
 */
export function keepPlace(win: Window = window) {
  const y = win.scrollY;
  // a rolagem suave da página (globals.css) levaria a volta do navegador aos poucos, depois da conferência abaixo
  const { style } = win.document.documentElement;
  style.scrollBehavior = "auto";
  // celular lento: o clique do toque que fechou chega antes de a entrada sair, e o Voltar largaria a página
  // que ele abre. Espera e é repetido no mesmo lugar
  let tap: { e: MouseEvent; on: EventTarget } | null = null;
  const hold = (e: MouseEvent) => {
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.target) tap = { e, on: e.target };
  };
  const arrived = () => {
    win.removeEventListener("popstate", arrived);
    win.removeEventListener("click", hold, { capture: true });
    win.clearTimeout(late);
    if (tap) tap.on.dispatchEvent(new MouseEvent("click", tap.e));
    // o navegador devolve a página para onde ela estava ao abrir: quem já tinha rolado fica onde estava
    win.requestAnimationFrame(() => {
      if (Math.abs(win.scrollY - y) > FINGER_PX) win.scrollTo({ top: y, behavior: "instant" });
      style.scrollBehavior = "";
    });
  };
  const late = win.setTimeout(arrived, GIVE_UP_MS);
  win.addEventListener("click", hold, { capture: true });
  win.addEventListener("popstate", arrived);
}

/** Fechou pelo Voltar do celular: a entrada já saiu, e o navegador ainda vai levar a página para onde ela estava ao abrir */
export function stayPut(win: Window = window) {
  const y = win.scrollY;
  const page = win.location.pathname;
  const { style } = win.document.documentElement;
  style.scrollBehavior = "auto";
  win.requestAnimationFrame(() => {
    if (win.location.pathname === page && Math.abs(win.scrollY - y) > FINGER_PX) win.scrollTo({ top: y, behavior: "instant" });
    style.scrollBehavior = "";
  });
}
