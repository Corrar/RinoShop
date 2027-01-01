import { SERVED_CITIES_UF_TEXT } from "@/lib/served-cities";
import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/site/legal/legal-page";
import { LegalContact, LegalIdentity } from "@/components/site/legal/legal-info";
import { getSettings } from "@/lib/settings";
import { DEFENSE_DAYS } from "@/lib/courier/cases";
import { network } from "@/lib/courier/gate";
import { NotOpenYet } from "@/components/site/legal/network-off";
import { PERSON_TEXT, SEAL_TEXT } from "@/lib/courier/rules";
import { AI_CHECK_TEXT, TERMS_UPDATED } from "@/lib/legal";

export const metadata: Metadata = { title: "Termos de uso", alternates: { canonical: "/termos" } };

export default async function TermsPage() {
  const [s, net] = await Promise.all([getSettings(), network()]);
  return (
    <LegalPage title="Termos de uso" updated={TERMS_UPDATED}>
      <p>
        O {s.platformName} é uma vitrine digital que conecta moradores de {SERVED_CITIES_UF_TEXT} às lojas e prestadores de serviço da
        cidade. Ao usar o app você concorda com estes termos.
      </p>
      <LegalIdentity s={s} />

      <h2>1. O que o {s.platformName} faz</h2>
      <ul>
        <li>Mostra lojas, produtos, preços, horários, cupons e cartões fidelidade informados por cada loja.</li>
        <li>Envia o seu pedido para a loja escolhida e mostra o andamento informado por ela.</li>
        <li>
          Não vende produtos nem faz entregas: a venda, o preparo, a entrega, o pagamento, a nota fiscal, trocas e garantias
          são de responsabilidade da loja, que responde por eles perante o cliente.
        </li>
        <li>Na rede de motoboys, quando ela estiver aberta, só aproxima lojas e motoboys: quem contrata e paga é a loja.</li>
      </ul>

      <h2>2. Pedidos e pagamentos</h2>
      <ul>
        <li>O pagamento é feito direto para a loja (Pix, cartão ou dinheiro), na entrega ou retirada. O {s.platformName} não recebe esse valor.</li>
        <li>A loja pode recusar ou cancelar um pedido (por exemplo, item em falta) e informa o motivo na tela do pedido.</li>
        <li>Você pode cancelar enquanto a loja ainda não aceitou. Depois disso, combine direto com a loja.</li>
        <li>
          Na entrega, você recebe um código de 6 números na tela do pedido. Diga a quem entrega só com o pedido na mão: ele
          confirma que você recebeu. Sem o código, quem confirma a entrega é a loja.
        </li>
        <li>
          Dá para mudar a forma de pagamento na entrega, entre as formas que a loja aceita: quem entrega anota a troca no app. O valor do pedido
          não muda, e no Pix é a loja que confirma se caiu.
        </li>
        <li>
          O mapa da entrega é feito com dados do OpenStreetMap (no app de quem entrega, pelo OpenFreeMap), e o trajeto é calculado pela Geoapify. O trajeto é uma sugestão: quem dirige segue a
          sinalização e as condições da rua.
        </li>
        <li>Preços, taxas de entrega e cupons são definidos pela loja e conferidos no momento do pedido.</li>
      </ul>

      <h2>3. Cupons e cartão fidelidade</h2>
      <ul>
        <li>
          Cada cupom segue as regras da loja (validade, valor mínimo, limite de usos). O de uso único vale uma vez por cliente, e o
          de primeira compra só vale para quem ainda não comprou na loja. Os dois exigem login, e criar outra conta não libera o
          cupom de novo.{" "}
          <Link href="/privacidade#codigo" className="font-medium text-coral hover:underline">
            Veja como conferimos
          </Link>
          .
        </li>
        <li>
          No cartão fidelidade, você ganha um selo quando a loja conclui um pedido feito pelo app com a sua conta (no máximo
          um por dia em cada loja e a partir do valor mínimo que ela definir). Completando a meta, ganha o prêmio dela, para
          usar num próximo pedido naquela loja. O prêmio não soma com cupom.
        </li>
        <li>Cupons e selos não valem dinheiro e não podem ser trocados por dinheiro.</li>
      </ul>

      <h2>4. Sua conta</h2>
      <ul>
        <li>Informe dados verdadeiros e mantenha sua senha em segredo. Você também pode entrar com a sua conta Google.</li>
        <li>Avaliações devem refletir a sua experiência real, em um pedido pelo app, em uma compra ou em um atendimento na loja; conteúdo ofensivo ou falso pode ser removido.</li>
        <li>Contas usadas para fraude, abuso ou pedidos falsos podem ser desativadas.</li>
        <li>Você pode excluir a conta quando quiser em Perfil › Segurança.</li>
      </ul>

      <h2>5. Para lojistas</h2>
      <ul>
        <li>
          Toda loja nova passa por uma verificação antes de aparecer no app. Conferimos o CPF ou CNPJ informado, a situação do
          CNPJ na Receita Federal, cadastros repetidos e informações públicas do negócio na internet, com ajuda de um sistema
          automático de inteligência artificial. Quando há dúvida, a decisão é de uma pessoa da equipe.
        </li>
        <li>A loja é responsável pelas informações publicadas, pelos produtos e pelo atendimento dos pedidos.</li>
        <li>É proibido anunciar produtos ilegais, falsificados ou de venda controlada sem as exigências da lei.</li>
        <li>
          Os dados dos clientes recebidos nos pedidos só podem ser usados para atender aquele pedido. Quem atende pacientes também pode usá-los na ficha da pessoa.
          Quem presta serviço ou faz encomendas vê a lista de quem já pediu, e pode chamar a pessoa de volta pelo WhatsApp. Se ela pedir para não ser chamada, a loja
          precisa parar.
        </li>
        <li>
          Nas anotações de clientes, a loja só pode guardar o que a pessoa autorizou, e nunca dado de saúde de paciente. Ela responde pelo que anota e por atender
          quem pede para ver, corrigir ou apagar. Veja{" "}
          <Link href="/privacidade#clientes" className="font-medium text-coral hover:underline">
            lista de clientes da loja
          </Link>
          .
        </li>
        <li>
          Quem guarda fichas de pacientes é responsável pelo que anota, pela autorização do paciente quando for preciso, pelo tempo de guarda e por responder a quem
          pede para ver, corrigir ou apagar os dados. Veja{" "}
          <Link href="/privacidade#pacientes" className="font-medium text-coral hover:underline">
            fichas de pacientes
          </Link>
          .
        </li>
        <li>Destaques pagos e planos seguem as condições mostradas no painel no momento da contratação.</li>
        <li>Lojas com dados falsos, reclamações graves ou que descumpram estes termos podem ser suspensas.</li>
      </ul>

      <h2 id="motoboys" className="scroll-mt-24">6. Rede de motoboys</h2>
      <NotOpenYet mode={net.mode} />
      <ul>
        <li>
          O {s.platformName} aproxima lojas e motoboys. Não é empregador, não define preço, não escolhe por vocês, não recebe nem
          repassa dinheiro e não participa da entrega. O uso da rede é gratuito.
        </li>
        <li>
          Loja e motoboy combinam o trabalho entre si e aceitam o mesmo contrato pelo app. A loja paga direto ao motoboy e
          responde por cumprir a lei ao contratar, inclusive a trabalhista.
        </li>
        <li>
          Combinado, pagamento, impostos, INSS, seguro e papéis do trabalho são entre a loja e o motoboy. O {s.platformName} não responde por acidente, multa, dano à moto, ao pedido ou a outras pessoas, nem por falta de pagamento entre eles.
        </li>
        <li>
          O {s.platformName} responde pelo que ele mesmo faz: manter o app, conferir os documentos do jeito explicado, cuidar dos
          dados e agir quando recebe denúncia. Este trecho não tira direitos de ninguém.
        </li>
        <li>
          Para entrar, o motoboy precisa ter 21 anos ou mais e CNH categoria A há pelo menos 2 anos, com EAR (exerce atividade
          remunerada). Curso de motofrete, placa vermelha e vistoria não impedem o cadastro: a loja vê a situação de cada um antes
          de contratar.
        </li>
        <li>
          {AI_CHECK_TEXT} Quem não concorda com um pedido de correção pode pedir isso na hora, na tela do cadastro. Recusar alguém é
          sempre decisão de uma pessoa.
        </li>
        <li>
          &ldquo;Documentos conferidos&rdquo; vale para aquela data. {SEAL_TEXT} {PERSON_TEXT} O sistema não compara rostos nem
          atesta que a CNH é autêntica: no primeiro dia, a loja confere o rosto e a CNH original. Não é garantia de conduta.
        </li>
        <li>
          É proibido usar documento de outra pessoa, emprestar a conta, pedir documento ou dinheiro por fora, oferecer prêmio por
          número de entregas e usar dados de clientes para outro fim.
        </li>
        <li>
          Em caso grave podemos pausar um perfil ou uma loja, dizendo o motivo e dando {DEFENSE_DAYS} dias para defesa. Tirar alguém
          da rede é sempre decisão de uma pessoa, e dá para{" "}
          <Link href="/privacidade#motoboys" className="font-medium text-coral hover:underline">
            pedir nova análise
          </Link>
          .
        </li>
        <li>
          O que já foi trabalhado continua valendo entre as partes, mesmo que um perfil ou uma loja saia. Quem sai tem os próximos
          dias desmarcados. Se a rede for desligada, os contratos fechados seguem até o fim.
        </li>
      </ul>

      <h2>7. Disponibilidade</h2>
      <p>
        Trabalhamos para manter o app no ar, mas ele pode ficar indisponível por manutenção ou falhas de terceiros (internet,
        hospedagem). Nesses casos, combine o pedido direto com a loja pelo WhatsApp dela.
      </p>

      <h2>8. Mudanças nestes termos</h2>
      <p>
        Podemos atualizar estes termos quando o app mudar. A data no topo desta página mostra quando foi a última
        mudança. Continuar usando o {s.platformName} depois disso significa concordar com a nova versão.
      </p>

      <h2>9. Lei e foro</h2>
      <p>
        Estes termos seguem as leis do Brasil, incluindo o Código de Defesa do Consumidor. Para o consumidor, vale o foro do
        seu domicílio. Para lojistas, fica eleito o foro da comarca do responsável pela plataforma.
      </p>

      <h2>10. Contato</h2>
      <p>
        Dúvidas sobre estes termos: <LegalContact s={s} />. Veja também a{" "}
        <Link href="/privacidade" className="font-medium text-coral hover:underline">
          política de privacidade
        </Link>
        .
      </p>
    </LegalPage>
  );
}
