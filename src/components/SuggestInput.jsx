import { useMemo, useRef, useState } from "react";

// Text box with its own suggestion list. Nothing shows on a click or an empty box:
// the list opens only after typing, and only names containing the typed letters are offered.
// (The browser's own lists — <datalist> and form history — open on a plain click, so both are off here.)
const norm = (s) =>
  (s || "")
    .toLowerCase()
    .replace(/[ʻʼ’‘`']/g, "'")
    .trim();

export default function SuggestInput({ id, value, onChange, options, placeholder, autoFocus, max = 6 }) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(-1);
  const box = useRef(null);

  const q = norm(value);
  const list = useMemo(() => {
    if (!q) return [];
    const seen = new Set();
    const hits = [];
    for (const o of options) {
      const n = norm(o);
      if (!n || n === q || seen.has(n) || !n.includes(q)) continue;
      seen.add(n);
      hits.push(o);
    }
    // Names that start with the typed text come first.
    hits.sort((a, b) => (norm(b).startsWith(q) ? 1 : 0) - (norm(a).startsWith(q) ? 1 : 0));
    return hits.slice(0, max);
  }, [q, options, max]);
  const show = open && list.length > 0;

  const pick = (v) => {
    onChange(v);
    setOpen(false);
    setHi(-1);
  };

  const onKey = (e) => {
    if (!show) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const d = e.key === "ArrowDown" ? 1 : -1;
      setHi((h) => (h + d + list.length) % list.length);
    } else if (e.key === "Enter" && hi >= 0) {
      e.preventDefault();
      pick(list[hi]);
    } else if (e.key === "Escape") {
      e.stopPropagation(); // close the list, not the whole form
      setOpen(false);
    }
  };

  // Bold the typed part inside each suggestion.
  const mark = (o) => {
    const i = norm(o).indexOf(q);
    if (i < 0) return o;
    return (
      <>
        {o.slice(0, i)}
        <b>{o.slice(i, i + q.length)}</b>
        {o.slice(i + q.length)}
      </>
    );
  };

  return (
    <div className="sugg" ref={box}>
      <input
        id={id}
        type="text"
        value={value}
        placeholder={placeholder}
        autoFocus={autoFocus}
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={show}
        aria-controls={id + "-list"}
        aria-activedescendant={show && hi >= 0 ? id + "-o" + hi : undefined}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setHi(-1);
        }}
        onKeyDown={onKey}
        onBlur={() => setOpen(false)}
      />
      {show && (
        <ul className="sugg-list" id={id + "-list"} role="listbox">
          {list.map((o, i) => (
            <li
              key={o}
              id={id + "-o" + i}
              role="option"
              aria-selected={i === hi}
              className={i === hi ? "on" : ""}
              onMouseDown={(e) => {
                e.preventDefault(); // keep focus in the box
                pick(o);
              }}
              onMouseEnter={() => setHi(i)}
            >
              {mark(o)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
