import { z } from "zod";

const orderRef = z.object({
  position: z.number(),
  orderId: z.string(),
  number: z.string().nullish(),
  netTotal: z.string().nullish(),
});

const marks = z.object({
  nf: z.string(),
  sep: z.string(),
  conf: z.string(),
  prep: z.string(),
  ship: z.string(),
  delivered: z.string(),
});

export const attendanceSchema = z.object({
  protocol: z.string(),
  digisacProtocol: z.string().nullish(),
  customerId: z.string().nullish(),
  customerCode: z.string().nullish(),
  customerName: z.string().nullish(),
  orders: z.array(orderRef),
  marks: marks,
  status: z.string(),
  elapsedSeconds: z.number(),
  running: z.boolean(),
  path: z.string(),
  shortages: z.number().optional(),
  lines: z.array(z.object({
    orderId: z.string(),
    position: z.number(),
    productId: z.string().nullish(),
    code: z.string().nullish(),
    name: z.string().nullish(),
    expectedQty: z.string(),
    pickedQty: z.string().nullish(),
    unitPrice: z.string().nullish(),
    location: z.string().nullish(),
    shortageNote: z.string().nullish(),
    shortageConfirmed: z.boolean(),
    missingQty: z.string().nullish(),
    done: z.boolean(),
  })).optional(),
  events: z.array(z.object({
    action: z.string(),
    detail: z.string().nullish(),
    operator: z.string(),
    at: z.string().nullish(),
  })).optional(),
  progress: z.object({
    expectedQty: z.string(),
    pickedQty: z.string(),
    percent: z.number(),
  }).optional(),
  summary: z.object({
    orderCount: z.number(),
    initialValue: z.string().nullish(),
    finalValue: z.string().nullish(),
    separatedItems: z.number(),
    missingItems: z.number(),
    expectedItems: z.number(),
    shortageValue: z.string().nullish(),
  }).optional(),
  mercosNote: z.string().optional(),
  estimatedBoxes: z.number().nullish(),
  estimatedMinutes: z.number().nullish(),
  delivery: z.object({
    latitude: z.number(),
    longitude: z.number(),
    capturedAt: z.string(),
    recordedAt: z.string(),
  }).nullish(),
});

export const boardSchema = z.object({
  summary: z.object({
    open: z.number(),
    picking: z.number(),
    conferring: z.number(),
    done: z.number(),
    shortages: z.number(),
  }),
  items: z.array(attendanceSchema),
});

export type Attendance = z.infer<typeof attendanceSchema>;
export type PickLine = NonNullable<Attendance["lines"]>[number];

export const MARK_LABEL: Record<keyof Attendance["marks"], string> = {
  nf: "NF",
  sep: "SEP",
  conf: "CONF",
  prep: "Prep",
  ship: "Saiu",
  delivered: "Entregue",
};

export const KANBAN_COLUMNS = [
  { id: "open", label: "Aberto" },
  { id: "picking", label: "Separação" },
  { id: "conferring", label: "Conferência" },
  { id: "prep", label: "Prep logístico" },
  { id: "ship", label: "Saiu/entrega" },
  { id: "delivered", label: "Entregue" },
] as const;

export type KanbanColumnId = (typeof KANBAN_COLUMNS)[number]["id"];

/** A coluna é a etapa em que o atendimento está agora. */
export function kanbanColumn(row: Pick<Attendance, "status" | "marks">): KanbanColumnId {
  if (row.marks.delivered === "ok") return "delivered";
  if (row.marks.ship === "ok") return "ship";
  if (row.marks.prep === "ok") return "prep";
  if (row.status === "conferring") return "conferring";
  if (row.status === "picking") return "picking";
  if (row.status === "done") return "conferring";
  return "open";
}

export function clock(total: number): string {
  const seconds = Math.max(0, Math.floor(total));
  const minutes = Math.floor(seconds / 60);
  return `${String(minutes).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

export const productHistorySchema = z.object({
  mercosGeolocationNote: z.string().optional(),
  orders: z.array(z.object({
    number: z.string().nullish(),
    quantity: z.string().nullish(),
    total: z.string().nullish(),
    status: z.string().nullish(),
  })).optional(),
  movements: z.array(z.object({
    kind: z.string().nullish(),
    quantityDelta: z.string().nullish(),
    reason: z.string().nullish(),
    occurredAt: z.string().nullish(),
  })).optional(),
});

export type ProductHistory = z.infer<typeof productHistorySchema>;
