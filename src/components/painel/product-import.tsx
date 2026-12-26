"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, FileUp, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { DraftNotice } from "@/components/ui/draft-notice";
import { Field, Input } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/misc";
import { useFormDraft } from "@/components/ui/use-draft";
import { useUnsavedGuard } from "@/components/ui/use-unsaved-guard";
import { failureMessage } from "@/lib/safe-action";
import { money } from "@/lib/format";
import { decodeSheet, importSection, parseProductSheet } from "@/lib/product-import";
import { sheetExample, type CatalogExamples } from "@/lib/catalog-examples";
import type { StoreKind } from "@/lib/verticals";
import { cn, normalize } from "@/lib/utils";

type State = { ok: boolean; message: string } | null;

export function ProductImport({
  action,
  existing: products,
  maxProducts,
  storeSlug,
  kind,
  examples,
}: {
  action: (text: string, section: string) => Promise<State>;
  /** produtos da loja, na ordem do cardápio; `keeps`: o preço dele não muda por aqui (keepsOwnPrice) */
  existing: { name: string; keeps: boolean }[];
  maxProducts: number | null;
  storeSlug: string;
  /** tipo da loja: só comida tem "Cardápio" */
  kind: StoreKind;
  /** exemplos do ramo da loja */
  examples: CatalogExamples;
}) {
  const router = useRouter();
  const noSection = importSection(kind);
  const example = sheetExample(examples);
  const empty = { text: "", section: noSection };
  const [text, setText] = useState("");
  const [section, setSection] = useState(noSection);
  const [state, setState] = useState<State>(null);
  const [pending, start] = useTransition();
  const file = useRef<HTMLInputElement>(null);

  // sair com a planilha colada (o exemplo não conta) pergunta antes; o voltar do celular fica com o rascunho
  const [answer, setAnswer] = useState<{ ok: boolean } | null>(null);
  const draft = useFormDraft(
    `importar:${storeSlug}`,
    text.trim() && text !== example ? { text, section } : empty,
    empty,
    { text: setText, section: setSection },
    answer,
  );
  useUnsavedGuard(draft.dirty && !pending);

  const existing = useMemo(() => new Map(products.map((p) => [normalize(p.name), p])), [products]);
  const parsed = useMemo(() => parseProductSheet(text, section.trim() || noSection), [text, section, noSection]);
  const found = parsed.rows.flatMap((r) => existing.get(normalize(r.name)) ?? []);
  const keeps = found.filter((p) => p.keeps).length;
  const updates = found.length - keeps;
  const creates = parsed.rows.length - found.length;
  const room = maxProducts == null ? Infinity : Math.max(0, maxProducts - products.length);
  const over = Math.max(0, creates - room);

  const onFile = (f: File | undefined) => {
    // vazio, o mesmo arquivo corrigido no computador pode ser escolhido de novo
    if (file.current) file.current.value = "";
    if (!f) return;
    if (/\.xlsx?$/i.test(f.name)) {
      setState({ ok: false, message: "Arquivo do Excel: abra a planilha, selecione as colunas, copie (Ctrl+C) e cole aqui. Ou salve como CSV." });
      return;
    }
    if (f.size > 400_000) {
      setState({ ok: false, message: "Arquivo grande demais. Importe em partes." });
      return;
    }
    f.arrayBuffer().then((b) => {
      setText(decodeSheet(b));
      setState(null);
    });
  };

  const submit = () => {
    draft.clear();
    start(async () => {
      let r: State;
      try {
        r = await action(text, section);
      } catch (e) {
        r = { ok: false, message: failureMessage(e) };
      }
      setState(r);
      setAnswer({ ok: r?.ok === true });
      if (r?.ok) {
        setText("");
        router.refresh();
      }
    });
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-start">
      {draft.restored && (
        <div className="lg:col-span-2">
          <DraftNotice show title="Planilha recuperada" label="Confira e importe." onDiscard={draft.discard} />
        </div>
      )}
      <Card>
        <CardBody className="grid gap-4">
          <Field label="Cole aqui as linhas da planilha" hint="Nome e preço são obrigatórios">
            <textarea
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setState(null);
              }}
              rows={12}
              spellCheck={false}
              placeholder={example}
              className="w-full resize-y rounded-[14px] border border-line-2 bg-card p-3 font-mono text-[12.5px] leading-relaxed text-ink outline-none placeholder:text-fg-3 focus:border-ink focus:ring-4 focus:ring-ink/[.06]"
            />
          </Field>
          <div className="flex flex-wrap items-center gap-2">
            <input ref={file} type="file" accept=".csv,.txt,.tsv,.xls,.xlsx,text/csv" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
            <Button type="button" variant="secondary" size="sm" onClick={() => file.current?.click()}>
              <FileUp className="size-4" /> Abrir arquivo CSV
            </Button>
            {!text && (
              <Button type="button" variant="ghost" size="sm" onClick={() => setText(example)}>
                Ver exemplo
              </Button>
            )}
          </div>
          <Field label="Seção para linhas sem seção" hint={`Ex.: ${examples.sections}`}>
            <Input value={section} onChange={(e) => setSection(e.target.value.slice(0, 40))} />
          </Field>
          <div className="rounded-[14px] bg-sunken p-3 text-[12.5px] leading-relaxed text-fg-2">
            <b className="font-semibold text-ink">Colunas aceitas</b> (cabeçalho opcional, em qualquer ordem): Nome, Preço,
            Descrição, Seção, Preço promocional. Sem cabeçalho, use essa ordem. Produto com nome igual a um que já existe tem
            o preço atualizado, sem duplicar. Se a planilha não tiver a coluna de promoção, a promoção atual continua; com a
            coluna vazia, ela sai.
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardBody className="grid gap-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-[16px] font-semibold text-ink">Prévia</h2>
            {parsed.rows.length > 0 && (
              <span className="text-[13px] text-fg-2">
                {creates} novo(s){updates ? ` · ${updates} atualizado(s)` : ""}
              </span>
            )}
          </div>
          {state && <FormMessage state={state} />}
          {parsed.rows.length === 0 ? (
            <p className="rounded-[14px] border border-dashed border-line-2 p-6 text-center text-[13.5px] text-fg-3">
              Cole a planilha para ver como os produtos vão ficar.
            </p>
          ) : (
            <div className="max-h-[420px] overflow-auto rounded-[14px] border border-line">
              <table className="w-full text-left text-[13px]">
                <thead className="sticky top-0 bg-sunken text-[11.5px] uppercase tracking-wide text-fg-3">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Produto</th>
                    <th className="px-3 py-2 font-semibold">Seção</th>
                    <th className="px-3 py-2 text-right font-semibold">Preço</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {parsed.rows.map((r) => {
                    const upd = existing.get(normalize(r.name));
                    return (
                      <tr key={r.line}>
                        <td className="px-3 py-2">
                          <span className="font-medium text-ink">{r.name}</span>
                          {upd && <span className="ml-1.5 rounded-full bg-sunken px-1.5 py-0.5 text-[10.5px] font-semibold text-fg-2">atualiza</span>}
                          {r.description && <span className="block truncate text-[12px] text-fg-3">{r.description}</span>}
                        </td>
                        <td className="px-3 py-2 text-fg-2">{upd ? "—" : r.section}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                          {upd?.keeps ? (
                            <span className="text-fg-3">não muda</span>
                          ) : (
                            <>
                              {r.promoPrice != null && <s className="mr-1 text-fg-3">{money(r.price)}</s>}
                              <b className="font-semibold text-ink">{money(r.promoPrice ?? r.price)}</b>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {parsed.issues.length > 0 && (
            <details className="rounded-[14px] bg-amber-soft px-3 py-2 text-[12.5px] text-ink" open={parsed.rows.length === 0}>
              <summary className="flex cursor-pointer items-center gap-1.5 font-medium">
                <AlertTriangle className="size-4 text-amber" /> {parsed.issues.length} linha(s) com problema
              </summary>
              <ul className="mt-1.5 grid gap-0.5 pl-1 text-fg-2">
                {parsed.issues.slice(0, 30).map((i, k) => (
                  <li key={k}>{i.line > 0 ? `Linha ${i.line}: ` : ""}{i.message}</li>
                ))}
              </ul>
            </details>
          )}
          {keeps > 0 && (
            <p className="text-[12.5px] text-fg-2">
              {keeps === 1 ? "Um item tem" : `${keeps} itens têm`} preço por quantidade, medida ou sabor: por aqui muda só a descrição. O preço você muda dentro do item.
            </p>
          )}
          {over > 0 && (
            <p className="text-[12.5px] text-coral">
              Seu plano permite {maxProducts} produtos: {over} novo(s) vão ficar de fora.
            </p>
          )}
          <Button type="button" size="lg" onClick={submit} disabled={pending || parsed.rows.length === 0} className={cn(pending && "opacity-80")}>
            {pending && <Loader2 className="size-4 animate-spin" />}
            {pending ? "Importando…" : parsed.rows.length ? `Importar ${parsed.rows.length} produto(s)` : "Importar"}
          </Button>
        </CardBody>
      </Card>
    </div>
  );
}
