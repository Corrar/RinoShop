"use client";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ImagePlus, Link2, Loader2, RotateCcw, Sparkles } from "lucide-react";
import { Button, buttonClass } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { DraftNotice } from "@/components/ui/draft-notice";
import { FormMessage } from "@/components/ui/misc";
import { useBackToClose } from "@/components/ui/use-back-to-close";
import { useUnsavedGuard } from "@/components/ui/use-unsaved-guard";
import type { ImportState } from "@/app/painel/produtos/actions";
import type { GroupQuestion } from "@/lib/addon-import-server";
import { looseAddons, type LooseAddon } from "@/lib/addon-suspects";
import { openLink, textFile } from "@/lib/link-read/client";
import type { LinkPhoto } from "@/lib/link-read/types";
import { failureMessage } from "@/lib/safe-action";
import { isPdfFile, prepareFile, readMenu, repeatedKeys, type MenuSession } from "@/lib/product-photo/client";
import { photoSummary, type ShopAddons } from "@/lib/product-photo/doubts";
import { pricedGroup, type PhotoAddons } from "@/lib/product-photo/groups";
import { MAX_PHOTOS } from "@/lib/product-photo/limits";
import { keepsFrom, nameIndex, placeKey } from "@/lib/product-photo/names";
import type { PhotoRow } from "@/lib/product-photo/rows";
import { importSection } from "@/lib/product-import";
import { normalize } from "@/lib/utils";
import { catalogWord, type StoreKind } from "@/lib/verticals";
import { AskWindow } from "./addons/window";
import { emptyLink } from "./link/link-box";
import { keepPhotos } from "./link/pending";
import { LinkPhotos } from "./link/photos";
import { LinkStart, type LinkTrouble } from "./link/start";
import { GroupCards, type Change, type Move, type OpenWindow } from "./photo/group-cards";
import { Pick, type PickedFile } from "./photo/pick";
import { Progress, type Stage } from "./photo/progress";
import { Questions } from "./photo/questions";
import { Section, type RowInfo } from "./photo/row-list";
import { GroupAsk, LooseList } from "./photo/save-parts";
import { forgetList, keepList, openList } from "./photo/saved";
import { sureText } from "./photo/texts";
import { answer as answerQuestion, answerFirst, askNow, askShop, emptyWork, groupLabel, groupState, groupsOf, hasWork, landedIn, pendingAsks, photosOf, priceChange, renameSection, rowNotes, rowProblem, takeReading, toAddons, withPics, type GroupAnswers, type Work } from "./photo/work";
import { groupRows, type HeldRow } from "./photo-groups";

type Step = "pick" | "reading" | "review" | "done";
type Answers = NonNullable<GroupAnswers>;
/** Envio que parou numa pergunta do servidor: continua com o que já foi respondido */
type Halt = { answers: Answers } & ({ ask: GroupQuestion[]; /** quantas perguntas ao todo */ of: number } | { text: string });
export type ExistingProduct = { id: string; name: string; section: string; price: number; promoPrice?: number | null; priceType: string; shown?: string; keeps?: boolean; /** cabe numa escolha de adicional (canBeChoice) */ choice?: boolean };

const EMPTY = "Não encontrei produtos aí. Tente uma foto mais de perto, com os nomes e preços legíveis.";
const TEXT_EMPTY = "Não achei itens nesse texto. Cole os nomes com os preços.";
const FAIL = "Não consegui ler agora. Tente de novo ou use a planilha.";
const LEAVE = "Ainda estou lendo. Se sair agora, a leitura para e você vai precisar enviar de novo. Sair desta tela?";
const OFFLINE = "Sem internet. Confira sua conexão e tente de novo.";
const LINK_EMPTY = "Abri a página, mas não achei os itens com preço.";
const LINK_PHOTOS = "Essa página só tem fotos, sem itens para ler.";
const offline = () => navigator.onLine === false;

/** Rola até a parte da lista, depois que ela abrir */
const show = (selector: string) =>
  requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector(selector)?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })));

