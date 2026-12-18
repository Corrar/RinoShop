# Pet: banho e tosa — tempo que depende das respostas

## Por quê
Banho e tosa não tem duração fixa: um shih-tzu de pelo longo leva o dobro de um vira-lata
pequeno de pelo curto. Com horário marcado (PR #122), a agenda precisa reservar o tempo
certo, senão o pet shop fica com horários sobrepostos ou buracos.

## O que muda
1. **Ramo "Pet: banho e tosa"** (`ServiceKind = "pet"`), escolhido no painel ou automático
   para a categoria `pet` com "presta serviços" ligado.
   - Serviços sugeridos: Banho, Banho e tosa, Tosa higiênica, Hidratação de pelo, Corte de unhas.
   - Opções prontas: **Porte** (Pequeno até 10 kg +0, Médio 10 a 25 kg +15 min, Grande 25 a
     45 kg +30 min, Gigante mais de 45 kg +45 min) e **Pelo** (Curto +0, Longo +30 min).
   - Perguntas prontas: "Nome e raça do pet" (texto, obrigatória), "Vacinas em dia?",
     "Fica agitado ou morde?" (sim/não). Raça é texto: são raças demais para uma lista.
2. **Opção que soma tempo** (vale para qualquer serviço, não só pet): cada escolha de um
   grupo de opções ganha `minutes` (0 a 240, de 15 em 15). No painel, em loja de serviço,
   cada opção tem um seletor "+ tempo" ao lado do preço extra.
3. **Duração da linha** = duração do serviço + minutos das opções escolhidas. Opção só soma
   quando o serviço tem duração (regra do PR #122: só serviço com duração ocupa a agenda).
   A sacola, a agenda (`?min=`) e o servidor usam a mesma conta (`bookingMinutes`).
4. **Vitrine**: no cartão do serviço a duração vira faixa quando as opções mudam o tempo
   ("≈ 1h a 2h15"); na ficha do produto a duração acompanha o que o cliente marca.

## Não-objetivos
- Ficha do pet salva no perfil do cliente (fica para depois).
- Preço automático por raça; preço continua por opção, como hoje.

## Abordagens
- **A (escolhida)**: minutos na própria opção. Reaproveita grupos de opções já existentes,
  não precisa de migração (JSON), vale para lava-jato (porte do carro) e salão (cabelo longo).
- B: tabela porte×pelo→duração por serviço. Mais precisa, mas é um editor novo só para pet.
- C: perguntas com duração. Perguntas não têm preço nem escolhas múltiplas; duplicaria opções.

## Regras finas (decisões minhas)
- `minutes` inválido (negativo, >240, não múltiplo de 15) vira 0 e não é gravado.
- Faixa = base + mínimo obrigatório … base + máximo possível (soma das `max` maiores de cada grupo).
- Teto da sacola na agenda continua 720 min (rota da agenda).
