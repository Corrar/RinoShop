"use client";

import { useState } from "react";
import { Bike, TriangleAlert } from "lucide-react";
import { ActionForm, ConfirmSubmit } from "@/components/admin/action-form";
import { plural } from "@/components/admin/texts";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/field";
import type { NetworkSettings } from "@/lib/courier/queries-admin";
import { cn } from "@/lib/utils";
import { saveNetwork } from "./actions";

type Mode = NetworkSettings["mode"];
const MODES: { key: Mode; title: string; text: string }[] = [
  { key: "OFF", title: "Desligada", text: "Ninguém vê a rede. Contratos fechados seguem até o fim." },
  { key: "SIGNUP", title: "Só cadastro", text: "Motoboys se cadastram e você confere. As lojas ainda não contratam." },
  { key: "ON", title: "Ligada", text: "Lojas liberadas publicam vagas e contratam." },
];
const TITLE = { OFF: ["Desligada", "neutral"], SIGNUP: ["Só cadastro", "amber"], ON: ["Ligada", "mint"] } as const;
const MISSING = { SECRET: "Falta a chave COURIER_SECRET", PHONE: "Falta o WhatsApp do Vitraa" };

/** Rede de motoboys: como ela está, em que cidades, e pausa de cadastros */
export function NetworkCard({ net, cities }: { net: NetworkSettings; cities: { slug: string; name: string }[] }) {
  const [mode, setMode] = useState<Mode>(net.chosen);
  const [open, setOpen] = useState(net.cities);
  const [paused, setPaused] = useState(net.signupPaused);
  const people = (slug: string) => net.waitlist.find((w) => w.slug === slug)?.people ?? 0;
  // quem pediu aviso na cidade que passa a receber cadastro é avisado ao salvar
  const was = net.chosen !== "OFF" && !net.signupPaused ? net.cities : [];
  const told = mode === "OFF" || paused ? 0 : open.filter((s) => !was.includes(s)).reduce((n, s) => n + people(s), 0);
  const { launch } = net;
  const turningOn = mode === "ON" && net.chosen !== "ON";
  const [label, tone] = TITLE[net.mode];
  return (
    <Card id="motoboys" className="scroll-mt-20">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Bike className="size-4 text-coral" aria-hidden /> Rede de motoboys
        </CardTitle>
        <Badge tone={tone}>{label}</Badge>
      </CardHeader>
      <CardBody>
        <ActionForm action={saveNetwork} className="grid grid-cols-[minmax(0,1fr)] gap-5" messageClassName="-mt-2">
          {(state) => (
            <>
              {net.missing.length > 0 && (
                <div className="grid gap-1 rounded-[16px] bg-amber-soft px-3.5 py-3 text-[13px] leading-snug text-amber-deep">
                  <b className="flex items-center gap-1.5 font-semibold">
                    <TriangleAlert className="size-4 shrink-0" aria-hidden /> Ainda não dá para ligar
                  </b>
                  {net.missing.map((m) => (
                    <span key={m}>{MISSING[m]}{m === "SECRET" ? " na hospedagem." : ". Preencha em Plataforma e salve."}</span>
                  ))}
                </div>
              )}
              <fieldset className="grid min-w-0 gap-2">
                <legend className="sr-only">Como a rede fica</legend>
                {MODES.map((m) => {
                  const off = m.key !== "OFF" && net.missing.length > 0;
                  return (
                    <label key={m.key} className={cn("flex items-start gap-3 rounded-[16px] border px-3.5 py-3 transition-colors", mode === m.key ? "border-ink bg-sunken" : "border-line-2", off ? "opacity-60" : "cursor-pointer")}>
                      <input type="radio" name="mode" value={m.key} checked={mode === m.key} disabled={off} onChange={() => setMode(m.key)} className="mt-0.5 size-5 shrink-0 accent-[var(--color-coral)]" />
                      <span className="grid gap-0.5 leading-snug">
                        <b className="text-[14.5px] font-semibold text-ink">{m.title}</b>
                        <small className="text-[12.5px] text-fg-2">{m.text}</small>
                      </span>
                    </label>
                  );
                })}
              </fieldset>
              {mode === "ON" && (
                <div className="grid gap-1.5 rounded-[16px] bg-sunken px-3.5 py-3 text-[13px] leading-snug text-fg">
                  <b className="text-[13.5px] font-semibold text-ink">Antes de ligar</b>
                  {launch.draftContract && (
                    <span className="flex gap-1.5 font-medium text-amber-deep">
                      <TriangleAlert className="mt-px size-4 shrink-0" aria-hidden /> O contrato ainda é minuta. A tela avisa que ele não vale como contrato até um advogado revisar.
                    </span>
                  )}
                  {!launch.email && (
                    <span className="flex gap-1.5 font-medium text-amber-deep">
                      <TriangleAlert className="mt-px size-4 shrink-0" aria-hidden /> O envio de e-mail está desligado. Sem ele, ninguém recebe o código para se cadastrar.
                    </span>
                  )}
                  {!launch.checker && <span>O agente está desligado: todo cadastro espera você conferir.</span>}
                  <span>{plural(launch.riders, "motoboy aprovado", "motoboys aprovados")}.</span>
                  <span>{plural(launch.storesReady, "loja liberada", "lojas liberadas")}{launch.storesAsking > 0 && ` e ${plural(launch.storesAsking, "esperando você liberar", "esperando você liberar")}`}.</span>
                  <span className="text-fg-2">A loja pede a entrada em Motoboys, no painel dela, e entra na hora. Só espera você se houver pendência.</span>
                </div>
              )}
              {/* desligada também guarda as cidades: ao ligar de novo, voltam como estavam */}
              {mode === "OFF" && open.map((slug) => <input key={slug} type="hidden" name="cities" value={slug} />)}
              {mode === "OFF" && paused && <input type="hidden" name="signupPaused" value="on" />}
              {mode !== "OFF" && (
                <>
                  <fieldset className="min-w-0">
                    <legend className="mb-2 text-[13px] font-semibold text-ink">Cidades abertas</legend>
                    <div className="flex flex-wrap gap-2">
                      {cities.map((c) => {
                        const on = open.includes(c.slug);
                        return (
                          <label key={c.slug} className={cn("press flex h-11 cursor-pointer items-center gap-1.5 rounded-full border px-4 text-[13px] font-semibold focus-within:ring-4 focus-within:ring-coral/15", on ? "border-ink bg-ink text-on-ink" : "border-line-2 bg-card text-ink")}>
                            <input type="checkbox" name="cities" value={c.slug} checked={on} onChange={() => setOpen((o) => (on ? o.filter((s) => s !== c.slug) : [...o, c.slug]))} className="sr-only" />
                            {c.name}
                            {people(c.slug) > 0 && <span className={cn("text-[12px] font-medium", on ? "opacity-75" : "text-fg-2")}>{plural(people(c.slug), "pediu", "pediram")}</span>}
                          </label>
                        );
                      })}
                    </div>
                    {state?.errors?.cities?.[0] && <p className="mt-2 text-[12.5px] font-medium text-danger-deep">{state.errors.cities[0]}</p>}
                  </fieldset>
                  <Switch name="signupPaused" checked={paused} onChange={(e) => setPaused(e.target.checked)} label="Pausar cadastros" description="Ninguém novo se cadastra. Quem já mandou segue na fila." />
                </>
              )}
              {told > 0 && <p className="-mt-1 text-[12.5px] text-fg-2">Ao salvar, {plural(told, "pessoa que pediu aviso recebe", "pessoas que pediram aviso recebem")} a notícia.</p>}
              <div>
                <ConfirmSubmit variant="primary" size="md" className="!h-11" confirm={mode === "OFF" && net.chosen !== "OFF" ? "Desligar? Contratos fechados seguem até o fim." : turningOn && launch.draftContract ? "O contrato ainda é minuta. Ligar mesmo assim?" : undefined} confirmLabel={mode === "OFF" ? "Desligar" : "Ligar mesmo assim"}>
                  Salvar rede
                </ConfirmSubmit>
              </div>
            </>
          )}
        </ActionForm>
      </CardBody>
    </Card>
  );
}
