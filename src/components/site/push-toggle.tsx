"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, BellRing } from "lucide-react";
import { currentPushEndpoint, iosNeedsInstall, pushSupported, subscribePush } from "@/components/painel/order-sound";
import { toast } from "@/components/ui/toast";
import { createLocalStore } from "@/components/site/cart/local-store";
import { myOrdersStore } from "@/components/site/cart/my-orders";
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
 * hidden = o navegador não tem avisos; install = iPhone fora do app instalado; off = dá para ligar;
 * quiet = bloqueado, recusado ou desligado agora: só o controle pequeno, sem convite
 */
export type PushState = "hidden" | "install" | "off" | "quiet" | "on";
export type OrderPush = {
  state: PushState;
  busy: boolean;
  toggle: () => Promise<void>;
  /** "Agora não": o convite deste pedido não volta, nem ao reabrir a página */
  dismiss: () => void;
  /** o convite some quando a pessoa responde: o foco vai para o que ficou no lugar dele */
  answered: () => void;
  takeFocus: (el: HTMLElement | null) => void;
};

/** Pedidos em que a pessoa desligou os avisos ou dispensou o convite, neste aparelho */
const declined = createLocalStore<string[]>("vitraa:avisos:dispensou", [], (v) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(-50) : null));
/** Recusou os avisos deste pedido: nem o convite nem a página dele insistem */
export const decline = (id: string) => declined.set((list) => [...list.filter((x) => x !== id), id].slice(-50));
const undecline = (id: string) => declined.get().includes(id) && declined.set((list) => list.filter((x) => x !== id));
/** "Avisar quando o pedido andar", na sacola: vem ligado, e a escolha vale para os próximos pedidos */
export const alertsStore = createLocalStore<boolean>("vitraa:avisos:pedido", true, (v) => (typeof v === "boolean" ? v : null));
/** Convida só quem ainda não respondeu; com o convite dispensado fica o controle pequeno */
export function inviteState(id: string): Exclude<PushState, "on"> {
  const s = deviceState();
  return s !== "hidden" && declined.get().includes(id) ? "quiet" : s;
}

/** O que dá para fazer neste aparelho com os avisos desligados (só lê a permissão, nunca pede) */
export function deviceState(): Exclude<PushState, "on"> {
  if (iosNeedsInstall()) return "install";
  if (!pushSupported()) return "hidden";
  return Notification.permission === "denied" ? "quiet" : "off";
}

/** Feito sem conta neste aparelho. O de uma conta só vale para ela (`mine`): quem saiu da conta não recebe mais aqui */
const madeHere = (id: string) => myOrdersStore.get().some((o) => o.id === id && !o.account);
/**
 * A página do pedido liga os avisos sozinha: a permissão já foi dada, e a pessoa não os recusou neste pedido nem na
 * sacola. Só no pedido dela: o link também vai para a loja, e o aparelho da loja faria o painel dizer que o cliente recebe.
 */
export const autoAlerts = (id: string, mine: boolean) => (mine || madeHere(id)) && inviteState(id) === "off" && Notification.permission === "granted" && alertsStore.get();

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
  if (perm !== "granted") return { state: "quiet", tone: "error", text: "Avisos bloqueados no navegador. Libere as notificações do site para ativar." };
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

  const dismiss = () => {
    decline(id);
    setState("quiet");
  };
  const moving = useRef(false);
  const answered = () => void (moving.current = true);
  const takeFocus = useCallback((el: HTMLElement | null) => {
    if (!el || !moving.current) return;
    moving.current = false;
    el.focus({ preventScroll: true });
  }, []);

  return { state, busy, toggle, dismiss, answered, takeFocus };
}

/** "Avisar no celular": push neste aparelho quando o pedido ou o orçamento andar */
export function PushToggle({ id, token, pushKey, actions, tall = false }: { id: string; token: string | null; pushKey: string; actions: PushActions; tall?: boolean }) {
  return <PushButton push={usePush({ id, token, pushKey, actions })} tall={tall} />;
}

