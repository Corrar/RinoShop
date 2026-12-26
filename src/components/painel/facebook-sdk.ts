type FbLoginResponse = { authResponse?: { code?: string } | null; status?: string };
type FbSdk = {
  init: (o: { appId: string; autoLogAppEvents?: boolean; xfbml?: boolean; version: string }) => void;
  login: (cb: (r: FbLoginResponse) => void, o: Record<string, unknown>) => void;
};
declare global {
  interface Window {
    FB?: FbSdk;
    fbAsyncInit?: () => void;
  }
}

const SDK_SRC = "https://connect.facebook.net/pt_BR/sdk.js";
/** sem resposta depois disso, a tela oferece tentar de novo (se o SDK chegar atrasado, `onReady` ainda vale) */
const WAIT_MS = 15_000;

/**
 * Põe o SDK da Meta na página uma vez (o painel é uma SPA: ele pode já estar lá). Bloqueador de anúncios ou
 * internet ruim: `onFail`. Devolve como parar de ouvir a falha.
 */
export function loadFacebookSdk({ onReady, onFail }: { onReady: () => void; onFail: () => void }, win: Window = window): () => void {
  if (win.FB) {
    onReady();
    return () => {};
  }
  let timer = 0;
  // o SDK chama esta função quando termina de carregar: precisa ser a da tentativa de agora
  win.fbAsyncInit = () => {
    win.clearTimeout(timer);
    onReady();
  };
  let tag = win.document.querySelector<HTMLScriptElement>(`script[src="${SDK_SRC}"]`);
  if (!tag) {
    const s = win.document.createElement("script");
    s.src = SDK_SRC;
    s.async = true;
    s.defer = true;
    s.crossOrigin = "anonymous";
    // sai da página mesmo com a tela já fechada: com a tag que falhou lá, a próxima visita não carregaria nada
    s.addEventListener("error", () => s.remove());
    win.document.body.appendChild(s);
    tag = s;
  }
  const script = tag;
  script.addEventListener("error", failed);
  timer = win.setTimeout(failed, WAIT_MS);
  function failed() {
    stop();
    script.remove();
    onFail();
  }
  function stop() {
    win.clearTimeout(timer);
    script.removeEventListener("error", failed);
  }
  return stop;
}
