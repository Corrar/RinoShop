"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { removeClassAction, saveClassAction, type ClassResult } from "@/app/painel/produtos/class-actions";
import { Input } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import type { PanelClass } from "@/lib/courses-server";
import type { AgendaItem } from "@/lib/agenda-blocks";
import type { ClassNotice } from "@/lib/lesson-pilot";
import { reportActionFailure } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { AskWindow, Window, dark } from "../addons/window";
import { wholeNumber } from "../charge/course";
import { Pills, SwitchRow, Title, Wrong } from "../charge/ui";
import { MAX_SEATS } from "@/lib/course";
import { checkClass, emptyClass, readClass, WEEK, type ClassErrors, type ClassForm } from "./class-form";

const FORM = "turma-form";
const card = "grid grid-cols-[minmax(0,1fr)] gap-3.5 rounded-[22px] bg-card p-4 shadow-float";

/** Rótulo, campo e erro ligados entre si */
function Line({ id, title, extra, error, children }: { id: string; title: string; extra?: string; error?: string; children: (a: { id: string; "aria-invalid"?: true; "aria-describedby"?: string }) => ReactNode }) {
  return (
    <div className="grid min-w-0 content-start gap-1.5">
      <Title htmlFor={id} extra={extra}>
        {title}
      </Title>
      {children({ id, ...(error ? { "aria-invalid": true as const, "aria-describedby": `${id}-erro` } : {}) })}
      <Wrong id={`${id}-erro`}>{error}</Wrong>
    </div>
  );
}

