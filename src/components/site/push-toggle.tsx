"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, BellOff, BellRing } from "lucide-react";
import { currentPushEndpoint, iosNeedsInstall, pushSupported, subscribePush } from "@/components/painel/order-sound";
import { toast } from "@/components/ui/toast";
import { createLocalStore } from "@/components/site/cart/local-store";
import { myOrdersStore } from "@/components/site/cart/my-orders";
import { CopyLinkButton } from "@/components/site/copy-link-button";
import { inAppBrowser } from "@/lib/in-app-browser";
import { chromeLink, unblockSteps } from "@/lib/notification-help";
import { reloadIfNewVersion } from "@/lib/safe-action";
import { cn } from "@/lib/utils";

/** Ações do servidor de cada assunto (pedido ou orçamento). Constante fora do componente: não muda a cada desenho da tela */
export type PushActions = {
  watching: (id: string, endpoint: string) => Promise<boolean>;
  watch: (id: string, token: string | null, sub: unknown) => Promise<{ ok: boolean; message: string }>;
  unwatch: (id: string, endpoint: string) => Promise<unknown>;
  /** aviso ao desligar */
  offText: string;
};

/** Falhou: diz o que a pessoa tentou (`wasOn` = os avisos estavam ligados, e ela quis desligar) */
export const pushErrorText = (wasOn: boolean) => `Não deu para ${wasOn ? "desligar" : "ativar"} os avisos agora.`;

/**
 * hidden = o navegador não tem avisos; install = iPhone fora do app instalado; inapp = aberto dentro do Instagram ou do
 * Facebook, no Android; blocked = a pessoa bloqueou no navegador; off = dá para ligar;
 * quiet = desligado por ela neste pedido, ou recusado pelo aparelho: só o controle pequeno, sem convite
 */
export type PushState = "hidden" | "install" | "inapp" | "blocked" | "off" | "quiet" | "on";
/** Falta ligar, e há um caminho para isso neste aparelho */
export type PushAsk = "install" | "inapp" | "blocked" | "off";
export const pushAsk = (s: PushState): PushAsk | null => (s === "hidden" || s === "quiet" || s === "on" ? null : s);
export type OrderPush = {
  state: PushState;
  busy: boolean;
  toggle: () => Promise<void>;
  /** o convite some quando a pessoa responde: o foco vai para o que ficou no lugar dele */
  answered: () => void;
  takeFocus: (el: HTMLElement | null) => void;
};

/** Pedidos em que a pessoa desligou os avisos, neste aparelho */
const declined = createLocalStore<string[]>("vitraa:avisos:dispensou", [], (v) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(-50) : null));
/** Desligou os avisos deste pedido: nem o convite nem a página dele insistem */
const decline = (id: string) => declined.set((list) => [...list.filter((x) => x !== id), id].slice(-50));
const undecline = (id: string) => declined.get().includes(id) && declined.set((list) => list.filter((x) => x !== id));
/** Convida quem ainda não recebe; para quem desligou neste pedido fica o controle pequeno */
export function inviteState(id: string): Exclude<PushState, "on"> {
  const s = deviceState();
  return s !== "hidden" && declined.get().includes(id) ? "quiet" : s;
}

/** O que dá para fazer neste aparelho com os avisos desligados (só lê a permissão, nunca pede) */
export function deviceState(): Exclude<PushState, "on"> {
  if (iosNeedsInstall()) return "install";
  if (!pushSupported()) return inAppBrowser(navigator.userAgent) ? "inapp" : "hidden";
  return Notification.permission === "denied" ? "blocked" : "off";
}

/** Feito sem conta neste aparelho. O de uma conta só vale para ela (`mine`): quem saiu da conta não recebe mais aqui */
const madeHere = (id: string) => myOrdersStore.get().some((o) => o.id === id && !o.account);
/**
 * A página do pedido liga os avisos sozinha: a permissão já foi dada, e a pessoa não os desligou neste pedido.
 * Só no pedido dela: o link também vai para a loja, e o aparelho da loja faria o painel dizer que o cliente recebe.
 */
