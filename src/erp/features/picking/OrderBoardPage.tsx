import { type FormEvent, useState } from "react";
import { Link } from "react-router-dom";
import { buildQuery } from "../../api/client";
import { useCommand, useErpQuery, useInvalidateErp } from "../../api/hooks";
import { ErpApiError } from "../../api/errors";
import { useErp } from "../../auth/context";
import { CommandError, PageHeader } from "../../components/ui";
import { PickingPage } from "./PickingPage";
import { attendanceSchema, boardSchema, MARK_LABEL, type Attendance } from "./pickingApi";

const STAGES = ["nf", "sep", "conf", "prep", "ship", "delivered"] as const;

function nextMark(current: string): "pending" | "ok" | "error" {
  if (current === "pending") return "ok";
  if (current === "ok") return "error";
  return "pending";
}

export function OrderBoardPage() {
  const { can } = useErp();
  const editor = can("inventory:adjust");
  const [text, setText] = useState("");
  const [detail, setDetail] = useState<string | null>(null);
  const [customerCode, setCustomerCode] = useState("");
  const [protocol, setProtocol] = useState("");
  const [orders, setOrders] = useState("");
  const [local, setLocal] = useState("");
  const query = text.trim();
  const board = useErpQuery(
    ["attendances", query],
    `/attendances${buildQuery({ q: query || undefined })}`,
    boardSchema,
  );
  const create = useCommand<Record<string, unknown>, Attendance>(attendanceSchema);
  const mark = useCommand<Record<string, unknown>, Attendance>(attendanceSchema);
  const invalidate = useInvalidateErp();

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    setLocal("");
    const orderNumbers = orders.split(/[,;\s]+/).map((item) => item.trim()).filter(Boolean);
    const result = await create.mutateAsync({
      path: "/attendances",
      body: {
        customerCode: customerCode.trim() || null,
        digisacProtocol: protocol.trim() || null,
        orderNumbers,
      },
    }).catch(() => null);
    if (!result) return;
    setCustomerCode("");
    setProtocol("");
    setOrders("");
    void invalidate("attendances");
  }

  async function cycle(row: Attendance, stage: (typeof STAGES)[number]) {
    setLocal("");
    const result = await mark.mutateAsync({
      path: `/attendances/${encodeURIComponent(row.protocol)}/stages`,
      body: { stage, mark: nextMark(row.marks[stage]) },
    }).catch((error: unknown) => {
      if (error instanceof ErpApiError) setLocal(error.message);
      return null;
    });
    if (result) void invalidate("attendances");
  }

  const summary = board.data?.summary;
  return (
    <>
      <PageHeader
        title="Quadro de status"
        subtitle="Linhas de atendimento para a TV e para o estoque. O código de atendimento é o protocolo do QR code."
      />
      {summary && (
        <section className="erp-kpis" aria-label="Metas do estoque">
          <div className="erp-kpi"><span className="erp-kpi-title">Abertos</span><strong>{summary.open}</strong></div>
          <div className="erp-kpi"><span className="erp-kpi-title">Em separação</span><strong>{summary.picking}</strong></div>
          <div className="erp-kpi"><span className="erp-kpi-title">Em conferência</span><strong>{summary.conferring}</strong></div>
          <div className="erp-kpi"><span className="erp-kpi-title">Faltas confirmadas</span><strong>{summary.shortages}</strong></div>
        </section>
      )}
      <search className="erp-toolbar">
        <input
          type="search"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Protocolo, cliente ou pedido"
          aria-label="Buscar atendimento"
        />
      </search>
      {editor && (
        <form className="erp-card erp-form" onSubmit={onCreate} aria-label="Novo atendimento">
          <h3 className="erp-wide">Novo atendimento</h3>
          <label className="erp-field">
            <span>Código do cliente</span>
            <input value={customerCode} onChange={(event) => setCustomerCode(event.target.value)} />
          </label>
          <label className="erp-field">
            <span>Protocolo Digisac</span>
            <input value={protocol} onChange={(event) => setProtocol(event.target.value)} placeholder="Opcional. Vira o QR code" />
          </label>
          <label className="erp-field erp-wide">
            <span>Pedidos</span>
            <input value={orders} onChange={(event) => setOrders(event.target.value)} placeholder="Números separados por vírgula. O primeiro é o 1º pedido" />
          </label>
          <div className="erp-form-actions">
            <button type="submit" className="erp-btn erp-btn-primary" disabled={create.isPending}>Abrir atendimento</button>
            <CommandError error={create.error} local={local} />
          </div>
        </form>
      )}
      {board.isLoading && <p className="erp-muted">Carregando o quadro…</p>}
      {board.error && <CommandError error={board.error as Error} />}
      <div className="erp-table-wrap">
        <table className="erp-table">
          <thead>
            <tr>
              <th>Cód. atend.</th>
              <th>ID cliente</th>
              <th>Pedidos #</th>
              <th>Etapa status</th>
              <th>NF</th>
              <th>SEP</th>
              <th>CONF</th>
              <th>Atualização</th>
              <th>Prep logístico</th>
              <th>Saiu/entrega</th>
              <th>Entregue</th>
            </tr>
          </thead>
          <tbody>
            {(board.data?.items ?? []).map((row) => {
              return (
              <tr key={row.protocol}>
                <td>
                  <Link to={row.path}><strong>{row.protocol}</strong></Link>
                </td>
                <td>
                  <div>{row.customerCode || "—"}</div>
                  {row.customerName && <div className="erp-muted">{row.customerName}</div>}
                </td>
                <td>
                  {row.orders.map((order) => (
                    <div key={order.orderId}>{order.position}º #{order.number}</div>
                  ))}
                </td>
                <td>{row.status === "picking" ? "Separação" : row.status === "conferring" ? "Conferência" : row.status === "done" ? "Concluído" : "Aberto"}</td>
                {STAGES.slice(0, 3).map((stage) => (
                  <td key={stage}>
                    <button
                      type="button"
                      className={`erp-mark erp-mark-${row.marks[stage]}`}
                      disabled={!editor || mark.isPending}
                      aria-label={`${MARK_LABEL[stage]} do atendimento ${row.protocol}`}
                      onClick={() => void cycle(row, stage)}
                    >
                      {row.marks[stage] === "ok" ? "✓" : row.marks[stage] === "error" ? "✕" : "·"}
                    </button>
                  </td>
                ))}
                <td>
                  <button type="button" className="erp-link-button" onClick={() => setDetail(row.protocol)}>
                    Detalhamento
                  </button>
                </td>
                {STAGES.slice(3).map((stage) => (
                  <td key={stage}>
                    <button
                      type="button"
                      className={`erp-mark erp-mark-${row.marks[stage]}`}
                      disabled={!editor || mark.isPending}
                      aria-label={`${MARK_LABEL[stage]} do atendimento ${row.protocol}`}
                      onClick={() => void cycle(row, stage)}
                    >
                      {row.marks[stage] === "ok" ? "✓" : row.marks[stage] === "error" ? "✕" : "·"}
                    </button>
                  </td>
                ))}
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {detail && (
        <div className="erp-modal-scrim">
          <div className="erp-modal erp-modal-wide" role="dialog" aria-modal="true" aria-label={`Detalhamento ${detail}`}>
            <PickingPage protocol={detail} embedded onClose={() => setDetail(null)} />
          </div>
        </div>
      )}
    </>
  );
}
