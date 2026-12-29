import { BookOpen, CircleHelp, LogOut, ShieldCheck, Store, UserRound } from "lucide-react";
import { logout } from "@/app/(auth)/actions";
import { GroupLabel } from "@/components/motoboy/ui";
import { ThemePicker } from "@/components/theme/theme-picker";
import { whatsappLink } from "@/lib/utils";
import { list, Row, RowBody, rowClass } from "./rows";

/** O que serve aos dois tipos de entregador: tema, ajuda, conta e sair */
export function AppRows({ supportPhone, supportEmail }: { supportPhone: string; supportEmail: string }) {
  const help = whatsappLink(supportPhone, "Olá! Sou motoboy e preciso de ajuda no Vitraa.") ?? (supportEmail.trim() ? `mailto:${supportEmail.trim()}` : "/ajuda");
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <GroupLabel>App e conta</GroupLabel>
      <div className={list}>
        <ThemePicker />
        <Row href="/motoboy/ajuda" icon={<BookOpen />} title="Como usar o app" hint="Pedidos, código, dinheiro e avisos" />
        <Row href={help} icon={<CircleHelp />} title="Falar com o Vitraa" hint="Dúvida ou problema no app" />
        <Row href="/perfil" icon={<UserRound />} title="Minha conta" hint="Nome, senha e exclusão da conta" />
        <Row href="/privacidade" icon={<ShieldCheck />} title="Privacidade" />
        <Row href="/" load icon={<Store />} title="Ir para o Vitraa" hint="Lojas e seus pedidos como cliente" />
        <form action={logout}>
          <button type="submit" className={rowClass}>
            <RowBody icon={<LogOut />} title="Sair da conta" tone="bad" />
          </button>
        </form>
      </div>
    </section>
  );
}