/** De onde vem o que vai ser lido: os arquivos escolhidos, o texto colado ou o endereço de uma página */
type Source = { files: string[]; /** texto colado, no começo pelo link */ text?: boolean } | { link: string };

/** Cadastro por foto, PDF ou link: escolher, ler, responder as dúvidas, conferir e preencher a loja com um toque */
export function ProductPhoto({
  action,
  existing,
  addons,
  maxProducts,
  storeSlug,
  kind,
  link = false,
}: {
  action: (rows: PhotoRow[], addons?: PhotoAddons) => Promise<ImportState>;
  /** produtos que a loja já tem */
  existing: ExistingProduct[];
  /** grupos de adicionais que ela já tem */
  addons: ShopAddons["groups"];
  maxProducts: number | null;
  storeSlug: string;
  kind: StoreKind;
  /** começa pelo endereço da página, em vez da foto */
  link?: boolean;
}) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("pick");
  const [stage, setStage] = useState<Stage>("reading");
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [address, setAddress] = useState(emptyLink);
  const [pasted, setPasted] = useState("");
  const [trouble, setTrouble] = useState<LinkTrouble | null>(null);
  /** a leitura de agora começou abrindo uma página */
  const [opening, setOpening] = useState(false);
  /** o que acabou de entrar tem foto na página: elas vêm agora */
  const [pictured, setPictured] = useState(false);
  const [work, setWork] = useState<Work>(emptyWork);
  const [state, setState] = useState<ImportState>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [halt, setHalt] = useState<Halt | null>(null);
  const [pending, start] = useTransition();
  const sending = useRef(false);
  const reading = useRef<AbortController | null>(null);
  /** as fotos já lidas nesta tela, para a próxima conferência ver todas juntas */
  const session = useRef<MenuSession | null>(null);
  // saiu da tela no meio da leitura: para a chamada (e o gasto) no servidor
  useEffect(() => () => reading.current?.abort(), []);

  const [openSections, setOpenSections] = useState<ReadonlySet<string>>(new Set());
  const [openGroups, setOpenGroups] = useState<ReadonlySet<string>>(new Set());
  const [groupWindow, setGroupWindow] = useState<OpenWindow | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  // linha com o campo Seção em edição: só troca de lugar quando a pessoa sai dela
  const [held, setHeld] = useState<HeldRow>(null);
  const [back, setBack] = useState<{ work: Work; text: string; /** o grupo em que os adicionais entraram, para mudar os itens dele */ group?: string } | null>(null);

  // a lista corrigida fica no aparelho: fechar a aba, ou o celular fechar o app, não perde a leitura
  const [restored, setRestored] = useState(false);
  const [stored, setStored] = useState(true);
  const [dropping, setDropping] = useState(false);
  const kept = useRef(work);
  const known = useMemo(() => ({ groups: addons, products: existing.map((p) => p.name) }), [addons, existing]);
  const opened = useRef<string | null>(null);
  useEffect(() => {
    // uma vez só: a página se atualiza por baixo depois de gravar
    if (opened.current === storeSlug) return;
    opened.current = storeSlug;
    const w = openList(storeSlug, kind);
    if (!w) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- no servidor não há aparelho: só dá para saber depois de montar
    setWork(askShop(w, known));
    setStep("review");
    setRestored(true);
  }, [storeSlug, kind, known]);
  useEffect(() => {
    // a tela que acabou de abrir, ainda vazia, não apaga a que está guardada
    if (kept.current === work) return;
    kept.current = work;
    setStored(keepList(storeSlug, work));
  }, [work, storeSlug]);
  const some = hasWork(work);
  // guardada, a lista não se perde ao sair: só pergunta no meio da leitura ou se ela não coube no aparelho
  useUnsavedGuard(step === "reading" || (some && !stored && !pending), step === "reading" ? { message: LEAVE } : {});
  // o Voltar do celular em "Enviar mais uma página" volta para a lista
  useBackToClose(step === "pick" && some, () => (setState(null), setStep("review")));

  const change: Change = useCallback((fn) => (setState(null), setBack(null), setWork(fn)), []);
  const move: Move = (text, fn) => {
    // virou adicional: diz onde entrou, senão a pessoa só descobre no cartão do grupo
    const land = landedIn(work, fn(work));
    setState(null);
    setBack({ work, text: land ? `${text} ${land.text}` : text, group: land?.group });
    setWork(fn);
  };

  // o que salvar vai fazer com cada linha: a mesma regra do servidor
  const index = useMemo(() => nameIndex(existing), [existing]);
  const spots = useMemo(() => new Map(work.items.map((r) => [r.key, index.place(r)])), [work.items, index]);
  const found = [...spots.values()].flatMap((s) => s.match ?? []);
  const matched = useMemo(() => new Set([...spots.values()].flatMap((s) => s.match?.id ?? [])), [spots]);
  const loose = useMemo(() => looseAddons(existing.filter((p) => p.choice), work.groups.map(pricedGroup), matched), [existing, work.groups, matched]);
  const outNow = (p: LooseAddon) => work.loose[p.id] ?? p.marked;
  const out = loose.filter(outNow);
  /** o que a loja já tem e a lista não mexe: também pode receber um grupo */
  const others = useMemo(() => existing.filter((p) => !matched.has(p.id) && !loose.some((l) => l.id === p.id)), [existing, matched, loose]);

  const already = found.length;
  const creates = work.items.length - found.length;
  const room = maxProducts == null ? Infinity : Math.max(0, maxProducts - existing.length + out.length);
  const over = Math.max(0, creates - room);
  const info = useMemo(() => {
    const repeated = repeatedKeys([...spots.values()].map(placeKey));
    const notes = rowNotes(work, kind);
    return new Map(
      work.items.map((r): [string, RowInfo] => {
        const spot = spots.get(r.key)!;
        const issue = rowProblem(r) ?? (repeated.has(placeKey(spot)) ? "Nome repetido: troque um deles ou tire o que sobra" : null);
        return [r.key, { issue, note: notes.get(r.key), ...(issue ? { what: null } : priceChange(r, spot)), from: keepsFrom(r.priceType, spot.match?.priceType) }];
      }),
    );
  }, [work, spots, kind]);
  const priced = [...info.values()].filter((i) => i.was).length;
  const wrong = [...work.items.filter((r) => info.get(r.key)?.issue).map((r) => r.key), ...work.groups.filter((g) => groupState(work, g).issue).map((g) => g.key)];
  const sections = useMemo(() => groupRows(work.items, held, importSection(kind)), [work.items, held, kind]);
  const questions = askNow(work);
  const must = answerFirst(questions, wrong);

  /** abre e mostra a linha ou o grupo */
  const goTo = (key: string) => {
    const at = sections.find(([, list]) => list.some((r) => r.key === key));
    if (at) {
      setOpenSections((s) => new Set(s).add(normalize(at[0])));
      setEditing(key);
    } else setOpenGroups((s) => new Set(s).add(key));
    show(`[data-key="${CSS.escape(key)}"]`);
  };

  const addFiles = async (list: FileList | null) => {
    if (!list?.length) return;
    setState(null);
    setPreparing(true);
    const free = MAX_PHOTOS - files.length;
    const ready: PickedFile[] = [];
    for (const f of [...list].slice(0, Math.max(0, free))) {
      try {
        ready.push({ url: await prepareFile(f), name: f.name });
      } catch (e) {
        setState({ ok: false, message: failureMessage(e) });
      }
    }
    setFiles((p) => [...p, ...ready].slice(0, MAX_PHOTOS));
    if (list.length > free) setState({ ok: false, message: `Envie no máximo ${MAX_PHOTOS} arquivos por vez.` });
    setPreparing(false);
  };

  const read = async (from: Source) => {
    const stop = (text: string, photos = false) => {
      setStep("pick");
      if (!text) return;
      if (link) setTrouble({ text, photos });
      else setState({ ok: false, message: text });
    };
    if (offline()) return stop(OFFLINE);
    const ctrl = new AbortController();
    reading.current = ctrl;
    setState(null);
    setTrouble(null);
    setOpening("link" in from);
    setStage("link" in from ? "opening" : "reading");
    setStep("reading");
    let sent: string[];
    let photos: LinkPhoto[] = [];
    let short = false;
    if ("link" in from) {
      const page = await openLink(from.link, ctrl.signal);
      if (reading.current !== ctrl) return;
      if ("error" in page || !page.files.length) {
        reading.current = null;
        if ("error" in page) return stop(ctrl.signal.aborted ? "" : offline() ? OFFLINE : page.error);
        return stop(page.photos.length ? LINK_PHOTOS : LINK_EMPTY, page.photos.length > 0);
      }
      sent = page.files;
      photos = page.photos;
      short = Boolean(page.cut);
    } else sent = from.files;
    const r = await readMenu(
      sent,
      // outra página é conferida sozinha: as fotos de cada uma são numeradas do começo
      { signal: ctrl.signal, onStep: setStage, current: some ? { items: work.items, groups: work.groups } : undefined, session: some && !photos.length ? session.current : null, kept: work.kept, gone: work.gone, kind },
    ).catch(() => ({ error: FAIL }));
    // a tela já fechou: o rascunho não pode mudar depois
    if (reading.current !== ctrl) return;
    reading.current = null;
    if ("error" in r) return stop(r.error && offline() ? OFFLINE : r.error);
    if (!hasWork(r)) return stop("link" in from ? LINK_EMPTY : "text" in from ? TEXT_EMPTY : EMPTY, photos.length > 0);
    session.current = r.session;
    setWork((w) => askShop(withPics(takeReading(w, r, kind), w.items, photos), known));
    setFiles([]);
    setAddress(emptyLink);
    setPasted("");
    setBack(null);
    const more = r.items.length + r.groups.length > work.items.length + work.groups.length;
    setNotice(
      [
        some && !more && "Não achei nada novo nesse envio.",
        r.unread > 0 && `${r.unread === 1 ? "Uma parte não pôde ser lida" : `${r.unread} partes não puderam ser lidas`}.${link ? "" : ` Envie de novo só ${r.unread === 1 ? "ela" : "elas"}.`}`,
        (r.cut || short) && `A lista pode estar incompleta. ${link ? "Veja se falta algum item." : files.length > 1 || isPdfFile(files[0].url) ? "Envie de novo a última página, sozinha." : "Envie outra foto, só com o final."}`,
        !r.checked ? "Desta vez não deu para conferir tudo. Dê uma olhada nos preços." : r.guarded && "Fiquei em dúvida em vários itens. Dê uma olhada antes.",
      ]
        .filter(Boolean)
        .join(" ") || null,
    );
    setStep("review");
    window.scrollTo({ top: 0 });
  };

  const save = (answers: Answers = {}, sure = false) => {
    if (sending.current) return;
    sending.current = true;
    setHalt(null);
    setState(null);
    setBack(null);
    setRestored(false);
    start(async () => {
      let r: ImportState;
      try {
        for (;;) {
          r = await action(work.items, toAddons(work, answers, { remove: out.map((p) => p.id), ...(sure ? { sure } : {}) }));
          if (r?.code !== "ASK" || !r.ask?.length) break;
          const next = pendingAsks(work, answers, r.ask);
          answers = next.answers;
          if (next.rest.length) {
            r = { ...r, ask: next.rest };
            break;
          }
        }
      } catch (e) {
        r = { ok: false, message: failureMessage(e) };
      }
      sending.current = false;
      // mesmo que a pessoa já tenha saído da tela
      if (r?.ok) {
        forgetList(storeSlug);
        const photos = photosOf(work);
        if (photos.length) keepPhotos(storeSlug, photos);
        setPictured(photos.length > 0);
      }
      if (r?.code === "ASK" && r.ask?.length) return setHalt({ answers, ask: r.ask, of: r.ask.length });
      if (r?.code === "CONFIRM") return setHalt({ answers, text: r.message });
      setState(r);
      if (r?.code === "CHANGED") router.refresh();
      if (!r?.ok) return;
      setStep("done");
      setFiles([]);
      setWork(emptyWork());
      session.current = null;
      setNotice(null);
      setOpenSections(new Set());
      setOpenGroups(new Set());
      window.scrollTo({ top: 0 });
      router.refresh();
    });
  };
  const restart = () => {
    setDropping(false);
    setState(null);
    setNotice(null);
    setBack(null);
    session.current = null;
    setRestored(false);
    setWork(emptyWork());
    setStep("pick");
  };

  if (step === "done")
    return (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <Card className="max-w-xl">
          <CardBody className="grid justify-items-start gap-4">
            <h2 className="text-[22px] font-bold tracking-[-0.02em] text-ink">{kind === "food" ? "Cardápio preenchido" : "Catálogo preenchido"}</h2>
            <FormMessage state={state} />
            <div className="flex flex-wrap gap-2.5">
              <Link href="/painel/produtos" className={buttonClass("primary", "lg")}>
                Ver produtos
              </Link>
              <Button type="button" variant="secondary" size="lg" onClick={() => (setState(null), setStep("pick"))}>
                {link ? "Trazer outro link" : "Enviar mais"}
              </Button>
            </div>
            {!pictured && <p className="text-[13.5px] text-fg-2">A foto de cada produto você coloca depois, na edição do produto.</p>}
          </CardBody>
        </Card>
        {pictured && <LinkPhotos storeSlug={storeSlug} auto />}
      </div>
    );

  if (step === "reading") return <Progress stage={stage} link={opening} onCancel={() => reading.current?.abort()} />;

  if (step === "review") {
    const summary = photoSummary(work);
    const facts = [
      creates > 0 && (creates === 1 ? "1 item novo" : `${creates} itens novos`),
      already > 0 && `${already === 1 ? "1 já existe" : `${already} já existem`} (${priced === 0 ? "nenhum preço muda" : priced === 1 ? "1 preço muda" : `${priced} preços mudam`})`,
      out.length > 0 && (out.length === 1 ? "1 produto sai da loja porque virou adicional" : `${out.length} produtos saem da loja porque viraram adicionais`),
    ].filter(Boolean);
    const bar = (
      <>
        {state && <FormMessage state={state} />}
        {over > 0 && (
          <p className="px-1 text-[13px] text-danger">
            Seu plano permite {maxProducts} produtos: {over} {over === 1 ? "novo vai" : "novos vão"} ficar de fora.
          </p>
        )}
        {back && (
          <div role="status" className={`flex items-center justify-between gap-x-2 rounded-[14px] bg-sunken py-1 pl-3.5 pr-1 text-[13.5px] leading-snug text-ink ${back.group ? "flex-wrap" : ""}`}>
            <span className={`min-w-0 [overflow-wrap:anywhere] ${back.group ? "w-full pr-2.5 pt-2" : ""}`}>{back.text}</span>
            {back.group && (
              <button type="button" onClick={() => setGroupWindow({ group: back.group!, what: "items" })} className="-ml-3 inline-flex h-11 shrink-0 items-center rounded-full px-3 font-semibold underline underline-offset-2">
                Mudar os itens
              </button>
            )}
            <button type="button" onClick={() => (setWork(back.work), setBack(null))} className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full px-3 font-semibold">
              <RotateCcw className="size-4" /> Desfazer
            </button>
          </div>
        )}
        {must.length > 0 ? (
          <Button type="button" size="lg" variant="ink" onClick={() => show(must[0] === questions[0] ? "#duvidas" : `[data-q="${CSS.escape(must[0].id)}"]`)}>
            {must.length === 1 ? "Falta responder 1 dúvida: ver" : `Falta responder ${must.length} dúvidas: ver`}
          </Button>
        ) : wrong.length > 0 ? (
          <Button type="button" size="lg" variant="ink" onClick={() => goTo(wrong[0])}>
            {wrong.length === 1 ? "Falta corrigir 1: ver" : `Falta corrigir ${wrong.length}: ver`}
          </Button>
        ) : (
          <Button type="button" size="lg" onClick={() => save()} disabled={pending || !some}>
            {pending && <Loader2 className="size-4 animate-spin" />}
            {pending ? "Preenchendo…" : `Preencher meu ${catalogWord(kind)}`}
          </Button>
        )}
      </>
    );
    return (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-6">
        {restored && (
          <div className="lg:col-span-2">
            <DraftNotice show title="Lista recuperada" label="Continue de onde parou." onDiscard={() => setDropping(true)} />
          </div>
        )}
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-[24px] bg-card p-4 shadow-float lg:sticky lg:top-6 lg:order-2 lg:p-5">
          <div>
            <p className="flex items-center gap-1.5 text-[13.5px] font-semibold text-mint-deep">
              <Sparkles className="size-4" aria-hidden /> Pronto
            </p>
            <h2 data-summary className="mt-1 text-[22px] font-bold leading-[1.15] tracking-[-0.025em] text-ink">
              {summary}
            </h2>
            <p className="mt-1.5 text-[13.5px] leading-snug text-fg-2">{facts.length ? `${facts.join(" · ")}.` : null} Nada entra na loja antes do seu toque.</p>
          </div>
          {notice && (
            <p role="status" className="flex gap-2 rounded-[14px] bg-amber-soft p-3 text-[13.5px] leading-snug text-amber-deep">
              <AlertTriangle className="mt-px size-4 shrink-0" aria-hidden />
              {notice}
            </p>
          )}
          <div className="hidden gap-2.5 lg:grid">{bar}</div>
          <button type="button" onClick={() => (setState(null), setNotice(null), setStep("pick"))} disabled={pending} className="inline-flex min-h-11 items-center gap-1.5 justify-self-start text-[14px] font-semibold text-ink underline-offset-4 hover:underline">
            {link ? <Link2 className="size-[18px]" /> : <ImagePlus className="size-[18px]" />} {link ? "Trazer outro link" : "Enviar mais uma página"}
          </button>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:order-1">
          <Questions questions={questions} rows={work.items} onAnswer={(q, e, label) => {
              // "Vende sozinho": o item precisa de uma seção, e a do grupo não serve
              const at = e.to === "row" ? (work.groups.find((g) => g.key === e.group)?.choices.findIndex((c) => c.name === e.choice) ?? -1) : -1;
              if (e.to === "row" && at >= 0) return setGroupWindow({ group: e.group, what: "section", index: at });
              move(`Resposta: ${label}.`, (w) => answerQuestion(w, q, e));
            }} onItems={(q) => {
              const [group, ...next] = groupsOf(work, q);
              if (group) setGroupWindow({ group, what: "items", next, of: next.length + 1 });
            }} disabled={pending} />
          <LooseList list={loose} on={outNow} onMark={(ids, on) => change((w) => ({ ...w, loose: { ...w.loose, ...Object.fromEntries(ids.map((id) => [id, on])) } }))} disabled={pending} />
          <GroupCards
            work={work}
            shop={others}
            open={openGroups}
            onOpen={(key, on) =>
              setOpenGroups((s) => {
                const n = new Set(s);
                if (on) n.add(key);
                else n.delete(key);
                return n;
              })
            }
            win={groupWindow}
            onWin={setGroupWindow}
            onChange={change}
            onMove={move}
            disabled={pending}
          />
          {sections.length > 0 && (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5">
              <div className="px-1">
                <h2 className="text-[20px] font-bold tracking-[-0.02em] text-ink">Itens</h2>
                <p className="text-[13.5px] text-fg-2">Se quiser conferir, abra a seção e toque no item.</p>
              </div>
              {sections.map(([name, list]) => (
                <Section
                  // a chave é a primeira linha: mudar o nome da seção não fecha nem perde o foco
                  key={list[0].key}
                  name={name}
                  rows={list}
                  work={work}
                  info={info}
                  open={openSections.has(normalize(name))}
                  onToggle={() =>
                    setOpenSections((s) => {
                      const n = new Set(s);
                      if (!n.delete(normalize(name))) n.add(normalize(name));
                      return n;
                    })
                  }
                  editing={editing}
                  onEdit={setEditing}
                  onHold={(h) => {
                    // saiu da linha: se ela mudou de seção, abre a seção nova junto
                    const r = !h && held && work.items.find((x) => x.key === held.key);
                    if (r) setOpenSections((s) => new Set(s).add(normalize(r.section)));
                    setHeld((cur) => (h && cur?.key === h.key ? cur : h));
                  }}
                  onRename={(to) => {
                    setOpenSections((s) => new Set(s).add(normalize(to)));
                    change((w) => renameSection(w, name, to));
                  }}
                  onChange={change}
                  onMove={move}
                  disabled={pending}
                />
              ))}
            </div>
          )}
        </div>
        <div data-save-bar className="sticky bottom-[calc(72px+env(safe-area-inset-bottom))] z-20 grid grid-cols-[minmax(0,1fr)] gap-2 rounded-[24px] bg-card p-2.5 shadow-pop lg:hidden">
          {bar}
        </div>
        {halt && "ask" in halt && (
          <GroupAsk
            key={halt.ask[0].key}
            ask={halt.ask[0]}
            // dois grupos de mesmo nome na lista: diz de qual é a pergunta
            label={work.groups.filter((g) => g.key === halt.ask[0].key).map((g) => groupLabel(work, g))[0]}
            at={halt.of - halt.ask.length + 1}
            of={halt.of}
            onClose={() => setHalt(null)}
            onAnswer={(to) => {
              const [q, ...others] = halt.ask;
              const { answers, rest } = pendingAsks(work, { ...halt.answers, [q.key]: to === "new" ? { into: "new" } : { into: q.id, rev: q.rev } }, others);
              if (rest.length) setHalt({ ...halt, answers, ask: rest });
              else save(answers);
            }}
          />
        )}
        {dropping && <AskWindow title={`Jogar fora ${work.items.length ? (work.items.length === 1 ? "o item lido" : `os ${work.items.length} itens lidos`) : "a lista"}?`} text="O que foi lido e corrigido se perde. A loja não muda." yes="Jogar fora" onAnswer={(yes) => (yes ? restart() : setDropping(false))} />}
        {halt && "text" in halt && <AskWindow text={halt.text} yes="Sim, pode mudar" {...sureText(halt.text)} onAnswer={(yes) => (yes ? save(halt.answers, true) : setHalt(null))} />}
      </div>
    );
  }

  const top = (
    <>
      {some && (
        <div className={`flex flex-wrap items-center justify-between gap-2 rounded-[14px] px-3.5 py-2 text-[13.5px] text-fg-2 ${link ? "bg-card shadow-float" : "bg-sunken"}`}>
          <span>{photoSummary(work)} esperando você. O que enviar agora entra na mesma lista.</span>
          <button type="button" onClick={() => (setState(null), setStep("review"))} className="min-h-11 font-semibold text-ink underline underline-offset-2">
            Voltar para a lista
          </button>
        </div>
      )}
      {state && <FormMessage state={state} />}
    </>
  );
  if (link)
    return (
      <LinkStart draft={address} onDraft={setAddress} trouble={trouble} text={pasted} onText={setPasted} onLink={(url) => read({ link: url })} onPaste={() => read({ files: [textFile(pasted)], text: true })} kind={kind}>
        {top}
      </LinkStart>
    );
  return (
    <Pick files={files} preparing={preparing} onFiles={addFiles} onRemove={(i) => setFiles((p) => p.filter((_, k) => k !== i))} onRead={() => read({ files: files.map((f) => f.url) })} kind={kind}>
      {top}
    </Pick>
  );
}
