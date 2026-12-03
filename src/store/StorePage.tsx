import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { z } from "zod";
import clubArt from "./campaigns/club.webp";
import catalogArt from "./campaigns/catalogo.webp";
import channelsArt from "./campaigns/canais.webp";
import "./store.css";

const API_URL = (import.meta.env.VITE_BI_API_URL || "").replace(/\/$/, "");
const USE_STORE_CDN = import.meta.env.PROD && (
  !API_URL || API_URL === "https://xnamai-bi-backend.onrender.com"
);
const LOGIN_URL = "https://xnamai.meuspedidos.com.br/entrar";
const ACCESS_URL = "https://xnamai.meuspedidos.com.br/solicitar-acesso";
const CATALOG_URL = "https://xnamai.meuspedidos.com.br/";
const CLUB_URL = "https://www.clubxnamai.com.br/";
const campaigns = [
  { image: clubArt, title: "Club xNaMai", linkText: "Conhecer o Club xNaMai", href: CLUB_URL },
  { image: catalogArt, title: "Eletrônicos e acessórios", linkText: "Explorar o catálogo", href: "#catalogo" },
  { image: channelsArt, title: "Canais xNaMai", linkText: "Ver canais de atendimento", href: "https://linktr.ee/distribuidoraxnamai" },
];
const categories = [["Todos", ""], ["Fones", "fone"], ["Caixas de som", "caixa de som"], ["Cabos", "cabo"], ["Carregadores", "carregador"]];

const catalogSchema = z.object({
  page: z.number(),
  items: z.array(z.object({
    id: z.string(),
    name: z.string(),
    code: z.string().nullable(),
    image: z.string().nullable(),
    thumbnail: z.string().nullable().optional(),
    unit: z.string().nullable(),
  })),
  loginUrl: z.string().optional(),
  accessUrl: z.string().optional(),
  catalogUrl: z.string().optional(),
  unavailable: z.boolean().optional(),
  hasMore: z.boolean().optional(),
  totalPages: z.number().int().nonnegative().nullable().optional(),
});

type Catalog = z.infer<typeof catalogSchema>;

function StoreCampaigns() {
  const [active, setActive] = useState(0);
  const campaign = campaigns[active];

  function move(offset: number) {
    setActive((current) => (current + offset + campaigns.length) % campaigns.length);
  }

  return (
    <section className="store-campaigns store-frame" aria-label="Campanhas xNaMai">
      <div className="store-campaign-visual">
        <a href={campaign.href} aria-label={campaign.linkText}>
          <img src={campaign.image} alt={campaign.title} width={1600} height={700} fetchPriority={active === 0 ? "high" : "auto"} />
        </a>
        <button type="button" className="store-campaign-prev" aria-label="Campanha anterior" onClick={() => move(-1)}>
          <span aria-hidden="true">‹</span>
        </button>
        <button type="button" className="store-campaign-next" aria-label="Próxima campanha" onClick={() => move(1)}>
          <span aria-hidden="true">›</span>
        </button>
      </div>
      <div className="store-campaign-tabs" aria-label="Escolher campanha">
        {campaigns.map((item, index) => (
          <button key={item.title} type="button" aria-pressed={index === active} onClick={() => setActive(index)}>
            {item.title}
          </button>
        ))}
      </div>
      <span className="store-sr" aria-live="polite">{campaign.title}</span>
    </section>
  );
}

async function loadCatalog(query: string, page: number, signal: AbortSignal): Promise<Catalog> {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (page > 1) params.set("page", String(page));
  const endpoint = USE_STORE_CDN ? "/api/v1/store/catalog" : `${API_URL}/api/v1/store/catalog`;
  const response = await fetch(params.size ? `${endpoint}?${params}` : endpoint, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
  });
  if (!response.ok) throw new Error("Catálogo indisponível");
  return catalogSchema.parse(await response.json());
}

