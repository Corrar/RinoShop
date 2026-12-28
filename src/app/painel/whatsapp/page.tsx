import type { Metadata } from "next";
import { BellRing, MessageCircle, Smartphone, Unplug } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { isGarageOnly } from "@/lib/queries/vehicles";
import { siteUrl } from "@/lib/site";
import { catalogWord, storeKindOf } from "@/lib/verticals";
import { sendBlocked } from "@/lib/whatsapp/bot";
import { graphVersion, testNumberFor, whatsappOpenFor } from "@/lib/whatsapp/config";
import { storeWhatsAppView } from "@/lib/whatsapp/store";
import { BigHeader, SURFACE } from "@/components/painel/surface";
import { ActionButton } from "@/components/painel/confirm-button";
import { WhatsAppConnect } from "@/components/painel/whatsapp-connect";
import { WhatsAppCheck } from "@/components/painel/whatsapp-check";
import { WhatsAppTestConnect } from "@/components/painel/whatsapp-test-connect";
import { WhatsAppSettingsForm } from "@/components/painel/whatsapp-settings-form";
import { buttonClass } from "@/components/ui/button";
import { WhatsAppIcon } from "@/components/site/icons";
import { cn } from "@/lib/utils";
import { disconnectWhatsAppAction } from "./actions";

export const metadata: Metadata = { title: "WhatsApp" };

/** `what`: "do seu cardápio", "do seu catálogo" ou "dos seus veículos" */
const perks = (what: string) => [
  { icon: <MessageCircle className="size-5" />, title: "Responde na hora", text: `Cliente mandou mensagem? O Vitraa responde com o link ${what}, com o nome da loja.` },
  { icon: <BellRing className="size-5" />, title: "Avisa o pedido", text: "Aceito, saiu para entrega, pronto: o cliente fica sabendo pelo WhatsApp da loja." },
  { icon: <Smartphone className="size-5" />, title: "Seu app continua igual", text: "Você segue conversando pelo WhatsApp Business no celular. Quando você responde, o robô fica quieto." },
];

const fmt = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" });

