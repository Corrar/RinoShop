"use client";

import { useCity } from "./city-context";
import { SERVED_CITIES_TEXT, servedCityBySlug } from "@/lib/served-cities";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronRight, Loader2, LocateFixed, MapPin, PenLine, TriangleAlert, X } from "lucide-react";
import type { SavedAddressView } from "@/lib/saved-addresses";
import { inUseSaved } from "@/lib/address-sync";
import { pickMyAddress, saveMyAddress } from "@/app/(site)/perfil/address-actions";
import { useAccountId } from "./account-context";
import { saveCityCookie } from "./city-cookie";
import { rememberPosition } from "./store-distance";
import { isNewVersionError, reloadForNewVersion } from "@/lib/safe-action";
import { nearestServedCity } from "@/lib/store-location";
import { MapsPin } from "@/components/brand/maps-pin";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { useLocalStore } from "./cart/local-store";
import { customerStore } from "./cart/cart-storage";
import { addressMetaStore, addressStore, clearAddress, EMPTY_ADDRESS, formatAddress, saveAddress, shortAddress, type AddressParts } from "./address-store";

const LABELS = ["Casa", "Trabalho"] as const;
const partsOf = (a: SavedAddressView): AddressParts => ({ street: a.street, number: a.number, neighborhood: a.neighborhood, reference: a.reference });

type Reverse = { street: string; number: string; neighborhood: string; city: string; state: string; inArea: boolean };

/**
 * "Endereço de entrega" no painel "Onde você está?": usar a localização do aparelho
 * (GPS → rua, número e bairro), ver/editar o endereço salvo ou digitar um. Ao salvar,
 * a sacola já abre com o endereço preenchido.
 * `adding`: só o que cria um endereço novo (o em uso não aparece, para ninguém editar um achando que soma outro).
 */
