import { useEffect } from "react";

/** A tela fica acesa enquanto a pessoa navega. O aparelho solta ao esconder a página; ao voltar, pedimos de novo */
export function useAwake(on: boolean) {
  useEffect(() => {
    if (!on || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let stop = false;
    const hold = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock.request("screen").then(
        (l) => (stop ? void l.release() : void (lock = l)),
        // bateria fraca ou recusado: segue sem
        () => {},
      );
    };
    hold();
    document.addEventListener("visibilitychange", hold);
    return () => {
      stop = true;
      document.removeEventListener("visibilitychange", hold);
      void lock?.release().catch(() => {});
    };
  }, [on]);
}
