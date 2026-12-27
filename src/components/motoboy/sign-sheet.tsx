"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw } from "lucide-react";
import type { ContractPreview } from "@/app/(site)/motoboys/actions";
import type { ActionResult } from "@/components/painel/action-state";
import { maskPhone } from "@/components/painel/phone-mask";
import { Field, Input } from "@/components/ui/field";
import { runAction } from "@/lib/safe-action";
import { ContractView } from "./contract-view";
import { readAgain } from "./reread";
import { ActSheet, MainButton, Pick, Tick } from "./sheets";
import { softButton, upper } from "./ui";

type Answer = "YES" | "NO" | "UNKNOWN";
export type Safety = { contactName: string; contactPhone: string; insurance: Answer; inss: Answer };
export type SignedRead = { read: boolean; readAgoMs: number };

const YES_NO = [
  { key: "YES", label: "Sim" },
  { key: "NO", label: "Não" },
  { key: "UNKNOWN", label: "Não sei" },
] as const;

/**
 * Ler e aceitar: o contrato inteiro, a caixa "Li o contrato" desmarcada e o botão. Na primeira vez, antes, o contato de
 * emergência, o seguro e o INSS, que entram no contrato. Vai há quanto tempo o texto
 * apareceu, e não a hora: o relógio do celular pode estar errado.
 */
export function SignSheet({
  open, onClose, title, cta, after, load, sign, onDone,
}: {
  open: boolean; onClose: () => void; title: string; cta: string;
  /** o que acontece depois de tocar no botão */
  after: string;
  load: () => Promise<ContractPreview>;
  sign: (read: SignedRead, safety: Safety | null) => Promise<ActionResult>;
  onDone: (r: ActionResult) => void;
}) {
  const [got, setGot] = useState<ContractPreview | null>(null);
  const [seenAt, setSeenAt] = useState(0);
  const [read, setRead] = useState(false);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [safety, setSafety] = useState<Safety>({ contactName: "", contactPhone: "", insurance: "UNKNOWN", inss: "UNKNOWN" });
  const [busy, start] = useTransition();
  const [turn, setTurn] = useState(0);
  const router = useRouter();
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });

  // cada abertura lê o contrato de novo: os valores podem ter mudado
  useEffect(() => {
    if (!open) return;
    let gone = false;
    void (async () => {
      setGot(null);
      setRead(false);
      setErrors({});
      const r = await runAction(async () => {
        const x = await loadRef.current();
        // a recusa aparece dentro da janela, e não também no aviso do alto
        return x.ok ? x : { ...x, ok: false as const, message: undefined, text: x.message };
      });
      if (gone) return;
      setSeenAt(Date.now());
      setGot(r && (r.ok ? r : { ok: false, message: r.text }));
      if (!r) setGot({ ok: false, message: "Sem conexão. Tente de novo." });
    })();
    return () => {
      gone = true;
    };
  }, [open, turn]);

  const set = (part: Partial<Safety>) => {
    setSafety((s) => ({ ...s, ...part }));
    setErrors({});
  };

  function accept() {
    if (!read) return setErrors({ read: ["Leia e marque para continuar."] });
    start(async () => {
      const r = await runAction(() => sign({ read, readAgoMs: Date.now() - seenAt }, got?.ok && got.askSafety ? safety : null));
      if (!r) return;
      if (r.ok) return onDone(r);
      setErrors(r.errors ?? {});
      if (!readAgain(r)) return;
      // o próximo toque precisa da versão nova, que vem do servidor
      setRead(false);
      setTurn((n) => n + 1);
      router.refresh();
    });
  }

  return (
    <ActSheet
      open={open}
      onClose={onClose}
      title={title}
      size="lg"
      busy={busy}
      foot={
        got && !got.ok ? (
          <button type="button" onClick={() => setTurn((n) => n + 1)} className={`${softButton} w-full`}>
            <RotateCcw className="size-4" /> Tentar de novo
          </button>
        ) : (
          <>
            <Tick name="read" checked={read} onChange={(on) => (setRead(on), setErrors({}))} error={errors.read?.[0]}>
              <b className="font-semibold text-ink">Li o contrato</b>
            </Tick>
            <MainButton busy={busy} disabled={!got} onClick={accept}>
              {cta}
            </MainButton>
            <p className="text-center text-[12.5px] leading-snug text-fg-2">{after}</p>
          </>
        )
      }
    >
      {!got ? (
        <div className="grid gap-3" role="status" aria-label="Abrindo o contrato">
          {["h-16", "h-24", "h-20", "h-28"].map((h) => (
            <div key={h} className={`${h} animate-pulse rounded-[16px] bg-sunken`} />
          ))}
        </div>
      ) : !got.ok ? (
        <p role="alert" className="py-6 text-center text-[14.5px] font-medium leading-snug text-ink">
          {got.message}
        </p>
      ) : (
        <>
          <p className="rounded-[16px] bg-sunken/70 px-3.5 py-3 text-[14px] font-semibold leading-snug text-ink">
            {upper(got.summary.when)}
            <span className="block font-medium text-fg-2">{got.summary.pay}. A loja paga {got.summary.payWhen}.</span>
          </p>
          {got.askSafety && (
            <section className="grid grid-cols-[minmax(0,1fr)] gap-4 rounded-[18px] border-[1.5px] border-line p-3.5">
              <div>
                <h3 className="text-[15px] font-bold tracking-[-0.01em] text-ink">Só desta primeira vez</h3>
                <p className="mt-0.5 text-[12.5px] leading-snug text-fg-2">Entra no contrato, para o caso de acidente. Pode deixar em branco.</p>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2">
                <Field label="Contato de emergência" error={errors.contactName}>
                  <Input name="contactName" value={safety.contactName} onChange={(e) => set({ contactName: e.target.value })} maxLength={60} autoComplete="off" placeholder="Nome" />
                </Field>
                <Field label="Telefone dessa pessoa" error={errors.contactPhone}>
                  <Input name="contactPhone" value={safety.contactPhone} onChange={(e) => set({ contactPhone: maskPhone(e.target.value) })} inputMode="tel" autoComplete="off" placeholder="(18) 90000-0000" />
                </Field>
              </div>
              <Pick name="insurance" label="Você tem seguro de acidentes?" value={safety.insurance} options={YES_NO} onChange={(insurance) => set({ insurance })} />
              <Pick name="inss" label="Você paga INSS?" value={safety.inss} options={YES_NO} onChange={(inss) => set({ inss })} />
            </section>
          )}
          <ContractView text={got.contract.text} code={null} draft={got.contract.notice} bare />
        </>
      )}
    </ActSheet>
  );
}
