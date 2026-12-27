import { describe, expect, it } from "vitest";
import { withoutValues } from "@/lib/db-log";

/** como o Prisma escreve cada recusa (copiado de uma recusa de verdade, com dados inventados) */
const refused = (table: string, constraint: string, code = "23514", kind = "check") =>
  `\nInvalid \`prisma.x.create()\` invocation:\n\n\nError occurred during query execution:\nConnectorError(ConnectorError { user_facing_error: None, kind: QueryError(PostgresError { code: "${code}", message: "new row for relation \\"${table}\\" violates ${kind} constraint \\"${constraint}\\"", severity: "ERROR", detail: Some("Failing row contains (cmy4, null, João Pereira (Jão), \\"x\\"). , 18900001111, 2026-12-26)."), column: None, hint: None }), transient: false })`;
const raw = (code: string, message: string) => `\nInvalid \`prisma.$executeRaw()\` invocation:\n\n\nRaw query failed. Code: \`${code}\`. Message: \`${message}\``;
const VALUES = /João|Pereira|18900001111|cmy4|2026-12-26/;

describe("mensagem de erro do banco sem os valores da linha", () => {
  it("rede de motoboys: só a operação, o código e o nome da regra", () => {
    expect(withoutValues(refused("CourierProfile", "CourierProfile_ok"), "courierProfile.create")).toBe("courierProfile.create: 23514 CourierProfile_ok");
    // gravada por dentro de outra tabela
    const nested = withoutValues(refused("CourierProfile", "CourierProfile_ok"), "user.update");
    expect(nested).toBe("user.update: 23514 CourierProfile_ok");
    // quem confere horário dobrado e trava procura o código e o nome da regra
    expect(withoutValues(refused("CourierDay", "CourierDay_no_overlap", "23P01", "exclusion"), "courierDay.create")).toMatch(/23P01.*CourierDay_no_overlap/);
    expect(withoutValues(`PostgresError { code: "40P01", message: "deadlock detected", detail: Some("Process 1 waits") }`, "courierDay.update")).toBe("courierDay.update: 40P01 deadlock detected");
  });

  it("rede de motoboys: campo inválido diz qual campo, sem o que foi mandado", () => {
    const m = `\nInvalid \`prisma.courierProfile.create()\` invocation:\n\n{\n  data: {\n    userId: 5,\n            ~\n    legalName: "João Pereira, constraint \\"Pereira\\"",\n    phone: "18900001111"\n  }\n}\n\nArgument \`userId\`: Invalid value provided. Expected String, provided Int.`;
    expect(withoutValues(m, "courierProfile.create")).toBe("courierProfile.create: campo userId");
  });

  it("rede de motoboys: banco fora do ar e registro que não existe continuam claros", () => {
    expect(withoutValues("\nInvalid `prisma.courierDay.findMany()` invocation:\n\n\nCan't reach database server at `db:5432`", "courierDay.findMany")).toContain("Can't reach database server");
    expect(withoutValues("Invalid `x` invocation:\n\nAn operation failed because it depends on one or more records that were required but not found. No record was found for an update.", "courierCase.update")).toContain("No record was found");
    expect(withoutValues("Unique constraint failed on the fields: (`cpfHash`)", "courierProfile.update")).toBe("courierProfile.update: cpfHash");
    expect(withoutValues("algo novo com João Pereira", "courierProfile.update")).toBe("courierProfile.update: erro sem detalhe");
  });

  it("resto do app: a mensagem inteira, menos a linha recusada", () => {
    const usual = "\nInvalid `prisma.user.create()` invocation:\n\n\nUnique constraint failed on the fields: (`email`)";
    expect(withoutValues(usual, "user.create")).toBe(usual);
    // Order.courierId é o entregador da loja, não a rede
    const order = "\nInvalid `prisma.order.update()` invocation:\n\n\nForeign key constraint violated on the constraint: `Order_courierId_fkey`";
    expect(withoutValues(order, "order.update")).toBe(order);
    const store = withoutValues(refused("Store", "Store_ok"), "store.create");
    expect(store).toMatch(/Invalid `prisma\.x\.create\(\)`[\s\S]*23514[\s\S]*Store_ok[\s\S]*Failing row contains \(…\)$/);
    expect(store).not.toMatch(VALUES);
  });

  it("consulta escrita à mão não diz a tabela: os valores saem sempre", () => {
    for (const [code, text, kept] of [
      ["23502", 'Failing row contains (cmy4, null, João Pereira (Jão), "x"), 18900001111).', "23502"],
      ["23505", "Key (phone, name)=(18900001111, João) already exists.", "Key (phone, name)=(…)"],
      ["23P01", 'Key (id, tsrange("startsAt", "endsAt"))=(cmy4, 2026-12-26) conflicts with existing key (id)=(cmy4).', "23P01"],
      ["22P02", 'ERROR: invalid input syntax for type integer: "João Pereira 18900001111"', "invalid input syntax for type integer: …"],
      ["22P02", 'ERROR: invalid input value for enum "CourierStatus": "João Pereira"', "22P02"],
      ["22008", 'ERROR: date/time field value out of range: "2026-12-26João"', "field value out of range: …"],
      ["22003", 'ERROR: value "18900001111" is out of range for type integer', "is out of range for type integer"],
    ] as const) {
      const out = withoutValues(raw(code, text), "$executeRaw");
      expect(out, text).not.toMatch(VALUES);
      expect(out, text).toContain(kept);
    }
  });
});
