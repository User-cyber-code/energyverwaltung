/** Which sites a person may see: all of them, or a selection. */
import type { LocationDTO } from "@/shared/domain";

/** Choice "all sites" or single ones. */
export function SiteChoice({ locations, value, onChange }: {
  locations: LocationDTO[];
  /** null = all sites. */
  value: number[] | null;
  onChange: (value: number[] | null) => void;
}) {
  /** Adds or removes one site. */
  const toggle = (id: number) => onChange(value!.includes(id) ? value!.filter((other) => other !== id) : [...value!, id]);
  return (
    <fieldset className="site-choice">
      <legend>Objekte</legend>
      <div className="segments" role="group" aria-label="Objekte">
        <button type="button" aria-pressed={value === null} onClick={() => onChange(null)}>Alle Objekte</button>
        <button type="button" aria-pressed={value !== null} onClick={() => onChange(value ?? [])}>Nur zugewiesene</button>
      </div>
      {value !== null && (
        <div className="site-choice-list">
          {locations.map((location) => (
            <label key={location.id}>
              <input type="checkbox" checked={value.includes(location.id)} onChange={() => toggle(location.id)} />
              <span>{location.name}</span>
            </label>
          ))}
        </div>
      )}
    </fieldset>
  );
}