export function AddressSection({ onSaved, adding }: { onSaved: () => void; adding?: boolean }) {
  const city = useCity();
  const router = useRouter();
  const userId = useAccountId();
  const customer = useLocalStore(customerStore);
  const parts = useLocalStore(addressStore);
  const meta = useLocalStore(addressMetaStore);
  // endereços da conta (só com login); null = ainda carregando
  const [list, setList] = useState<SavedAddressView[] | null>(null);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    fetch("/api/enderecos", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ addresses: SavedAddressView[] }>) : { addresses: [] }))
      .then((d) => alive && setList(d.addresses))
      .catch(() => alive && setList([]));
    return () => {
      alive = false;
    };
  }, [userId]);
  const [mode, setMode] = useState<"idle" | "locating" | "form">("idle");
  const [draft, setDraft] = useState<AddressParts>(EMPTY_ADDRESS);
  const [noNumber, setNoNumber] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // id do endereço da conta que o formulário edita; só "Editar" preenche (GPS e novo criam outro)
  const [editId, setEditId] = useState("");
  // cidade do app onde o GPS achou a pessoa: o endereço é de lá, e a vitrine passa a ser a de lá
  const [gpsCity, setGpsCity] = useState<string | null>(null);

  // busca do GPS que ainda vale: quem digitou, cancelou ou escolheu outro não perde nada com a resposta atrasada
  const locateId = useRef(0);
  const dropLocate = () => {
    locateId.current++;
  };

  const saved = customer.address.trim();
  // partes guardadas valem se ainda batem com o texto da sacola (pode ter sido editado lá)
  const same = Boolean(parts.street) && formatAddress(parts) === saved;
  const inUse = list && saved ? inUseSaved(list, same ? parts : { street: saved, number: "" }, meta.savedId) : null;

  function openForm(initial: AddressParts, message: string | null = null, sn = false, name = "", id = "", gps: string | null = null) {
    setGpsCity(gps);
    setDraft(initial);
    setLabel(name);
    setEditId(id);
    setNoNumber(sn);
    setNote(message);
    setError(null);
    setMode("form");
  }

  function edit() {
    dropLocate();
    openForm(same ? parts : { ...EMPTY_ADDRESS, street: saved, reference: customer.reference }, null, same && !parts.number, inUse?.label ?? "", inUse?.id ?? "");
  }

  /** Toque num endereço da conta: passa a ser o do aparelho (e troca a vitrine se for de outra cidade) */
  function choose(a: SavedAddressView) {
    dropLocate();
    saveAddress(partsOf(a), userId, a.city);
    addressMetaStore.set((m) => ({ ...m, owner: userId ?? "", savedId: a.id }));
    void pickMyAddress(a.id).catch(() => {});
    if (a.city !== city.slug && servedCityBySlug(a.city)) {
      saveCityCookie(a.city);
      router.refresh();
    }
    toast.success(`Entregar em ${a.label}.`);
    onSaved();
  }

  function locate() {
    if (!("geolocation" in navigator)) {
      setError("Este aparelho não informa a localização. Digite o endereço.");
      return;
    }
    const run = ++locateId.current;
    const late = () => run !== locateId.current;
    setError(null);
    setMode("locating");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude: lat, longitude: lng } = pos.coords;
          // a pessoa acabou de dar a posição: os cartões passam a mostrar a distância das lojas
          rememberPosition(lat, lng);
          if (late()) return;
          const res = await fetch(`/api/geo/reverse?lat=${lat.toFixed(6)}&lng=${lng.toFixed(6)}`);
          const data = (await res.json().catch(() => null)) as { address?: Reverse | null; error?: string } | null;
          if (late()) return;
          if (!res.ok) {
            setMode("idle");
            setError(data?.error ?? "Não deu para achar o endereço agora. Tente de novo ou digite.");
            return;
          }
          const a = data?.address;
          const here = nearestServedCity(lat, lng);
          const moved = here && here.slug !== city.slug ? `Você está em ${here.name}: ao salvar, mostramos as lojas de lá.` : "";
          if (!a || !a.street) {
            openForm({ ...EMPTY_ADDRESS, neighborhood: a?.neighborhood ?? "" }, `Achamos você, mas não o nome da rua. Complete abaixo.${moved ? ` ${moved}` : ""}`, false, "", "", here?.slug ?? null);
            return;
          }
          const where = [a.city, a.state].filter(Boolean).join("/");
          openForm(
            { street: a.street, number: a.number, neighborhood: a.neighborhood, reference: "" },
            a.inArea
              ? [a.number ? "" : "Confira o número da casa: o mapa nem sempre sabe.", moved].filter(Boolean).join(" ") || null
              : `Você parece estar em ${where || "outra cidade"}. Por enquanto as lojas entregam só em ${SERVED_CITIES_TEXT}.`,
            false,
            "",
            "",
            here?.slug ?? null,
          );
        } catch {
          if (late()) return;
          setMode("idle");
          setError("Sem conexão para achar o endereço. Tente de novo ou digite.");
        }
      },
      (err) => {
        if (late()) return;
        setMode("idle");
        setError(
          err.code === err.PERMISSION_DENIED
            ? "Sem permissão para usar a localização. Libere nas configurações do navegador ou digite o endereço."
            : "Não deu para achar sua localização agora. Tente de novo ou digite o endereço.",
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const a = { ...draft, number: noNumber ? "" : draft.number };
    if (!a.street.trim()) return setError("Informe a rua.");
    if (!noNumber && !a.number.trim()) return setError("Informe o número ou marque “Sem número”.");
    const slug = gpsCity ?? city.slug;
    saveAddress(a, userId, slug);
    if (slug !== city.slug) {
      saveCityCookie(slug);
      router.refresh();
    }
    if (userId) {
      // logado: vai também para a conta (editar um da lista atualiza o mesmo)
      setBusy(true);
      try {
        const res = await saveMyAddress({ ...a, label: label.trim(), city: slug }, editId || undefined);
        if (res.ok) addressMetaStore.set((m) => ({ ...m, owner: userId, savedId: res.address.id }));
        else {
          addressMetaStore.set((m) => ({ ...m, owner: userId, savedId: "" }));
          toast.error(`${res.message} O endereço ficou só neste aparelho.`);
          setMode("idle");
          return onSaved();
        }
      } catch (e) {
        // no aparelho já está salvo; com versão nova no ar, só recarregar resolve
        if (isNewVersionError(e)) reloadForNewVersion();
        else toast.error("Não deu para salvar na sua conta agora. O endereço ficou só neste aparelho.");
        setMode("idle");
        return onSaved();
      } finally {
        setBusy(false);
      }
    } else addressMetaStore.set((m) => ({ ...m, owner: "", savedId: "" }));
    setMode("idle");
    toast.success("Endereço salvo. A sacola já vem preenchida.");
    onSaved();
  }

  if (mode === "form") {
    const set = (k: keyof AddressParts) => (e: React.ChangeEvent<HTMLInputElement>) => setDraft((d) => ({ ...d, [k]: e.target.value }));
    return (
      <form onSubmit={submit} className="grid shrink-0 gap-3 rounded-[20px] sm:rounded-[22px] bg-sunken/60 p-3 sm:p-3.5" noValidate>
        <div className="flex items-center justify-between gap-3 px-0.5">
          <b className="text-[14px] sm:text-[15px] font-semibold text-ink">Endereço de entrega</b>
          <button
            type="button"
            onClick={() => {
              dropLocate();
              setMode("idle");
            }}
            className="hit relative text-[12.5px] sm:text-[13px] font-medium text-fg-2 hover:text-ink"
          >
            Cancelar
          </button>
        </div>
        {note && (
          <p className="flex items-start gap-2 rounded-[14px] bg-amber/15 px-3 py-2.5 text-[12px] sm:text-[12.5px] leading-snug text-ink">
            <TriangleAlert className="mt-px size-4 shrink-0 text-amber" />
            {note}
          </p>
        )}
        <Input label="Rua" value={draft.street} onChange={set("street")} autoComplete="address-line1" placeholder="Ex.: Rua Tiradentes" />
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
          <Input
            label="Número"
            value={noNumber ? "" : draft.number}
            onChange={set("number")}
            inputMode="numeric"
            disabled={noNumber}
            autoFocus={Boolean(draft.street) && !draft.number && !noNumber}
            placeholder={noNumber ? "s/n" : "88"}
          />
          <label className="flex h-11 cursor-pointer select-none items-center gap-2 rounded-[14px] bg-card px-3 text-[13px] font-medium text-ink">
            <input type="checkbox" aria-label="Sem número" checked={noNumber} onChange={(e) => setNoNumber(e.target.checked)} className="size-4 accent-ink" />
            Sem número
          </label>
        </div>
        <Input label="Bairro" value={draft.neighborhood} onChange={set("neighborhood")} placeholder="Ex.: Centro" />
        <Input
          label="Complemento / referência"
          optional
          value={draft.reference}
          onChange={set("reference")}
          placeholder="Ex.: casa azul, próximo à praça"
        />
        {userId && <LabelPicker value={label} onChange={setLabel} />}
        {error && <p className="px-0.5 text-[12px] sm:text-[12.5px] text-danger">{error}</p>}
        <button
          type="submit"
          disabled={busy}
          className="mt-1 inline-flex h-11 sm:h-12 items-center justify-center gap-2 rounded-full bg-ink text-[14.5px] sm:text-[15px] font-semibold text-on-ink transition-transform active:scale-[.98] disabled:opacity-70"
        >
          {busy && <Loader2 className="size-4 animate-spin" />}
          Salvar endereço
        </button>
      </form>
    );
  }

  return (
    <section aria-label="Endereço de entrega" className="grid grid-cols-[minmax(0,1fr)] shrink-0 gap-2">
      {!adding && userId && list && list.length > 0 && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
          <h3 className="px-1 text-[12.5px] sm:text-[13px] font-semibold text-fg-2">Seus endereços</h3>
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
            {list.map((a) => {
              const current = a.id === inUse?.id;
              return (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => choose(a)}
                    aria-current={current || undefined}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-[18px] px-3 py-2 sm:py-2.5 text-left transition-colors",
                      current ? "bg-card shadow-float ring-[1.5px] ring-ink" : "bg-sunken/60 hover:bg-hover",
                    )}
                  >
                    <span className={cn("grid size-9 shrink-0 place-items-center rounded-full", current ? "bg-ink text-on-ink" : "bg-card text-fg-2")}>
                      {current ? <Check className="size-[17px]" /> : <MapPin className="size-[17px]" />}
                    </span>
                    <span className="grid min-w-0 flex-1 leading-tight">
                      <b className="truncate text-[14px] sm:text-[14.5px] font-semibold text-ink">{a.label}</b>
                      <small className="truncate text-[12px] text-fg-2">
                        {shortAddress(formatAddress(a))}
                        {a.city !== city.slug ? ` · ${servedCityBySlug(a.city)?.name ?? ""}` : ""}
                      </small>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {!adding && <h3 className="px-1 text-[12.5px] sm:text-[13px] font-semibold text-fg-2">Endereço de entrega</h3>}

      <button
        type="button"
        onClick={locate}
        disabled={mode === "locating"}
        className="flex h-12 sm:h-14 w-full items-center gap-3 rounded-[18px] bg-coral-soft px-3 text-left transition-colors hover:brightness-[.98] disabled:opacity-80"
      >
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-coral text-white">
          {mode === "locating" ? <Loader2 className="size-[17px] animate-spin" /> : <LocateFixed className="size-[17px]" />}
        </span>
        <span className="grid min-w-0 flex-1 leading-tight">
          <b className="text-[14px] sm:text-[15px] font-semibold text-ink">{mode === "locating" ? "Procurando você…" : "Usar minha localização"}</b>
          <small className="truncate text-[12px] text-fg-2">Preenche rua, número e bairro pelo GPS</small>
        </span>
        <ChevronRight className="size-4 shrink-0 text-fg-2" />
      </button>

      {saved && !adding ? (
        <div className="flex items-center gap-3 rounded-[18px] bg-card px-3 py-2 sm:py-2.5 shadow-float">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sunken">
            <MapsPin className="h-[18px] w-auto" />
          </span>
          <span className="grid min-w-0 flex-1 leading-tight">
            <b className="truncate text-[14px] sm:text-[14.5px] font-semibold text-ink">{shortAddress(saved)}</b>
            <small className="truncate text-[12px] text-fg-2">
              {[saved.split(" — ")[1], customer.reference].filter(Boolean).join(" · ") || `${city.name}, ${city.uf}`}
            </small>
          </span>
          <button
            type="button"
            onClick={edit}
            className="hit relative h-8 shrink-0 rounded-full bg-sunken px-3 text-[12px] sm:text-[12.5px] font-semibold text-ink transition-colors hover:bg-raised"
          >
            Editar
          </button>
          <button
            type="button"
            onClick={() => {
              clearAddress(userId);
              toast(inUse ? "Endereço removido deste aparelho. Ele continua na sua conta." : "Endereço removido.");
            }}
            aria-label="Remover endereço"
            className="hit relative grid size-8 shrink-0 place-items-center rounded-full text-fg-3 transition-colors hover:bg-hover hover:text-ink"
          >
            <X className="size-4" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            dropLocate();
            openForm(EMPTY_ADDRESS);
          }}
          className="flex h-11 sm:h-12 w-full items-center gap-3 rounded-[18px] px-3 text-left transition-colors hover:bg-hover"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sunken text-fg-2">
            <PenLine className="size-[16px]" />
          </span>
          <span className="flex-1 text-[14px] sm:text-[14.5px] font-medium text-ink">Digitar endereço</span>
          <ChevronRight className="size-4 shrink-0 text-fg-3" />
        </button>
      )}

      {error && (
        <p role="alert" className="flex items-start gap-2 px-1 text-[12px] sm:text-[12.5px] leading-snug text-danger">
          <MapPin className="mt-px size-3.5 shrink-0" />
          {error}
        </p>
      )}
    </section>
  );
}

