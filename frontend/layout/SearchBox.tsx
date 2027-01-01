/** Search field of the top bar with a result list; keyboard: Ctrl/⌘ K, arrows, Enter, Escape. */
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Building2, FileText, MapPin, Search, WalletCards, X } from "lucide-react";
import type { SearchHit } from "../search";

const KINDS = {
  customer: { label: "Kunde", icon: Building2 },
  contract: { label: "Zählpunkt", icon: FileText },
  location: { label: "Standort", icon: MapPin },
  invoice: { label: "Rechnung", icon: WalletCards },
};

/** Renders the search field and, while typing, the list of hits. */
export function SearchBox({
  query,
  hits,
  onQueryChange,
  onSelect,
}: {
  query: string;
  hits: SearchHit[];
  onQueryChange: (query: string) => void;
  onSelect: (hit: SearchHit) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const showList = open && query.trim() !== "";

  useEffect(() => {
    /** Ctrl/⌘ K puts the cursor into the search field. */
    const focusSearch = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, []);

  /** New text: shows the list again with its first hit marked. */
  const change = (value: string) => {
    onQueryChange(value);
    setActive(0);
    setOpen(true);
  };
  /** Opens a hit and closes the list. */
  const select = (hit: SearchHit) => {
    setOpen(false);
    input.current?.blur();
    onSelect(hit);
  };
  /** Keyboard control of the list: arrows, Enter and Escape. */
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") setOpen(false);
    else if (event.key === "Enter" && showList && hits[active]) select(hits[active]);
    else if ((event.key === "ArrowDown" || event.key === "ArrowUp") && hits.length) {
      event.preventDefault();
      setOpen(true);
      setActive((active + (event.key === "ArrowDown" ? 1 : hits.length - 1)) % hits.length);
    }
  };

  return (
    <div className="search" onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && setOpen(false)}>
      <Search size={18} />
      <input
        ref={input}
        value={query}
        onChange={(event) => change(event.target.value)}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        placeholder="Zählernummer, Straße oder Anbieter suchen …"
        role="combobox"
        aria-label="Suche"
        aria-expanded={showList}
        aria-controls="search-results"
        aria-activedescendant={showList && hits[active] ? `hit-${hits[active].key}` : undefined}
      />
      {query ? (
        <button type="button" className="search-clear" aria-label="Suche leeren" onClick={() => { change(""); input.current?.focus(); }}>
          <X size={16} />
        </button>
      ) : (
        <kbd>Strg K</kbd>
      )}
      {showList && (
        <div className="search-results" id="search-results" role="listbox" aria-label="Suchergebnisse">
          {hits.map((hit, index) => {
            const { icon: Icon, label } = KINDS[hit.kind];
            return (
              <button
                type="button"
                key={hit.key}
                id={`hit-${hit.key}`}
                role="option"
                aria-selected={index === active}
                className={index === active ? "active" : ""}
                onMouseEnter={() => setActive(index)}
                onClick={() => select(hit)}
              >
                <Icon size={17} />
                <span>
                  <strong>{hit.title}</strong>
                  <small>{hit.detail}</small>
                </span>
                <em>{label}</em>
              </button>
            );
          })}
          {!hits.length && <p>Keine Treffer für „{query.trim()}“.</p>}
        </div>
      )}
    </div>
  );
}