export const autoAlerts = (id: string, mine: boolean) => (mine || madeHere(id)) && inviteState(id) === "off" && Notification.permission === "granted";

type PushKey = string | null | (() => Promise<string | null>);

/** Liga ou desliga os avisos neste aparelho. `state` null = fica como estava. Chamar direto do toque: é aqui que a permissão é pedida */
export async function switchPush({ on, id, token, pushKey, actions }: { on: boolean; id: string; token: string | null; pushKey: PushKey; actions: PushActions }): Promise<{ state: PushState | null; tone: "plain" | "success" | "error"; text: string }> {
  if (on) {
    const endpoint = await currentPushEndpoint();
    if (endpoint) await actions.unwatch(id, endpoint);
    decline(id);
    return { state: "quiet", tone: "success", text: actions.offText };
  }
  const perm = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
  // fechou a pergunta sem responder: não está bloqueado, dá para tocar de novo
  if (perm === "default") return { state: null, tone: "plain", text: "Os avisos continuam desligados." };
  if (perm !== "granted") return { state: "blocked", tone: "error", text: "Avisos bloqueados no navegador. Libere as notificações do site para ativar." };
  const key = typeof pushKey === "function" ? await pushKey() : pushKey;
  // o servidor falhou, não o aparelho: dá para tentar de novo
  if (!key) return { state: null, tone: "error", text: `${pushErrorText(false)} Tente de novo.` };
  const sub = await subscribePush(key);
  if (!sub) return { state: "quiet", tone: "error", text: "Este aparelho não aceitou os avisos. O acompanhamento continua se atualizando sozinho." };
  const r = await actions.watch(id, token, sub);
  if (!r.ok) return { state: null, tone: "error", text: r.message };
  undecline(id);
  return { state: "on", tone: "success", text: r.message };
}

/**
 * Avisos de um pedido ou orçamento neste aparelho. A permissão só é pedida no toque (`toggle`).
 * `fresh`: acabou de ser enviado, então ainda não tem aviso ligado e nada precisa ser consultado.
 * `auto`: quem já permitiu e não recusou fica com os avisos do seu pedido ligados sem tocar em nada (`mine`: ele é da conta de quem vê).
 */
export function usePush({ id, token, pushKey, actions, fresh = false, auto = false, mine = false }: { id: string; token: string | null; pushKey: PushKey; actions: PushActions; fresh?: boolean; auto?: boolean; mine?: boolean }): OrderPush {
  const [state, setState] = useState<PushState>(() => (fresh && typeof window !== "undefined" ? inviteState(id) : "hidden"));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (fresh || !pushKey) return;
    let alive = true;
    void (async () => {
      const endpoint = await currentPushEndpoint();
      let on = endpoint ? await actions.watching(id, endpoint).catch(() => false) : false;
      if (!on && alive && auto && autoAlerts(id, mine)) on = (await switchPush({ on: false, id, token, pushKey, actions }).catch(() => null))?.state === "on";
      if (alive) setState(on ? "on" : inviteState(id));
    })();
    return () => {
      alive = false;
    };
  }, [id, token, actions, fresh, auto, mine, pushKey]);

  const toggle = async () => {
    if (iosNeedsInstall()) {
      toast("No iPhone, toque em Compartilhar › Adicionar à Tela de Início e abra o Vitraa por lá para receber avisos.");
      return;
    }
    const on = state === "on";
    setBusy(true);
    try {
      const r = await switchPush({ on, id, token, pushKey, actions });
      if (r.tone === "plain") toast(r.text);
      else toast[r.tone](r.text);
      if (r.state) setState(r.state);
    } catch (e) {
      // na tela de pedido enviado, recarregar perderia o botão do WhatsApp
      if (!fresh && reloadIfNewVersion(e)) return;
      toast.error(pushErrorText(on));
    } finally {
      setBusy(false);
    }
  };

  // bloqueou ou liberou fora deste botão (na pergunta do envio, nas configurações do navegador): a tela acompanha
  const asking = state === "blocked" || state === "off";
  useEffect(() => {
    if (!asking) return;
    const look = () => {
      if (!document.hidden) setState(Notification.permission === "denied" ? "blocked" : "off");
    };
    let alive = true;
    let status: PermissionStatus | null = null;
    navigator.permissions?.query({ name: "notifications" }).then(
      (s) => {
        if (!alive) return;
        status = s;
        s.addEventListener("change", look);
      },
      () => {}, // navegador sem essa consulta: fica o foco da janela
    );
    document.addEventListener("visibilitychange", look);
    window.addEventListener("focus", look);
    return () => {
      alive = false;
      status?.removeEventListener("change", look);
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("focus", look);
    };
  }, [asking]);
  const moving = useRef(false);
  const answered = () => void (moving.current = true);
  const takeFocus = useCallback((el: HTMLElement | null) => {
    if (!el || !moving.current) return;
    moving.current = false;
    el.focus({ preventScroll: true });
  }, []);

  return { state, busy, toggle, answered, takeFocus };
}

