import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { erpRequest } from "../../api/client";
import { useCommand, useErpQuery, useInvalidateErp } from "../../api/hooks";
import { ErpApiError } from "../../api/errors";
import { useErp } from "../../auth/context";
import { CommandError, PageHeader } from "../../components/ui";
import { formatMoney } from "../../format";
import { attendanceSchema, clock, type Attendance, type PickLine, type ProductHistory, productHistorySchema } from "./pickingApi";

type Draft = { location: string; quantity: string; note: string; confirm: boolean };

export function PickingPage({
  protocol: protocolProp,
  embedded = false,
  onClose,
}: {
  protocol?: string;
  embedded?: boolean;
  onClose?: () => void;
} = {}) {
  const params = useParams();
  const protocol = protocolProp || params.protocol || "";
  const { can } = useErp();
  const editor = can("inventory:adjust");
  const encoded = encodeURIComponent(protocol);
  const attendance = useErpQuery(
    ["attendance", protocol],
    `/attendances/${encoded}`,
    attendanceSchema,
    { refetchInterval: (query) => (query.state.data?.running ? 1000 : false) },
  );
  const command = useCommand<Record<string, unknown> | undefined, Attendance>(attendanceSchema);
  const invalidate = useInvalidateErp();
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [rowError, setRowError] = useState<Record<string, string>>({});
  const [history, setHistory] = useState<PickLine | null>(null);
  const [historyBody, setHistoryBody] = useState<ProductHistory | null>(null);
  const data = attendance.data;
  const separation = editor && (data?.status === "open" || data?.status === "picking");
  const conference = editor && data?.status === "conferring";
  const title = !editor || !data ? "Detalhamento" : conference || data.status === "done" ? "Conferência" : "Separação";

  function keyOf(line: PickLine): string {
    return `${line.orderId}:${line.position}`;
  }

  function draft(line: PickLine): Draft {
    return drafts[keyOf(line)] ?? {
      location: line.location ?? "",
      quantity: line.pickedQty ?? "",
      note: line.shortageNote ?? "",
      confirm: line.shortageConfirmed,
    };
  }

  function setDraft(line: PickLine, patch: Partial<Draft>) {
    const key = keyOf(line);
    setDrafts((current) => ({ ...current, [key]: { ...draft(line), ...current[key], ...patch } }));
  }

  async function run(path: string, body?: Record<string, unknown>) {
    const result = await command.mutateAsync({ path, body }).catch(() => null);
    if (result) void invalidate("attendance", protocol);
    return result;
  }

  async function launch(line: PickLine) {
    const key = keyOf(line);
    const current = draft(line);
    if (!current.location.trim() || !current.quantity.trim()) {
      setRowError((prev) => ({ ...prev, [key]: "Escaneie o local e preencha a quantidade." }));
      return;
    }
    setRowError((prev) => ({ ...prev, [key]: "" }));
    try {
      await command.mutateAsync({
        path: `/attendances/${encoded}/picking/lines`,
        body: {
          orderId: line.orderId,
          position: line.position,
          location: current.location.trim(),
          quantity: current.quantity.trim().replace(",", "."),
          shortageNote: current.note.trim() || null,
          confirmShortage: current.confirm,
        },
      });
      void invalidate("attendance", protocol);
    } catch (error) {
      if (error instanceof ErpApiError && error.code === "shortage_confirmation") {
        setDraft(line, { confirm: false });
        setRowError((prev) => ({
          ...prev,
          [key]: "Faltou quantidade. Escreva o que aconteceu e confirme a falta. Se a quantidade estiver completa, segue direto.",
        }));
        return;
      }
      setRowError((prev) => ({ ...prev, [key]: error instanceof Error ? error.message : "Não foi possível lançar." }));
    }
  }

  async function openHistory(line: PickLine) {
    setHistory(line);
    setHistoryBody(null);
    if (!line.productId) return;
    const body = await erpRequest(`/products/${encodeURIComponent(line.productId)}/history`, productHistorySchema).catch(() => null);
    setHistoryBody(body);
  }

  return (
    <>
      <PageHeader
        title={`${title} ${protocol}`}
        subtitle={data ? `${data.customerName || data.customerCode || "Sem cliente"} · ${data.orders.map((order) => `${order.position}º #${order.number}`).join(" · ")}` : "Carregando o atendimento"}
        actions={embedded
          ? <button type="button" className="erp-btn" onClick={onClose}>Fechar</button>
          : <Link className="erp-btn" to="/erp/pedidos/quadro">Voltar ao quadro</Link>}
      />
      {attendance.isLoading && <p className="erp-muted">Carregando…</p>}
      {attendance.error && <CommandError error={attendance.error as Error} />}
      {data && (
        <>
          <section className="erp-card" aria-label="Andamento da separação">
            <div className="erp-pick-head">
              <div>
                <span className="erp-muted">Tempo de picking</span>
                <strong className="erp-pick-clock">{clock(data.elapsedSeconds)}</strong>
              </div>
              <div
                className="erp-pick-bar"
                role="progressbar"
                aria-label="Barra de evolução"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={data.progress?.percent ?? 0}
              >
                <span style={{ width: `${data.progress?.percent ?? 0}%` }} />
              </div>
              <span>{data.progress?.pickedQty ?? "0"} / {data.progress?.expectedQty ?? "0"}</span>
            </div>
            {separation && (
              <div className="erp-form-actions">
                <button type="button" className="erp-btn erp-btn-primary" disabled={command.isPending || data.status === "picking"} onClick={() => void run(`/attendances/${encoded}/picking/start`)}>
                  Iniciar separação
                </button>
                <button type="button" className="erp-btn" disabled={command.isPending || data.status !== "picking"} onClick={() => void run(`/attendances/${encoded}/picking/finish`)}>
                  Finalizar picking
                </button>
              </div>
            )}
            {conference && data.marks.conf !== "ok" && (
              <div className="erp-form-actions">
                <button type="button" className="erp-btn erp-btn-primary" disabled={command.isPending} onClick={() => void run(`/attendances/${encoded}/stages`, { stage: "conf", mark: "ok" })}>
                  Marcar conferido
                </button>
              </div>
            )}
            {!editor && <p className="erp-muted">Somente leitura. O pedido, as atividades e os anexos aparecem aqui; a edição fica com a separação e a conferência.</p>}
            {data.mercosNote && <p className="erp-muted">{data.mercosNote}</p>}
            <CommandError error={command.error} />
          </section>
          <div className="erp-table-wrap">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Produto</th>
                  <th>Pedido</th>
                  <th>Qtd</th>
                  <th>Local</th>
                  <th>Separado</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {(data.lines ?? []).map((line) => {
                  const key = keyOf(line);
                  const current = draft(line);
                  const order = data.orders.find((item) => item.orderId === line.orderId);
                  return (
                    <tr key={key}>
                      <td>
                        <button type="button" className="erp-link-button" onClick={() => void openHistory(line)}>
                          {line.name || line.code || "Item"}
                        </button>
                        <div className="erp-muted">{line.code}</div>
                      </td>
                      <td>
                        {order ? <Link to={`/erp/pedidos/${order.orderId}`}>{order.position}º #{order.number}</Link> : line.orderId}
                      </td>
                      <td>{line.expectedQty}{line.missingQty ? ` · falta ${line.missingQty}` : ""}</td>
                      <td>
                        {separation ? (
                          <input
                            aria-label={`Local de ${line.name || line.code || "item"}`}
                            value={current.location}
                            onChange={(event) => setDraft(line, { location: event.target.value })}
                          />
                        ) : (line.location || "—")}
                      </td>
                      <td>
                        {separation ? (
                          <>
                            <input
                              aria-label={`Quantidade de ${line.name || line.code || "item"}`}
                              inputMode="decimal"
                              value={current.quantity}
                              onChange={(event) => setDraft(line, { quantity: event.target.value, confirm: false })}
                              onKeyDown={(event) => {
                                if (event.key === "Enter") {
                                  event.preventDefault();
                                  void launch(line);
                                }
                              }}
                            />
                            {rowError[key] && (
                              <div>
                                <span role="alert">{rowError[key]}</span>
                                <input
                                  aria-label={`Observação de falta de ${line.name || line.code || "item"}`}
                                  value={current.note}
                                  placeholder="O que faltou"
                                  onChange={(event) => setDraft(line, { note: event.target.value })}
                                />
                                <label className="erp-check">
                                  <input
                                    type="checkbox"
                                    checked={current.confirm}
                                    onChange={(event) => setDraft(line, { confirm: event.target.checked })}
                                  />
                                  Confirmar falta
                                </label>
                              </div>
                            )}
                          </>
                        ) : (line.pickedQty || "—")}
                      </td>
                      <td>
                        {separation && (
                          <button type="button" className="erp-btn" disabled={command.isPending} onClick={() => void launch(line)}>
                            {line.done ? "Lançado" : "Lançar"}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {data.summary && (
            <section className="erp-card" aria-label="Resumo da separação">
              <h3>Detalhamento</h3>
              <p>Valor inicial {formatMoney(data.summary.initialValue)} · valor final {formatMoney(data.summary.finalValue)}</p>
              <p>{data.summary.separatedItems} separados · {data.summary.missingItems} faltando · falta {formatMoney(data.summary.shortageValue)}</p>
              <h3>Atividades</h3>
              <ul>
                {(data.events ?? []).map((event) => (
                  <li key={`${event.at ?? ""}-${event.action}-${event.operator}-${event.detail ?? ""}`}>{event.action}{event.detail ? ` — ${event.detail}` : ""}</li>
                ))}
              </ul>
            </section>
          )}
          <section className="erp-card" aria-label="Entrega">
            <h3>Entrega</h3>
            <p>Hora {clock(data.elapsedSeconds)}</p>
            <p>Anexos: sem anexo neste atendimento.</p>
            <p>Localização do celular: o Mercos não envia a posição do telefone.</p>
          </section>
        </>
      )}
      {history && (
        <div className="erp-modal-scrim">
          <div className="erp-modal" role="dialog" aria-modal="true" aria-label={`Histórico de ${history.name || history.code || "produto"}`}>
            <header>
              <h3>{history.name || history.code}</h3>
              <button type="button" className="erp-btn" onClick={() => setHistory(null)}>Fechar</button>
            </header>
            {!history.productId && <p>Este item não tem produto vinculado para abrir o histórico.</p>}
            {historyBody && (
              <>
                <p className="erp-muted">{historyBody.mercosGeolocationNote}</p>
                <h3>Pedidos</h3>
                <ul>
                  {(historyBody.orders ?? []).map((order) => (
                    <li key={`${order.number ?? ""}-${order.quantity ?? ""}-${order.total ?? ""}-${order.status ?? ""}`}>#{order.number} · {order.quantity} · {formatMoney(order.total)}</li>
                  ))}
                </ul>
                <h3>Movimentação</h3>
                <ul>
                  {(historyBody.movements ?? []).map((move) => (
                    <li key={`${move.occurredAt ?? ""}-${move.kind ?? ""}-${move.quantityDelta ?? ""}-${move.reason ?? ""}`}>{move.kind} {move.quantityDelta} {move.reason || ""}</li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