/** Folha para criar, editar, fechar ou apagar uma turma */
export function ClassSheet({ productId, klass, pros = [], onClose, onChange }: { productId: string; /** null = turma nova */ klass: PanelClass | null; /** professores da agenda: escolhido aqui, o horário da turma ocupa o dele */ pros?: readonly { id: string; name: string }[]; onClose: () => void; onChange: (classes: PanelClass[], notices: ClassNotice[], conflicts: AgendaItem[]) => void }) {
  const [f, setF] = useState<ClassForm>(() => (klass ? readClass(klass) : emptyClass()));
  const [errors, setErrors] = useState<ClassErrors>({});
  const [failed, setFailed] = useState("");
  const [busy, setBusy] = useState<"save" | "remove" | null>(null);
  const [asking, setAsking] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  const set = (o: Partial<ClassForm>) => {
    setF((v) => ({ ...v, ...o }));
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !(k in o))));
  };
  const show = (e: ClassErrors) => {
    setErrors(e);
    // o campo com erro pode estar fora da parte visível da folha
    window.setTimeout(() => form.current?.querySelector<HTMLElement>("[aria-invalid=true], [data-wrong] button")?.focus(), 0);
  };

  async function send(kind: "save" | "remove", action: () => Promise<ClassResult>) {
    if (busy) return;
    setBusy(kind);
    setFailed("");
    try {
      const r = await action();
      if (!r.ok) {
        if (r.field) show({ [r.field]: r.message });
        else setFailed(r.message);
        return;
      }
      if (r.also) toast(`${r.message} ${r.also}`);
      else toast.success(r.message);
      onChange(r.classes ?? [], r.notices ?? [], r.conflicts ?? []);
      onClose();
    } catch (e) {
      reportActionFailure(e);
    } finally {
      setBusy(null);
    }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    const r = checkClass(f);
    if (!r.ok) return show(r.errors);
    void send("save", () => saveClassAction(productId, r.input));
  }

  return (
    <>
      <Window
        title={klass ? klass.name : "Nova turma"}
        onClose={onClose}
        busy={busy !== null}
        footer={
          <>
            {klass && (
              <button type="button" onClick={() => setAsking(true)} disabled={busy !== null} aria-label="Apagar turma" className="grid size-12 shrink-0 place-items-center rounded-full text-danger-deep transition-colors hover:bg-coral-soft disabled:opacity-40">
                {busy === "remove" ? <Loader2 className="size-5 animate-spin" /> : <Trash2 className="size-5" />}
              </button>
            )}
            <button type="submit" form={FORM} disabled={busy !== null} className={cn(dark, "flex-1")}>
              {busy === "save" && <Loader2 className="animate-spin" aria-hidden />}
              {busy === "save" ? "Salvando…" : "Salvar turma"}
            </button>
          </>
        }
      >
        <form id={FORM} ref={form} onSubmit={submit} noValidate className="grid grid-cols-[minmax(0,1fr)] gap-3">
          {failed && (
            <p role="alert" className="rounded-[14px] bg-coral-soft px-3.5 py-2.5 text-[13.5px] font-medium leading-snug text-coral-deep">
              {failed}
            </p>
          )}
          <div className={card}>
            <Line id="turma-nome" title="Nome da turma" error={errors.name}>
              {(a) => <Input {...a} value={f.name} maxLength={60} autoComplete="off" placeholder="Básico 1" onChange={(e) => set({ name: e.target.value })} />}
            </Line>
            <div className="grid gap-1.5" data-wrong={errors.days ? "" : undefined}>
              <Title id="turma-dias">Dias da semana</Title>
              <div role="group" aria-labelledby="turma-dias" aria-describedby={errors.days ? "turma-dias-erro" : undefined} className="grid grid-cols-7 gap-1">
                {WEEK.map((d) => {
                  const on = f.days.includes(d.day);
                  return (
                    <button
                      key={d.day}
                      type="button"
                      aria-pressed={on}
                      aria-label={d.long}
                      onClick={() => set({ days: on ? f.days.filter((x) => x !== d.day) : [...f.days, d.day] })}
                      className={cn("h-11 min-w-0 rounded-[14px] border-[1.5px] text-[13px] font-semibold transition-colors", on ? "border-ink bg-ink text-on-ink" : "border-line-2 text-ink hover:border-ink")}
                    >
                      {d.short}
                    </button>
                  );
                })}
              </div>
              <Wrong id="turma-dias-erro">{errors.days}</Wrong>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Line id="turma-das" title="Das" error={errors.start}>
                {(a) => <Input {...a} type="time" value={f.start} onChange={(e) => set({ start: e.target.value })} />}
              </Line>
              <Line id="turma-as" title="Às" error={errors.end}>
                {(a) => <Input {...a} type="time" value={f.end} onChange={(e) => set({ end: e.target.value })} />}
              </Line>
            </div>
            <Line id="turma-vagas" title="Vagas" error={errors.seats}>
              {(a) => <Input {...a} inputMode="numeric" autoComplete="off" maxLength={3} placeholder="15" value={f.seats} onChange={(e) => set({ seats: wholeNumber(e.target.value, MAX_SEATS) })} />}
            </Line>
          </div>
          <div className={card}>
            <Line id="turma-prof" title="Quem dá a aula" extra="(opcional)" error={errors.teacher}>
              {(a) => (
                <>
                  {pros.length > 0 && <Pills label="Professores da agenda" options={pros.map((p) => ({ value: p.name, text: p.name }))} value={f.teacher.trim()} onPick={(name) => set({ teacher: name === f.teacher.trim() ? "" : name })} />}
                  <Input {...a} value={f.teacher} maxLength={60} autoComplete="off" placeholder={pros.length ? "Ou outro nome" : undefined} onChange={(e) => set({ teacher: e.target.value })} />
                </>
              )}
            </Line>
            <Line id="turma-inicio" title="Começa em" extra="(opcional)" error={errors.startsOn}>
              {(a) => <Input {...a} type="date" value={f.startsOn} onChange={(e) => set({ startsOn: e.target.value })} />}
            </Line>
          </div>
          {klass && (
            <div className={card}>
              <SwitchRow title="Recebe matrículas" hint={f.open ? "Aparece na sua página para novos pedidos." : "Turma fechada: quem já estuda nela continua."} on={f.open} onChange={(open) => set({ open })} />
            </div>
          )}
        </form>
      </Window>
      {asking && klass && (
        <AskWindow
          title="Apagar esta turma?"
          text={klass.taken || klass.waiting ? "Ela tem matrículas, então só vai ser fechada: não recebe pedido novo." : "Ela sai da sua página. Não dá para desfazer."}
          yes={klass.taken || klass.waiting ? "Fechar turma" : "Apagar turma"}
          onAnswer={(yes) => {
            setAsking(false);
            if (yes) void send("remove", () => removeClassAction(productId, klass.id));
          }}
        />
      )}
    </>
  );
}
