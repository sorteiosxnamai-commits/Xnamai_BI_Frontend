import { useQuery } from "@tanstack/react-query";
import { useLocation } from "react-router-dom";
import { z } from "zod";
import { apiUrl } from "../../api/errors";
import "../../erp-panel.css";

const stages = {
  open: "Recebido",
  picking: "Em separação",
  conferring: "Em conferência",
  prep: "Em preparação logística",
  ship: "Saiu para entrega",
  delivered: "Entregue",
};

const trackingSchema = z.object({
  stage: z.enum(Object.keys(stages) as (keyof typeof stages)[]),
  orderNumbers: z.array(z.string()),
});

export function PublicTrackingPage() {
  // O fragmento mantém o token fora da URL enviada ao servidor do frontend.
  const token = useLocation().hash.slice(1);
  const valid = /^[\w-]{43}$/.test(token);
  const tracking = useQuery({
    queryKey: ["public-order-tracking", token],
    enabled: valid,
    retry: false,
    refetchInterval: 30_000,
    queryFn: async ({ signal }) => {
      const response = await fetch(`${apiUrl()}/api/v1/erp/tracking/${token}`, {
        signal,
        credentials: "omit",
        referrerPolicy: "no-referrer",
      });
      if (response.status === 404) throw new Error("Acompanhamento não encontrado.");
      if (!response.ok) throw new Error("Não foi possível consultar o andamento.");
      return trackingSchema.parse(await response.json());
    },
  });

  return (
    <main className="erp-card erp-public-tracking">
      <h1>Acompanhar pedido</h1>
      <div aria-live="polite">
        {!valid && <p>Link de acompanhamento inválido.</p>}
        {valid && tracking.isPending && <p>Consultando andamento…</p>}
        {tracking.data && (
          <>
            {tracking.data.orderNumbers.length > 0 && (
              <p>{tracking.data.orderNumbers.map((number) => `#${number}`).join(", ")}</p>
            )}
            <p><strong>{stages[tracking.data.stage]}</strong></p>
          </>
        )}
        {tracking.isError && <p>{tracking.error.message}</p>}
      </div>
    </main>
  );
}
