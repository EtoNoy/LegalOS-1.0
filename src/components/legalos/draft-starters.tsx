import { Plus, ArrowUpRight } from "lucide-react";
import { starters } from "@/lib/legalos/draft-templates";
export function Starters({
  choose,
  selected,
}: {
  choose: (index: number) => void;
  selected?: number | undefined;
}) {
  return (
    <div className="draft-gallery">
      {starters.map(([name], index) => (
        <button key={name} onClick={() => choose(index)} aria-pressed={selected === index}>
          <span className="draft-swatch" aria-hidden="true">
            <span className="draft-mini">
              {index === 0 ? (
                <Plus size={29} />
              ) : (
                <>
                  <b>{["", "Advice", "Demand", "File note", "Submissions", "Affidavit"][index]}</b>
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                </>
              )}
            </span>
          </span>
          <span>
            {name}
            <ArrowUpRight size={15} />
          </span>
        </button>
      ))}
    </div>
  );
}
