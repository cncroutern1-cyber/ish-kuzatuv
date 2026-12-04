import { useState, useEffect } from "react";
import Modal from "./Modal.jsx";
import SuggestInput from "./SuggestInput.jsx";
import { STAGE_NAMES, uid, todayStr, resizeImg, fmt, fmtArea, COLORS } from "../utils.js";
import { useT } from "../i18n.jsx";
import { downloadJobPdf } from "../pdf.js";
import { sb } from "../supabase.js";


// Earlier job names for the "Ish nomi" suggestions, newest first.
export const jobTitles = (jobs) =>
  [...jobs]
    .sort((a, b) => (b.created || "").localeCompare(a.created || ""))
    .map((j) => (j.title || "").trim())
    .filter(Boolean);

const blankForm = () => ({
  title: "", customer: "", phone: "", parts: 1, area: "", material: "", thick: "", color: "", dims: "",
  priceMode: "m2", rate: "", lists: "", price: "", matOurs: false, matPrice: "", matRate: "",
  advance: "", due: "", stage: 0, note: "", fileName: "", filePath: "", img: null,
});
const addDays = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
};
const DUE_QUICK = [
  [1, "Ertaga"],
  [3, "3 kun"],
  [7, "1 hafta"],
  [14, "2 hafta"],
];

