import Image from "next/image";
import Link from "next/link";
import { ArrowRight, KeyRound, Map as MapIcon, Wallet } from "lucide-react";
import { switchAccountAction } from "@/app/motoboy/comecar/actions";
import { card, inkButton, softButton, textButton } from "@/components/motoboy/ui";
import { PLACES } from "@/lib/courier/places";
import { COURIER_DUTY_SHORT } from "@/lib/legal";
import bike from "../../../../public/brand/motoboy.webp";
import { RIDER_APP } from "./app";

const POINTS = [
  { Icon: MapIcon, title: "Abra a rota no mapa", text: "O pedido chega com o endereço e o caminho." },
  { Icon: KeyRound, title: "Confirme com o código", text: "O cliente diz os números na hora de receber." },
  { Icon: Wallet, title: "Veja ganhos e gastos", text: "O que a loja pagou, o que falta e o que você anotou." },
];
const big = "min-h-13! w-full text-[16px]!";

/**
 * Boas-vindas do Vitraa Entrega. `name`: a conta que está aberta (null = nenhuma). `signup`: a rede recebe
 * cadastro.
 */
export function Welcome({ name, signup }: { name: string | null; signup: boolean }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <Image src={bike} alt="" priority sizes="(max-width: 560px) 100vw, 528px" className="aspect-[1.7] w-full rounded-[24px] object-cover" />
      <div className="px-1">
        <h1 className="text-[28px] font-bold leading-[1.08] tracking-[-0.03em] text-ink">Suas entregas, do pedido ao acerto</h1>
        <ul className="mt-4 grid gap-3">
          {POINTS.map(({ Icon, title, text }) => (
            <li key={title} className="flex items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-card text-ink shadow-float" aria-hidden>
                <Icon className="size-[18px]" />
              </span>
              <p className="min-w-0 text-[13.5px] leading-snug text-fg-2">
                <b className="block text-[15px] font-semibold text-ink">{title}</b>
                {text}
              </p>
            </li>
          ))}
        </ul>
      </div>

      <div className="grid gap-2.5">
        {signup && (
          <Link href={name === null ? `/cadastro?next=${encodeURIComponent(PLACES.app.signup)}` : PLACES.app.signup} className={`${inkButton} ${big}`}>
            Quero me cadastrar <ArrowRight className="size-[18px]" strokeWidth={2.4} aria-hidden />
          </Link>
        )}
        {name === null && (
          <Link href={`/entrar?next=${encodeURIComponent(RIDER_APP.start)}`} className={`${signup ? softButton : inkButton} ${big}`}>
            Já tenho conta
          </Link>
        )}
      </div>

      <section className={card}>
        <h2 className="text-[16px] font-bold tracking-[-0.02em] text-ink">Já entrego para uma loja</h2>
        <p className="mt-1 text-[14px] leading-snug text-fg">Peça à loja o link de convite e abra com a sua conta. É ele que liga você à loja.</p>
      </section>

      <p className="px-1 text-[13px] leading-snug text-fg-2">{COURIER_DUTY_SHORT}</p>

      {name !== null && (
        <form action={switchAccountAction} className="flex flex-wrap items-center gap-x-2 px-1 text-[13px] text-fg-2">
          <span>Você entrou como {name}.</span>
          <button type="submit" className={textButton}>
            Entrar com outra conta
          </button>
        </form>
      )}
    </div>
  );
}
