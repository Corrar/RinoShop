# Escola: cursos com mensalidade, turmas e aula experimental

Aprovado na conversa de 28/12, junto com a `2026-12-28-agenda-automatica-design.md`. Para escola de idiomas,
música, dança, reforço e qualquer curso pago por mês.

## O que muda

**Cliente:** na página da loja o curso mostra o valor **por mês** e, separados, matrícula e material ("R$ 250/mês",
"Matrícula R$ 50 · Material R$ 180"). Abre as turmas com dias, horário e vagas ("Ter e qui, 19:00 às 20:30 ·
Restam 3 vagas"). Dois botões: **Quero me matricular** e **Aula experimental grátis**. Curso não entra na sacola.
Depois de enviar, acompanha em `/matricula/[id]` (com ou sem conta), como o orçamento.

**Aluno de pacote flexível:** matrícula confirmada, marca as aulas do mês pelos horários livres da escola, dentro do
que o pacote dá, e desmarca até o prazo da agenda.

**Escola:** no cadastro do produto, "Como você cobra?" ganha **Por mês (curso)**. Cadastra turmas. Em Pedidos, a aba
**Matrículas**: confirmar, recusar com motivo, chamar da espera, ver aulas experimentais e aulas marcadas.

## Regras

- **O app não cobra.** Mostra os valores; a mensalidade é paga direto à escola. Isso fica escrito na tela.
- **Vaga:** pedidos novos e confirmados ocupam vaga. Turma cheia oferece "Entrar na lista de espera" (WAITLIST).
  Recusar ou cancelar libera a vaga; a escola chama o próximo da espera com um toque (vira NEW). Conferido com a
  loja travada: a última vaga não sai para dois.
- **Aula experimental** (se a escola ligar): curso com turmas, o aluno escolhe uma das próximas aulas de uma turma
  (não ocupa a agenda); curso flexível, um horário livre da agenda (ocupa `lessonMin`). Uma por pessoa por curso.
  Com "confirmar sozinho" ligado na agenda, entra confirmada.
- **Matrícula** sempre espera a escola confirmar.
- **Menor de 18:** quem envia é o responsável; pede o nome do aluno e o do responsável. Não pede data de nascimento,
  documento nem outro dado.
- **Pacote flexível:** aulas BOOKED, DONE e MISSED do mês contam; CANCELLED não. Marca até 14 dias à frente.
  Sem prazo na agenda (`changeHours`), desmarca só falando com a escola.
- Curso não vai para sacola, combo, cupom, prêmio, orçamento nem importação de cardápio; o servidor recusa.
- Dados do aluno somem quando a conta é apagada; pedidos recusados, cancelados ou de aula experimental encerrada são
  apagados 12 meses depois.

## Abordagens

1. **Curso é um produto com `course`, e a matrícula é um registro próprio (escolhida).** Vitrine, busca, fotos e
   seções já funcionam; matrícula não polui pedidos, caixa nem fidelidade.
2. Matrícula como pedido. Herdaria taxa, Pix e total, que não valem aqui.
3. Módulo separado de escola. Dobraria cadastro, busca e página.

## Não-objetivos

Cobrar mensalidade, boleto, contrato, chamada e notas, boletim, repor aula automaticamente, turma on-line com link.
