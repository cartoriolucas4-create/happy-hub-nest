import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/barbearia/$slug/agendar")({
  // O agendamento público não usa autenticação social nem exige login.
  beforeLoad: ({ params, search }) => {
    throw redirect({ to: "/$slug/agendar", params: { slug: params.slug }, search: (previous) => ({ ...previous, ...search }), replace: true });
  },
});
