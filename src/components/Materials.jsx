import { useState } from "react";
import Page from "./Page.jsx";
import ConfirmDialog from "./ConfirmDialog.jsx";
import { useT } from "../i18n.jsx";
import { STAGE_NAMES } from "../utils.js";

// Admin page: the material list used in the job form, with a price per m² for each.
export default function Materials({ data }) {
  const t = useT();
  const { jobs, materialPrices, materialNames, addMaterial, saveMaterialPrice, removeMaterial, renameMaterial } = data;
  const [form, setForm] = useState({ name: "", price: "" });
  const [err, setErr] = useState("");
  const [prices, setPrices] = useState({}); // name -> price being typed
  const [ren, setRen] = useState(null); // { from, to }
  const [ask, setAsk] = useState(null);
  const [flash, setFlash] = useState("");

  const has = (n) => materialNames.some((m) => m.toLowerCase() === n.trim().toLowerCase());
  // Jobs whose "Material turi" is exactly this material (finished ones included).
  const usedIn = (n) => jobs.filter((j) => (j.material || "").trim().toLowerCase() === n.toLowerCase());
  const [openUse, setOpenUse] = useState(""); // material whose job list is shown
  const done = (n) => {
    setFlash(n);
    setTimeout(() => setFlash((f) => (f === n ? "" : f)), 1800);
  };

  function add(e) {
    e.preventDefault();
    const name = form.name.trim();
    if (!name) return setErr(t("Material nomini yozing."));
    if (has(name)) return setErr(t("Bu material ro'yxatda bor."));
    addMaterial(name, parseFloat(form.price) || 0);
    setForm({ name: "", price: "" });
    setErr("");
    done(name);
  }

  function savePrice(n) {
    const v = prices[n];
    if (v === undefined) return;
    saveMaterialPrice(n, parseFloat(v) || 0);
    setPrices((p) => {
      const c = { ...p };
      delete c[n];
      return c;
    });
    done(n);
  }

  function saveName() {
    const to = ren.to.trim();
    if (!to) return setErr(t("Material nomini yozing."));
    if (to.toLowerCase() !== ren.from.toLowerCase() && has(to)) return setErr(t("Bu material ro'yxatda bor."));
    renameMaterial(ren.from, to);
    setRen(null);
    setErr("");
    done(to);
  }

  return (
    <Page title={t("Materiallar")}>
      <p className="pnote">{t("Bu ro'yxat ish formasidagi «Material turi» tanlovida chiqadi. Narx 1 m² uchun, material narxini hisoblashda ishlatiladi.")}</p>

      <form className="madd" onSubmit={add}>
        <div className="f">
          <label htmlFor="mName">{t("Yangi material")}</label>
          <input id="mName" type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); document.getElementById("mPrice").focus(); } }} placeholder={t("Masalan: Akril")} autoComplete="off" />
        </div>
        <div className="f">
          <label htmlFor="mPrice">{t("Narxi (so'm / m²)")}</label>
          <input id="mPrice" type="number" min="0" inputMode="numeric" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} placeholder="0" />
        </div>
        <button className="btn primary">+ {t("Qo'shish")}</button>
      </form>
      {err && <div className="errtxt" style={{ marginBottom: 10 }}>{err}</div>}

      <div className="mlist">
        {materialNames.map((n) => {
          const typed = prices[n];
          const cur = materialPrices[n] || 0;
          const changed = typed !== undefined && (parseFloat(typed) || 0) !== cur;
          const used = usedIn(n);
          const u = used.length;
          const active = used.filter((j) => j.stage < 4).length;
          return (
            <div className="urow mrow" key={n}>
              {ren && ren.from === n ? (
                <div className="mren">
                  <input
                    type="text"
                    value={ren.to}
                    onChange={(e) => setRen({ ...ren, to: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") saveName();
                      if (e.key === "Escape") setRen(null);
                    }}
                    aria-label={t("Yangi nom")}
                    autoFocus
                  />
                  <button className="btn small primary" onClick={saveName}>
                    {t("Saqlash")}
                  </button>
                  <button className="btn small" onClick={() => setRen(null)}>
                    {t("Bekor qilish")}
                  </button>
                </div>
              ) : (
                <div className="mname">
                  <b>{n}</b>
                  {u ? (
                    <button
                      type="button"
                      className={"chip usechip" + (openUse === n ? " on" : "")}
                      aria-expanded={openUse === n}
                      onClick={() => setOpenUse(openUse === n ? "" : n)}
                      title={t("Qaysi ishlar ekanini ko'rish")}
                    >
                      {t("{0} ta ishda", u)}
                      {active < u && " · " + t("{0} tasi tugatilgan", u - active)} ▾
                    </button>
                  ) : (
                    <span className="chip">{t("Ishlatilmagan")}</span>
                  )}
                  {flash === n && <span className="chip grn">✓ {t("Saqlandi")}</span>}
                </div>
              )}
              <div className="mprice">
                <input
                  type="number"
                  min="0"
                  inputMode="numeric"
                  value={typed !== undefined ? typed : cur || ""}
                  placeholder={t("Narx yo'q")}
                  onChange={(e) => setPrices((p) => ({ ...p, [n]: e.target.value }))}
                  onKeyDown={(e) => e.key === "Enter" && savePrice(n)}
                  aria-label={t("{0} narxi (so'm / m²)", n)}
                />
                <span className="unit">{t("so'm / m²")}</span>
                {changed && (
                  <button className="btn small primary" onClick={() => savePrice(n)}>
                    {t("Saqlash")}
                  </button>
                )}
              </div>
              {openUse === n && (
                <ul className="usedlist">
                  {used.map((j) => (
                    <li key={j.id}>
                      <b>{j.title || t("Nomsiz")}</b>
                      {j.customer && <span> — {j.customer}</span>}
                      <span className={"chip" + (j.stage >= 4 ? " grn" : "")}>{t(STAGE_NAMES[j.stage] || "")}</span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="uact">
                <button className="btn small" onClick={() => setRen({ from: n, to: n })}>
                  {t("Nomini o'zgartirish")}
                </button>
                <button className="btn small danger" onClick={() => setAsk(n)}>
                  {t("O'chirish")}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {ask && (
        <ConfirmDialog
          title={t("«{0}» o'chirilsinmi?", ask)}
          text={t("Material ro'yxatdan olib tashlanadi. Bu materialdagi ishlar o'zgarmaydi.")}
          yes={t("O'chirish")}
          onYes={() => {
            removeMaterial(ask);
            setAsk(null);
          }}
          onNo={() => setAsk(null)}
        />
      )}
    </Page>
  );
}
