import { NextRequest } from "next/server"
import { describe, expect, it, vi } from "vitest"

vi.mock("@/lib/auth", () => ({ signOut: vi.fn() }))

import { signOut } from "@/lib/auth"
import { GET } from "./route"

describe("saída por rota", () => {
  it.each([false, true])(
    "expira todos os cookies de sessão na resposta (secure=%s)",
    async (secure) => {
      const prefix = secure ? "__Secure-authjs" : "authjs"
      const cookies = [0, 1].map((chunk) => ({
        name: `${prefix}.session-token.${chunk}`,
        value: "",
        options: { path: "/", httpOnly: true, sameSite: "lax" as const, secure, maxAge: 0 },
      }))
      vi.mocked(signOut).mockResolvedValue({ cookies })

      const response = await GET(
        new NextRequest("https://agenda.example/api/auth/sair?next=/entrar"),
      )

      expect(signOut).toHaveBeenCalledWith({ redirect: false })
      expect(response.headers.get("location")).toBe("https://agenda.example/entrar")
      expect(response.headers.get("cache-control")).toBe("no-store")
      for (const cookie of cookies) {
        expect(response.cookies.get(cookie.name)).toMatchObject({
          name: cookie.name,
          value: "",
          ...cookie.options,
        })
      }
    },
  )

  it("redireciona para o início quando o destino aponta para outro site", async () => {
    vi.mocked(signOut).mockResolvedValue({ cookies: [] })
    const response = await GET(
      new NextRequest("https://agenda.example/api/auth/sair?next=//outro.example"),
    )
    expect(response.headers.get("location")).toBe("https://agenda.example/")
  })
})
