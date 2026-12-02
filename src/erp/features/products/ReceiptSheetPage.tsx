import { type FormEvent, type KeyboardEvent, useState } from "react";
import { z } from "zod";
import { erpRequest } from "../../api/client";
import { useCommand, useInvalidateErp } from "../../api/hooks";
import { ErpApiError } from "../../api/errors";
import { useErp } from "../../auth/context";
import { CommandError, PageHeader } from "../../components/ui";
import { parseMoneyInput } from "../../format";

type TextKey =
  | "supplierId"
  | "supplierName"
  | "orderNumber"
  | "receivedAt"
  | "lot"
  | "code"
  | "description"
  | "variation"
  | "quantity"
  | "unitPrice"
  | "unit"
  | "stockLocation"
  | "grossWeight"
  | "height"
  | "length"
  | "width"
  | "ncm"
  | "imageUrl";

type Field = {
  key: TextKey;
  label: string;
  input?: "date" | "decimal";
  wide?: boolean;
};

/** Ordem da planilha: ordem/remessa, recebimento, medidas e os campos avulsos. */
const FIELDS: Field[] = [
  { key: "supplierId", label: "ID fornecedor" },
  { key: "supplierName", label: "Fornecedor", wide: true },
  { key: "orderNumber", label: "Nro ped." },
  { key: "receivedAt", label: "Data recebimento", input: "date" },
  { key: "lot", label: "Lote" },
  { key: "code", label: "Código" },
  { key: "description", label: "Descrição", wide: true },
  { key: "variation", label: "Variação" },
  { key: "quantity", label: "Qtd", input: "decimal" },
  { key: "unitPrice", label: "Valor un.", input: "decimal" },
  { key: "unit", label: "Unidade" },
  { key: "stockLocation", label: "Localização" },
  { key: "grossWeight", label: "Peso", input: "decimal" },
  { key: "height", label: "Altura", input: "decimal" },
  { key: "length", label: "Comprimento", input: "decimal" },
  { key: "width", label: "Largura", input: "decimal" },
  { key: "ncm", label: "NCM" },
  { key: "imageUrl", label: "Foto" },
];

const GROUPED = FIELDS.filter((field) => field.key !== "ncm" && field.key !== "imageUrl");
const MEASURES = ["grossWeight", "height", "length", "width"] as const;

type SheetRow = {
  key: string;
  selected: boolean;
  productId: string;
  known: boolean;
  onMercos: boolean;
  currentLocation: string;
  currentStock: string;
  lookupNote: string;
  status: string;
  error: string;
} & Record<TextKey, string>;

const receiptSchema = z.object({
  items: z.array(z.object({
    index: z.number(),
    action: z.enum(["created", "updated"]),
    id: z.string(),
    code: z.string().nullish(),
    name: z.string(),
    externalStock: z.string(),
    stockLocation: z.string().nullish(),
    unit: z.string().nullish(),
  })),
});

const lookupSchema = z.object({
  found: z.boolean(),
  id: z.string().optional(),
  name: z.string().optional(),
  stockLocation: z.string().nullish(),
  externalStock: z.string().optional(),
  unit: z.string().nullish(),
});

let rowSeq = 0;

function blankRow(): SheetRow {
  rowSeq += 1;
  const row = {
    key: `linha-${rowSeq}`,
    selected: false,
    productId: "",
    known: false,
    onMercos: false,
    currentLocation: "",
    currentStock: "",
    lookupNote: "",
    status: "",
    error: "",
  } as SheetRow;
  for (const field of FIELDS) row[field.key] = "";
  return row;
}

function parseMeasure(text: string): string | null {
  const raw = text.trim().replace(",", ".");
  if (!raw) return null;
  return /^\d+(\.\d{1,4})?$/.test(raw) ? raw : null;
}

function isBlank(row: SheetRow): boolean {
  return FIELDS.every((field) => !row[field.key].trim()) && !row.onMercos;
}

function validate(row: SheetRow): string | null {
  const hasIdentity = Boolean(row.description.trim() || row.code.trim() || row.productId);
  if (!hasIdentity) return "Informe a descrição ou o código.";
  if (!row.productId && !row.code.trim()) {
    if (!row.description.trim()) return "Informe a descrição para cadastrar o produto.";
    if (!parseMoneyInput(row.unitPrice)) return "Informe o valor unitário para cadastrar o produto.";
  }
  if (row.quantity.trim() && parseMeasure(row.quantity) === null) return "Quantidade inválida.";
  if (row.unitPrice.trim() && !parseMoneyInput(row.unitPrice)) return "Valor unitário inválido.";
  if (MEASURES.some((key) => row[key].trim() && parseMeasure(row[key]) === null)) {
    return "Medida inválida. Use um número maior ou igual a zero.";
  }
  if (row.imageUrl.trim() && !/^https?:\/\//i.test(row.imageUrl.trim())) {
    return "A foto precisa ser um link http ou https.";
  }
  return null;
}

