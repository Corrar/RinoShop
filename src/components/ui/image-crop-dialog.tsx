"use client";

/* eslint-disable @next/next/no-img-element */
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, Minus, Plus, X } from "lucide-react";
import { CROP_PRESETS, MAX_ZOOM, clampCrop, frameOf, imageBox, zoomFloor, zoomTo, type CropKind, type CropState, type Fill, type Size } from "@/lib/image-crop";
import { renderFramed } from "@/lib/image-render";
import { cn } from "@/lib/utils";

const TITLES: Record<CropKind, string> = { square: "Enquadrar a logo", wide: "Enquadrar a capa", banner: "Enquadrar o banner" };

/**
 * Janela de recorte: a moldura tem o formato do lugar onde a imagem aparece; o lojista arrasta a
 * foto e ajusta o zoom. "Usar foto" devolve só o que está na moldura, já no tamanho final.
 */
export function ImageCropDialog({
  src,
  sourceType,
  kind,
  initial,
  fill: fillProp,
  onCancel,
  onDone,
}: {
  /** endereço local da foto escolhida (quem abre a janela cria e solta) */
  src: string;
  /** tipo do arquivo original: decide o formato reserva quando o navegador não gera WebP */
  sourceType: string;
  kind: CropKind;
  /** enquadramento sugerido (pela IA ou pelo plano B) de onde começar */
  initial?: CropState;
  /** como completar a faixa que sobra ao afastar; padrão: nada na logo, foto desfocada no resto */
  fill?: Fill;
  onCancel: () => void;
  onDone: (image: Blob) => void;
}) {
  const preset = CROP_PRESETS[kind];
  const round = preset.round;
  const fill: Fill = fillProp ?? (kind === "square" ? { kind: "none" } : { kind: "blur" });
  const frame = useMemo(() => frameOf(kind), [kind]);
  const [img, setImg] = useState<Size | null>(null);
  const [failed, setFailed] = useState(false);
  const [state, setState] = useState<CropState>({ zoom: 1, x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  /** dedos/mouse apoiados na moldura: um arrasta, dois fazem pinça */
  const pointers = useRef(new Map<number, { x: number; y: number }>());

  // ao abrir: foco na foto, página parada atrás; ao fechar: foco volta para onde estava ("Trocar")
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    frameRef.current?.focus();
    return () => {
      document.body.style.overflow = prev;
      opener?.focus();
    };
  }, []);

  // Esc fecha; Tab não sai da janela (o formulário atrás não recebe foco)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onCancel();
      if (e.key !== "Tab" || !dialogRef.current) return;
      const els = [...dialogRef.current.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled]),[tabindex="0"]')];
      if (!els.length) return;
      const first = els[0];
      const last = els[els.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      } else if (!dialogRef.current.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onCancel, busy]);

  const move = (dx: number, dy: number) => img && !busy && setState((s) => clampCrop(img, frame, { ...s, x: s.x + dx, y: s.y + dy }, round));
  const zoom = (to: (z: number) => number) => img && !busy && setState((s) => zoomTo(img, frame, s, to(s.zoom), round));
  const floor = img ? zoomFloor(img, frame, round) : 1;

  // roda do mouse: ouvinte nativo, porque o do React é passivo e a página rolaria junto
  const zoomRef = useRef(zoom);
  useEffect(() => {
    zoomRef.current = zoom;
  });
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomRef.current((z) => z * (e.deltaY < 0 ? 1.08 : 1 / 1.08));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);
  /** pixels da tela → unidades da moldura */
  const unit = () => frame.w / (frameRef.current?.getBoundingClientRect().width || frame.w);

  function onPointerDown(e: React.PointerEvent) {
    if (!img || busy) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }
  function onPointerMove(e: React.PointerEvent) {
    const prev = pointers.current.get(e.pointerId);
    if (!prev || !img) return;
    const now = { x: e.clientX, y: e.clientY };
    if (pointers.current.size === 2) {
      // pinça: a distância entre os dois dedos vira zoom
      const other = [...pointers.current.entries()].find(([id]) => id !== e.pointerId)![1];
      const before = Math.hypot(prev.x - other.x, prev.y - other.y);
      const after = Math.hypot(now.x - other.x, now.y - other.y);
      if (before > 0) zoom((z) => z * (after / before));
    } else {
      const k = unit();
      move((now.x - prev.x) * k, (now.y - prev.y) * k);
    }
    pointers.current.set(e.pointerId, now);
  }
  function onPointerUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
  }
  function onKeyDown(e: React.KeyboardEvent) {
    const step = e.shiftKey ? 100 : 25;
    const keys: Record<string, () => void> = {
      ArrowLeft: () => move(-step, 0),
      ArrowRight: () => move(step, 0),
      ArrowUp: () => move(0, -step),
      ArrowDown: () => move(0, step),
      "+": () => zoom((z) => z + 0.1),
      "=": () => zoom((z) => z + 0.1),
      "-": () => zoom((z) => z - 0.1),
    };
    if (!keys[e.key]) return;
    e.preventDefault();
    keys[e.key]();
  }

  async function confirm() {
    const el = imgRef.current;
    if (!img || !el || busy) return;
    setBusy(true);
    try {
      onDone(await renderFramed(el, img, kind, state, fill, sourceType));
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  // posição da foto em % da moldura (mesma conta do recorte: o que se vê é o que sai)
  const box = img ? imageBox(img, frame, state) : null;
  const style = box ? { width: `${box.width}%`, left: `${box.left}%`, top: `${box.top}%` } : { width: "100%", left: 0, top: 0, opacity: 0 };
  const safe = preset.safe;

  return createPortal(
    // o portal ainda faz parte do formulário para o React: sem parar aqui, mexer no zoom marcaria
    // o formulário da loja como alterado
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center bg-black/55 backdrop-blur-[2px] sm:items-center sm:p-6"
      onInput={(e) => e.stopPropagation()}
      onChange={(e) => e.stopPropagation()}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={TITLES[kind]}
        className="flex max-h-[96dvh] w-full max-w-[520px] flex-col overflow-hidden rounded-t-[28px] bg-bg shadow-2xl sm:rounded-[28px]"
      >
        <header className="flex items-start gap-3 px-5 pb-3 pt-5 sm:px-6">
          <div className="min-w-0 flex-1">
            <h2 className="text-[20px] font-semibold leading-tight tracking-[-0.02em] text-ink">{TITLES[kind]}</h2>
            <p className="mt-1 text-[13.5px] leading-snug text-fg-2">
              Arraste a foto para escolher o que aparece. Use o zoom para aproximar.
              {safe && " Deixe o mais importante dentro do tracejado."}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="Fechar sem usar a foto"
            className="grid size-10 shrink-0 place-items-center rounded-full border-[1.5px] border-line-2 text-ink transition-colors hover:border-ink"
          >
            <X className="size-5" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 sm:px-6">
          <div
            ref={frameRef}
            tabIndex={0}
            role="group"
            aria-label="Área da foto. Setas movem; mais e menos mudam o zoom."
            data-crop-frame
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onKeyDown={onKeyDown}
            className="relative w-full cursor-grab touch-none select-none overflow-hidden rounded-[18px] bg-[#111] outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 active:cursor-grabbing"
            style={{ aspectRatio: String(preset.aspect), background: fill.kind === "color" ? fill.color : undefined }}
          >
            {/* fundo que completa a faixa ao afastar: a própria foto desfocada (como sai no arquivo) */}
            {fill.kind === "blur" && img && state.zoom < 1 && (
              <img aria-hidden src={src} alt="" className="pointer-events-none absolute inset-0 size-full scale-110 object-cover blur-xl brightness-[.88]" />
            )}
            {failed && !img ? (
              <p className="absolute inset-0 grid place-items-center p-6 text-center text-[14px] text-white/80">
                Não foi possível abrir esta imagem. Tente outra foto (JPG ou PNG).
              </p>
            ) : (
              <img
                ref={imgRef}
                src={src}
                alt=""
                draggable={false}
                onLoad={(e) => {
                  const size = { w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight };
                  setImg(size);
                  if (initial) setState(clampCrop(size, frame, initial, round));
                }}
                onError={() => setFailed(true)}
                className="pointer-events-none absolute max-w-none"
                style={style}
              />
            )}
            {/* guia redonda: a logo aparece em círculo no app; o que fica fora escurece */}
            {preset.round && img && (
              <span aria-hidden className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_999px_rgba(0,0,0,.45)] ring-1 ring-white/70" />
            )}
            {/* guia: o que aparece em todas as telas (fora dela, alguma tela corta) */}
            {safe && img && (
              <span
                aria-hidden
                className="pointer-events-none absolute border-2 border-dashed border-white/90 shadow-[0_0_0_1px_rgba(0,0,0,.25)]"
                style={{ width: `${safe.w * 100}%`, height: `${safe.h * 100}%`, left: `${((1 - safe.w) / 2) * 100}%`, top: `${((1 - safe.h) / 2) * 100}%` }}
              >
                <span className="absolute left-1.5 top-1.5 rounded-full bg-black/60 px-2 py-0.5 text-[11.5px] font-medium text-white">{safe.label}</span>
              </span>
            )}
            {!img && !failed && (
              <span className="absolute inset-0 grid place-items-center">
                <Loader2 className="size-6 animate-spin text-white/80" />
              </span>
            )}
          </div>

          <div className="mt-4 flex items-center gap-3">
            <button
              type="button"
              onClick={() => zoom((z) => z - 0.25)}
              disabled={!img || state.zoom <= floor + 1e-6}
              aria-label="Afastar"
              className="grid size-11 shrink-0 place-items-center rounded-full border-[1.5px] border-line-2 text-ink disabled:opacity-40"
            >
              <Minus className="size-5" />
            </button>
            <input
              type="range"
              min={floor}
              max={MAX_ZOOM}
              step={0.01}
              value={state.zoom}
              disabled={!img}
              onChange={(e) => zoom(() => Number(e.target.value))}
              aria-label="Zoom"
              className="h-11 min-w-0 flex-1 accent-[var(--color-ink)]"
            />
            <button
              type="button"
              onClick={() => zoom((z) => z + 0.25)}
              disabled={!img || state.zoom >= MAX_ZOOM}
              aria-label="Aproximar"
              className="grid size-11 shrink-0 place-items-center rounded-full border-[1.5px] border-line-2 text-ink disabled:opacity-40"
            >
              <Plus className="size-5" />
            </button>
          </div>
          {failed && img && <p className="mt-2 text-[13px] text-danger">Não foi possível preparar a imagem. Tente de novo ou escolha outra foto.</p>}
        </div>

        <footer className="flex gap-2.5 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 sm:px-6">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="h-12 flex-1 rounded-full border-[1.5px] border-ink text-[15px] font-semibold text-ink transition-colors hover:bg-sunken/60"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={confirm}
            disabled={!img || busy}
            className={cn(
              "inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-ink text-[15px] font-semibold text-white transition-opacity hover:opacity-90",
              (!img || busy) && "opacity-60",
            )}
          >
            {busy && <Loader2 className="size-4 animate-spin" />}
            Usar foto
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