/** "Avisar no celular": push neste aparelho quando o pedido ou o orçamento andar */
export function PushToggle({ id, token, pushKey, actions, tall = false }: { id: string; token: string | null; pushKey: string; actions: PushActions; tall?: boolean }) {
  return <PushButton push={usePush({ id, token, pushKey, actions })} tall={tall} />;
}

/** O controle pequeno, para ligar e desligar */
export function PushButton({ push, tall = false }: { push: OrderPush; tall?: boolean }) {
  const { state, busy, toggle, takeFocus } = push;
  if (state === "hidden" || state === "inapp") return null;
  const on = state === "on";
  return (
    <button
      ref={takeFocus}
      type="button"
      onClick={toggle}
      disabled={busy}
      aria-pressed={on}
      className={cn(
        "hit press relative inline-flex items-center gap-2 rounded-full px-4 text-[13px] sm:text-[13.5px] font-semibold disabled:opacity-60",
        tall ? "h-9 sm:h-11" : "h-9 sm:h-10",
        on ? "bg-mint-soft text-mint hover:bg-mint-soft/80" : "bg-sunken text-ink hover:bg-raised",
      )}
    >
      {on ? <BellRing className="size-4" /> : <Bell className="size-4" />}
      {on ? "Avisos ligados" : "Avisar no celular"}
    </button>
  );
}

/** O caminho para ligar neste aparelho: o botão ou o link certo, e os passos quando o navegador bloqueou */
export function PushWay({ ask, push, href, primary, className }: { ask: PushAsk; push: OrderPush; /** a página do pedido, para abrir no Chrome */ href?: string; primary: string; className: string }) {
  if (ask === "install")
    return (
      // em outra aba: a mensagem para a loja e o pedido continuam nesta
      <Link href="/baixar" target="_blank" className={className}>
        Ver como instalar
      </Link>
    );
  if (ask === "inapp") {
    const link = new URL(href ?? `${window.location.pathname}${window.location.search}`, window.location.origin).href;
    return (
      <>
        <a href={chromeLink(link)} className={className}>
          Abrir no Chrome
        </a>
        <CopyLinkButton link={link} />
      </>
    );
  }
  return (
    <button
      type="button"
      onClick={() => {
        push.answered();
        void push.toggle();
      }}
      disabled={push.busy}
      aria-busy={push.busy}
      className={className}
    >
      {ask === "off" && <Bell className="size-4" aria-hidden />}
      {ask === "off" ? primary : "Já permiti"}
    </button>
  );
}

