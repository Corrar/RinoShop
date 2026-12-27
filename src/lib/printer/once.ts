/** Abre a janela de impressão sozinha quando a comanda está pronta, uma vez. Quem tocou no botão antes já imprimiu. */
export function autoPrint(ready: Promise<unknown>, print: () => void, wait = 400) {
  let stop = false;
  let id: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => {
    stop = true;
    clearTimeout(id);
  };
  void ready.then(() => {
    if (!stop) id = setTimeout(print, wait);
  });
  return {
    cancel,
    now() {
      cancel();
      print();
    },
  };
}
