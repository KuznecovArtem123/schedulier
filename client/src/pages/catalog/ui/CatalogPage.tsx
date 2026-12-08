import { Link } from '@/shared/lib/router';
import { ResourceEditor } from '@/widgets/resource-editor';
import { ALL_RESOURCES, CATALOG_SECTIONS } from '../model/resources';
import './CatalogPage.css';

export function CatalogPage({ slug }: { slug?: string }) {
  const active = ALL_RESOURCES.find((r) => r.slug === slug) ?? ALL_RESOURCES[0];

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Справочники</h1>
          <p>Группы, аудитории, дисциплины и сетки звонков, из которых собирается расписание.</p>
        </div>
      </header>

      <div className="catalog-layout">
        <nav className="catalog-nav" aria-label="Справочники">
          {CATALOG_SECTIONS.map((section) => (
            <div key={section.title} className="catalog-nav-section">
              <h2 className="catalog-nav-title">{section.title}</h2>
              <ul>
                {section.items.map((item) => (
                  <li key={item.slug}>
                    <Link
                      to={`/catalog/${item.slug}`}
                      className={item.slug === active.slug ? 'is-active' : undefined}
                      aria-current={item.slug === active.slug ? 'page' : undefined}
                    >
                      {item.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <div className="catalog-main">
          <ResourceEditor key={active.slug} def={active} />
        </div>
      </div>
    </div>
  );
}
