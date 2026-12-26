/* eslint-disable @next/next/no-img-element */
import "server-only";
import type { ReactElement } from "react";
import QRCode from "qrcode";
import sharp from "sharp";
import { brandLogoPng, clip, INK, pngResponse, RED, remoteImage, remotePng } from "./og";
import { QR_HOLE, qrSvg, storeMark } from "./store-qr";
import { KIT_PIECES, cardDisplayUrl, cardUrl, fitFont, kitCopy, kitDisplayUrl, kitFilename, kitUrl, reviewUrl, type KitCardCopy, type KitPiece } from "./promo-kit";
import { initials, readableOn } from "./utils";
import type { StoreKind } from "./verticals";

/**
 * As peças do kit de divulgação, geradas na hora com o nome, a cor e o logo da loja:
 * cartaz A4 para imprimir e imagem para status/stories. O QR code leva à loja com a
 * origem "qr", para o painel contar as visitas.
 */
export type KitStore = { name: string; slug: string; brandColor: string; logoUrl: string | null; kind: StoreKind; /** só vende veículos: não fala em pedido */ garage?: boolean; /** sob consulta e sem produtos: o cliente manda a lista */ onRequest?: boolean; /** cartão fidelidade ligado (só para o cartaz dele) */ card?: KitCardCopy & { goal: number; color: string }; /** código do QR de avaliação (só para o cartaz dele) */ reviewCode?: string };

