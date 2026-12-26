import { AlertTriangle, Bot, CheckCircle2, ExternalLink, XCircle } from "lucide-react";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { ActionButton } from "@/components/admin/action-form";
import { rerunVerification } from "@/app/admin/lojas/actions";
import { date } from "@/lib/format";
import { cn } from "@/lib/utils";

export type VerificationView = {
  status: string;
  verdict: string | null;
  confidence: number | null;
  risk: string | null;
  prohibited: boolean;
  trigger: string;
  summary: string;
  checks: unknown;
  sources: unknown;
  outcome: string | null;
  error: string | null;
  createdAt: Date;
};

type Point = { label: string; state: string; detail: string };

const RISK: Record<string, { text: string; className: string }> = {
  baixo: { text: "risco baixo", className: "text-mint" },
  medio: { text: "risco médio", className: "text-amber" },
  alto: { text: "risco alto", className: "text-danger" },
};
const TRIGGER: Record<string, string> = {
  retry: "nova tentativa",
  edit: "depois de o lojista editar a loja",
  admin: "pedida pelo admin",
};

const asPoints = (v: unknown): Point[] =>
  Array.isArray(v)
    ? v.filter((x): x is Point => Boolean(x) && typeof x === "object" && typeof (x as Point).label === "string")
    : [];
const asSources = (v: unknown): { url: string; title: string }[] =>
  Array.isArray(v)
    ? v.filter((x): x is { url: string; title: string } => Boolean(x) && typeof (x as { url?: unknown }).url === "string")
    : [];

function head(v: VerificationView): [string, BadgeTone] {
  if (v.status === "RUNNING") return ["Conferindo agora", "neutral"];
  if (v.status === "ERROR") return ["Falhou: confira à mão", "amber"];
  if (v.outcome === "AUTO_APPROVED") return ["Aprovada pelo agente", "mint"];
  if (v.outcome === "AUTO_REJECTED") return ["Recusada pelo agente", "danger"];
  if (!v.verdict) return ["Sem parecer: confira à mão", "neutral"];
  if (v.verdict === "REJECT") return ["Agente achou suspeita", "danger"];
  if (v.verdict === "REVIEW") return ["Agente pede revisão", "amber"];
  return ["Agente aprovou, mas falta confirmar", "amber"];
}

/** Parecer da verificação automática na página da loja (admin) */
export function VerificationCard({ storeId, v, enabled }: { storeId: string; v: VerificationView | null; enabled: boolean }) {
  const [label, tone] = v ? head(v) : ["Ainda não conferida", "neutral" as BadgeTone];
  const points = v ? asPoints(v.checks) : [];
  const sources = v ? asSources(v.sources) : [];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Bot className="size-4 text-coral" /> Verificação automática
        </CardTitle>
        <Badge tone={tone}>{label}</Badge>
      </CardHeader>
      <CardBody className="grid grid-cols-[minmax(0,1fr)] gap-4 text-[13.5px]">
        {v?.prohibited && (
          <p className="flex items-center gap-2 rounded-lg bg-danger/10 px-3 py-2 font-semibold text-danger-deep">
            <XCircle className="size-4 shrink-0" /> O agente acha que a loja pode vender algo proibido.
          </p>
        )}
        {v?.summary && <p className="leading-relaxed text-ink">{v.summary}</p>}
        {v?.error && <p className="text-[12.5px] text-fg-3">Erro: {v.error}</p>}
        {points.length > 0 && (
          <ul className="grid gap-2">
            {points.map((p, i) => (
              <li key={i} className="flex gap-2.5">
                {p.state === "ok" ? (
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-mint" />
                ) : p.state === "problema" ? (
                  <XCircle className="mt-0.5 size-4 shrink-0 text-danger" />
                ) : (
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber" />
                )}
                <span className="min-w-0">
                  <b className="font-semibold text-ink">{p.label}</b> <span className="text-fg-2">{p.detail}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
        {sources.length > 0 && (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-1">
            <p className="text-[12px] font-semibold text-fg-3">Páginas consultadas</p>
            {sources.map((s) => (
              <a
                key={s.url}
                href={s.url}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex min-w-0 items-center gap-1 text-[12.5px] text-coral hover:underline"
              >
                <span className="truncate">{s.title || s.url}</span>
                <ExternalLink className="size-3 shrink-0" />
              </a>
            ))}
          </div>
        )}
        <div className={cn("flex flex-wrap items-center justify-between gap-2", (v?.summary || points.length) && "border-t border-line pt-3")}>
          <span className="text-[12px] text-fg-3">
            {v ? (
              <>
                {date(v.createdAt, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                {TRIGGER[v.trigger] && ` · ${TRIGGER[v.trigger]}`}
                {v.confidence != null && ` · certeza ${Math.round(v.confidence * 100)}%`}
                {v.risk && RISK[v.risk] && (
                  <>
                    {" · "}
                    <b className={cn("font-semibold", RISK[v.risk].className)}>{RISK[v.risk].text}</b>
                  </>
                )}
              </>
            ) : enabled
                ? "Lojas novas são conferidas sozinhas."
                : "Desligada: configure ANTHROPIC_API_KEY na Vercel."}
          </span>
          {enabled && (
            <ActionButton action={rerunVerification} fields={{ id: storeId }} variant="secondary">
              Verificar de novo
            </ActionButton>
          )}
        </div>
      </CardBody>
    </Card>
  );
}
