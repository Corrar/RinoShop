"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { CourierFileKind } from "@prisma/client";
import { ArrowUpRight, Check, ChevronDown, CircleHelp, Loader2, X } from "lucide-react";
import { decideCourier, type DecisionInput } from "@/app/admin/motoboys/actions";
import { Button, buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/misc";
import { toast } from "@/components/ui/toast";
import { useFormDraft } from "@/components/ui/use-draft";
import type { ItemKey } from "@/lib/courier/types";
import { reportActionFailure } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { Documents, DocTile, type DocFile } from "./documents";
import { FixSheet, RejectSheet } from "./decision-sheets";
import { CopyText, ShowCpf } from "./show-cpf";

type Mark = "MATCH" | "NO" | "UNABLE";
type Marks = Partial<Record<ItemKey, Mark>>;
type Step = { id: string; title: string; rows: { key: ItemKey; label: string }[]; body: ReactNode; ready?: boolean };

export type CheckData = {
  id: string;
  /** o envio que está na tela: se ele mandar outra coisa, a decisão não vale */
  seen: string;
  member: boolean;
  name: string; birth: string; hasCpf: boolean; phone: string; phoneHref: string | null; phoneCode: string | null; cnhExpires: string;
  bike: { model: string; color: string; year: number | null; plate: string } | null;
  files: DocFile[];
  /** o que precisa de "Bateu" para aprovar */
  need: ItemKey[];
  /** quem já está na rede mudou a placa */
  plateChanged: boolean;
  missing: string;
};

const SITES = {
  receita: ["Abrir a Receita Federal", "https://servicos.receita.fazenda.gov.br/Servicos/CPF/ConsultaSituacao/ConsultaPublica.asp"],
  iti: ["Abrir validar.iti.gov.br", "https://validar.iti.gov.br"],
  senatran: ["Validar CNH na Senatran", "https://portalservicos.senatran.serpro.gov.br/"],
  sinesp: ["Abrir o Sinesp Cidadão", "https://play.google.com/store/apps/details?id=br.gov.sinesp.cidadao.android"],
} as const;
const Site = ({ to }: { to: keyof typeof SITES }) => (
  <a href={SITES[to][1]} target="_blank" rel="noreferrer" className={buttonClass("secondary", "md", "!h-11 w-full")}>
    {SITES[to][0]} <ArrowUpRight className="size-4" aria-hidden />
  </a>
);
const Hint = ({ children }: { children: ReactNode }) => <p className="text-[12.5px] leading-snug text-fg-2">{children}</p>;
const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex min-h-11 items-center justify-between gap-3">
    <dt className="shrink-0 text-[13px] text-fg-2">{label}</dt>
    <dd className="min-w-0 text-right text-[14px] font-semibold text-ink [overflow-wrap:anywhere]">{children}</dd>
  </div>
);
const Facts = ({ children }: { children: ReactNode }) => <dl className="divide-y divide-line">{children}</dl>;

const ANSWERS: { mark: Mark; label: string; on: string }[] = [
  { mark: "MATCH", label: "Bateu", on: "border-transparent bg-mint text-white" },
  { mark: "NO", label: "Não bateu", on: "border-transparent bg-danger text-white" },
  { mark: "UNABLE", label: "Não consegui", on: "border-transparent bg-ink text-on-ink" },
];

