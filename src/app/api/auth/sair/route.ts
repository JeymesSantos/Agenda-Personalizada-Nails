import { NextResponse, type NextRequest } from "next/server"

import { signOut } from "@/lib/auth"

/* Encerra a sessão (limpa o cookie) e redireciona. Usado quando o token aponta para um usuário que não existe mais. */
export async function GET(request: NextRequest) {
  const next = request.nextUrl.searchParams.get("next") ?? "/"
  const safe = next.startsWith("/") && !next.startsWith("//") ? next : "/"
  const result = await signOut({ redirect: false })
  const response = NextResponse.redirect(new URL(safe, request.url))
  // Encaminha a expiração da sessão na própria resposta de redirecionamento.
  for (const cookie of result.cookies ?? []) {
    response.cookies.set(cookie.name, cookie.value, cookie.options)
  }
  response.headers.set("Cache-Control", "no-store")
  return response
}
