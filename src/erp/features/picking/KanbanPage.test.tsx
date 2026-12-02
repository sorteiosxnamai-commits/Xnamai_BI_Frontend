import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { erpContext, mockFetch, renderErp } from "../../test/utils";
import { KanbanPage } from "./KanbanPage";

beforeEach(() => vi.stubEnv("VITE_BI_API_URL", "https://api.test"));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const attendance = {
  protocol: "DIGI-9",
  customerName: "Mercado Central",
  customerCode: "C1",
  orders: [{ position: 1, orderId: "10", number: "100", netTotal: "50.00" }],
  marks: { nf: "pending", sep: "pending", conf: "pending", prep: "pending", ship: "pending", delivered: "pending" },
  status: "open",
  elapsedSeconds: 0,
  running: false,
  path: "/erp/pedidos/separacao/DIGI-9",
};

test("mover o cartão manda o atendimento para a coluna", async () => {
  const posts: { url: string; body: unknown }[] = [];
  mockFetch((call) => {
    if (call.method === "POST") {
      posts.push({ url: call.url, body: call.body });
      return { body: { ...attendance, status: "picking" } };
    }
    return {
      body: {
        summary: { open: 1, picking: 0, conferring: 0, done: 0, shortages: 0 },
        items: [attendance],
      },
    };
  });
  renderErp(<KanbanPage />, { context: erpContext(["*"]) });
  expect(await screen.findByRole("link", { name: "DIGI-9" })).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText("Mover DIGI-9"), "Separação");
  expect(posts).toEqual([
    { url: "/attendances/DIGI-9/column", body: { column: "picking" } },
  ]);
});
