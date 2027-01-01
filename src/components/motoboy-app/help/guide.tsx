import { ChevronDown } from "lucide-react";
import { GroupLabel, PageHead } from "@/components/motoboy/ui";
import { list } from "@/components/motoboy-app/profile/rows";

const GUIDE: { group: string; items: [string, string][] }[] = [
  {
    group: "Pedidos",
    items: [
      ["Chegou um pedido. O que eu faço?", "Veja a coleta, a entrega e o valor. Toque em “Aceitar pedido” ou em “Não posso”. Se não puder, a loja escolhe outra pessoa."],
      ["Cheguei na loja. Como aviso?", "Toque em “Cheguei na loja”. A loja recebe o aviso. Quando ela marcar que está pronto, você também é avisado."],
      ["Como confiro os itens?", "Na loja, toque em “Conferir” no cartão do pedido e marque cada um ao receber. É só para ajudar você: não trava a saída."],
      ["Tenho mais de uma entrega. Posso mudar a ordem?", "Pode. Use as setas no alto de cada parada. O mapa mostra os mesmos números da lista. Quando aparecer, “Organizar as paradas por proximidade” coloca as mais perto primeiro, em linha reta."],
      ["Preciso parar um pouco.", "No Início, toque em “Pausa”. A loja vê que você parou. Ela ainda pode te passar um pedido, e você aceita ou não."],
    ],
  },
  {
    group: "Na entrega",
    items: [
      ["Para que serve o código?", "O cliente tem um código de 6 números. Peça na porta e digite para concluir. Não peça por mensagem."],
      ["O cliente não tem o código.", "Peça para ele abrir o pedido no Vitraa. Se não der, use a opção de pedir para a loja confirmar, embaixo do código."],
      ["O cliente quer pagar de outro jeito.", "Toque em “Cliente vai pagar de outro jeito” e escolha. A loja fica sabendo."],
      ["Não consegui entregar.", "Toque em “Não consegui entregar”, diga o motivo e espere a resposta da loja."],
      ["Furou o pneu ou a moto quebrou.", "Pare em um lugar seguro e, no Início, toque em “Problema”. Todas as lojas com pedido na sua mão são avisadas de uma vez. Quando resolver, toque em “Já resolvi”."],
      ["Como aviso o cliente?", "Toque no balão ao lado do nome do cliente, escolha uma mensagem e envie pelo seu WhatsApp. Faça isso com a moto parada."],
    ],
  },
  {
    group: "Trabalhos",
    items: [
      ["Vou viajar. Como saio da lista?", "No Perfil, toque em “Tirar folga com data de volta”. No dia escolhido você volta sozinho. O que já combinou continua valendo."],
      ["O app me lembra do trabalho?", "Lembra na véspera e no dia, se os avisos estiverem ligados. Em Trabalhos, “Pôr na agenda” guarda o dia na agenda do celular."],
    ],
  },
  {
    group: "Dinheiro",
    items: [
      ["Recebi em dinheiro. E agora?", "O app soma o que é da loja em Ganhos, “Dinheiro das entregas”. Ao levar, toque em “Já entreguei à loja”. A loja confere."],
      ["Quem me paga?", "A loja, direto a você, do jeito que vocês combinaram. O Vitraa não paga nem recebe por entregas."],
      ["Como anoto a gasolina?", "Em Ganhos, toque em “Anotar gasto”. Só você vê suas anotações."],
      ["O app lembra da troca de óleo?", "Lembra. Em Perfil, “Minha moto”, anote os km e crie o lembrete. O app calcula os km de hoje pelo seu ritmo e avisa no celular e no Início. Ao anotar a manutenção em Ganhos, o lembrete recomeça."],
    ],
  },
  {
    group: "Avisos e mapa",
    items: [
      ["Não ouço quando chega pedido.", "No Início, toque no sino. Ligue os avisos e o som, e toque em “Ouvir o som” para testar. Confira também o volume do celular."],
      ["O mapa não mostra onde estou.", "Ligue a localização do celular e permita que o Vitraa use. Em lugar fechado, pode demorar para achar."],
    ],
  },
];

/** Dúvidas do dia a dia, em texto curto. Só o que o app faz de verdade */
export function HelpScreen() {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <PageHead back={{ href: "/motoboy/perfil", label: "Perfil" }} title="Como usar o app" />
      {GUIDE.map(({ group, items }) => (
        <section key={group} className="grid grid-cols-[minmax(0,1fr)] gap-2">
          <GroupLabel>{group}</GroupLabel>
          <div className={list}>
            {items.map(([ask, answer]) => (
              <details key={ask} className="group px-3.5">
                <summary className="flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-3 py-2.5 text-[14.5px] font-semibold leading-snug text-ink [&::-webkit-details-marker]:hidden">
                  {ask}
                  <ChevronDown className="size-4 shrink-0 text-fg-3 transition-transform group-open:rotate-180" aria-hidden />
                </summary>
                <p className="pb-3.5 text-[14px] leading-snug text-fg">{answer}</p>
              </details>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
