import "server-only";
import { purgeOffers } from "./courier/offer";
import { purgeCourier } from "./courier/purge";
import { db } from "./db";
import { purgeEnrollments } from "./enrollments";
import { purgeTroubles } from "./courier/trouble";
import { purgeFails } from "./delivery-fail";
import { purgeHandoffs } from "./handoff";
import { purgeMarks } from "./erased-marks";
import { ERROR_KEEP_DAYS } from "./monitoring";
import { purgeRoutes } from "./map-use";
import { purgeQuotes } from "./quotes";
import { purgeClosedClients, sweepClosedStores } from "./store-removal";
import { purgeTracks } from "./track";
import { pruneContacts } from "./whatsapp/store";

/**
 * Faxina diária (cron de /api/cron/verificacao), para guardar só o necessário (LGPD):
 * - rede de motoboys: documentos em 4 dias e os outros prazos dela (lib/courier/purge.ts). Primeiro de tudo e por
 *   conta própria: aqui embaixo, um erro pula o que vem depois. Também roda de madrugada, em /api/cron/agendados;
 * - fichas de pacientes de loja removida pelo admin: CLIENTS_KEEP_DAYS depois de ela sair;
 * - buscas: depois de SEARCH_ACCOUNT_DAYS perdem o vínculo com a conta e o código do
 *   visitante (ficam só para as estatísticas); depois de SEARCH_KEEP_DAYS são apagadas;
 * - pedidos de loja ("Quero essa loja no Vitraa"): os mesmos dois prazos das buscas,
 *   contados do último pedido (pedir de novo renova a data);
 * - pedidos de orçamento (com as fotos): parado ou encerrado sai em QUOTE_KEEP_DAYS; aceito, em
 *   QUOTE_ACCEPTED_KEEP_DAYS, contados da última mudança;
 * - matrículas recusadas ou canceladas e aulas experimentais: ENROLL_KEEP_DAYS depois da última mudança. A de quem
 *   estuda ou estudou fica com a escola, até a pessoa apagar a conta ou a escola apagar o pedido.
 *   Quando a pessoa pode fazer as aulas sai antes, assim que o pedido termina (runLessonPilot, em lesson-pilot.ts);
 * - entrega deixada com outra pessoa: o nome de quem recebeu sai em HANDOFF_KEEP_DAYS;
 * - posição do entregador: some ao fim da entrega; a que sobrou de entrega sem fim, depois de um dia;
 * - "não consegui entregar": some com o pedido; a sobra, em FAIL_KEEP_DAYS;
 * - pedido oferecido ao entregador (com o ponto do endereço): some com o pedido; a sobra sai aqui;
 * - limite de tentativas: janelas vencidas saem;
 * - marca de conta apagada (lib/erased-marks.ts): sai no fim dos 12 meses. Também roda em /api/cron/agendados;
 * - denúncia sem conta: o código derivado do IP sai depois de um dia (a denúncia fica na fila);
 * - erros do app: saem ERROR_KEEP_DAYS dias depois da última vez;
 * - WhatsApp da loja: contato (número e nome) sem mensagem há 90 dias sai;
 * - loja excluída: pedido que ficou aberto é cancelado e as contas ligadas são desconectadas.
 */
export const SEARCH_ACCOUNT_DAYS = 90;
export const SEARCH_KEEP_DAYS = 365;
const DAY_MS = 86_400_000;

export async function purgeOldData(now = new Date()) {
  const t = now.getTime();
  const courier = await purgeCourier(now);
  const closedClients = await purgeClosedClients(now);
  // em sequência (apagar primeiro): as duas mexeriam nas mesmas linhas ao mesmo tempo
  const deleted = await db.searchLog.deleteMany({ where: { createdAt: { lt: new Date(t - SEARCH_KEEP_DAYS * DAY_MS) } } });
  // sai a conta e também o código do visitante (derivado do IP): com ele, a busca antiga
  // ainda daria para religar às buscas novas da mesma pessoa
  const unlinked = await db.searchLog.updateMany({
    where: {
      createdAt: { lt: new Date(t - SEARCH_ACCOUNT_DAYS * DAY_MS) },
      OR: [{ userId: { not: null } }, { visitor: { not: null } }],
    },
    data: { userId: null, visitor: null },
  });
  const requestsDeleted = await db.storeRequest.deleteMany({ where: { createdAt: { lt: new Date(t - SEARCH_KEEP_DAYS * DAY_MS) } } });
  const requestsUnlinked = await db.storeRequest.updateMany({
    where: { createdAt: { lt: new Date(t - SEARCH_ACCOUNT_DAYS * DAY_MS) }, visitor: { not: null } },
    data: { visitor: null },
  });
  const reportsUnlinked = await db.report.updateMany({
    where: { createdAt: { lt: new Date(t - DAY_MS) }, visitor: { not: null } },
    data: { visitor: null },
  });
  const errorsDeleted = await db.errorLog.deleteMany({ where: { lastAt: { lt: new Date(t - ERROR_KEEP_DAYS * DAY_MS) } } });
  const quotes = await purgeQuotes(now);
  const enrollments = await purgeEnrollments(now);
  const handoffs = await purgeHandoffs(now);
  const tracks = await purgeTracks(now);
  const offers = await purgeOffers(now);
  const fails = await purgeFails(now);
  const troubles = await purgeTroubles(now);
  const routes = await purgeRoutes(now);
  const windows = await db.rateLimit.deleteMany({ where: { resetAt: { lt: now } } });
  const erasedMarks = await purgeMarks(now);
  const whatsappContacts = await pruneContacts(now);
  const closedStores = await sweepClosedStores(now);
  return {
    searchesUnlinked: unlinked.count,
    searchesDeleted: deleted.count,
    storeRequestsUnlinked: requestsUnlinked.count,
    storeRequestsDeleted: requestsDeleted.count,
    reportsUnlinked: reportsUnlinked.count,
    errorsDeleted: errorsDeleted.count,
    quotes,
    enrollments,
    handoffs,
    tracks,
    fails,
    troubles,
    offers,
    routes,
    rateWindows: windows.count,
    erasedMarks,
    whatsappContacts,
    closedStores,
    closedClients,
    courier,
  };
}