function Answer({ name, label, value, onPick }: { name: string; label: string; value: Mark | undefined; onPick: (m: Mark) => void }) {
  return (
    <fieldset className="min-w-0">
      <legend className={cn("mb-1.5 text-[13px] font-semibold text-ink", !label && "sr-only")}>{label || name}</legend>
      <div className="grid grid-cols-[1fr_1.15fr_1.3fr] gap-1.5">
        {ANSWERS.map((a) => (
          <button
            key={a.mark}
            type="button"
            aria-pressed={value === a.mark}
            onClick={() => onPick(a.mark)}
            className={cn("press h-11 rounded-full border text-[13px] font-semibold transition-colors", value === a.mark ? a.on : "border-line-2 bg-card text-ink")}
          >
            {a.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** Ficha da conferência: um passo aberto por vez, do jeito que se faz no celular, e a decisão no fim */
export function CheckSheet({ c }: { c: CheckData }) {
  const router = useRouter();
  const [marks, setMarks] = useState<Marks>({});
  const [declared, setDeclared] = useState(false);
  const [expires, setExpires] = useState(c.cnhExpires);
  const [open, setOpen] = useState<string | null>(null);
  const [asking, setAsking] = useState<"FIX" | "REJECT" | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const list = useRef<HTMLOListElement>(null);
  // ir ao site oficial e voltar pode recarregar a página: as marcas ficam no aparelho até a decisão. Nada pessoal aqui
  const draft = useFormDraft(`moto-ficha:${c.id}:${c.seen}`, { marks, declared, expires }, { marks: {} as Marks, declared: false, expires: c.cnhExpires }, { marks: setMarks, declared: setDeclared, expires: setExpires });

  const has = (kind: CourierFileKind) => c.files.some((f) => f.kind === kind);
  const cnhPdf = c.files.some((f) => f.kind === "CNH" && f.pdf);
  const need = (k: ItemKey) => c.need.includes(k);
  const photo: CourierFileKind = has("PHOTO_NEW") ? "PHOTO_NEW" : "PHOTO";
  const steps: Step[] = [
    need("cpf") && {
      id: "cpf", title: "CPF, nome e nascimento", rows: [{ key: "cpf" as const, label: "" }],
      body: (
        <>
          <Facts>
            <Fact label="Nome">{c.name || "—"}</Fact>
            <Fact label="CPF">{c.hasCpf ? <ShowCpf profileId={c.id} /> : "não informou"}</Fact>
            <Fact label="Nascimento">{c.birth ? <CopyText text={c.birth} label="nascimento" /> : "—"}</Fact>
          </Facts>
          <Site to="receita" />
          <Hint>O nome precisa ser igual e a situação, regular.</Hint>
        </>
      ),
    },
    need("cnh") && {
      id: "cnh", title: "CNH oficial", rows: [{ key: "cnh" as const, label: "" }],
      body: (
        <>
          <DocTile kind="CNH" className="aspect-[3/2]" />
          {has("CNH_BACK") && <DocTile kind="CNH_BACK" className="aspect-[3/2]" />}
          {cnhPdf && <Site to="iti" />}
          <Site to="senatran" />
          <Hint>{cnhPdf ? "Mande o PDF no site e confira o nome de quem assinou." : "Veio foto, não o PDF do app oficial. Confira pela Senatran."}</Hint>
        </>
      ),
    },
    need("face") && {
      id: "face", title: has("SELFIE") ? "Selfie, foto e CNH" : "Foto e CNH", rows: [{ key: "face" as const, label: "" }],
      body: (
        <>
          <div className="grid grid-cols-2 gap-2">
            {has("SELFIE") && <DocTile kind="SELFIE" className="aspect-[3/4]" />}
            {has(photo) && <DocTile kind={photo} className="aspect-[3/4]" />}
          </div>
          {has("CNH") && !cnhPdf && <DocTile kind="CNH" className="aspect-[3/2]" />}
          {has("SELFIE") && c.phoneCode && (
            <p className="flex items-center justify-between gap-3 rounded-[14px] bg-sunken px-3.5 py-2.5 text-[13px] text-fg-2">
              Código no papel <b className="text-[18px] font-bold tracking-[0.08em] text-ink">{c.phoneCode}</b>
            </p>
          )}
          <Hint>Parecem a mesma pessoa? Cabelo ou barba diferente não é divergência.</Hint>
        </>
      ),
    },
    (need("catA") || need("ear")) && {
      id: "license", title: "Validade, categoria A e EAR", rows: [{ key: "catA" as const, label: "Categoria A há 2 anos ou mais" }, { key: "ear" as const, label: "EAR (exerce atividade remunerada)" }], ready: expires !== "",
      body: (
        <>
          <label className="grid gap-1.5 text-[13px] font-semibold text-ink">
            Validade que está na CNH
            <Input type="date" value={expires} onChange={(e) => setExpires(e.target.value)} />
          </label>
          <label className="flex min-h-11 cursor-pointer items-start gap-3 text-[13px] text-fg-2">
            <input type="checkbox" checked={declared} onChange={(e) => setDeclared(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-[var(--color-coral)]" />
            <span>
              <b className="block font-semibold text-ink">A CNH não mostra desde quando tem a categoria A</b>
              Vale o que ele declarou, se a 1ª habilitação tem 2 anos ou mais. A loja lê “ele declarou”.
            </span>
          </label>
        </>
      ),
    },
    (need("phone") || (!c.member && c.phone !== "")) && {
      id: "phone", title: "WhatsApp", rows: [{ key: "phone" as const, label: "" }],
      body: (
        <>
          <Facts>
            <Fact label="Número que ele declarou">{c.phone || "—"}</Fact>
          </Facts>
          {c.phoneHref && (
            <a href={c.phoneHref} target="_blank" rel="noreferrer" className={buttonClass("secondary", "md", "!h-11 w-full")}>
              Abrir a conversa <ArrowUpRight className="size-4" aria-hidden />
            </a>
          )}
          <Hint>Não é obrigatório. Sem marcar “Bateu”, a loja lê “ele declarou”.</Hint>
        </>
      ),
    },
    c.bike && (!c.member || c.plateChanged) && {
      id: "plate", title: "Placa, modelo e cor", rows: [{ key: "plate" as const, label: "" }],
      body: (
        <>
          <Facts>
            <Fact label="Placa">{c.bike.plate ? <CopyText text={c.bike.plate} label="placa" /> : "—"}</Fact>
            <Fact label="Moto">{[c.bike.model, c.bike.color, c.bike.year].filter(Boolean).join(", ")}</Fact>
          </Facts>
          <Site to="sinesp" />
        </>
      ),
    },
    (has("COURSE") || has("BIKE_DOC")) && {
      id: "papers", title: "Curso e moto", rows: [
        ...(has("COURSE") ? [{ key: "course" as const, label: "Curso de motofrete" }] : []),
        ...(has("BIKE_DOC") ? [{ key: "redPlate" as const, label: "Placa vermelha" }, { key: "inspection" as const, label: "Vistoria" }] : []),
      ],
      body: (
        <>
          {has("COURSE") && <DocTile kind="COURSE" className="aspect-[3/2]" />}
          {has("BIKE_DOC") && <DocTile kind="BIKE_DOC" className="aspect-[3/2]" />}
          <Hint>Não achou no papel? Marque “Não consegui”: a loja continua lendo o que ele declarou.</Hint>
        </>
      ),
    },
  ].filter((s): s is Exclude<typeof s, false | null> => Boolean(s));

  const doneStep = (s: Step, m: Marks = marks) => s.rows.every((r) => m[r.key]) && s.ready !== false;
  // aberto por ele, ou o primeiro que falta
  const current = open ?? steps.find((s) => !doneStep(s))?.id ?? "";
  const wrong = steps.filter((s) => s.rows.some((r) => marks[r.key] === "NO"));
  const left = steps.filter((s) => s.rows.some((r) => c.need.includes(r.key) && marks[r.key] !== "MATCH") || (s.id === "license" && !expires));
  const checked = steps.filter((s) => doneStep(s)).length;

  function mark(step: Step, key: ItemKey, value: Mark) {
    const next = { ...marks, [key]: value };
    setMarks(next);
    setError("");
    if (!doneStep(step, next)) return setOpen(step.id);
    // passo feito: abre o próximo que falta e o deixa à vista
    const at = steps.indexOf(step);
    const to = [...steps.slice(at + 1), ...steps.slice(0, at)].find((s) => !doneStep(s, next));
    setOpen(to?.id ?? "fim");
    requestAnimationFrame(() => list.current?.querySelector(`[data-step="${to?.id ?? "fim"}"]`)?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
  }

  function send(more: Pick<DecisionInput, "action" | "reason" | "badFiles">) {
    setError("");
    start(async () => {
      try {
        const sheet = Object.fromEntries(steps.flatMap((s) => s.rows.map((r) => [r.key, marks[r.key] ?? "UNABLE"])));
        const r = await decideCourier({ profileId: c.id, seen: c.seen, sheet, cnhExpires: need("catA") || need("cnh") ? expires : undefined, catADeclared: declared, ...more });
        if (!r?.ok) return setError(r?.message ?? "Não deu certo. Tente de novo.");
        draft.clear();
        setAsking(null);
        toast.success(r.message ?? "Pronto.");
        router.push("/admin/motoboys");
      } catch (e) {
        reportActionFailure(e);
      }
    });
  }

  return (
    <Documents profileId={c.id} files={c.files}>
      <section aria-label="Conferência" className="grid grid-cols-[minmax(0,1fr)] gap-3">
        <div className="flex items-end justify-between gap-3">
          <h2 className="text-[18px] font-semibold tracking-[-0.01em] text-ink">Conferência</h2>
          <span className="text-[12.5px] text-fg-2" role="status">
            {checked} de {steps.length}
          </span>
        </div>
        <ol ref={list} className="grid grid-cols-[minmax(0,1fr)] gap-2">
          {steps.map((s, i) => {
            const isOpen = s.id === current;
            const done = doneStep(s);
            const values = s.rows.map((r) => marks[r.key]);
            const state = values.includes("NO") ? "NO" : !done ? null : values.includes("UNABLE") ? "UNABLE" : "MATCH";
            return (
              <li key={s.id} data-step={s.id} className="scroll-mt-16 rounded-[20px] bg-card shadow-float">
                <button type="button" aria-expanded={isOpen} aria-controls={`passo-${s.id}`} onClick={() => setOpen(isOpen ? "fim" : s.id)} className="flex min-h-[56px] w-full items-center gap-3 px-4 py-2.5 text-left">
                  <span
                    className={cn(
                      "grid size-8 shrink-0 place-items-center rounded-full text-[13px] font-bold",
                      state === "MATCH" ? "bg-mint-soft text-mint-deep" : state === "NO" ? "bg-danger/15 text-danger-deep" : state === "UNABLE" ? "bg-sunken text-fg-2" : isOpen ? "bg-ink text-on-ink" : "bg-sunken text-ink",
                    )}
                  >
                    {state === "MATCH" ? <Check className="size-4" aria-hidden /> : state === "NO" ? <X className="size-4" aria-hidden /> : state === "UNABLE" ? <CircleHelp className="size-4" aria-hidden /> : i + 1}
                  </span>
                  <span className="grid min-w-0 flex-1 leading-tight">
                    <b className="text-[15px] font-semibold text-ink">{s.title}</b>
                    <small className="text-[12px] text-fg-2">{state ? ANSWERS.find((a) => a.mark === state)!.label : s.rows.some((r) => c.need.includes(r.key)) ? "Obrigatório" : "Se der"}</small>
                  </span>
                  <ChevronDown className={cn("size-5 shrink-0 text-fg-3 transition-transform", isOpen && "rotate-180")} aria-hidden />
                </button>
                {isOpen && (
                  <div id={`passo-${s.id}`} className="grid grid-cols-[minmax(0,1fr)] gap-3 border-t border-line px-4 pb-4 pt-3">
                    {s.body}
                    {s.rows.map((r) => (
                      <Answer key={r.key} name={s.title} label={r.label} value={marks[r.key]} onPick={(v) => mark(s, r.key, v)} />
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ol>

        <Card data-step="fim" className="grid scroll-mt-16 grid-cols-[minmax(0,1fr)] gap-3 p-4">
          <div className="grid gap-1">
            <h3 className="text-[16px] font-semibold text-ink">
              {wrong.length ? `Não bateu: ${wrong.map((s) => s.title).join("; ")}` : left.length > 2 ? `Faltam ${left.length} passos obrigatórios` : left.length ? `Falta: ${left.map((s) => s.title).join("; ")}` : c.member ? "Pronto para aceitar" : "Pronto para aprovar"}
            </h3>
            {wrong.length > 0 && <Hint>Peça correção ou recuse.</Hint>}
            {c.missing && <Hint>{c.missing} Não impede aprovar. A loja vê antes de contratar.</Hint>}
          </div>
          {error && !asking && <FormMessage state={{ ok: false, message: error }} />}
          <Button size="lg" className="w-full" disabled={pending || wrong.length > 0 || left.length > 0} onClick={() => send({ action: "APPROVE" })}>
            {pending && !asking && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {c.member ? "Aceitar a mudança" : "Aprovar"}
          </Button>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" className="!h-11 !px-2" disabled={pending} onClick={() => (setError(""), setAsking("FIX"))}>
              Pedir correção
            </Button>
            <Button variant="danger" className="!h-11 !px-2" disabled={pending} onClick={() => (setError(""), setAsking("REJECT"))}>
              {c.member ? "Não aceitar" : "Recusar"}
            </Button>
          </div>
          {c.files.some((f) => f.kind !== "PHOTO") && <Hint>{c.member ? "Aceitar ou não apaga" : "Aprovar ou recusar apaga"} os documentos na hora.</Hint>}
        </Card>
      </section>
      <FixSheet
        open={asking === "FIX"} busy={pending} error={error} files={c.files.map((f) => f.kind)} onClose={() => setAsking(null)}
        onSend={(reason, badFiles) => send({ action: "FIX", reason, badFiles })}
      />
      <RejectSheet open={asking === "REJECT"} busy={pending} error={error} member={c.member} onClose={() => setAsking(null)} onSend={(reason) => send({ action: "REJECT", reason })} />
    </Documents>
  );
}
