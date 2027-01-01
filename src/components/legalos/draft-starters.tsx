import { useState, useRef } from "react";
import { ArrowRight, Plus, BookOpen, Check, X } from "lucide-react";
import { starters } from "@/lib/legalos/draft-templates";

export function StartBanner({ choose, browse }: { choose: () => void; browse: () => void }) {
  return (
    <div className="writing-banner">
      <div>
        <h2>Drafting</h2>
        <p>Write from scratch, use a legal template or return to a matter.</p>
        <div>
          <button onClick={choose}>
            <Plus size={18} />
            Blank document
          </button>
          <button onClick={browse}>
            Find drafts <ArrowRight size={16} />
          </button>
        </div>
      </div>
      <svg viewBox="0 0 340 200" aria-hidden="true">
        <g fill="none" stroke="#83b5a4" opacity=".35">
          {Array.from({ length: 9 }, (_, i) => (
            <circle key={i} cx="215" cy="181" r={95 + i * 12} />
          ))}
        </g>
        <rect
          x="93"
          y="39"
          width="146"
          height="195"
          rx="5"
          fill="#9bc1b1"
          transform="rotate(-9 166 140)"
        />
        <g transform="rotate(9 175 140)">
          <rect x="110" y="26" width="151" height="200" rx="4" fill="#fffdf4" />
          <path stroke="#24574c" strokeWidth="5" d="M130 51h44" />
          <path
            stroke="#a2b6ac"
            strokeWidth="3"
            d="M130 70h109m-109 9h109m-109 9h76m-76 19h109m-109 9h95m-95 9h64"
          />
          <path
            stroke="#24574c"
            fill="none"
            strokeWidth="1.6"
            d="M130 167q47-59 29-23t13 3q-5 15 12 5t3 4l32-9"
          />
        </g>
        <g transform="translate(214 153) rotate(37)">
          <path d="M0 0l-10-24 5-13H5l5 13z" fill="#f2c789" />
          <path stroke="#634e2e" d="M0 0v-21" />
          <rect x="-10" y="-180" width="20" height="147" rx="7" fill="#112e2a" />
          <path stroke="#e6bf82" strokeWidth="4" d="M-10-39h20m-20-82h20m-13-51v38" />
        </g>
      </svg>
    </div>
  );
}

function focusPreview(node: HTMLElement | null) {
  node?.focus({ preventScroll: true });
  node?.scrollIntoView?.({ block: "nearest" });
}
export function Starters({
  choose,
  selected,
}: {
  choose: (index: number) => void;
  selected?: number | undefined;
}) {
  const [filter, setFilter] = useState("");
  const [expanded, setExpanded] = useState(false);
  const visible = starters
    .map(([name], index) => ({ name, index }))
    .filter(
      ({ index, name }) => index > 0 && name.toLowerCase().includes(filter.toLowerCase().trim()),
    );
  const trigger = useRef<HTMLButtonElement>(null);
  const [preview, setPreview] = useState<number>();
  const item = preview === undefined ? undefined : starters[preview];
  return (
    <>
      <div className="template-title">
        <h3>Legal templates</h3>
        <input
          aria-label="Search legal templates"
          placeholder="Search templates…"
          className="field"
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setPreview(undefined);
          }}
        />
        <button
          onClick={() => {
            setExpanded(!expanded);
            setFilter("");
            setPreview(undefined);
          }}
        >
          {expanded ? "Show fewer" : "Show all " + (starters.length - 1)}
        </button>
      </div>
      <p className="mb-3 text-xs text-muted-foreground">
        Editable outlines. Check current court forms and local requirements before filing.
      </p>
      <div className="draft-gallery">
        {!visible.length && <p role="status">No matching templates.</p>}
        {visible
          .filter((row, i) => filter || expanded || i < 5 || selected === row.index)
          .map(({ name, index }) =>
            index === 0 ? null : (
              <div key={name} className="template-card">
                <button
                  onClick={() => {
                    setPreview(undefined);
                    choose(index);
                  }}
                  aria-pressed={selected === index}
                >
                  <span className="draft-swatch" aria-hidden="true">
                    <span className="draft-mini">
                      <b>
                        {["", "Advice", "Demand", "File note", "Submissions", "Affidavit"][index] ??
                          name.split(" ")[0]}
                      </b>
                      <i />
                      <i />
                      <i />
                      <i />
                      <i />
                      <i />
                    </span>
                  </span>
                  <span>
                    {name}
                    {selected === index ? <Check size={15} /> : <ArrowRight size={15} />}
                  </span>
                </button>
                <button
                  className="see-template"
                  aria-expanded={preview === index}
                  aria-label={"Preview " + name}
                  onClick={(event) => {
                    trigger.current = event.currentTarget;
                    setPreview(preview === index ? undefined : index);
                  }}
                >
                  <BookOpen size={14} />
                  Preview
                </button>
              </div>
            ),
          )}
      </div>
      {item && preview !== undefined && (
        <section
          className="outline-view"
          key={preview}
          tabIndex={-1}
          aria-label={item[0] + " preview"}
          ref={focusPreview}
        >
          <div>
            <strong>{item[0]}</strong>
            <button
              aria-label="Close preview"
              onClick={() => {
                setPreview(undefined);
                trigger.current?.focus();
              }}
            >
              <X size={18} />
            </button>
          </div>
          {item
            .slice(1)
            .map((line, i) =>
              line.startsWith("#") ? (
                <strong key={i}>{line.slice(1)}</strong>
              ) : (
                <p key={i}>{line}</p>
              ),
            )}
          <button
            onClick={() => {
              choose(preview);
              setPreview(undefined);
            }}
          >
            Use template <ArrowRight size={16} />
          </button>
        </section>
      )}
    </>
  );
}
