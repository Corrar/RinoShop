/* Autoteste da sacola (lógica pura) — `npx tsx scripts/cart-check.ts`
   Não precisa de banco: cobre totais, cada tipo de cupom, pedido mínimo e a mensagem do WhatsApp. */
import {
  addLine,
  buildOrderMessage,
  computeTotals,
  discountPercent,
  evaluateCoupon,
  findCoupon,
  lineKey,
  resolveLines,
  setLineNote,
  setLineQty,
  unitPrice,
  validateCheckout,
  type CartCoupon,
  type CartProduct,
  type StoredLine,
} from "../src/lib/cart";
import { whatsappLink } from "../src/lib/utils";

let failed = 0;
let passed = 0;
function check(name: string, cond: boolean, detail?: unknown) {
  if (cond) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name}`, detail === undefined ? "" : JSON.stringify(detail));
  }
}
const eq = (name: string, got: unknown, want: unknown) => check(`${name} (= ${JSON.stringify(want)})`, got === want, { got });

const products: CartProduct[] = [
  { id: "smash", name: "Smash Duplo", price: 2890, promoPrice: 2490, available: true },
  { id: "xtudo", name: "X-Tudo da Casa", price: 3290, promoPrice: null, available: true },
  { id: "batata", name: "Batata Rústica", price: 1890, promoPrice: null, available: true },
  { id: "off", name: "Item fora do ar", price: 1000, promoPrice: null, available: false },
  { id: "weird", name: "Promo maior", price: 1000, promoPrice: 1500, available: true },
];
const byId = new Map(products.map((p) => [p.id, p]));

const coupons: CartCoupon[] = [
  { id: "c1", code: "ZE10", title: "10% em todo o cardápio", discountType: "PERCENT", discountValue: 10, minOrder: null },
  { id: "c2", code: "FRETEZERO", title: "Entrega grátis acima de R$ 50", discountType: "FREE_DELIVERY", discountValue: 0, minOrder: 5000 },
  { id: "c3", code: "NONNA5", title: "R$ 5 OFF", discountType: "FIXED", discountValue: 500, minOrder: 2000 },
  { id: "c4", code: "BRINDE", title: "Refri lata grátis", discountType: "GIFT", discountValue: 0, minOrder: null },
  { id: "c5", code: "MEGA", title: "R$ 500 OFF", discountType: "FIXED", discountValue: 50000, minOrder: null },
];

console.log("\nPreços");
eq("promo válida", unitPrice(products[0]), 2490);
eq("promo maior que preço é ignorada", unitPrice(products[4]), 1000);
eq("% OFF", discountPercent(products[0]), 14);

console.log("\nLinhas");
let lines: StoredLine[] = [];
lines = addLine(lines, "smash", 2, "  sem   cebola ");
lines = addLine(lines, "batata", 1);
lines = addLine(lines, "smash", 1, "Sem cebola"); // mesma obs (normalizada) => soma
eq("mesma obs soma na mesma linha", lines.length, 2);
eq("qtd somada", lines[0].qty, 3);
eq("obs limpa", lines[0].note, "sem cebola");
lines = addLine(lines, "smash", 1); // sem obs => outra linha
eq("obs diferente vira outra linha", lines.length, 3);
lines = setLineQty(lines, lineKey("smash", ""), 0);
eq("qtd 0 remove", lines.length, 2);
lines = setLineQty(lines, lineKey("smash", "sem cebola"), 2);
eq("altera qtd", lines[0].qty, 2);
lines = addLine(lines, "off", 1);
lines = addLine(lines, "ghost", 1);
const resolved = resolveLines(lines, byId);
eq("indisponível/inexistente fica fora", resolved.length, 2);
eq("total da linha usa promo", resolved[0].lineTotal, 4980);
let merged = addLine([], "xtudo", 1, "bem passado");
merged = addLine(merged, "xtudo", 2);
merged = setLineNote(merged, lineKey("xtudo", "bem passado"), "");
eq("editar obs para igual mescla", merged.length === 1 && merged[0].qty === 3, true);

console.log("\nTotais (sem cupom)");
// 2x Smash (24,90) + 1x Batata (18,90) = 68,70
const base = computeTotals({ lines: resolved, mode: "DELIVERY", deliveryFee: 500, coupon: null });
eq("itens", base.count, 3);
eq("subtotal", base.subtotal, 6870);
eq("taxa", base.deliveryCharged, 500);
eq("total", base.total, 7370);
const pickup = computeTotals({ lines: resolved, mode: "PICKUP", deliveryFee: 500, coupon: null });
eq("retirada sem taxa", pickup.total, 6870);
const unknownFee = computeTotals({ lines: resolved, mode: "DELIVERY", deliveryFee: null, coupon: null });
eq("taxa a combinar não soma", unknownFee.total, 6870);
check("taxa a combinar = null", unknownFee.deliveryCharged === null);

console.log("\nCupons");
const pct = computeTotals({ lines: resolved, mode: "DELIVERY", deliveryFee: 500, coupon: findCoupon(coupons, " ze10 ") });
eq("PERCENT: desconto 10% de 68,70 (arred.)", pct.discount, 687);
eq("PERCENT: total", pct.total, 6870 - 687 + 500);

const free = computeTotals({ lines: resolved, mode: "DELIVERY", deliveryFee: 500, coupon: findCoupon(coupons, "FRETEZERO") });
eq("FREE_DELIVERY: taxa zerada", free.deliveryCharged, 0);
eq("FREE_DELIVERY: total", free.total, 6870);
const freePickup = computeTotals({ lines: resolved, mode: "PICKUP", deliveryFee: 500, coupon: findCoupon(coupons, "FRETEZERO") });
check("FREE_DELIVERY na retirada não vale", freePickup.coupon?.valid === false && Boolean(freePickup.coupon?.reason));

const small = resolveLines([{ key: "batata", productId: "batata", qty: 1, note: "" }], byId);
const minFail = computeTotals({ lines: small, mode: "DELIVERY", deliveryFee: 500, coupon: findCoupon(coupons, "FRETEZERO") });
check("minOrder: abaixo do mínimo não vale", minFail.coupon?.valid === false);
eq("minOrder: quanto falta", minFail.coupon?.missing, 5000 - 1890);
eq("minOrder: total sem desconto", minFail.total, 1890 + 500);

const fixed = computeTotals({ lines: resolved, mode: "PICKUP", deliveryFee: 500, coupon: findCoupon(coupons, "NONNA5") });
eq("FIXED: desconto", fixed.discount, 500);
eq("FIXED: total", fixed.total, 6370);
const fixedMin = evaluateCoupon(coupons[2], { subtotal: 1999, mode: "PICKUP", deliveryFee: 0 });
check("FIXED: mínimo de R$ 20 respeitado", !fixedMin.valid && fixedMin.missing === 1);
const huge = computeTotals({ lines: small, mode: "PICKUP", deliveryFee: 0, coupon: findCoupon(coupons, "MEGA") });
eq("FIXED: nunca negativo", huge.total, 0);

const gift = computeTotals({ lines: resolved, mode: "DELIVERY", deliveryFee: 500, coupon: findCoupon(coupons, "brinde") });
check("GIFT: válido e sem mudar valores", gift.coupon?.valid === true && gift.total === base.total);
eq("GIFT: brinde", gift.coupon?.gift, "Refri lata grátis");
check("cupom inexistente", findCoupon(coupons, "NAOEXISTE") === null);
check("sacola vazia invalida cupom", evaluateCoupon(coupons[0], { subtotal: 0, mode: null, deliveryFee: 0 }).valid === false);

console.log("\nMensagem do WhatsApp");
const msg = buildOrderMessage({
  storeName: "Burguer do Zé",
  lines: resolved,
  totals: pct,
  mode: "DELIVERY",
  customer: { name: "Maria Souza", address: "Rua das Flores, 120 — Centro", reference: "Casa azul" },
  payment: "CASH",
  changeFor: 10000,
});
console.log(
  msg
    .split("\n")
    .map((l) => `    │ ${l}`)
    .join("\n"),
);
check("cabeçalho com nome da loja", msg.startsWith("*Novo pedido — Burguer do Zé*"));
check("item com qtd e total", msg.includes("2x Smash Duplo — R$ 49,80"));
check("observação do item", msg.includes("_Obs.: sem cebola_"));
check("segundo item", msg.includes("1x Batata Rústica — R$ 18,90"));
check("subtotal", msg.includes("Subtotal: R$ 68,70"));
check("desconto com código", msg.includes("Desconto (cupom ZE10): -R$ 6,87"));
check("taxa de entrega", msg.includes("Taxa de entrega: R$ 5,00"));
check("total em negrito", msg.includes("*Total: R$ 66,83*"));
check("endereço e referência", msg.includes("Rua das Flores, 120 — Centro") && msg.includes("Ref.: Casa azul"));
check("pagamento com troco", msg.includes("*Pagamento:* Dinheiro (troco para R$ 100,00)"));
check("nome do cliente", msg.includes("*Nome:* Maria Souza"));
check("sem NBSP", !msg.includes(" "));

const msgPickup = buildOrderMessage({
  storeName: "Burguer do Zé",
  lines: resolved,
  totals: computeTotals({ lines: resolved, mode: "PICKUP", deliveryFee: 500, coupon: findCoupon(coupons, "BRINDE") }),
  mode: "PICKUP",
  customer: { name: "João", address: "não deve aparecer" },
  payment: "CARD",
  storeClosed: true,
});
check("retirada: sem taxa e sem endereço", msgPickup.includes("*Retirada no local*") && !msgPickup.includes("Taxa de entrega") && !msgPickup.includes("não deve aparecer"));
check("retirada: cartão na retirada", msgPickup.includes("Cartão na retirada"));
check("brinde na mensagem", msgPickup.includes("Brinde (cupom BRINDE): Refri lata grátis"));
check("aviso de loja fechada", msgPickup.includes("loja fechada"));

const msgFree = buildOrderMessage({
  storeName: "X",
  lines: resolved,
  totals: free,
  mode: "DELIVERY",
  customer: { name: "Ana", address: "Rua 1, 10" },
  payment: "PIX",
});
check("entrega grátis por cupom", msgFree.includes("Taxa de entrega: grátis (cupom FRETEZERO)"));
check("pix", msgFree.includes("*Pagamento:* Pix"));

const link = whatsappLink("18 99123-4567", msg)!;
check("link wa.me com DDI", link.startsWith("https://wa.me/5518991234567?text="));
check("link decodifica a mensagem", decodeURIComponent(link.split("?text=")[1]) === msg);

console.log("\nValidação do checkout");
const v1 = validateCheckout({ lines: resolved, modes: ["DELIVERY", "PICKUP"], mode: "DELIVERY", name: "", address: "", payment: null, changeFor: null, total: 100 });
check("exige nome, endereço e pagamento", Boolean(v1.name && v1.address && v1.payment));
const v2 = validateCheckout({ lines: resolved, modes: ["DELIVERY", "PICKUP"], mode: "PICKUP", name: "Zé", address: "", payment: "PIX", changeFor: null, total: 100 });
eq("retirada não exige endereço", Object.keys(v2).length, 0);
const v3 = validateCheckout({ lines: resolved, modes: ["DELIVERY"], mode: "DELIVERY", name: "Zé", address: "Rua 1, 10", payment: "CASH", changeFor: 5000, total: 7370 });
check("troco menor que o total", Boolean(v3.changeFor));

console.log(`\n${passed} ok, ${failed} falha(s)`);
if (failed) process.exit(1);
