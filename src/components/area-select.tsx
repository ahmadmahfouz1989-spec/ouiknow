import type { DistrictGroup } from "@/lib/region-places";
import { ui } from "@/lib/ui";

/** Lebanon's districts under their governorates: where someone is, picked from the list. */
export default function AreaSelect({
  groups,
  value,
  onChange,
  placeholder,
  id,
  className = "",
}: {
  groups: DistrictGroup[];
  value: string;
  onChange: (id: string) => void;
  placeholder: string;
  id?: string;
  className?: string;
}) {
  return (
    <select id={id} required className={`${ui.select} ${className}`} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="" disabled>
        {placeholder}
      </option>
      {groups.map((g) => (
        <optgroup key={g.id} label={g.name}>
          {g.districts.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
