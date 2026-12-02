import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Route, Routes } from "react-router-dom";
import { MAIN_NAV, STOCK_NAV } from "../../components/ErpShell";
import { erpContext, mockFetch, renderErp } from "../../test/utils";
import { OrderBoardPage } from "./OrderBoardPage";
import { PickingPage } from "./PickingPage";

beforeEach(() => vi.stubEnv("VITE_BI_API_URL", "https://api.test"));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const emptyBoard = {
  summary: { open: 0, picking: 0, conferring: 0, done: 0, shortages: 0 },
  items: [],
};

test.each([MAIN_NAV, STOCK_NAV].map((menu) => ({ menu })))("destaca a expedição no menu %#", ({ menu }) => {
  expect(menu.filter((item) => item.fulfillment).map((item) => item.label)).toEqual([
    "Quadro de status", "Kanban", "Conferência",
  ]);
});

const attendance = {
  protocol: "DIGI-9",
  customerName: "Mercado Central",
  orders: [{ position: 1, orderId: "10", number: "100", netTotal: "50.00" }],
  marks: { nf: "pending", sep: "pending", conf: "pending", prep: "pending", ship: "pending", delivered: "pending" },
  status: "open",
  elapsedSeconds: 0,
  running: false,
  path: "/erp/pedidos/separacao/DIGI-9",
};

test("inclui um pedido em atendimento aberto pelo detalhamento", async () => {
  let current = attendance;
  mockFetch((call) => {
    if (call.method === "POST" && call.url === "/attendances/DIGI-9/orders") {
      expect(call.body).toEqual({ orderNumber: "101" });
      current = { ...attendance, orders: [...attendance.orders, { position: 2, orderId: "11", number: "101", netTotal: "10.00" }] };
    }
    return { body: current };
  });
  renderErp(<PickingPage protocol="DIGI-9" />, { context: erpContext(["*"]) });
  await userEvent.type(await screen.findByLabelText("Número do pedido"), "101");
  await userEvent.click(screen.getByRole("button", { name: "Adicionar pedido" }));
  expect(await screen.findByText(/2º #101/)).toBeInTheDocument();
});

test("abre um atendimento no quadro e mostra o protocolo", async () => {
  let opened = false;
  mockFetch((call) => {
    if (call.method === "POST" && call.url === "/attendances") {
      opened = true;
      return { status: 201, body: { ...attendance, status: "open" } };
    }
    if (call.method === "GET") {
      return { body: opened ? { summary: { ...emptyBoard.summary, open: 1 }, items: [attendance] } : emptyBoard };
    }
    return undefined;
  });
  renderErp(<OrderBoardPage />, { context: erpContext(["*"]) });
  await userEvent.type(await screen.findByLabelText("Código do cliente"), "c1");
  await userEvent.type(screen.getByLabelText("Protocolo Digisac"), "digi-9");
  await userEvent.type(screen.getByLabelText("Pedidos"), "100");
  await userEvent.click(screen.getByRole("button", { name: "Abrir atendimento" }));
  expect(await screen.findByText("DIGI-9")).toBeInTheDocument();
});

test("quantidade menor pede confirmação da falta", async () => {
  const picking = {
    ...attendance,
    status: "picking",
    elapsedSeconds: 12,
    running: true,
    lines: [{
      orderId: "10", position: 0, productId: "p1", code: "CAN", name: "Caneca",
      expectedQty: "10", pickedQty: null, unitPrice: "5.00", location: null,
      shortageNote: null, shortageConfirmed: false, missingQty: null, done: false,
    }],
    events: [],
    progress: { expectedQty: "10", pickedQty: "0", percent: 0 },
    summary: {
      orderCount: 1, initialValue: "50.00", finalValue: "50.00",
      separatedItems: 0, missingItems: 0, expectedItems: 1, shortageValue: "0.00",
    },
    mercosNote: "O quadro local é a referência.",
  };
  mockFetch((call) => {
    if (call.method === "GET") return { body: picking };
    return {
      status: 422,
      body: { detail: { code: "shortage_confirmation", message: "Confirme a falta." } },
    };
  });
  renderErp(
    <Routes>
      <Route path="/erp/pedidos/separacao/:protocol" element={<PickingPage />} />
    </Routes>,
    { route: "/erp/pedidos/separacao/DIGI-9", context: erpContext(["*"]) },
  );
  await userEvent.type(await screen.findByLabelText("Local de Caneca"), "A1");
  await userEvent.type(screen.getByLabelText("Quantidade de Caneca"), "9");
  await userEvent.click(screen.getByRole("button", { name: "Lançar" }));
  expect(await screen.findByText(/Faltou quantidade/)).toBeInTheDocument();
  expect(screen.getByLabelText("Observação de falta de Caneca")).toBeInTheDocument();
});

test("comercial abre o mesmo protocolo e não edita o quadro", async () => {
  mockFetch(() => ({
    body: { summary: { ...emptyBoard.summary, open: 1 }, items: [{ ...attendance, customerCode: "C1" }] },
  }));
  renderErp(<OrderBoardPage />, { context: erpContext(["read", "orders:write"]) });
  expect(await screen.findByRole("link", { name: "DIGI-9" })).toHaveAttribute("href", "/erp/pedidos/separacao/DIGI-9");
  expect(screen.getByRole("button", { name: "Detalhamento" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "NF do atendimento DIGI-9" })).toBeDisabled();
  expect(screen.queryByRole("button", { name: "Abrir atendimento" })).not.toBeInTheDocument();
});
