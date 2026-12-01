import { z } from "zod"
import { serviceSchema } from "@/features/services/schemas"

export const packageSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(2, "Informe um nome com pelo menos 2 caracteres.")
      .max(100, "Use até 100 caracteres no nome."),
    priceCents: z
      .number()
      .int()
      .min(0, "O valor do pacote não pode ser negativo.")
      .max(100_000_000, "O valor máximo do pacote é R$ 1.000.000,00."),
    description: serviceSchema.shape.description.default(""),
    photoUrls: serviceSchema.shape.photoUrls,
    photoFocus: serviceSchema.shape.photoFocus,
    items: z
      .array(
        z.object({
          serviceId: z.string().min(1, "Escolha um serviço."),
          quantity: z
            .number()
            .int("Use uma quantidade inteira.")
            .min(1, "Informe pelo menos uma sessão.")
            .max(50, "Use até 50 sessões por serviço."),
        }),
      )
      .min(1, "Inclua pelo menos um serviço no pacote.")
      .max(20, "Use até 20 serviços por pacote."),
  })
  .refine(
    (v) => new Set(v.items.map((i) => i.serviceId)).size === v.items.length,
    "Não repita o serviço; ajuste a quantidade.",
  )
  .refine(
    (v) => v.items.reduce((n, i) => n + i.quantity, 0) <= 100,
    "Use até 100 sessões por pacote.",
  )

/** Divisão em centavos, sem perder o resto do valor contratado. */
export function sessionPrices(total: number, count: number): number[] {
  if (!Number.isInteger(total) || total < 0 || !Number.isInteger(count) || count < 1)
    throw new Error("Valor ou quantidade inválidos.")
  return Array.from(
    { length: count },
    (_, i) => Math.floor(total / count) + (i < total % count ? 1 : 0),
  )
}

export function occupyingSession(status: string) {
  return status === "PENDING" || status === "CONFIRMED" || status === "DONE"
}
