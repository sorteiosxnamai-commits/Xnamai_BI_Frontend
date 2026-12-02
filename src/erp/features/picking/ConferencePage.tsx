import { Link } from "react-router-dom";
import { useCommand, useErpQuery, useInvalidateErp } from "../../api/hooks";
import { useErp } from "../../auth/context";
import { CommandError, PageHeader } from "../../components/ui";
import { attendanceSchema, boardSchema, clock } from "./pickingApi";

export function ConferencePage() {
  const { can } = useErp();
  const writable = can("inventory:adjust");
  const board = useErpQuery(["attendances", "conferring"], "/attendances?status=conferring", boardSchema);
  const mark = useCommand<Record<string, unknown>, unknown>(attendanceSchema);
  const invalidate = useInvalidateErp();

  return (
    <>
      <PageHeader
        title="Conferência"
        subtitle="Atendimentos que saíram da separação. Confira a contagem e marque a etapa."
      />
      {board.isLoading && <p className="erp-muted">Carregando…</p>}
      {board.error && <CommandError error={board.error as Error} />}
      <div className="erp-table-wrap">
        <table className="erp-table">
          <thead>
            <tr>
              <th>Protocolo</th>
              <th>Cliente</th>
              <th>Pedidos</th>
              <th>Tempo</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {(board.data?.items ?? []).map((row) => (
              <tr key={row.protocol}>
                <td><Link to={row.path}>{row.protocol}</Link></td>
                <td>{row.customerName || row.customerCode || "—"}</td>
                <td>{row.orders.map((order) => `${order.position}º #${order.number}`).join(", ")}</td>
                <td>{clock(row.elapsedSeconds)}</td>
                <td>
                  {writable && row.marks.conf !== "ok" && (
                    <button
                      type="button"
                      className="erp-btn erp-btn-primary"
                      disabled={mark.isPending}
                      onClick={() => void mark.mutateAsync({
                        path: `/attendances/${encodeURIComponent(row.protocol)}/stages`,
                        body: { stage: "conf", mark: "ok" },
                      }).then(() => invalidate("attendances"))}
                    >
                      Conferido
                    </button>
                  )}
                  {row.marks.conf === "ok" && <span>Conferido</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {board.data && board.data.items.length === 0 && <p className="erp-muted">Nenhum atendimento em conferência.</p>}
    </>
  );
}
