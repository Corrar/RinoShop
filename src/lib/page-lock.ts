let locks = 0;
let before = "";

/**
 * Trava a rolagem da página atrás de uma janela aberta. Devolve como soltar. Conta quantas pediram: janelas
 * uma por cima da outra podem fechar em qualquer ordem, e só a última devolve a rolagem.
 * No <html>, e não no <body>: é ele que rola (globals.css põe overflow-x nele), e no body não travava nada.
 * Assim a página fica exatamente onde estava, sem pulo ao soltar.
 */
export function lockPage(html: { style: { overflow: string } } = document.documentElement): () => void {
  if (locks++ === 0) {
    before = html.style.overflow;
    html.style.overflow = "hidden";
  }
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    if (--locks === 0) html.style.overflow = before;
  };
}