/** O controle pequeno, para ligar e desligar */
export function PushButton({ push, tall = false }: { push: OrderPush; tall?: boolean }) {
  const { state, busy, toggle, takeFocus } = push;
  if (state === "hidden") return null;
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

/**
 * Convite em cartão para ligar os avisos do pedido. Navegador sem avisos ou permissão negada: nada.
 * `strong`: em destaque, no alto da página do pedido, e dá para dispensar · `saved`: o pedido está na conta de quem vê.
 * `reminder`: serviço com hora marcada, o que os avisos lembram.
 * `email`: o pedido é da conta de quem vê, e quem não tem aparelho com avisos recebe por e-mail.
 * O app instalado no iPhone não enxerga o que está no Safari: sem conta, o pedido não aparece lá.
 */
export function PushInvite({ push, strong = false, saved = false, email = false, reminder, onNavigate, className }: { push: OrderPush; strong?: boolean; saved?: boolean; email?: boolean; reminder?: string; onNavigate?: () => void; className?: string }) {
  const { state, busy, toggle, dismiss, answered, takeFocus } = push;
  if (state === "hidden" || state === "quiet") return null;
  const box = cn("flex items-start gap-3 text-left", strong ? "rounded-[20px] sm:rounded-[22px] p-3.5 sm:p-5 shadow-float" : "rounded-[14px] p-3 sm:p-3.5", state === "on" ? "bg-mint-soft" : strong ? "bg-card" : "bg-sunken", className);
  if (state === "on")
    return (
      <p ref={takeFocus} tabIndex={-1} role="status" className={cn(box, "outline-none", "text-[13px] sm:text-[13.5px] font-semibold leading-snug text-mint-deep")}>
        <BellRing className="size-[18px] sm:size-5 shrink-0" aria-hidden /> Avisos ligados neste aparelho.
      </p>
    );
  const action = cn(
    "press mt-2.5 inline-flex h-11 items-center gap-2 rounded-full px-4 text-[13.5px] sm:text-[14px] font-semibold disabled:opacity-60",
    strong ? "bg-ink text-on-ink hover:bg-ink/90" : "bg-card text-ink shadow-float hover:bg-hover",
  );
  return (
    <div className={box}>
      <Bell className="mt-0.5 size-[18px] sm:size-5 shrink-0 text-fg-2" aria-hidden />
      <div className="min-w-0 flex-1 text-[13px] sm:text-[13.5px] leading-snug text-fg-2">
        <p className="font-semibold text-ink">{reminder ? "Receba os avisos do seu horário" : "Receba os avisos deste pedido"}</p>
        <p>{state === "install" ? saved ? "No iPhone, os avisos chegam pelo app instalado. Instale e entre nele com a mesma conta." : "No iPhone, os avisos chegam pelo app instalado. Guarde antes o pedido na sua conta: é por ela que ele aparece no app." : (reminder ?? "Avisamos neste aparelho a cada passo.")}</p>
        {state === "install" && email && <p className="mt-1">Mesmo sem o app, avisamos por e-mail quando ficar pronto.</p>}
        <div className="flex flex-wrap items-center gap-x-1">
          {state === "install" ? (
            <Link href="/baixar" onClick={onNavigate} className={action}>
              Ver como instalar
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => {
                answered();
                void toggle();
              }}
              disabled={busy}
              className={action}
            >
              <Bell className="size-4" aria-hidden /> Avisar no celular
            </button>
          )}
          {strong && (
            <button
              type="button"
              onClick={() => {
                answered();
                dismiss();
              }}
              disabled={busy}
              className="mt-2.5 h-11 rounded-full px-3 text-[13.5px] sm:text-[14px] font-semibold text-fg-2 hover:text-ink"
            >
              Agora não
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
