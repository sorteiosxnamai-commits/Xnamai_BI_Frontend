import { useState } from "react";
import { Link } from "react-router-dom";
import { useCommand, useErpQuery, useInvalidateErp } from "../../api/hooks";
import { useErp } from "../../auth/context";
import { CommandError, PageHeader } from "../../components/ui";
import {
  attendanceSchema,
  boardSchema,
  KANBAN_COLUMNS,
  kanbanColumn,
  type Attendance,
  type KanbanColumnId,
} from "./pickingApi";

export function KanbanPage() {
  const { can } = useErp();
  const editor = can("inventory:adjust");
  const board = useErpQuery(["attendances", "kanban"], "/attendances", boardSchema, { refetchInterval: 15_000 });
  const move = useCommand<Record<string, unknown>, Attendance>(attendanceSchema);
  const invalidate = useInvalidateErp();
  const [over, setOver] = useState<KanbanColumnId | null>(null);
  const [local, setLocal] = useState("");
  const items = board.data?.items ?? [];

  async function place(protocol: string, column: KanbanColumnId) {
    setLocal("");
    const result = await move.mutateAsync({
      path: `/attendances/${encodeURIComponent(protocol)}/column`,
      body: { column },
    }).catch((error: unknown) => {
      setLocal(error instanceof Error ? error.message : "Não foi possível mover.");
      return null;
    });
    if (result) void invalidate("attendances");
  }

  return (
    <>
      <PageHeader
        title="Kanban"
        subtitle="Arraste o atendimento para a etapa, ou escolha no cartão. O quadro de status mostra a mesma coluna."
      />
      {board.isLoading && <p className="erp-muted">Carregando o kanban…</p>}
      {board.error && <CommandError error={board.error as Error} />}
      <CommandError error={move.error} local={local} />
      <div className="erp-kanban">
        {KANBAN_COLUMNS.map((column) => {
          const cards = items.filter((row) => kanbanColumn(row) === column.id);
          return (
            <section
              key={column.id}
              className={`erp-kanban-col${over === column.id ? " is-over" : ""}`}
              aria-label={column.label}
              onDragOver={(event) => {
                if (!editor) return;
                event.preventDefault();
                setOver(column.id);
              }}
              onDragLeave={() => setOver((current) => (current === column.id ? null : current))}
              onDrop={(event) => {
                event.preventDefault();
                setOver(null);
                const protocol = event.dataTransfer.getData("text/plain");
                if (protocol) void place(protocol, column.id);
              }}
            >
              <header>
                <h2>{column.label}</h2>
                <span>{cards.length}</span>
              </header>
              {cards.map((row) => (
                <article
                  key={row.protocol}
                  className="erp-kanban-card"
                  draggable={editor}
                  onDragStart={(event) => event.dataTransfer.setData("text/plain", row.protocol)}
                >
                  <Link to={row.path}><strong>{row.protocol}</strong></Link>
                  <span>{row.customerName || row.customerCode || "Sem cliente"}</span>
                  <span className="erp-muted">
                    {row.orders.map((order) => `${order.position}º #${order.number}`).join(" · ") || "Sem pedido"}
                  </span>
                  {editor && (
                    <label className="erp-field">
                      <span className="erp-muted">Mover</span>
                      <select
                        aria-label={`Mover ${row.protocol}`}
                        value={column.id}
                        disabled={move.isPending}
                        onChange={(event) => void place(row.protocol, event.target.value as KanbanColumnId)}
                      >
                        {KANBAN_COLUMNS.map((option) => (
                          <option key={option.id} value={option.id}>{option.label}</option>
                        ))}
                      </select>
                    </label>
                  )}
                </article>
              ))}
            </section>
          );
        })}
      </div>
    </>
  );
}
