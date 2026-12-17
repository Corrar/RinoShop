import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { APP_BETA } from "@/lib/constants";

export function SiteFooter({ categories }: { categories: { slug: string; name: string }[] }) {
  // 32px de altura: no celular os links em lista ficam fáceis de acertar com o dedo
  const link = "inline-flex min-h-8 items-center text-fg-2 transition-colors hover:text-ink";
  return (
    // no celular é app: a barra de baixo e o Perfil (termos, privacidade, cadastro de loja) fazem esse papel
    <footer className="mt-10 hidden bg-bg md:block">
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
        <div className="grid gap-8 border-t border-line py-10 sm:grid-cols-2 lg:grid-cols-[1.4fr_2fr_1fr]">
          <div>
            <Logo />
            <p className="mt-3 max-w-xs text-[14px] leading-relaxed text-fg-2">
              O hub do comércio da Região: lojas, serviços, delivery e cupons num só lugar.
            </p>
          </div>
          <div>
            <h2 className="mb-3 text-[15px] font-semibold text-ink">Categorias</h2>
            <ul className="grid grid-cols-2 gap-x-6 text-[14px] sm:grid-cols-3">
              {categories.map((c) => (
                <li key={c.slug}>
                  <Link href={`/categoria/${c.slug}`} className={link}>
                    {c.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="mb-3 text-[15px] font-semibold text-ink">Vitraa</h2>
            <ul className="grid grid-cols-2 gap-x-6 text-[14px] sm:grid-cols-1">
              <li>
                <Link href="/buscar" className={link}>
                  Buscar
                </Link>
              </li>
              <li>
                <Link href="/cupons" className={link}>
                  Cupons ativos
                </Link>
              </li>
              <li>
                <Link href="/pedidos" className={link}>
                  Meus pedidos
                </Link>
              </li>
              <li>
                <Link href="/favoritos" className={link}>
                  Meus favoritos
                </Link>
              </li>
              <li>
                <Link href="/baixar" className={link}>
                  Baixe o app
                </Link>
              </li>
              <li>
                <Link href="/ajuda" className={link}>
                  Ajuda e suporte
                </Link>
              </li>
              <li>
                <Link href="/cadastro/empresa" className={link}>
                  Cadastre seu negócio
                </Link>
              </li>
              <li>
                <Link href="/painel" className={link}>
                  Área do lojista
                </Link>
              </li>
            </ul>
          </div>
        </div>
        <div className="flex flex-col gap-1 border-t border-line py-6 text-[12.5px] text-fg-3 sm:flex-row sm:justify-between">
          <span>© {new Date().getFullYear()} Vitraa · Comércio da Região{APP_BETA && " · Versão beta"}</span>{" "}
          <span className="flex flex-wrap gap-x-4 gap-y-1">
            <Link href="/ajuda" className="hover:text-fg-2">
              Ajuda
            </Link>{" "}
            <Link href="/termos" className="hover:text-fg-2">
              Termos de uso
            </Link>{" "}
            <Link href="/privacidade" className="hover:text-fg-2">
              Privacidade
            </Link>{" "}
            <Link href="/excluir-conta" className="hover:text-fg-2">
              Excluir conta
            </Link>{" "}
            <span>Feito com carinho para o comércio local.</span>
          </span>
        </div>
      </div>
    </footer>
  );
}