export default function JobForm({ job, copyFrom = null, jobs = [], onCopy, isAdmin, username, customers, titles = [], materialPrices = {}, materialNames = [], onSaveMaterialPrice, onAddMaterial, onSave, onDelete, onClose, readOnly = false }) {
  const t = useT();
  // Older jobs may have only a typed-in price: they open in "manual" mode so the price is never lost.
  const legacy = !!job && (job.price || 0) > 0 && !(job.rate > 0);
  // New jobs start from the newest job that had a price, so the usual m² price is already filled in.
  const lastPriced = !job && !copyFrom ? [...jobs].filter((j) => j.rate > 0).sort((a, b) => (b.pos || 0) - (a.pos || 0))[0] : null;
  const [f, setF] = useState(() => {
    if (copyFrom) {
      const c = copyFrom;
      return {
        ...blankForm(),
        title: c.title || "",
        customer: c.customer || "",
        phone: customers[c.customer] ? customers[c.customer].phone || "" : "",
        parts: c.parts || 1,
        area: c.area || "",
        material: c.material || "",
        thick: c.thick || "",
        color: c.color || "",
        dims: c.dims || "",
        priceMode: c.priceMode === "list" ? "list" : "m2",
        rate: c.rate || "",
        lists: c.lists || "",
        matOurs: !!c.matOurs,
        matPrice: c.matPrice || "",
        note: c.note || "",
      };
    }
    if (!job) {
      const b = blankForm();
      if (lastPriced) {
        b.priceMode = lastPriced.priceMode === "list" ? "list" : "m2";
        b.rate = lastPriced.rate;
      }
      return b;
    }
    return {
    title: job?.title || "",
    customer: job?.customer || "",
    phone: job && customers[job.customer] ? customers[job.customer].phone || "" : "",
    parts: job?.parts || 1,
    area: job?.area || "",
    material: job?.material || "",
    thick: job?.thick || "",
    color: job?.color || "",
    dims: job?.dims || "",
    priceMode: legacy ? "manual" : job?.priceMode || "m2",
    rate: job?.rate || "",
    lists: job?.lists || "",
    price: legacy ? job.price : "",
    matOurs: !!job?.matOurs,
    matPrice: job?.matPrice || "",
    matRate: "",
    advance: job?.advance || "",
    due: job?.due || "",
    stage: job ? job.stage : 0,
    note: job?.note || "",
    fileName: job?.fileName || "",
    filePath: job?.filePath || "",
    img: job?.img || null,
    };
  });
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  const names = Object.keys(customers);

  // O'lcham yozilsa kvadrat avtomatik hisoblanadi: eni × bo'yi × detallar soni. Kvadratni qo'lda o'zgartirsangiz, avtomatik hisob to'xtaydi.
  const [unit, setUnit] = useState(() => {
    try {
      return localStorage.getItem("ish-kuzatuv-unit") || "mm";
    } catch (e) {
      return "mm";
    }
  });
  const [areaManual, setAreaManual] = useState(!!((job || copyFrom) && (job || copyFrom).area > 0 && !(job || copyFrom).dims));
  const UNIT = { mm: 1e-3, sm: 1e-2, m: 1 };
  const dimNums = (f.dims.match(/\d+(?:[.,]\d+)?/g) || []).map((x) => parseFloat(x.replace(",", ".")));
  const oneArea = dimNums.length >= 2 ? dimNums[0] * dimNums[1] * UNIT[unit] * UNIT[unit] : 0;
  const partsN = Math.max(1, parseInt(f.parts) || 1);
  const autoArea = oneArea > 0 ? Math.round(oneArea * partsN * 1000) / 1000 : 0;
  useEffect(() => {
    if (!areaManual) setF((s) => (String(s.area) === (autoArea ? String(autoArea) : "") ? s : { ...s, area: autoArea ? String(autoArea) : "" }));
  }, [autoArea, areaManual]);

  // --- Price: service (by m² or by sheet) + material (only if we supply it) - advance ---
  const areaN = parseFloat(f.area) || 0;
  const rateN = parseFloat(f.rate) || 0;
  const listsN = parseFloat(f.lists) || 0;
  const mode = f.priceMode;
  const service = mode === "m2" ? Math.round(areaN * rateN) : mode === "list" ? Math.round(listsN * rateN) : parseFloat(f.price) || 0;
  const hasMat = f.material.trim() !== "";
  // A material typed in that is not on the list yet can be saved for next time.
  const newMat = hasMat && !materialNames.some((m) => m.toLowerCase() === f.material.trim().toLowerCase());
  const [matAdded, setMatAdded] = useState("");
  const matKey = Object.keys(materialPrices).find((k) => k.toLowerCase() === f.material.trim().toLowerCase());
  const listRate = matKey ? materialPrices[matKey] : 0;
  const matRateN = parseFloat(f.matRate) || 0;
  const matCost = matRateN > 0 ? Math.round(areaN * matRateN) : parseFloat(f.matPrice) || 0;
  const matN = hasMat && f.matOurs ? matCost : 0;
  const [saved, setSaved] = useState(false);
  const priceN = service + matN;
  const advN = parseFloat(f.advance) || 0;
  const rest = priceN - advN;
  const setMode = (m) => setF((s) => ({ ...s, priceMode: m }));

  // The customer's newest earlier job: one click copies its material, colour and pricing.
  const custLast = !job
    ? [...jobs]
        .filter((j) => (j.customer || "").trim().toLowerCase() === f.customer.trim().toLowerCase() && f.customer.trim())
        .sort((a, b) => (b.pos || 0) - (a.pos || 0))[0]
    : null;
  const [filledFrom, setFilledFrom] = useState("");
  function fillFromLast() {
    const c = custLast;
    setF((s) => ({
      ...s,
      material: c.material || s.material,
      thick: c.thick || s.thick,
      color: c.color || s.color,
      priceMode: isAdmin && c.rate > 0 ? (c.priceMode === "list" ? "list" : "m2") : s.priceMode,
      rate: isAdmin && c.rate > 0 ? c.rate : s.rate,
      matOurs: isAdmin ? !!c.matOurs : s.matOurs,
    }));
    setFilledFrom(c.id);
  }
  // Thickness buttons: the sizes used most often (plus the usual ones while history is short).
  const thickQuick = (() => {
    const cnt = {};
    jobs.forEach((j) => j.thick && (cnt[j.thick] = (cnt[j.thick] || 0) + 1));
    const top = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]);
    return [...new Set([...top, "16", "18", "22"])].slice(0, 5).sort((a, b) => a - b);
  })();

  function pickCustomer(v) {
    const c = customers[v.trim()];
    setF((s) => ({ ...s, customer: v, phone: c && c.phone && !s.phone ? c.phone : s.phone }));
  }

  const [up, setUp] = useState("");
  async function pickFile(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) return setUp(t("Fayl 50 MB dan katta"));
    setUp(t("Yuklanmoqda..."));
    // Any file type is accepted; the name is made safe for storage and the original name is kept for display.
    const ext = (file.name.match(/\.[A-Za-z0-9]{1,8}$/) || [""])[0];
    const path = uid() + ext.toLowerCase();
    const { error } = await sb.storage.from("job-files").upload(path, file, { contentType: file.type || "application/octet-stream" });
    if (error) {
      const m = error.message || "";
      const hint = /bucket/i.test(m) ? t("Supabase'da fayllar ombori yo'q. SQL faylining oxirgi qismini ishga tushiring.") : /row-level|policy|unauthorized/i.test(m) ? t("Omborga yozish ruxsati yo'q. SQL faylining oxirgi qismini ishga tushiring.") : /size|large|exceed/i.test(m) ? t("Fayl hajmi Supabase limitidan katta.") : m;
      return setUp("!" + t("Yuklab bo'lmadi") + ": " + hint);
    }
    setUp("");
    setF((s) => ({ ...s, fileName: file.name, filePath: path }));
  }

  async function pickImg(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    const img = await resizeImg(file);
    setF((s) => ({ ...s, img }));
  }

  function submit(pdf) {
    const title = f.title.trim();
    if (!title) return document.getElementById("fTitle").focus();
    const stage = Number(f.stage);
    const base = job || {
      id: uid(),
      created: todayStr(),
      done: "",
      stage: 0,
      size: "katta",
      price: 0,
      advance: 0,
      pos: Date.now(),
      createdBy: username || "",
    };
    let j = {
      ...base,
      title,
      customer: f.customer.trim(),
      parts: Math.max(1, parseInt(f.parts) || 1),
      area: Math.max(0, parseFloat(f.area) || 0),
      material: f.material.trim(),
      thick: String(f.thick || ""),
      dims: f.dims.trim(),
      color: f.color.trim(),
      fileName: f.fileName,
      filePath: f.filePath,
      due: f.due,
      note: f.note.trim(),
      img: f.img,
    };
    if (isAdmin) {
      j.priceMode = mode;
      j.rate = mode === "manual" ? 0 : Math.max(0, rateN);
      j.lists = mode === "list" ? Math.max(0, listsN) : 0;
      j.matOurs = hasMat && !!f.matOurs;
      j.matPrice = j.matOurs ? Math.max(0, matCost) : 0;
      j.price = Math.max(0, priceN);
      j.advance = Math.max(0, parseFloat(f.advance) || 0);
    }
    if (j.stage !== stage) {
      j = { ...j, stage, done: stage >= 3 ? j.done || todayStr() : "", pos: Date.now() };
    }
    onSave(j, f.phone.trim());
    if (pdf === true) downloadJobPdf(j, { t, isAdmin, phone: f.phone.trim() });
  }

  // Ctrl+V with a picture copied (e.g. an ArtCAM screenshot) attaches it as the job image.
  async function onPaste(e) {
    if (readOnly) return;
    const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith("image/"));
    if (!item) return;
    e.preventDefault();
    const img = await resizeImg(item.getAsFile());
    setF((s) => ({ ...s, img }));
  }
  const onKey = (e) => {
    if (readOnly || e.key !== "Enter" || e.isComposing) return;
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      submit();
      return;
    }
    // Enter moves to the next field (a suggestion list handles its own Enter first; Izoh keeps new lines).
    const el = e.target;
    if (e.defaultPrevented || e.shiftKey || !/^(INPUT|SELECT)$/.test(el.tagName) || el.type === "checkbox" || el.type === "file") return;
    e.preventDefault();
    const fields = [...e.currentTarget.querySelectorAll("input, select, textarea")].filter(
      (x) => !x.disabled && x.type !== "hidden" && x.type !== "file" && x.type !== "checkbox" && !x.hasAttribute("data-noenter") && x.offsetParent !== null
    );
    const next = fields[fields.indexOf(el) + 1];
    if (next) {
      next.focus();
      try {
        if (next.tagName === "INPUT" && next.type !== "date") next.select();
      } catch (x) {}
    } else {
      document.querySelector(".mbtns .btn.primary")?.focus(); // last field: Enter once more saves
    }
  };

  return (
    <Modal title={readOnly ? t("Ish tafsilotlari") : job ? t("Ishni tahrirlash") : copyFrom ? t("Yangi ish (nusxa)") : t("Yangi ish")} onClose={onClose}>
      <div onPaste={onPaste} onKeyDown={onKey}>
      {copyFrom && <div className="copynote">{t("«{0}» dan nusxa. Muddat, avans va fayllar ko'chirilmadi.", copyFrom.title)}</div>}
      <fieldset disabled={readOnly} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
      <div className="f">
        <label htmlFor="fTitle">{t("Ish nomi")}</label>
        <SuggestInput
          id="fTitle"
          value={f.title}
          onChange={(v) => setF((s) => ({ ...s, title: v }))}
          options={titles}
          placeholder={t("Masalan: Oshxona eshiklari 3D")}
          autoFocus
        />
      </div>
      <div className="two">
        <div className="f">
          <label htmlFor="fCust">{t("Mijoz")}</label>
          <SuggestInput id="fCust" value={f.customer} onChange={pickCustomer} options={names} placeholder="Sherzod aka" />
        </div>
        <div className="f">
          <label htmlFor="fPhone">{t("Telefon")}</label>
          <input id="fPhone" type="tel" value={f.phone} onChange={set("phone")} placeholder="+998 90 123 45 67" />
        </div>
      </div>
      {custLast && !readOnly && (
        <div className={"lastfill" + (filledFrom === custLast.id ? " done" : "")}>
          {filledFrom === custLast.id ? (
            <>✓ {t("«{0}» ishidan to'ldirildi", custLast.title)}</>
          ) : (
            <>
              <span>
                {t("Oxirgi ishi")}: <b>{custLast.title}</b>
                {[custLast.material, custLast.thick && custLast.thick + " mm", custLast.color].filter(Boolean).length > 0 &&
                  " · " + [custLast.material, custLast.thick && custLast.thick + " mm", t(custLast.color || "")].filter(Boolean).join(" · ")}
              </span>
              <button type="button" className="btn small" onClick={fillFromLast}>
                ↺ {t("Shundan to'ldirish")}
              </button>
            </>
          )}
        </div>
      )}

      <h4 className="fsec">{t("Material")}</h4>
      <div className="two">
        <div className="f">
          <label htmlFor="fMat">{t("Material turi")}</label>
          <input id="fMat" type="text" value={f.material} onChange={set("material")} placeholder={t("Yozing yoki pastdan tanlang")} autoComplete="off" />
          <div className="qchips">
            {materialNames.map((m) => (
              <button type="button" key={m} className={"qc" + (f.material.trim().toLowerCase() === m.toLowerCase() ? " on" : "")} onClick={() => setF((s) => ({ ...s, material: s.material.trim().toLowerCase() === m.toLowerCase() ? "" : m }))}>
                {m}
              </button>
            ))}
          </div>
          {newMat && onAddMaterial && !readOnly && (
            <button
              type="button"
              className="linkbtn matsave"
              title={t("«{0}» ni materiallar ro'yxatiga saqlash", f.material.trim())}
              onClick={() => {
                onAddMaterial(f.material.trim());
                setMatAdded(f.material.trim());
              }}
            >
              + {t("Ro'yxatga saqlash")}
            </button>
          )}
          {matAdded && matAdded.toLowerCase() === f.material.trim().toLowerCase() && !newMat && (
            <div className="hint ok">✓ {t("Ro'yxatga saqlandi")}</div>
          )}
        </div>
        <div className="f">
          <label htmlFor="fThick">{t("Qalinligi (mm)")}</label>
          <input id="fThick" type="number" min="0" value={f.thick} onChange={set("thick")} placeholder="18" />
          <div className="qchips">
            {thickQuick.map((v) => (
              <button type="button" key={v} className={"qc" + (String(f.thick) === v ? " on" : "")} onClick={() => setF((s) => ({ ...s, thick: String(s.thick) === v ? "" : v }))}>
                {v}
              </button>
            ))}
          </div>
        </div>
      </div>
        <div className="f">
          <label htmlFor="fColor">{t("Rangi")}</label>
          <div className="swatches">
            {COLORS.map(([n, hex]) => (
              <button type="button" key={n} className={"sw" + (f.color === n ? " on" : "")} onClick={() => setF((s) => ({ ...s, color: s.color === n ? "" : n }))} title={t(n)} aria-label={t(n)} aria-pressed={f.color === n}>
                <i style={{ background: hex }} />
                {t(n)}
              </button>
            ))}
          </div>
          <input id="fColor" type="text" value={f.color} onChange={set("color")} placeholder={t("Yoki rangni o'zingiz yozing")} />
        </div>


      <h4 className="fsec">{t("Detallar")}</h4>
      <div className="two">
        <div className="f">
          <label htmlFor="fParts">{t("Detallar soni")}</label>
          <input id="fParts" type="number" min="1" value={f.parts} onChange={set("parts")} />
        </div>
        <div className="f">
          <label htmlFor="fArea">{t("Detallar kvadrati (m²)")}</label>
          <input id="fArea" type="number" min="0" step="0.01" inputMode="decimal" value={f.area} onChange={(e) => { setAreaManual(e.target.value !== ""); set("area")(e); }} placeholder="0" />
        </div>
      </div>
      <div className="f">
        <label htmlFor="fDims">{t("O'lcham")}</label>
        <div className="dimrow">
          <input id="fDims" type="text" value={f.dims} onChange={set("dims")} placeholder={t("Masalan: 2100×600")} />
          <select
            aria-label={t("O'lcham birligi")}
            data-noenter=""
            value={unit}
            onChange={(e) => {
              setUnit(e.target.value);
              try {
                localStorage.setItem("ish-kuzatuv-unit", e.target.value);
              } catch (x) {}
            }}
          >
            <option value="mm">mm</option>
            <option value="sm">sm</option>
            <option value="m">m</option>
          </select>
        </div>
        {oneArea > 0 && (
          <div className="hint">
            {t("1 detal")}: {fmtArea(oneArea)} m²{partsN > 1 ? ` × ${partsN} = ${fmtArea(oneArea * partsN)} m²` : ""}
            {areaManual && Math.abs(autoArea - areaN) > 0.0005 && (
              <>
                {" · "}
                <button type="button" className="linkbtn" onClick={() => { setAreaManual(false); }}>
                  {t("Avtomatik hisobga qaytish")}
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {isAdmin && (
        <>
          <h4 className="fsec">{t("Narx")}</h4>
          <div className="pbox">
            <div className="plabel">{t("Rover xizmati narxi")}</div>
            <div className="seg" role="tablist">
              <button type="button" role="tab" aria-selected={mode === "m2"} className={mode === "m2" ? "on" : ""} onClick={() => setMode("m2")}>
                {t("Kvadratiga qarab")}
              </button>
              <button type="button" role="tab" aria-selected={mode === "list"} className={mode === "list" ? "on" : ""} onClick={() => setMode("list")}>
                {t("Listiga qarab")}
              </button>
              {mode === "manual" && (
                <button type="button" role="tab" aria-selected="true" className="on">
                  {t("Qo'lda")}
                </button>
              )}
            </div>
            {mode === "m2" && (
              <div className="prow">
                <div className="f">
                  <label htmlFor="fRate">{t("1 m² narxi (so'm)")}</label>
                  <input id="fRate" type="number" min="0" value={f.rate} onChange={set("rate")} placeholder="0" />
                  {lastPriced && String(f.rate) === String(lastPriced.rate) && <div className="hint">{t("Oxirgi ishdagi narx")}</div>}
                </div>
                <div className="calcbox">
                  {fmtArea(areaN)} m² × {fmt(rateN)} = <b>{fmt(service)}</b>
                </div>
              </div>
            )}
            {mode === "list" && (
              <div className="prow">
                <div className="f">
                  <label htmlFor="fLists">{t("Listlar soni")}</label>
                  <input id="fLists" type="number" min="0" step="0.5" inputMode="decimal" value={f.lists} onChange={set("lists")} placeholder="0" />
                </div>
                <div className="f">
                  <label htmlFor="fRate">{t("1 list narxi (so'm)")}</label>
                  <input id="fRate" type="number" min="0" value={f.rate} onChange={set("rate")} placeholder="0" />
                </div>
                <div className="calcbox">
                  {fmt(listsN)} {t("list")} × {fmt(rateN)} = <b>{fmt(service)}</b>
                </div>
              </div>
            )}
            {mode === "manual" && (
              <div className="prow">
                <div className="f">
                  <label htmlFor="fPrice">{t("Narx (so'm)")}</label>
                  <input id="fPrice" type="number" min="0" value={f.price} onChange={set("price")} placeholder="0" />
                </div>
                <div className="meta">{t("Eski usulda kiritilgan narx. Yangi hisob uchun yuqoridagi variantlardan birini tanlang.")}</div>
              </div>
            )}

            {hasMat && (
              <div className="pmat">
                <label className="chk">
                  <input type="checkbox" checked={f.matOurs} onChange={(e) => { const on = e.target.checked; setF((s) => ({ ...s, matOurs: on, matRate: on && !s.matRate && listRate ? String(listRate) : s.matRate })); }} />
                  {t("Material bizdan beriladi")}
                </label>
                {f.matOurs && (
                  <>
                    <div className="prow">
                      <div className="f">
                        <label htmlFor="fMatRate">{t("Material narxi (so'm / m²)")}</label>
                        <input id="fMatRate" type="number" min="0" value={f.matRate} onChange={(e) => { setSaved(false); set("matRate")(e); }} placeholder={listRate ? fmt(listRate) : "0"} />
                      </div>
                      {matRateN > 0 ? (
                        <div className="calcbox">
                          {fmtArea(areaN)} m² × {fmt(matRateN)} = <b>{fmt(matCost)}</b>
                        </div>
                      ) : (
                        <div className="f">
                          <label htmlFor="fMatPrice">{t("Yoki jami summa (so'm)")}</label>
                          <input id="fMatPrice" type="number" min="0" value={f.matPrice} onChange={set("matPrice")} placeholder="0" />
                        </div>
                      )}
                    </div>
                    <div className="matlist">
                      {listRate > 0 && matRateN !== listRate && (
                        <button type="button" className="btn small" onClick={() => setF((s) => ({ ...s, matRate: String(listRate) }))}>
                          {t("Ro'yxatdagi narx")}: {fmt(listRate)}
                        </button>
                      )}
                      {matRateN > 0 && matRateN !== listRate && (
                        <button type="button" className="btn small" onClick={() => { onSaveMaterialPrice && onSaveMaterialPrice(f.material, matRateN); setSaved(true); }}>
                          {t("Narxni ro'yxatga saqlash")}
                        </button>
                      )}
                      {saved && <span className="meta">✓ {t("Saqlandi")}</span>}
                    </div>
                  </>
                )}
              </div>
            )}

            <div className="psum">
              <div><span>{t("Rover xizmati")}</span><b>{fmt(service)}</b></div>
              {matN > 0 && <div><span>{t("Material")}</span><b>{fmt(matN)}</b></div>}
              <div className="tot"><span>{t("Jami narx")}</span><b>{fmt(priceN)} {t("so'm")}</b></div>
            </div>
          </div>

          <div className="f">
            <label htmlFor="fAdv">{t("Olingan avans (so'm)")}</label>
            <input id="fAdv" type="number" min="0" value={f.advance} onChange={set("advance")} placeholder="0" />
          </div>
          {(priceN > 0 || advN > 0) && (
            <div className={"rest" + (rest < 0 ? " bad" : rest === 0 ? " ok" : "")} role="status">
              {rest < 0 ? (
                <>{t("Avans narxdan {0} so'm ko'p. Summalarni tekshiring.", fmt(-rest))}</>
              ) : rest === 0 ? (
                <>{t("To'liq to'langan")}</>
              ) : (
                <>
                  {t("Qolgan to'lov:")} <b>{fmt(rest)} {t("so'm")}</b>
                  <span className="calc">
                    {" "}
                    ({fmt(priceN)} − {fmt(advN)})
                  </span>
                </>
              )}
            </div>
          )}
        </>
      )}

      <h4 className="fsec">{t("Muddat va holat")}</h4>
      <div className="two">
        <div className="f">
          <label htmlFor="fDue">{t("Topshirish muddati")}</label>
          <input id="fDue" type="date" value={f.due} onChange={set("due")} />
          <div className="qchips">
            {DUE_QUICK.map(([n, lbl]) => (
              <button type="button" key={n} className={"qc" + (f.due === addDays(n) ? " on" : "")} onClick={() => setF((s) => ({ ...s, due: s.due === addDays(n) ? "" : addDays(n) }))}>
                {t(lbl)}
              </button>
            ))}
          </div>
        </div>
        <div className="f">
          <label htmlFor="fStage">{t("Bosqich")}</label>
          <select id="fStage" value={f.stage} onChange={set("stage")}>
            {STAGE_NAMES.map((s, i) => (
              <option key={t(s)} value={i}>
                {t(s)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="f">
        <label htmlFor="fNote">{t("Izoh")}</label>
        <textarea id="fNote" value={f.note} onChange={set("note")} placeholder={t("Qo'shimcha eslatma")} />
      </div>

      <h4 className="fsec">{t("Fayl va rasm")}</h4>
      <div className="f">
        <div className="imgrow">
          <label className="btn small" htmlFor="fFile" style={{ cursor: "pointer" }}>
            {t("Fayl biriktirish")}
          </label>
          <input id="fFile" type="file" onChange={pickFile} style={{ display: "none" }} />
          {f.fileName && <span className="fname">📎 {f.fileName}</span>}
          {f.fileName && (
            <button type="button" className="btn small danger" onClick={() => setF((s) => ({ ...s, fileName: "", filePath: "" }))}>
              {t("Olib tashlash")}
            </button>
          )}
        </div>
        {up && <div className={up[0] === "!" ? "uperr" : "meta"}>{up.replace(/^!/, "")}</div>}
      </div>
      <div className="f">
        <div className="imgrow">
          {f.img && <img src={f.img} alt="" />}
          <label className="btn small" htmlFor="fImg" style={{ cursor: "pointer" }}>
            {t("Rasm / chizma")}
          </label>
          {!f.img && !readOnly && <span className="meta">{t("yoki Ctrl+V bilan rasm qo'ying")}</span>}
          <input id="fImg" type="file" accept="image/*" onChange={pickImg} style={{ display: "none" }} />
          {f.img && (
            <button type="button" className="btn small danger" onClick={() => setF((s) => ({ ...s, img: null }))}>
              {t("Olib tashlash")}
            </button>
          )}
        </div>
      </div>
      </fieldset>
      </div>

      <div className="mbtns">
        {!readOnly && job && isAdmin && (
          <button className="btn danger" onClick={() => onDelete(job)}>
            {t("O'chirish")}
          </button>
        )}
        {job && onCopy && (
          <button className="btn" onClick={() => onCopy(job)} title={t("Shu ma'lumotlar bilan yangi ish ochish")}>
            ⧉ {t("Nusxa olish")}
          </button>
        )}
        <span className="sp" />
        <button className="btn" onClick={onClose}>
          {readOnly ? t("Yopish") : t("Bekor qilish")}
        </button>
        {!readOnly && (
          <button className="btn" onClick={() => submit(true)}>
            {t("PDF yuklab olish")}
          </button>
        )}
        {!readOnly && (
          <button className="btn primary" onClick={() => submit()} title="Ctrl+Enter">
            {t("Saqlash")}
          </button>
        )}
      </div>
    </Modal>
  );
}
