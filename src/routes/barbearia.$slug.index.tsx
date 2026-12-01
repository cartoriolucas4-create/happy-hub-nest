import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/barbearia/$slug/")({
  beforeLoad: ({ params, search }) => {
    throw redirect({ to: "/$slug", params: { slug: params.slug }, search: (previous) => ({ ...previous, ...search }), replace: true });
  },
});
