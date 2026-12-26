/** Contas das respostas às avaliações: cabeçalho, filtro e cartão usam a mesma regra (e o menu, no banco) */
type ReviewLite = { reply: string | null; comment: string };

/** espera resposta: tem comentário e a loja não respondeu (nota sozinha não tem o que responder) */
export const waitsReply = (r: ReviewLite) => !r.reply && r.comment.trim().length > 0;

/** quantas a loja respondeu, de quantas dava para responder */
export function replyProgress(reviews: readonly ReviewLite[]) {
  const answered = reviews.filter((r) => r.reply).length;
  const waiting = reviews.filter(waitsReply).length;
  return { answered, waiting, toAnswer: answered + waiting };
}
