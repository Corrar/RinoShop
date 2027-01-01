import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/site/legal/legal-page";
import { LegalIdentity } from "@/components/site/legal/legal-info";
import { network } from "@/lib/courier/gate";
import { NotOpenYet } from "@/components/site/legal/network-off";
import { getSettings } from "@/lib/settings";
import { SUPPORT_INBOX } from "@/lib/support-inbox/resend";

/** Atualize quando o texto desta página mudar */
const UPDATED = "1 de janeiro de 2027";
/** prazo para atender o pedido feito por e-mail (o mesmo da LGPD para responder ao titular) */
const DEADLINE_DAYS = 15;

export const metadata: Metadata = {
  title: "Excluir sua conta",
  description: "Como excluir sua conta do Vitraa pelo app, pelo site ou por e-mail, e o que acontece com os seus dados.",
  alternates: { canonical: "/excluir-conta" },
};

/**
 * Página pública (sem login) exigida pela Play Store no campo "URL para excluir a conta" da
 * Segurança dos dados: cita o app, mostra os passos e dá um caminho para quem não consegue entrar.
 */
export default async function DeleteAccountPage() {
  const [s, net] = await Promise.all([getSettings(), network()]);
  const app = s.platformName;
  const inbox = SUPPORT_INBOX();
  const mailto = `mailto:${inbox}?subject=${encodeURIComponent(`Excluir minha conta do ${app}`)}&body=${encodeURIComponent(
    `Olá! Quero excluir a minha conta do ${app}.\n\nE-mail da conta: \nNome: \nTenho loja no ${app}? (sim/não): \n`,
  )}`;
  const mail = (
    <a href={mailto} className="font-medium text-coral hover:underline">
      {inbox}
    </a>
  );
  return (
    <LegalPage title={`Excluir sua conta do ${app}`} updated={UPDATED}>
      <p>
        Você pode excluir a sua conta do {app} (app Android, app instalado pelo navegador e site vitraa.com.br) quando quiser,
        sem custo. Esta página mostra como fazer e o que acontece com os seus dados.
      </p>
      <LegalIdentity s={s} />

      <h2>Pelo app ou pelo site</h2>
      <ul>
        <li>Abra o {app} e entre na sua conta.</li>
        <li>
          Toque em <b>Perfil</b> e depois em <b>Segurança</b> (no site:{" "}
          <Link href="/perfil?aba=seguranca#excluir" className="font-medium text-coral hover:underline">
            Perfil › Segurança
          </Link>
          ).
        </li>
        <li>
          Em <b>Excluir conta</b>, toque em &ldquo;Quero excluir minha conta&rdquo;, informe sua senha (se a conta tiver uma) e
          digite EXCLUIR para confirmar.
        </li>
      </ul>
      <p>
        <b>Lojista:</b> o mesmo caminho vale, ou use o painel da loja em <b>Minha conta › Excluir conta e loja</b>. A loja sai do{" "}
        {app} junto com a conta. Pedidos em andamento (seus ou da loja) precisam ser concluídos ou cancelados antes.
      </p>

      <h2>Sem entrar no app</h2>
      <p>
        Não consegue entrar ou prefere pedir? Escreva para {mail} a partir do e-mail cadastrado na conta, com o assunto
        &ldquo;Excluir minha conta&rdquo;. Se não tiver mais acesso a esse e-mail, diga o nome e o telefone da conta: vamos
        confirmar que a conta é sua antes de excluir. A exclusão é feita em até {DEADLINE_DAYS} dias, e respondemos no mesmo e-mail.
      </p>

      <h2>O que é apagado</h2>
      <ul>
        <li>Cadastro: nome, e-mail, telefone e senha; também os logins com Google ou Apple ligados à conta.</li>
        <li>Lojas favoritas, avaliações, cartões fidelidade e os avisos no celular (notificações).</li>
        <li>Seus pedidos de orçamento, com as fotos, inclusive os que a loja já respondeu.</li>
        <li>
          Suas matrículas e aulas marcadas, inclusive as confirmadas. Se você ainda estuda na escola, avise direto com ela: a vaga
          fica livre para outra pessoa.
        </li>
        <li>As anotações que as lojas em que você pediu fizeram sobre você na lista de clientes, com o WhatsApp dos seus pedidos.</li>
        <li>As buscas feitas com a conta deixam de ficar ligadas a você.</li>
        <li>
          <b>Lojista:</b> a loja sai do app e são apagados CPF ou CNPJ, razão social, telefone, WhatsApp, e-mail, redes sociais,
          endereço, o link da agenda, o resultado da verificação do cadastro e, em escola, as matrículas recebidas. As anotações sobre os clientes saem junto. Quem atende saúde perde também as fichas de pacientes, com consultas e relatórios: baixe antes. A conexão com o Google Agenda é desfeita.
        </li>
      </ul>

      <h2 id="fica" className="scroll-mt-24">O que fica guardado</h2>
      <ul>
        <li>
          Os pedidos continuam no histórico e no caixa da loja (obrigação fiscal e financeira), mas sem o seu nome, telefone,
          endereço, referência, observações e respostas, e sem o link de acompanhamento. Eles aparecem como &ldquo;Cliente
          removido&rdquo;.
        </li>
        <li>
          <b>Lojista:</b> o nome da loja, os produtos e os pedidos recebidos ficam guardados para o histórico financeiro, fora do
          app e sem CPF ou CNPJ, contatos e endereço. A conta fica desativada, sem nome e sem e-mail.
        </li>
        <li>
          <b>Se você já comprou pelo app:</b> um código do seu e-mail, do seu WhatsApp e do WhatsApp usado nos pedidos, por 12 meses,
          para evitar uso repetido de cupom.
        </li>
        <li>
          <b>Se a sua loja estava suspensa ou recusada:</b> um código do CPF ou CNPJ, do WhatsApp, do telefone e do e-mail, da loja
          e seus, por 12 meses, para evitar que um golpe volte com outro cadastro.
        </li>
        <li>
          Esses códigos não mostram os dados, não servem para propaganda e são apagados sozinhos no fim do prazo.{" "}
          <Link href="/privacidade#codigo" className="font-medium text-coral hover:underline">
            Saiba mais e veja como pedir revisão
          </Link>
          .
        </li>
      </ul>

      <h2 id="motoboys" className="scroll-mt-24">Se você usa a rede de motoboys</h2>
      <NotOpenYet mode={net.mode} />
      <ul>
        <li>
          <b>Motoboy:</b> são apagados o perfil, a foto, os documentos, o CPF, o WhatsApp, a chave Pix e os dados da moto. Os próximos
          dias marcados são desmarcados, e a loja é avisada.
        </li>
        <li>
          <b>Loja:</b> ela sai da rede, os próximos dias marcados são desmarcados, e o motoboy é avisado.
        </li>
        <li>
          Os contratos fechados ficam guardados, cifrados e com os dados das duas partes, por 5 anos depois do último dia: são a
          prova do que foi combinado, também para o outro lado. Queixas ficam por 2 anos depois de encerradas.
        </li>
        <li>
          Em caso de fraude, de queixa grave aberta ou de documento sob suspeita, fica só um código do CPF, para impedir novo cadastro: 2 anos
          na fraude, até 90 dias no documento e, na queixa, até ela terminar (no máximo 90 dias).
        </li>
        <li>
          Com uma exigência da CNH em aberto, como a idade ou o tempo de habilitação, fica só um código do CPF, por até 90 dias. Ele não
          impede novo cadastro: só faz uma pessoa conferir.
        </li>
        <li>Tem acerto em aberto? Ele continua valendo entre vocês. Combine antes de excluir.</li>
      </ul>

      <p>
        A exclusão não pode ser desfeita. Para saber mais, veja a{" "}
        <Link href="/privacidade" className="font-medium text-coral hover:underline">
          política de privacidade
        </Link>
        .
      </p>
    </LegalPage>
  );
}
