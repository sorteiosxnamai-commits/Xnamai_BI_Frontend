import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { MAIN_NAV } from "../../components/ErpShell";
import { erpContext, mockFetch, renderErp } from "../../test/utils";
import { ReceiptSheetPage } from "./ReceiptSheetPage";

beforeEach(() => vi.stubEnv("VITE_BI_API_URL", "https://api.test"));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test("recebimento entra no menu para quem cadastra produtos", () => {
  const item = MAIN_NAV.find((entry) => entry.to === "/erp/recebimento");
  expect(item).toMatchObject({ label: "Recebimento", permission: "products:write" });
});

test("enter grava a linha da planilha de recebimento", async () => {
  const calls: { url: string; method: string; body: unknown }[] = [];
  mockFetch((call) => {
    calls.push(call);
    if (call.method === "POST" && call.url === "/products/receipts") {
      return {
        body: {
          items: [{
            index: 0,
            action: "created",
            id: "local-1",
            code: "CAN",
            name: "Caneca",
            externalStock: "4",
            stockLocation: "A1",
            unit: "UN",
          }],
        },
      };
    }
    return undefined;
  });
  renderErp(<ReceiptSheetPage />, { context: erpContext(["products:write"]) });
  await userEvent.type(await screen.findByRole("textbox", { name: "Descrição linha 1" }), "Caneca");
  await userEvent.type(screen.getByRole("textbox", { name: "Código linha 1" }), "CAN");
  await userEvent.type(screen.getByRole("textbox", { name: "Qtd linha 1" }), "4");
  await userEvent.type(screen.getByRole("textbox", { name: "Valor un. linha 1" }), "10,50");
  await userEvent.type(screen.getByRole("textbox", { name: "Localização linha 1" }), "A1");
  await userEvent.keyboard("{Enter}");
  expect(await screen.findByRole("status")).toHaveTextContent("Cadastrado");
  const posts = calls.filter((call) => call.method === "POST");
  expect(posts).toHaveLength(1);
  const post = posts[0];
  expect(post?.url).toBe("/products/receipts");
  expect(post?.body).toMatchObject({
    lines: [{ description: "Caneca", code: "CAN", quantity: "4", unitPrice: "10.50", stockLocation: "A1" }],
  });
});

test("verificar estoque mostra o local e a quantidade do código", async () => {
  mockFetch((call) => {
    if (call.url.startsWith("/products/lookup")) {
      return {
        body: {
          found: true,
          id: "20",
          name: "Caneca",
          stockLocation: "B2",
          externalStock: "8",
          unit: "UN",
        },
      };
    }
    return undefined;
  });
  renderErp(<ReceiptSheetPage />, { context: erpContext(["products:write"]) });
  await userEvent.type(await screen.findByRole("textbox", { name: "Código linha 1" }), "CAN");
  await userEvent.click(screen.getByRole("button", { name: "Verificar estoque da linha 1" }));
  expect(await screen.findByText("Caneca")).toBeInTheDocument();
  expect(screen.getByText("Local B2")).toBeInTheDocument();
  expect(screen.getByText("Qtd 8")).toBeInTheDocument();
});

test("salvar envia só as linhas marcadas", async () => {
  const calls: { method: string; body: unknown }[] = [];
  mockFetch((call) => {
    calls.push(call);
    if (call.method === "POST") {
      return {
        body: {
          items: [{
            index: 0,
            action: "updated",
            id: "20",
            code: "CAN",
            name: "Caneca",
            externalStock: "3",
            stockLocation: null,
            unit: "UN",
          }],
        },
      };
    }
    return undefined;
  });
  renderErp(<ReceiptSheetPage />, { context: erpContext(["*"]) });
  await userEvent.type(await screen.findByRole("textbox", { name: "Código linha 1" }), "CAN");
  await userEvent.type(screen.getByRole("textbox", { name: "Qtd linha 1" }), "3");
  await userEvent.type(screen.getByRole("textbox", { name: "Código linha 2" }), "OUT");
  await userEvent.click(screen.getByRole("checkbox", { name: "Selecionar linha 1" }));
  await userEvent.click(screen.getByRole("button", { name: "Salvar" }));
  expect(await screen.findByRole("status")).toHaveTextContent("Estoque somado");
  const post = calls.find((call) => call.method === "POST");
  const body = post?.body as { lines: { code: string }[] };
  expect(body.lines).toHaveLength(1);
  expect(body.lines[0]?.code).toBe("CAN");
});

test("sem permissão de escrita não abre a planilha", () => {
  renderErp(<ReceiptSheetPage />, { context: erpContext(["read"]) });
  expect(screen.getByRole("heading", { name: "Recebimento" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Salvar" })).not.toBeInTheDocument();
});
