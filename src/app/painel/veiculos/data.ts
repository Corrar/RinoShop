import "server-only";
import type { Vehicle } from "@prisma/client";
import { centsToInput, number, phone } from "@/lib/format";
import { cleanFeatures, cleanKind, cleanPayments, vehicleImages } from "@/lib/vehicles";
import type { VehicleFormItem } from "@/components/painel/vehicle-form";

const text = (n: number | null) => (n == null ? "" : String(n));

export function toFormItem(v: Vehicle): VehicleFormItem {
  return {
    id: v.id,
    kind: cleanKind(v.kind),
    brand: v.brand,
    model: v.model,
    version: v.version,
    yearMade: text(v.yearMade),
    yearModel: text(v.yearModel),
    km: v.km == null ? "" : number(v.km),
    price: v.price == null ? "" : centsToInput(v.price),
    fuel: v.fuel,
    gearbox: v.gearbox,
    color: v.color,
    features: cleanFeatures(v.features),
    description: v.description,
    images: vehicleImages(v.images),
    payments: cleanPayments(v.payments),
    paymentNote: v.paymentNote,
    acceptsTrade: v.acceptsTrade,
    tradeNote: v.tradeNote,
    contactName: v.contactName ?? "",
    contactPhone: v.contactPhone ? (phone(v.contactPhone) ?? "") : "",
  };
}

/** Veículo novo: pagamento, troca e contato repetem o último cadastrado (quase sempre são iguais) */
export function newFormItem(last: Vehicle | null): VehicleFormItem {
  const base = last ? toFormItem(last) : null;
  return {
    kind: base?.kind ?? "CAR",
    brand: "",
    model: "",
    version: "",
    yearMade: "",
    yearModel: "",
    km: "",
    price: "",
    fuel: "",
    gearbox: "",
    color: "",
    features: [],
    description: "",
    images: [],
    payments: base?.payments ?? ["CASH"],
    paymentNote: base?.paymentNote ?? "",
    acceptsTrade: base?.acceptsTrade ?? false,
    tradeNote: base?.tradeNote ?? "",
    contactName: base?.contactName ?? "",
    contactPhone: base?.contactPhone ?? "",
  };
}