/** Os passos para liberar os avisos que a pessoa bloqueou */
export function UnblockSteps({ className }: { className?: string }) {
  const app = window.matchMedia("(display-mode: standalone)").matches;
  return (
    <ol className={cn("grid gap-1.5 text-left", className)}>
      {unblockSteps({ ua: navigator.userAgent, app, touch: navigator.maxTouchPoints > 1 }).map((step, i) => (
        <li key={step} className="flex gap-2">
          <span className="grid size-5 shrink-0 place-items-center rounded-full bg-ink text-[11.5px] font-semibold tabular-nums text-on-ink">{i + 1}</span>
          {step}
        </li>
      ))}
    </ol>
  );
}

/** Por que os avisos não ligam com um toque neste aparelho. `saved`: o pedido está na conta de quem vê (o app do iPhone não enxerga o Safari) */
export function pushAskText(ask: Exclude<PushAsk, "off" | "blocked">, saved: boolean): string {
  if (ask === "inapp") return "Aqui dentro os avisos não chegam. Abra o pedido no Chrome e ative por lá.";
  return saved ? "No iPhone, os avisos chegam pelo app instalado. Instale e entre nele com a mesma conta." : "No iPhone, os avisos chegam pelo app instalado. Guarde antes o pedido na sua conta: é por ela que ele aparece no app.";
}

/**
 * Cartão para ligar os avisos do pedido. Fica até ligar ou o pedido acabar; navegador sem avisos ou desligado neste pedido: nada.
 * `strong`: em destaque, no alto da página do pedido · `saved`: o pedido está na conta de quem vê.
 * `reminder`: serviço com hora marcada, o que os avisos lembram.
 * `email`: o pedido é da conta de quem vê, e quem não tem aparelho com avisos recebe por e-mail.
 */
export function PushInvite({ push, strong = false, saved = false, email = false, reminder, href, className }: { push: OrderPush; strong?: boolean; saved?: boolean; email?: boolean; reminder?: string; href?: string; className?: string }) {
  const { state, takeFocus } = push;
  const ask = pushAsk(state);
  if (!ask && state !== "on") return null;
  const box = cn("flex items-start gap-3 text-left", strong ? "rounded-[20px] sm:rounded-[22px] p-3.5 sm:p-5 shadow-float" : "rounded-[14px] p-3 sm:p-3.5", state === "on" ? "bg-mint-soft" : strong ? "bg-card" : "bg-sunken", className);
  if (!ask)
    return (
      <p ref={takeFocus} tabIndex={-1} role="status" className={cn(box, "outline-none", "text-[13px] sm:text-[13.5px] font-semibold leading-snug text-mint-deep")}>
        <BellRing className="size-[18px] sm:size-5 shrink-0" aria-hidden /> Avisos ligados neste aparelho.
      </p>
    );
  const Icon = ask === "blocked" ? BellOff : Bell;
  return (
    <div className={box}>
      <Icon className="mt-0.5 size-[18px] sm:size-5 shrink-0 text-fg-2" aria-hidden />
      <div className="min-w-0 flex-1 text-[13px] sm:text-[13.5px] leading-snug text-fg-2">
        <p className="font-semibold text-ink">{ask === "blocked" ? "Os avisos estão bloqueados" : reminder ? "Receba os avisos do seu horário" : "Receba os avisos deste pedido"}</p>
        {ask === "blocked" ? <UnblockSteps className="mt-2" /> : <p>{ask === "off" ? (reminder ?? "Avisamos neste aparelho a cada passo.") : pushAskText(ask, saved)}</p>}
        {ask === "install" && email && <p className="mt-1">Mesmo sem o app, avisamos por e-mail quando ficar pronto.</p>}
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <PushWay
            ask={ask}
            push={push}
            href={href}
            primary="Ativar avisos"
            className={cn(
              "press inline-flex h-11 items-center gap-2 rounded-full px-4 text-[13.5px] sm:text-[14px] font-semibold disabled:opacity-60",
              strong ? "bg-ink text-on-ink hover:bg-ink/90" : "bg-card text-ink shadow-float hover:bg-hover",
            )}
          />
        </div>
      </div>
    </div>
  );
}