export default async function WhatsAppPage() {
  const { store } = await requireMerchant();
  const enabled = whatsappOpenFor(store.slug);
  // só um sim/não: a chave do número de teste nunca sai do servidor
  const testing = testNumberFor(store.slug) !== null;
  const conn = enabled ? await storeWhatsAppView(store.id) : null;
  const kind = storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices });
  const garage = await isGarageOnly(store);
  const connectProps = { appId: process.env.WHATSAPP_APP_ID?.trim() ?? "", configId: process.env.WHATSAPP_CONFIG_ID?.trim() ?? "", graphVersion: graphVersion() };
  const blocked = conn?.status === "CONNECTED" && sendBlocked(conn.lastError);
  const broken = conn && !blocked && (conn.status !== "CONNECTED" || conn.lastError);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 sm:gap-7">
      <BigHeader
        eyebrow="Loja"
        title="WhatsApp"
        description={`Ligue o WhatsApp Business da loja ao Vitraa: o cliente que chama recebe o link ${garage ? "dos veículos" : `do ${catalogWord(kind)} e acompanha o pedido por lá`}, como se você mesmo tivesse mandado.`}
      />

      {!conn && (
        <section className={cn(SURFACE, "grid grid-cols-[minmax(0,1fr)] gap-5 p-5 sm:p-6")} aria-labelledby="wa-como">
          <h2 id="wa-como" className="text-[19px] font-semibold tracking-[-0.01em] text-ink">
            O que muda
          </h2>
          <ul className="grid gap-3 md:grid-cols-3">
            {perks(garage ? "dos seus veículos" : `do seu ${catalogWord(kind)}`).map((p) => (
              <li key={p.title} className="grid content-start gap-2 rounded-[18px] bg-bg p-4">
                <span className="grid size-10 place-items-center rounded-full bg-card text-ink shadow-[0_2px_8px_rgb(30_28_24/.08)]">{p.icon}</span>
                <span className="text-[15px] font-semibold text-ink">{p.title}</span>
                <span className="text-[13.5px] leading-snug text-fg-2">{p.text}</span>
              </li>
            ))}
          </ul>

          {testing ? (
            <div className="grid gap-4 rounded-[20px] border border-line p-4 sm:p-5">
              <div>
                <h3 className="text-[16px] font-semibold text-ink">Fase de teste</h3>
                <p className="mt-1 text-[14px] leading-snug text-fg-2">
                  Liga esta loja ao número de teste da Meta. Só os celulares cadastrados como destinatários de teste no app da Meta recebem as respostas. O WhatsApp da loja não muda.
                </p>
              </div>
              <WhatsAppTestConnect />
            </div>
          ) : enabled ? (
            <div className="grid gap-4 rounded-[20px] border border-line p-4 sm:p-5">
              <div>
                <h3 className="text-[16px] font-semibold text-ink">Antes de conectar</h3>
                <ul className="mt-2 grid gap-1.5 text-[14px] leading-snug text-fg-2">
                  <li>• O número da loja precisa estar no app WhatsApp Business (não o WhatsApp comum), com a versão mais nova.</li>
                  <li>• Tenha em mãos o login do Facebook de quem cuida da loja.</li>
                  <li>• Na janela da Meta, escolha a opção de usar o número que já está no app e confirme o código que aparece no celular.</li>
                </ul>
              </div>
              <WhatsAppConnect {...connectProps} />
              <p className="text-[12.5px] leading-snug text-fg-3">
                As respostas e avisos vão dentro das 24 horas depois da última mensagem do cliente, que é quando o WhatsApp não cobra. Você pode desconectar quando
                quiser.
              </p>
            </div>
          ) : (
            <p className="rounded-[18px] bg-sunken px-4 py-3 text-[14.5px] font-medium text-fg">
              Em breve: estamos terminando a liberação com a Meta. Assim que ficar pronto, o botão para conectar aparece aqui.
            </p>
          )}
        </section>
      )}

      {conn && (
        <>
          <section className={cn(SURFACE, "grid grid-cols-[minmax(0,1fr)] gap-4 p-5 sm:p-6")} aria-labelledby="wa-conta">
            <div className="flex items-start gap-3">
              <span className={cn("grid size-11 shrink-0 place-items-center rounded-[14px] text-white", broken || blocked ? "bg-fg-3" : "bg-[#25d366]")}>
                <WhatsAppIcon className="size-6" />
              </span>
              <div className="min-w-0">
                <h2 id="wa-conta" className="text-[17px] font-semibold text-ink">
                  {blocked ? "A Meta bloqueou os envios" : broken ? "WhatsApp desconectado" : `Conectado: ${conn.displayPhone || "número da loja"}`}
                </h2>
                <p className="mt-0.5 text-[14px] leading-snug text-fg-2">
                  {blocked
                    ? "As mensagens dos clientes chegam, mas a Meta não está deixando esta conta responder. Veja o motivo e peça a análise no Suporte para Empresas da Meta. Conectar de novo não resolve."
                    : testing
                    ? broken
                      ? "A chave do número de teste venceu ou foi recusada. Gere outra na Meta, troque na Vercel e conecte de novo."
                      : "Número de teste da Meta. Mande uma mensagem de um celular cadastrado como destinatário de teste para ver o robô responder."
                    : broken
                    ? "A Meta avisou que a ligação caiu (o WhatsApp Business ficou muito tempo sem abrir no celular, ou o acesso foi retirado). Abra o app no celular e conecte de novo."
                    : `${conn.verifiedName ? `${conn.verifiedName}. ` : ""}Ligado desde ${fmt(conn.connectedAt)}. Abra o WhatsApp Business no celular pelo menos uma vez a cada 14 dias para a ligação não cair.`}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-start gap-2">
              {blocked && (
                <a href="https://business.facebook.com/business-support-home" target="_blank" rel="noopener noreferrer" className={buttonClass("ink", "md")}>
                  Ver o motivo na Meta
                </a>
              )}
              {broken && enabled && (testing ? <WhatsAppTestConnect label="Conectar de novo" /> : <WhatsAppConnect {...connectProps} label="Conectar de novo" />)}
              <ActionButton
                action={disconnectWhatsAppAction}
                confirm="Desconectar o WhatsApp? O Vitraa para de responder e de avisar os pedidos por ele. Seu app no celular continua igual."
                variant="ghost"
                size="md"
                title="Desconectar"
              >
                <Unplug />
                Desconectar
              </ActionButton>
            </div>
            {(testing || blocked) && !broken && <WhatsAppCheck />}
          </section>

          <section className={cn(SURFACE, "grid grid-cols-[minmax(0,1fr)] gap-5 p-5 sm:p-6")} aria-labelledby="wa-ajustes">
            <div>
              <h2 id="wa-ajustes" className="text-[19px] font-semibold tracking-[-0.01em] text-ink">
                Respostas e avisos
              </h2>
              <p className="mt-1 text-[14px] leading-snug text-fg-2">
                Quando você responde o cliente pelo celular, o robô fica 2 horas sem falar com ele.
              </p>
            </div>
            <WhatsAppSettingsForm
              storeName={store.name}
              storeLink={`${siteUrl()}/loja/${store.slug}`}
              kind={kind}
              garage={garage}
              autoReply={conn.autoReply}
              statusUpdates={conn.statusUpdates}
              greeting={conn.greeting}
            />
          </section>
        </>
      )}
    </div>
  );
}
