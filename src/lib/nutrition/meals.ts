/** Refeições do plano alimentar na tela. Sem zod: vai para o navegador (a leitura no servidor fica em plan.ts). */
export const MEALS_MAX = 12;
export const MEAL_MAX = { name: 60, text: 1500, swap: 1000, notes: 3000 } as const;
export type Meal = { time: string; name: string; text: string; swap: string };

export const blankMeal = (): Meal => ({ time: "", name: "", text: "", swap: "" });
/** Plano novo: as refeições do dia já com nome, só falta escrever */
export const fillMeals = (): Meal[] =>
  [["07:00", "Café da manhã"], ["10:00", "Lanche da manhã"], ["12:00", "Almoço"], ["15:30", "Lanche da tarde"], ["19:00", "Jantar"]].map(([time, name]) => ({ ...blankMeal(), time, name }));
