export function SavedReportRail({
  activeLabel,
  items,
}: {
  activeLabel: string;
  items: readonly { label: string; status: string }[];
}) {

  return (
    <aside className="saved-rail">
      <div>
        <p className="eyebrow">Workspace</p>
        <h2>Brands</h2>
      </div>
      <button className="new-report-button" type="button">
        Onboard brand
      </button>
      <nav className="saved-list" aria-label="Brand workspaces">
        {items.map((item) => (
          <button
            key={item.label}
            className={item.label === activeLabel ? 'saved-item is-active' : 'saved-item'}
            type="button"
          >
            <span>{item.label}</span>
            <small>{item.status}</small>
          </button>
        ))}
      </nav>
    </aside>
  );
}
