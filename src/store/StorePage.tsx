import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { z } from "zod";
import "./store.css";

const API_URL = (import.meta.env.VITE_BI_API_URL || "").replace(/\/$/, "");
const LOGIN_URL = "https://xnamai.meuspedidos.com.br/entrar";
const ACCESS_URL = "https://xnamai.meuspedidos.com.br/solicitar-acesso";

const catalogSchema = z.object({
  page: z.number(),
  items: z.array(z.object({
    id: z.string(),
    name: z.string(),
    code: z.string().nullable(),
    image: z.string().nullable(),
    unit: z.string().nullable(),
  })),
  loginUrl: z.string().optional(),
  accessUrl: z.string().optional(),
  unavailable: z.boolean().optional(),
});

type Catalog = z.infer<typeof catalogSchema>;

async function loadCatalog(query: string, page: number): Promise<Catalog> {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (page > 1) params.set("page", String(page));
  const response = await fetch(`${API_URL}/api/v1/store/catalog?${params.toString()}`);
  if (!response.ok) throw new Error("Catálogo indisponível");
  return catalogSchema.parse(await response.json());
}

export function StorePage() {
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const catalog = useQuery({
    queryKey: ["store-catalog", query, page],
    queryFn: () => loadCatalog(query, page),
  });

  useEffect(() => {
    const previous = document.title;
    document.title = "xNaMai | Atacado de eletrônicos e acessórios";
    return () => {
      document.title = previous;
    };
  }, []);

  const items = catalog.data?.items ?? [];
  const loginUrl = catalog.data?.loginUrl || LOGIN_URL;
  const accessUrl = catalog.data?.accessUrl || ACCESS_URL;

  return (
    <div className="store">
      <a className="store-skip" href="#catalogo">Ir para o catálogo</a>
      <header className="store-bar">
        <a className="store-logo" href="#topo">xNaMai</a>
        <nav aria-label="Loja">
          <a href="#catalogo">Catálogo</a>
          <a href="#como-funciona">Como funciona</a>
          <a href="#quem-somos">Quem somos</a>
          <a href="#onde">Onde nos encontrar</a>
        </nav>
        <div className="store-access">
          <a className="store-ghost" href={loginUrl}>Já tenho cadastro</a>
          <a className="store-solid" href={accessUrl}>Solicitar acesso</a>
        </div>
      </header>

      <main id="topo">
        <section className="store-hero">
          <p className="store-kicker">Distribuidora · Brás / SP</p>
          <h1>O futuro já está aqui</h1>
          <p>
            Eletrônicos e acessórios de celular no atacado. O catálogo desta página é o mesmo de
            xnamai.meuspedidos.com.br. O preço aparece depois do acesso do cliente.
          </p>
          <div className="store-hero-actions">
            <a className="store-solid" href="#catalogo">Ver catálogo</a>
            <a className="store-ghost" href={loginUrl}>Entrar</a>
          </div>
        </section>

        <section id="catalogo" className="store-catalog" aria-label="Catálogo">
          <div className="store-catalog-head">
            <h2>Catálogo</h2>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                setPage(1);
                setQuery(draft.trim());
              }}
            >
              <label>
                <span className="store-sr">Buscar produto</span>
                <input
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder="Buscar no catálogo"
                />
              </label>
              <button type="submit">Buscar</button>
            </form>
          </div>
          {catalog.isLoading && <p className="store-note">Carregando o catálogo…</p>}
          {catalog.isError && (
            <p className="store-note" role="alert">
              Não foi possível carregar o catálogo agora. O acesso do cliente continua em{" "}
              <a href={loginUrl}>meuspedidos</a>.
            </p>
          )}
          {catalog.data?.unavailable && (
            <p className="store-note" role="status">O catálogo público não respondeu. Tente de novo em instantes.</p>
          )}
          <ul className="store-grid">
            {items.map((item) => (
              <li key={item.id}>
                <a href={loginUrl}>
                  {item.image ? <img src={item.image} alt="" /> : <span className="store-photo">Sem foto</span>}
                  <strong>{item.name}</strong>
                  <small>{item.code ? `Cód. ${item.code}` : "Preço após o login"}</small>
                </a>
              </li>
            ))}
          </ul>
          {catalog.data && items.length === 0 && !catalog.data.unavailable && (
            <p className="store-note">Nenhum produto encontrado para essa busca.</p>
          )}
          <div className="store-pager">
            <button type="button" disabled={page === 1 || catalog.isFetching} onClick={() => setPage((current) => current - 1)}>
              Anterior
            </button>
            <span>Página {page}</span>
            <button type="button" disabled={catalog.isFetching || items.length < 48} onClick={() => setPage((current) => current + 1)}>
              Próxima
            </button>
          </div>
        </section>

        <section id="como-funciona" className="store-panel">
          <h2>Como funciona o atacado</h2>
          <p>Pedido mínimo de R$ 800. Quem já é cliente entra no catálogo e faz o pedido. Quem ainda não tem acesso solicita o cadastro e o atendimento retorna o contato.</p>
          <div className="store-hero-actions">
            <a className="store-solid" href={accessUrl}>Solicitar acesso</a>
            <a className="store-ghost" href={loginUrl}>Já possuo cadastro</a>
          </div>
        </section>

        <section id="quem-somos" className="store-panel">
          <h2>Quem somos</h2>
          <p>
            A xNaMai atua desde 2012 no Brás, em São Paulo, com eletrônicos e acessórios de celular
            para o atacado. O atendimento é feito pela equipe, e o pedido do cliente cadastrado segue
            no catálogo.
          </p>
        </section>

        <section id="onde" className="store-panel">
          <h2>Onde nos encontrar</h2>
          <p>Rua Hannemann, 415 — Loja térreo 112, 116 e 117. Brás/SP, CEP 03031-040.</p>
          <p>
            <a href="https://www.instagram.com/xnamai/">Instagram</a>
            {" · "}
            <a href="https://www.tiktok.com/@xnamai">TikTok</a>
            {" · "}
            <a href="https://www.youtube.com/@xnamaioficial/shorts">YouTube</a>
          </p>
        </section>
      </main>
      <footer className="store-foot">
        <span>xNaMai · atacado</span>
        <Link to="/inicio">Área interna</Link>
      </footer>
    </div>
  );
}
