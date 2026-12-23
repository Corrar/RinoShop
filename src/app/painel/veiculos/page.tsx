import type { Metadata } from "next";
import { Car, MessageCircle, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { vehicleContacts } from "@/lib/queries/vehicles";
import { cleanStatus, SOLD_VISIBLE_DAYS, soldCutoff, VEHICLE_MAX_ITEMS, vehicleImages, vehicleLine, vehiclePriceText, vehicleTitle, yearText } from "@/lib/vehicles";
import { BigHeader, Segmented, SURFACE } from "@/components/painel/surface";
import { ActionButton } from "@/components/painel/confirm-button";
import { PortfolioShareButton } from "@/components/painel/portfolio-share-button";
import { VehicleStatus } from "@/components/painel/vehicle-status";
import { ButtonLink } from "@/components/ui/button";
import { UploadedImage } from "@/components/ui/uploaded-image";
import { date } from "@/lib/format";
import { cn } from "@/lib/utils";
import { deleteVehicle, setVehicleFeatured, turnOnGarage } from "./actions";

export const metadata: Metadata = { title: "Veículos" };

export default async function VehiclesPage({ searchParams }: PageProps<"/painel/veiculos">) {
  const { store } = await requireMerchant();
  const showSold = (await searchParams).ver === "vendidos";
  const rows = await db.vehicle.findMany({ where: { storeId: store.id }, orderBy: { createdAt: "desc" } });
  const contacts = await vehicleContacts(store.id, rows.map((r) => r.id));
  const sold = rows.filter((r) => cleanStatus(r.status) === "SOLD");
  const selling = rows.filter((r) => cleanStatus(r.status) !== "SOLD");
  const list = showSold ? sold.sort((a, b) => (b.soldAt?.getTime() ?? 0) - (a.soldAt?.getTime() ?? 0)) : selling;
  const full = rows.length >= VEHICLE_MAX_ITEMS;
  const cutoff = soldCutoff(new Date());

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 sm:gap-7">
      <BigHeader eyebrow="Catálogo" title="Veículos" description="Carros, motos e caminhões à venda: várias fotos, preço, pagamento, troca e o contato para negociar.">
        {store.sellsVehicles && !full && (
          <ButtonLink href="/painel/veiculos/novo" variant="ink" className="w-full sm:w-auto">
            <Plus />
            Novo veículo
          </ButtonLink>
        )}
      </BigHeader>

      {!store.sellsVehicles ? (
        <Empty
          title="Você vende veículos?"
          text={rows.length ? "A garagem está desligada e seus veículos não aparecem. Ligue para mostrar de novo." : "Ligue a garagem para mostrar carros, motos e caminhões na página da sua loja e na busca do Vitraa."}
        >
          <ActionButton action={turnOnGarage} variant="ink" size="md" className="mt-2">
            Ligar a garagem
          </ActionButton>
        </Empty>
      ) : rows.length === 0 ? (
        <Empty title="Nenhum veículo ainda" text="Comece pelo que você mais quer vender. Tire as fotos de dia, com o veículo limpo.">
          <ButtonLink href="/painel/veiculos/novo" variant="ink" className="mt-2">
            <Plus />
            Cadastrar o primeiro
          </ButtonLink>
        </Empty>
      ) : (
        <section className="grid grid-cols-[minmax(0,1fr)] gap-3">
          <Segmented
            label="Situação"
            items={[
              { label: "À venda", href: "/painel/veiculos", active: !showSold, count: selling.length },
              { label: "Vendidos", href: "/painel/veiculos?ver=vendidos", active: showSold, count: sold.length },
            ]}
          />
          {full && <p className="px-1 text-[13.5px] text-fg-2">Você chegou ao limite de {VEHICLE_MAX_ITEMS} veículos. Apague os vendidos antigos para abrir espaço.</p>}
          {showSold && sold.length > 0 && <p className="px-1 text-[13.5px] text-fg-2">Vendido fica {SOLD_VISIBLE_DAYS} dias na sua página, sem preço, e depois sai sozinho.</p>}
          {list.length === 0 && (
            <p className={cn(SURFACE, "px-6 py-10 text-center text-[14.5px] text-fg-2")}>{showSold ? "Nenhum veículo vendido ainda." : "Nenhum veículo à venda agora."}</p>
          )}
          <ul className="grid gap-3">
            {list.map((v) => {
              const title = vehicleTitle(v);
              const status = cleanStatus(v.status);
              const images = vehicleImages(v.images);
              const line = vehicleLine({ year: yearText(v), km: v.km });
              const talks = contacts.get(v.id) ?? 0;
              const gone = status === "SOLD" && (!v.soldAt || v.soldAt < cutoff);
              return (
                <li key={v.id} className={cn(SURFACE, "grid gap-3 p-3 sm:p-4")}>
                  <div className="flex gap-3 sm:gap-4">
                    <div className="relative h-24 w-28 shrink-0 overflow-hidden rounded-[18px] bg-sunken sm:h-28 sm:w-36">
                      {images[0] && <UploadedImage src={images[0]} alt="" sizes="144px" className="size-full object-cover" />}
                      <span className="absolute bottom-1.5 left-1.5 rounded-full bg-black/65 px-2 py-0.5 text-[11.5px] font-semibold text-white">
                        {images.length} {images.length === 1 ? "foto" : "fotos"}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-[15.5px] font-semibold leading-snug text-ink">{title}</p>
                      {line && <p className="mt-0.5 text-[13.5px] text-fg-2">{line}</p>}
                      <p className="mt-1 text-[16px] font-bold text-ink">{vehiclePriceText(v.price)}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[13px] text-fg-2">
                        <MessageCircle className="size-3.5" aria-hidden />
                        {talks === 0 ? "Nenhum contato ainda" : talks === 1 ? "1 contato" : `${talks} contatos`}
                        {v.soldAt && ` · vendido em ${date(v.soldAt, { day: "2-digit", month: "2-digit" })}`}
                        {gone && " · fora da página"}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <VehicleStatus id={v.id} status={status} title={title} />
                    <div className="flex items-center gap-1 max-sm:w-full max-sm:justify-end">
                      {status !== "SOLD" && (
                        <ActionButton action={setVehicleFeatured.bind(null, v.id, !v.featured)} title={v.featured ? `Tirar ${title} do começo da lista` : `Mostrar ${title} primeiro`}>
                          <Star className={cn(v.featured && "fill-amber text-amber")} />
                        </ActionButton>
                      )}
                      {!gone && <PortfolioShareButton slug={store.slug} id={v.id} title={title} param="veiculo" />}
                      <ButtonLink href={`/painel/veiculos/${v.id}`} variant="ghost" size="sm" title={`Editar ${title}`}>
                        <Pencil />
                        <span className="sr-only">Editar {title}</span>
                      </ButtonLink>
                      <ActionButton action={deleteVehicle.bind(null, v.id)} confirm={`Apagar "${title}"? Ele sai da sua página e da busca, e não dá para desfazer. Se vendeu, prefira marcar como Vendido.`} title={`Apagar ${title}`}>
                        <Trash2 />
                      </ActionButton>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

function Empty({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <section className={cn(SURFACE, "grid justify-items-center gap-3 px-6 py-12 text-center")}>
      <span className="grid size-14 place-items-center rounded-full bg-sunken text-fg-2">
        <Car className="size-6" />
      </span>
      <h2 className="text-[19px] font-semibold tracking-[-0.01em] text-ink">{title}</h2>
      <p className="max-w-md text-[14.5px] leading-snug text-fg-2">{text}</p>
      {children}
    </section>
  );
}
