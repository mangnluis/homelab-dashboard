import { Cpu, ExternalLink, Sparkles } from "lucide-react";
import { api } from "../api";
import { useApi } from "../hooks";
import { SkeletonGrid } from "../components/Skeleton.jsx";

const CATEGORIES = [
  { id: "info", label: "Informatique", Icon: Cpu },
  { id: "ia", label: "Intelligence artificielle", Icon: Sparkles },
];

const fmtPublished = (iso) =>
  new Date(iso).toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

function Article({ label, Icon, article }) {
  return (
    <section className="card article">
      <div className="card-head"><h2><Icon size={18} aria-hidden="true" />{label}</h2></div>
      {article ? (
        <>
          <h3><a href={article.url} target="_blank" rel="noopener noreferrer">{article.title}</a></h3>
          <p className="muted small">{article.source}, {fmtPublished(article.published_at)}</p>
          {article.summary && <p>{article.summary}</p>}
          <a className="article-more" href={article.url} target="_blank" rel="noopener noreferrer"
            aria-label={`Lire l'article : ${article.title}`}>
            Lire l'article <ExternalLink size={16} aria-hidden="true" />
          </a>
        </>
      ) : <p className="empty">Pas d'article pour l'instant, les flux ne répondent pas.</p>}
    </section>
  );
}

/** Veille : un article informatique et un article IA, choisis chaque jour par l'API. */
export default function Veille() {
  const { data, error, loading } = useApi(() => api.veille(), [], { refreshMinutes: 30 });
  if (loading) return <SkeletonGrid cards={2} />;
  return (
    <>
      {error && <p className="error" role="alert">{error}</p>}
      {data && (
        <div className="grid">
          {CATEGORIES.map(({ id, ...c }) => <Article key={id} {...c} article={data[id]} />)}
        </div>
      )}
    </>
  );
}