const validColor = (c: string) => (/^#[0-9a-f]{6}$/i.test(c) ? c : RED);

/** margem branca em volta do código, em módulos (a "zona de silêncio" que o leitor precisa) */
const QR_MARGIN = 2;

/**
 * QR code em PNG no tamanho exato em que será desenhado: cada módulo ocupa um número inteiro
 * de pixels (sem reamostragem, as bordas ficam nítidas e a leitura é mais fácil).
 * Preto no branco, correção de erro média. `px` é o maior lado permitido.
 */
async function qrPng(url: string, px: number): Promise<{ src: string; size: number }> {
  const modules = QRCode.create(url, { errorCorrectionLevel: "M" }).modules.size + QR_MARGIN * 2;
  const scale = Math.max(1, Math.floor(px / modules));
  const size = scale * modules;
  const src = await QRCode.toDataURL(url, { width: size, margin: QR_MARGIN, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#FFFFFF" } });
  return { src, size };
}

function Logo({ src, name, size, color, onColor }: { src: string | null; name: string; size: number; color: string; onColor: string }) {
  return src ? (
    // fundo branco: logo com transparência não some na cor da loja
    <img src={src} width={size} height={size} alt="" style={{ borderRadius: size / 2, border: "6px solid #FFFFFF", background: "#FFFFFF", flexShrink: 0 }} />
  ) : (
    <div
      style={{
        display: "flex",
        flexShrink: 0,
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: "center",
        justifyContent: "center",
        background: onColor,
        color,
        fontSize: size * 0.4,
        fontWeight: 800,
      }}
    >
      {name ? initials(name) : "V"}
    </div>
  );
}

/** linha única, centralizada, que não encolhe nem quebra (uma linha a mais desmonta o cartaz) */
const line = { display: "flex", flexShrink: 0, justifyContent: "center", textAlign: "center", whiteSpace: "nowrap" } as const;

/** Selos do cartaz: em linhas iguais, o último é o presente */
function Stamps({ goal, on, color }: { goal: number; on: string; color: string }) {
  const cols = goal <= 6 ? goal : goal <= 20 ? Math.ceil(goal / 2) : Math.ceil(goal / 3);
  const size = cols <= 6 ? 88 : cols <= 8 ? 76 : 66;
  const rows = Array.from({ length: Math.ceil(goal / cols) }, (_, r) => Array.from({ length: Math.min(cols, goal - r * cols) }, (_, c) => r * cols + c + 1));
  return (
    <div style={{ display: "flex", flexShrink: 0, flexDirection: "column", alignItems: "center" }}>
      {rows.map((row) => (
        <div key={row[0]} style={{ display: "flex", marginTop: 14 }}>
          {row.map((n) => (
            <div
              key={n}
              style={{
                display: "flex",
                width: size,
                height: size,
                margin: "0 8px",
                borderRadius: size / 2,
                alignItems: "center",
                justifyContent: "center",
                border: `4px solid ${on}`,
                background: n === goal ? on : "transparent",
                color: n === goal ? color : on,
                fontSize: size * 0.38,
                fontWeight: 700,
              }}
            >
              {n === goal ? (
                <svg width={size * 0.5} height={size * 0.5} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 8h18v4H3zM5 12v9h14v-9M12 8v13M12 8C10 3 5.5 3.5 6 6.2 6.3 8 9 8 12 8c3 0 5.7 0 6-1.8C18.5 3.5 14 3 12 8z" />
                </svg>
              ) : (
                String(n)
              )}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** Cartaz A4 do cartão fidelidade: o prêmio em destaque, os selos e o código que abre o cartão da loja */
async function renderCard(store: KitStore, card: NonNullable<KitStore["card"]>, base: string, showName: boolean): Promise<ReactElement> {
  const color = validColor(card.color);
  const on = readableOn(color);
  const [qr, logo, brand] = await Promise.all([qrPng(cardUrl(base, store.slug), card.goal <= 20 ? 540 : 470), remotePng(store.logoUrl, 130, 130), brandLogoPng("vermelho")]);
  const name = showName ? clip(store.name, 60) : "";
  const prize = clip(card.prize, 44);
  const display = cardDisplayUrl(base, store.slug);
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#FFFFFF", fontFamily: "Inter" }}>
      <div style={{ display: "flex", flexShrink: 0, flexDirection: "column", alignItems: "center", padding: "52px 60px 50px", background: color, color: on }}>
        <Logo src={logo} name={store.name} size={130} color={color} onColor={on} />
        {name ? <div style={{ ...line, marginTop: 18, fontSize: fitFont(name, 1100, 42, 24), fontWeight: 600 }}>{name}</div> : null}
        <div style={{ ...line, marginTop: 26, fontSize: 48, fontWeight: 600 }}>{card.every}, ganhe</div>
        <div style={{ ...line, marginTop: 6, fontSize: fitFont(prize, 1120, 108, 40), fontWeight: 800, letterSpacing: -2, lineHeight: 1.1 }}>{prize}</div>
        <div style={{ display: "flex", flexShrink: 0, marginTop: 14 }}>
          <Stamps goal={card.goal} on={on} color={color} />
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", flex: 1, padding: "0 60px" }}>
        <div style={{ ...line, fontSize: 46, fontWeight: 800, color: INK }}>Pegue seu cartão fidelidade</div>
        <div style={{ display: "flex", flexShrink: 0, marginTop: 22, padding: 14, borderRadius: 34, border: `8px solid ${INK}`, background: "#FFFFFF" }}>
          <img src={qr.src} width={qr.size} height={qr.size} alt="" />
        </div>
        <div style={{ ...line, marginTop: 18, fontSize: fitFont(display, 1100, 34, 18), fontWeight: 700, color: INK }}>{display}</div>
        <div style={{ display: "flex", flexShrink: 0, marginTop: 28, width: "100%", justifyContent: "space-between" }}>
          {["Aponte a câmera para o código", "Entre ou crie sua conta grátis", "Peça pelo app e junte selos"].map((s, i) => (
            <div key={s} style={{ display: "flex", alignItems: "center", width: 350 }}>
              <div style={{ display: "flex", flexShrink: 0, width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center", background: INK, color: "#FFFFFF", fontSize: 28, fontWeight: 800 }}>
                {i + 1}
              </div>
              <div style={{ display: "flex", flex: 1, marginLeft: 14, fontSize: 27, color: INK, lineHeight: 1.2 }}>{s}</div>
            </div>
          ))}
        </div>
        <div style={{ ...line, marginTop: 24, fontSize: fitFont(card.note, 1100, 24, 17), color: "#6B6B6B" }}>{card.note}</div>
      </div>
      <div style={{ display: "flex", flexShrink: 0, alignItems: "center", justifyContent: "center", padding: "0 0 40px" }}>
        {brand ? <img src={brand} width={176} height={45} alt="vitraa" /> : <span style={{ fontSize: 38, fontWeight: 800, color: RED }}>vitraa</span>}
        <span style={{ marginLeft: 18, fontSize: 26, color: "#6B6B6B" }}>o comércio da cidade no celular</span>
      </div>
    </div>
  );
}

const STAR = "M12 2.2l3 6.2 6.8.9-5 4.7 1.3 6.8L12 17.5l-6.1 3.3 1.3-6.8-5-4.7 6.8-.9z";

const QR_SIDE = 1520;

/**
 * Cartaz A4 de avaliação, em 300 dpi: uma pergunta, uma instrução e o código na cor da logo, com a logo no
 * centro. Sem moldura nem passo a passo, para a loja ser a única coisa que chama atenção. Não pede nota
 * alta: vale qualquer nota.
 */
async function renderReview(store: KitStore, code: string, base: string, showName: boolean): Promise<ReactElement> {
  const [file, brand] = await Promise.all([remoteImage(store.logoUrl), brandLogoPng("cinza")]);
  const mark = await storeMark(file, validColor(store.brandColor));
  const side = Math.round(QR_SIDE * QR_HOLE);
  const [qr, logo] = await Promise.all([
    sharp(Buffer.from(qrSvg(reviewUrl(base, code), mark.color)), { density: 72 }).resize(QR_SIDE, QR_SIDE).png().toBuffer(),
    file
      ? sharp(file).resize(side, side, { fit: "cover" }).png().toBuffer().catch(() => null)
      : null,
  ]);
  const uri = (b: Buffer) => `data:image/png;base64,${b.toString("base64")}`;
  // "Loja da Ana - Papelaria personalizada": aqui basta o nome
  const name = showName ? clip(store.name.length > 28 ? store.name.split(/\s[-–|]\s/)[0] : store.name, 60) : "";
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", background: "#FFFFFF", fontFamily: "Inter" }}>
      <div style={{ ...line, height: 90, marginTop: 236, fontSize: fitFont(name, 2000, 72, 44), fontWeight: 600, color: mark.color }}>{name}</div>
      <div style={{ ...line, marginTop: 34, fontSize: 280, fontWeight: 600, letterSpacing: -14, lineHeight: 1.05, color: INK }}>Como foi hoje?</div>
      <div style={{ ...line, marginTop: 40, fontSize: 84, color: "#6E6E73" }}>Aponte a câmera e dê sua nota.</div>
      <div style={{ display: "flex", flex: 1 }} />
      <div style={{ display: "flex", flexShrink: 0, position: "relative", width: QR_SIDE, height: QR_SIDE, alignItems: "center", justifyContent: "center" }}>
        <img src={uri(qr)} width={QR_SIDE} height={QR_SIDE} alt="" style={{ position: "absolute", top: 0, left: 0 }} />
        {logo ? (
          <img src={uri(logo)} width={side} height={side} alt="" style={{ borderRadius: side / 2, background: mark.background }} />
        ) : (
          <div style={{ display: "flex", width: side, height: side, borderRadius: side / 2, alignItems: "center", justifyContent: "center", background: mark.color, color: "#FFFFFF", fontSize: side * 0.38, fontWeight: 600 }}>
            {store.name ? (
              initials(store.name)
            ) : (
              <svg width={side * 0.44} height={side * 0.44} viewBox="0 0 24 24">
                <path d={STAR} fill="#FFFFFF" />
              </svg>
            )}
          </div>
        )}
      </div>
      <div style={{ display: "flex", flex: 1 }} />
      <div style={{ display: "flex", flexShrink: 0 }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <svg key={n} width={84} height={84} viewBox="0 0 24 24" style={{ margin: "0 20px" }}>
            <path d={STAR} fill={mark.color} />
          </svg>
        ))}
      </div>
      <div style={{ display: "flex", flexShrink: 0, marginTop: 170, marginBottom: 160 }}>
        {brand ? <img src={brand} width={234} height={60} alt="vitraa" /> : <span style={{ fontSize: 60, fontWeight: 800, color: "#AEAEB2" }}>vitraa</span>}
      </div>
    </div>
  );
}

async function render(piece: KitPiece, store: KitStore, base: string, showName: boolean): Promise<Response> {
  if (piece === "fidelidade") {
    if (!store.card) throw new Error("cartaz do cartão sem cartão ligado");
    return toPng(piece, store, await renderCard(store, store.card, base, showName));
  }
  if (piece === "avaliacao") {
    if (!store.reviewCode) throw new Error("cartaz de avaliação sem código");
    return toPng(piece, store, await renderReview(store, store.reviewCode, base, showName));
  }
  const color = validColor(store.brandColor);
  const on = readableOn(color);
  const copy = kitCopy(store.kind, store.garage, store.onRequest);
  const display = kitDisplayUrl(base, store.slug);
  const poster = piece === "cartaz";
  const [qr, logo, brand] = await Promise.all([
    qrPng(kitUrl(base, store.slug), poster ? 600 : 520),
    remotePng(store.logoUrl, poster ? 180 : 200, poster ? 180 : 200),
    brandLogoPng("vermelho"),
  ]);
  // nome numa linha só: corta nomes enormes e encolhe a letra dos longos
  const name = showName ? clip(store.name, 60) : "";
  const brandBar = (
    <>
      {brand ? <img src={brand} width={196} height={50} alt="vitraa" /> : <span style={{ fontSize: 40, fontWeight: 800, color: RED }}>vitraa</span>}
      {/* margem explícita: dentro de um fragmento o "gap" do pai não vale */}
      <span style={{ marginLeft: 18, fontSize: poster ? 28 : 30, color: "#6B6B6B" }}>o comércio da cidade no celular</span>
    </>
  );

  const node = poster ? (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#FFFFFF", fontFamily: "Inter" }}>
      {/* faixa da loja */}
      <div style={{ display: "flex", flexShrink: 0, flexDirection: "column", alignItems: "center", padding: "64px 70px 56px", background: color, color: on }}>
        <Logo src={logo} name={store.name} size={180} color={color} onColor={on} />
        {name ? <div style={{ ...line, marginTop: 26, fontSize: fitFont(name, 1100, 46, 24), fontWeight: 600 }}>{name}</div> : null}
        <div style={{ ...line, marginTop: 22, fontSize: 104, fontWeight: 800, letterSpacing: -3, lineHeight: 1.02 }}>{copy.title}</div>
        <div style={{ ...line, marginTop: 20, fontSize: 36, opacity: 0.92 }}>{copy.subtitle}</div>
      </div>
      {/* código */}
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", flex: 1, padding: "50px 70px 0" }}>
        <div style={{ display: "flex", flexShrink: 0, padding: 16, borderRadius: 36, border: `8px solid ${INK}`, background: "#FFFFFF" }}>
          <img src={qr.src} width={qr.size} height={qr.size} alt="" />
        </div>
        <div style={{ ...line, marginTop: 30, fontSize: 30, color: "#6B6B6B" }}>ou acesse</div>
        <div style={{ ...line, marginTop: 10, fontSize: fitFont(display, 1100, 44, 20), fontWeight: 800, color: INK }}>{display}</div>
        <div style={{ display: "flex", flexShrink: 0, marginTop: 44, width: "100%", justifyContent: "space-between" }}>
          {copy.steps.map((s, i) => (
            <div key={s} style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 340 }}>
              <div style={{ display: "flex", width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center", background: INK, color: "#FFFFFF", fontSize: 32, fontWeight: 800 }}>
                {i + 1}
              </div>
              <div style={{ display: "flex", marginTop: 14, fontSize: 28, color: INK, textAlign: "center", lineHeight: 1.25 }}>{s}</div>
            </div>
          ))}
        </div>
      </div>
      {/* marca */}
      <div style={{ display: "flex", flexShrink: 0, alignItems: "center", justifyContent: "center", gap: 18, padding: "30px 0 46px" }}>{brandBar}</div>
    </div>
  ) : (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", background: color, color: on, fontFamily: "Inter", padding: "150px 70px 110px" }}>
      <Logo src={logo} name={store.name} size={200} color={color} onColor={on} />
      {name ? <div style={{ ...line, marginTop: 34, fontSize: fitFont(name, 940, 50, 26), fontWeight: 600 }}>{name}</div> : null}
      {/* aqui a chamada pode ocupar duas linhas: a imagem é alta */}
      <div style={{ display: "flex", flexShrink: 0, marginTop: 40, fontSize: 116, fontWeight: 800, letterSpacing: -3, textAlign: "center", lineHeight: 1.02 }}>{copy.title}</div>
      <div style={{ display: "flex", flexShrink: 0, marginTop: 26, fontSize: 40, textAlign: "center", opacity: 0.92 }}>{copy.subtitle}</div>
      <div style={{ display: "flex", flexShrink: 0, flexDirection: "column", alignItems: "center", marginTop: 70, padding: "34px 34px 30px", borderRadius: 48, background: "#FFFFFF" }}>
        <img src={qr.src} width={qr.size} height={qr.size} alt="" />
        <div style={{ ...line, marginTop: 14, fontSize: fitFont(display, 780, 38, 18), fontWeight: 800, color: INK }}>{display}</div>
      </div>
      <div style={{ display: "flex", flex: 1 }} />
      {/* marca numa pílula branca: o logo vermelho lê bem sobre qualquer cor de loja */}
      <div style={{ display: "flex", flexShrink: 0, alignItems: "center", gap: 18, padding: "22px 40px", borderRadius: 60, background: "#FFFFFF" }}>{brandBar}</div>
    </div>
  );
  return toPng(piece, store, node);
}

async function toPng(piece: KitPiece, store: KitStore, node: ReactElement): Promise<Response> {
  const { width, height } = KIT_PIECES.find((p) => p.id === piece)!;
  // desenha tudo aqui (em vez de entregar o fluxo): um erro do gerador vira exceção tratável
  const drawn = await pngResponse(node, { width, height }, {});
  return new Response(await drawn.arrayBuffer(), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "private, no-store",
      "Content-Disposition": `inline; filename="${kitFilename(store.slug, piece)}"`,
    },
  });
}

/**
 * A peça pronta em PNG. Alguns nomes (certas escritas, como o árabe ligado) o gerador de
 * imagens não sabe desenhar: nesse caso a peça sai sem o nome, só com as iniciais, em vez
 * de o lojista ficar sem cartaz.
 */
export async function kitImage(piece: KitPiece, store: KitStore, base: string): Promise<Response> {
  // letra que a fonte das peças não tem sairia como um quadradinho: fica só a parte que dá para ler
  // ("Sushi Yama 寿司" sai "Sushi Yama")
  const foreign = /(?!\p{Script=Latin})\p{L}/u;
  const name = foreign.test(store.name)
    ? store.name
        .split(/\s+/)
        .filter((w) => !foreign.test(w))
        .join(" ")
        .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N})!.]+$/gu, "")
    : store.name;
  try {
    return await render(piece, { ...store, name }, base, name !== "");
  } catch (e) {
    console.error(JSON.stringify({ event: "kit_image_retry", piece, error: e instanceof Error ? e.message.slice(0, 120) : "erro" }));
    const latin = (s: string) => s.replace(/[^\p{Script=Latin}\p{N}\s.,%$&'-]/gu, "").trim();
    return render(piece, { ...store, name: latin(store.name), ...(store.card ? { card: { ...store.card, prize: latin(store.card.prize) || "um prêmio" } } : {}) }, base, false);
  }
}