/** Apelido do endereço na conta: Casa, Trabalho ou um nome livre (até 20) */
function LabelPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const custom = value !== "" && !(LABELS as readonly string[]).includes(value);
  const [other, setOther] = useState(custom);
  return (
    <div className="grid gap-1.5">
      <span className="px-0.5 text-[12px] sm:text-[12.5px] font-semibold text-ink">Nome do endereço</span>
      <div className="flex flex-wrap gap-2 sm:gap-1.5">
        {LABELS.map((l) => (
          <button
            key={l}
            type="button"
            aria-pressed={!other && value === l}
            onClick={() => {
              setOther(false);
              onChange(l);
            }}
            className={cn(
              "hit relative h-9 rounded-full px-3.5 text-[13px] font-semibold transition-colors",
              !other && value === l ? "bg-ink text-on-ink" : "bg-card text-fg-2 hover:text-ink",
            )}
          >
            {l}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={other}
          onClick={() => {
            setOther(true);
            if (!custom) onChange("");
          }}
          className={cn("hit relative h-9 rounded-full px-3.5 text-[13px] font-semibold transition-colors", other ? "bg-ink text-on-ink" : "bg-card text-fg-2 hover:text-ink")}
        >
          Outro
        </button>
      </div>
      {other && <Input label="Como chamar" value={value} maxLength={20} onChange={(e) => onChange(e.target.value.slice(0, 20))} placeholder="Ex.: Casa da mãe" />}
    </div>
  );
}

function Input({
  label,
  optional,
  className,
  ...props
}: React.ComponentProps<"input"> & { label: string; optional?: boolean }) {
  return (
    <label className="grid gap-1.5">
      <span className="flex items-center gap-2 px-0.5 text-[12px] sm:text-[12.5px] font-semibold text-ink">
        {label}
        {optional && <span className="rounded-full border border-line-2 px-1.5 text-[10.5px] font-medium text-fg-2">opcional</span>}
      </span>
      <input
        {...props}
        className={cn(
          "h-11 w-full min-w-0 rounded-[14px] border border-transparent bg-card px-3.5 text-[15px] text-ink outline-none placeholder:text-fg-3",
          "focus:border-ink focus:ring-4 focus:ring-ink/[.06] disabled:opacity-60",
          className,
        )}
      />
    </label>
  );
}