function toLine(row: SheetRow): Record<string, unknown> {
  const line: Record<string, unknown> = {};
  const text: [string, string][] = [
    ["productId", row.productId],
    ["supplierId", row.supplierId],
    ["supplierName", row.supplierName],
    ["orderNumber", row.orderNumber],
    ["lot", row.lot],
    ["code", row.code],
    ["description", row.description],
    ["variation", row.variation],
    ["unit", row.unit],
    ["stockLocation", row.stockLocation],
    ["ncm", row.ncm],
    ["imageUrl", row.imageUrl],
  ];
  for (const [key, value] of text) {
    if (value.trim()) line[key] = value.trim();
  }
  if (row.receivedAt) line.receivedAt = row.receivedAt;
  const quantity = parseMeasure(row.quantity);
  if (quantity) line.quantity = quantity;
  const price = parseMoneyInput(row.unitPrice);
  if (price) line.unitPrice = price;
  for (const key of MEASURES) {
    const parsed = parseMeasure(row[key]);
    if (parsed) line[key] = parsed;
  }
  if (row.onMercos) line.onMercos = true;
  return line;
}

function focusCell(rowKey: string, column: string) {
  document.querySelector<HTMLElement>(`[data-cell="${rowKey}:${column}"]`)?.focus();
}

export function ReceiptSheetPage() {
  const { can } = useErp();
  const writable = can("products:write");
  const [rows, setRows] = useState<SheetRow[]>(() => Array.from({ length: 8 }, blankRow));
  const [formError, setFormError] = useState("");
  const save = useCommand<Record<string, unknown>, z.infer<typeof receiptSchema>>(receiptSchema);
  const invalidate = useInvalidateErp();

  function patch(key: string, recipe: (row: SheetRow) => SheetRow) {
    setRows((current) => current.map((row) => (row.key === key ? recipe(row) : row)));
  }

  function setText(key: string, field: TextKey, value: string) {
    patch(key, (row) => {
      const next = { ...row, [field]: value, status: "", error: "" };
      if (field === "code") {
        next.productId = "";
        next.known = false;
      }
      return next;
    });
  }

  async function persist(targets: SheetRow[]): Promise<boolean> {
    const active = targets.filter((row) => !isBlank(row));
    if (active.length === 0) {
      setFormError("Preencha ao menos a descrição ou o código.");
      return false;
    }
    const issues = new Map<string, string>();
    for (const row of active) {
      const message = validate(row);
      if (message) issues.set(row.key, message);
    }
    if (issues.size > 0) {
      setRows((current) => current.map((row) => ({ ...row, error: issues.get(row.key) ?? (active.some((item) => item.key === row.key) ? "" : row.error) })));
      setFormError("Há linhas para corrigir.");
      return false;
    }
    setFormError("");
    try {
      const result = await save.mutateAsync({
        path: "/products/receipts",
        body: { lines: active.map(toLine) },
      });
      setRows((current) => current.map((row) => {
        const index = active.findIndex((item) => item.key === row.key);
        if (index < 0) return row;
        const item = result.items.find((entry) => entry.index === index);
        if (!item) return row;
        const saved = item.action === "created" ? "Cadastrado" : "Estoque somado";
        return {
          ...row,
          productId: item.id,
          known: true,
          quantity: "",
          status: saved,
          error: "",
          lookupNote: item.name,
          currentStock: item.externalStock,
          currentLocation: item.stockLocation ?? row.currentLocation,
        };
      }));
      void invalidate("products");
      return true;
    } catch (error) {
      if (error instanceof ErpApiError && Array.isArray(error.detail.errors)) {
        const byIndex = new Map<number, string>();
        for (const item of error.detail.errors as { index?: number; message?: string }[]) {
          if (typeof item.index === "number" && typeof item.message === "string") byIndex.set(item.index, item.message);
        }
        setRows((current) => current.map((row) => {
          const index = active.findIndex((item) => item.key === row.key);
          const message = byIndex.get(index);
          return message ? { ...row, error: message, status: "" } : row;
        }));
      }
      return false;
    }
  }

  async function onEnter(row: SheetRow, column: string) {
    if (save.isPending) return;
    const index = rows.findIndex((item) => item.key === row.key);
    const next = rows[index + 1];
    if (isBlank(row)) {
      if (next) focusCell(next.key, column);
      return;
    }
    const ok = await persist([row]);
    if (ok && next) requestAnimationFrame(() => focusCell(next.key, column));
  }

  function onSave(event: FormEvent) {
    event.preventDefault();
    if (save.isPending) return;
    const marked = rows.filter((row) => row.selected);
    if (marked.length > 0 && marked.every(isBlank)) {
      setFormError("As linhas marcadas estão vazias.");
      return;
    }
    const targets = marked.length > 0 ? marked.filter((row) => !isBlank(row)) : rows;
    void persist(targets);
  }

  async function verify(row: SheetRow) {
    if (!row.code.trim()) {
      patch(row.key, (current) => ({ ...current, error: "Informe o código para verificar o estoque." }));
      return;
    }
    try {
      const found = await erpRequest(
        `/products/lookup?code=${encodeURIComponent(row.code.trim())}`,
        lookupSchema,
      );
      patch(row.key, (current) => {
        if (!found.found) {
          return {
            ...current,
            known: false,
            productId: "",
            currentLocation: "",
            currentStock: "",
            lookupNote: "Não cadastrado",
            error: "",
          };
        }
        return {
          ...current,
          known: true,
          productId: found.id ?? "",
          currentLocation: found.stockLocation ?? "",
          currentStock: found.externalStock ?? "0",
          lookupNote: found.name || "Encontrado",
          unit: current.unit || found.unit || "",
          error: "",
        };
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Não foi possível verificar o estoque.";
      patch(row.key, (current) => ({ ...current, error: message }));
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>, row: SheetRow, column: string) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    void onEnter(row, column);
  }

  if (!writable) {
    return (
      <PageHeader
        title="Recebimento"
        subtitle="Seu perfil não cadastra produtos no estoque."
      />
    );
  }

  const allSelected = rows.length > 0 && rows.every((row) => row.selected);

  return (
    <>
      <PageHeader
        title="Recebimento"
        subtitle="Planilha genérica para cadastrar produtos no estoque. Clique na célula para editar. Enter grava a linha. Salvar grava as linhas marcadas ou, se nenhuma estiver marcada, todas as preenchidas."
        actions={
          <>
            <button type="button" className="erp-btn" onClick={() => setRows((current) => [...current, blankRow()])}>
              Nova linha
            </button>
            <button type="submit" form="recebimento-planilha" className="erp-btn erp-btn-primary" disabled={save.isPending}>
              {save.isPending ? "Salvando…" : "Salvar"}
            </button>
          </>
        }
      />
      <p className="erp-muted">
        Unidade de medida: UN, PCT, CX ou outra. O valor unitário é o preço de compra; no primeiro cadastro ele também vira o preço de tabela. Se o código já existe, a quantidade é somada ao estoque.
      </p>
      <form id="recebimento-planilha" onSubmit={onSave} aria-label="Recebimento em lote">
        <div className="erp-sheet-wrap">
          <table className="erp-table erp-sheet">
            <thead>
              <tr>
                <th rowSpan={2}>
                  <input
                    type="checkbox"
                    aria-label="Selecionar todas as linhas"
                    checked={allSelected}
                    onChange={(event) => setRows((current) => current.map((row) => ({ ...row, selected: event.target.checked })))}
                  />
                </th>
                <th colSpan={3}>Ordem, remessa e fornecedor</th>
                <th colSpan={9}>Recebimento</th>
                <th colSpan={4}>Peso e dimensões</th>
                <th rowSpan={2}>NCM</th>
                <th rowSpan={2}>Foto</th>
                <th rowSpan={2}>Vinc. Mercos</th>
                <th rowSpan={2}>Verificar estoque</th>
              </tr>
              <tr>
                {GROUPED.map((field) => <th key={field.key}>{field.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => {
                const line = index + 1;
                return (
                  <tr key={row.key}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Selecionar linha ${line}`}
                        checked={row.selected}
                        onChange={(event) => patch(row.key, (current) => ({ ...current, selected: event.target.checked }))}
                      />
                    </td>
                    {FIELDS.map((field) => (
                      <td key={field.key} className={field.wide ? "erp-sheet-wide" : undefined}>
                        <input
                          type={field.input === "date" ? "date" : "text"}
                          inputMode={field.input === "decimal" ? "decimal" : undefined}
                          aria-label={`${field.label} linha ${line}`}
                          data-cell={`${row.key}:${field.key}`}
                          value={row[field.key]}
                          list={field.key === "unit" ? "recebimento-unidades" : undefined}
                          placeholder={field.key === "imageUrl" ? "https://" : undefined}
                          onChange={(event) => setText(row.key, field.key, event.target.value)}
                          onKeyDown={(event) => onKeyDown(event, row, field.key)}
                        />
                      </td>
                    ))}
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Vincular Mercos na linha ${line}`}
                        checked={row.onMercos}
                        onChange={(event) => patch(row.key, (current) => ({ ...current, onMercos: event.target.checked, status: "", error: "" }))}
                      />
                    </td>
                    <td>
                      <div className="erp-sheet-status">
                        <button
                          type="button"
                          className="erp-btn"
                          aria-label={`Verificar estoque da linha ${line}`}
                          onClick={() => void verify(row)}
                        >
                          Verificar
                        </button>
                        {row.lookupNote && <span>{row.lookupNote}</span>}
                        {row.currentLocation && <span>Local {row.currentLocation}</span>}
                        {row.currentStock && <span>Qtd {row.currentStock}</span>}
                        {row.status && <strong role="status">{row.status}</strong>}
                        {row.error && <span role="alert">{row.error}</span>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <datalist id="recebimento-unidades">
          <option value="UN" />
          <option value="PCT" />
          <option value="CX" />
        </datalist>
        <div className="erp-form-actions">
          <CommandError error={save.error} local={formError} />
        </div>
      </form>
    </>
  );
}
