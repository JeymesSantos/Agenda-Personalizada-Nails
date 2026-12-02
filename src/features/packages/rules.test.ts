import { describe, expect, it } from "vitest"
import { occupyingSession, packageSchema, sessionPrices } from "./rules"

describe("regras de pacotes", () => {
  it("distribui todos os centavos sem alterar o total", () => {
    expect(sessionPrices(10001, 4)).toEqual([2501, 2500, 2500, 2500])
    expect(sessionPrices(2, 4)).toEqual([1, 1, 0, 0])
    expect(() => sessionPrices(100, 0)).toThrow()
  })
  it("libera sessões canceladas e faltas, preservando reservas e conclusões", () => {
    expect(["PENDING", "CONFIRMED", "DONE"].every(occupyingSession)).toBe(true)
    expect(["CANCELLED", "NO_SHOW"].some(occupyingSession)).toBe(false)
  })
  it("recusa serviços repetidos, quantidades inválidas e pacotes excessivos", () => {
    const base = { title: "Pacote", priceCents: 10000 }
    expect(
      packageSchema.safeParse({ ...base, items: [{ serviceId: "a", quantity: 4 }] }).success,
    ).toBe(true)
    expect(
      packageSchema.safeParse({
        ...base,
        items: [
          { serviceId: "a", quantity: 1 },
          { serviceId: "a", quantity: 2 },
        ],
      }).success,
    ).toBe(false)
    expect(
      packageSchema.safeParse({ ...base, items: [{ serviceId: "a", quantity: 0 }] }).success,
    ).toBe(false)
    expect(
      packageSchema.safeParse({
        ...base,
        items: ["a", "b", "c"].map((serviceId) => ({ serviceId, quantity: 50 })),
      }).success,
    ).toBe(false)
  })
})
