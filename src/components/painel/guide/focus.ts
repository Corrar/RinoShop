/* Para onde o foco vai quando o que a pessoa tocou sai da tela: sem isso ele volta ao alto da página, e quem ouve a tela se perde */

type Focusable = { isConnected: boolean; focus: (o?: { preventScroll?: boolean }) => void };

/** Foca o primeiro que aceita: o que já saiu da tela ou está desligado fica para trás */
export function focusFirst(list: readonly (Focusable | null | undefined)[], active: () => unknown = () => document.activeElement): boolean {
  return list.some((e) => {
    if (!e?.isConnected) return false;
    e.focus({ preventScroll: true });
    return active() === e;
  });
}