function ProductPhoto({ image, thumbnail, priority }: {
  image: string | null;
  thumbnail?: string | null;
  priority: boolean;
}) {
  const [attempt, setAttempt] = useState(0);
  const sources: { src: string; srcSet?: string }[] = [];
  if (thumbnail) sources.push({ src: `${USE_STORE_CDN ? "" : API_URL}${thumbnail}` });
  if (image) {
    if (!thumbnail && USE_STORE_CDN
      && /^https:\/\/arquivos\.mercos\.com\/media\/imagem_produto\/301998\/[^?#]+$/.test(image)) {
      const optimize = (width: number) => `/_vercel/image?url=${encodeURIComponent(image)}&w=${width}&q=70`;
      sources.push({ src: optimize(320), srcSet: `${optimize(320)} 1x, ${optimize(640)} 2x` });
    }
    sources.push({ src: image });
  }
  const source = sources[attempt];
  if (!source) return <span className="store-photo">Foto indisponível</span>;
  return (
    <img
      src={source.src}
      srcSet={source.srcSet}
      alt=""
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : "auto"}
      decoding="async"
      onError={() => setAttempt(attempt + 1)}
    />
  );
}

export function StorePage() {
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const catalog = useQuery({
    queryKey: ["store-catalog", query, page],
    queryFn: ({ signal }) => loadCatalog(query, page, signal),
    staleTime: 60_000,
    retry: false,
  });

  useEffect(() => {
    const previous = document.title;
    document.title = "xNaMai | Atacado de eletrônicos e acessórios";
    return () => {
      document.title = previous;
    };
  }, []);

  const items = catalog.data?.items ?? [];
  const currentPage = catalog.data?.page ?? page;
  const totalPages = catalog.data?.totalPages;
  const hasMore = catalog.data?.hasMore ?? (items.length >= 48 && page < 30);
  const loginUrl = catalog.data?.loginUrl || LOGIN_URL;
  const accessUrl = catalog.data?.accessUrl || ACCESS_URL;
  const catalogUrl = catalog.data?.catalogUrl || CATALOG_URL;

  function search(value: string) {
    setDraft(value);
    setQuery(value);
    setPage(1);
  }

  function changePage(next: number) {
    setPage(next);
    document.getElementById("catalogo")?.scrollIntoView?.({ block: "start" });
  }

  return (
    <div className="store" id="topo">
      <a className="store-skip" href="#catalogo">Ir para o catálogo</a>
      <div className="store-announcement">Atacado para lojistas <span aria-hidden="true">·</span> Pedido mínimo de R$ 800</div>
      <header className="store-bar">
        <div className="store-frame store-bar-inner">
        <a className="store-logo" href="#topo">x<span>Na</span>Mai</a>
        <nav aria-label="Loja">
          <a href="#catalogo">Catálogo</a>
          <a href="#como-funciona">Como funciona</a>
          <a href={CLUB_URL}>Club xNaMai</a>
          <a href="#onde">Nossa loja</a>
        </nav>
        <div className="store-access">
          <a className="store-ghost" href={loginUrl}>Área do cliente</a>
          <a className="store-solid" href={accessUrl}>Solicitar acesso</a>
        </div>
        </div>
      </header>

      <main className="store-main">
        <StoreCampaigns />
        <section className="store-hero store-frame">
          <div className="store-hero-copy">
          <p className="store-kicker">Distribuidora · Brás / SP</p>
          <h1>O futuro já está aqui</h1>
          <p>Eletrônicos e acessórios no atacado para abastecer sua loja.</p>
          </div>
          <div className="store-hero-actions">
            <a className="store-solid" href="#catalogo">Ver catálogo</a>
            <a className="store-ghost" href={loginUrl}>Entrar na minha conta</a>
          </div>
        </section>

        <section id="catalogo" className="store-catalog store-frame" aria-label="Catálogo">
          <div className="store-catalog-head">
            <div>
              <h2>Catálogo de produtos</h2>
              <p>Entre na sua conta para consultar preços e fazer pedidos.</p>
            </div>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                search(draft.trim());
              }}
            >
              <label>
                <span className="store-sr">Buscar produto</span>
                <input
                  type="search"
                  maxLength={80}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder="Buscar no catálogo"
                />
              </label>
              <button type="submit">Buscar</button>
            </form>
          </div>
          <div className="store-categories" aria-label="Buscas rápidas">
            {categories.map(([label, value]) => (
              <button key={label} type="button" aria-pressed={query === value} onClick={() => search(value)}>{label}</button>
            ))}
          </div>
          {catalog.isLoading && (
            <div className="store-grid" role="status" aria-label="Carregando o catálogo">
              {[0, 1, 2, 3].map((item) => <div key={item} className="store-skeleton" aria-hidden="true" />)}
            </div>
          )}
          {(catalog.isError || catalog.data?.unavailable) && (
            <div className="store-note" role="status">
              <p>O catálogo está temporariamente indisponível.</p>
              <button type="button" onClick={() => void catalog.refetch()}>Tentar novamente</button>
              <a href={catalogUrl}>Abrir Meus Pedidos</a>
            </div>
          )}
          <ul className="store-grid">
            {items.map((item, index) => (
              <li key={item.id}>
                <a href={loginUrl}>
                  <div className="store-product-media">
                    <ProductPhoto
                      key={JSON.stringify([item.thumbnail, item.image])}
                      image={item.image}
                      thumbnail={item.thumbnail}
                      priority={index < 4}
                    />
                  </div>
                  <div className="store-product-copy">
                    {item.code && <small>Cód. {item.code}</small>}
                    <strong>{item.name}</strong>
                    <span>Entrar para ver preço</span>
                  </div>
                </a>
              </li>
            ))}
          </ul>
          {catalog.data && items.length === 0 && !catalog.data.unavailable && (
            <p className="store-note">Nenhum produto encontrado para essa busca.</p>
          )}
          {(currentPage > 1 || hasMore || totalPages === 1) && <div className="store-pager" aria-label="Páginas do catálogo">
            <button type="button" disabled={currentPage === 1 || catalog.isFetching} onClick={() => changePage(currentPage - 1)}>
              Anterior
            </button>
            <span>Página {currentPage}{totalPages ? ` de ${totalPages}` : ""}</span>
            <button type="button" disabled={catalog.isFetching || !hasMore} onClick={() => changePage(currentPage + 1)}>
              Próxima
            </button>
          </div>}
        </section>

        <section id="como-funciona" className="store-panel store-frame store-wholesale">
          <h2>Como funciona o atacado</h2>
          <ol className="store-steps">
            <li><strong>Solicite o cadastro</strong><p>Nossa equipe entra em contato para dar sequência ao atendimento.</p></li>
            <li><strong>Monte seu pedido</strong><p>Entre para ver preços e escolha os produtos. Pedido mínimo de R$ 800.</p></li>
            <li><strong>Combine a entrega</strong><p>Finalize o pedido e confirme a modalidade de entrega com a equipe.</p></li>
          </ol>
          <div className="store-hero-actions">
            <a className="store-solid" href={accessUrl}>Solicitar acesso</a>
            <a className="store-ghost" href={loginUrl}>Já possuo cadastro</a>
          </div>
        </section>

        <div className="store-frame store-about">
        <section id="quem-somos" className="store-panel">
          <h2>Quem somos</h2>
          <p>
            A xNaMai atua desde 2012 no Brás, em São Paulo, com eletrônicos e acessórios de celular
            para o atacado.
          </p>
        </section>

        <section id="onde" className="store-panel">
          <h2>Onde nos encontrar</h2>
          <address>Rua Hannemann, 415<br />Lojas 112, 116 e 117, térreo<br />Brás, São Paulo · CEP 03031-040</address>
          <a href="https://www.google.com/maps/search/?api=1&query=Rua+Hannemann+415+Br%C3%A1s+S%C3%A3o+Paulo">Ver no mapa</a>
          <p>
            <a href="https://www.instagram.com/xnamai/">Instagram</a>
            {" · "}
            <a href="https://www.tiktok.com/@xnamai">TikTok</a>
            {" · "}
            <a href="https://www.youtube.com/@xnamaioficial/shorts">YouTube</a>
          </p>
        </section>
        </div>
      </main>
      <footer className="store-foot store-frame">
        <span>xNaMai Comércio de Tecnologias Ltda. · CNPJ 38.222.225/0001-65</span>
        <a href={CLUB_URL}>Club xNaMai</a>
        <Link to="/inicio">Área interna</Link>
      </footer>
    </div>
  );
}
