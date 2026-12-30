import { useState, useEffect, useCallback, useRef } from "react";
import { sb } from "./supabase.js";
import { toRow, fromRow, sortJobs, uid } from "./utils.js";

export const DEFAULT_MATERIALS = ["LDSP", "MDF", "Massiv", "Fanera"];

// Loads jobs and customers, keeps them in sync across devices (realtime + a slow refresh as backup).
export function useData() {
  const [jobs, setJobs] = useState([]);
  const [customers, setCustomers] = useState({});
  // Material price list (so'm per m²) set by the admin. Kept in the "materials" table; falls back to this browser if the table is missing.
  const [materialPrices, setMaterialPrices] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("ish-kuzatuv-mat") || "{}");
    } catch (e) {
      return {};
    }
  });
  const [status, setStatus] = useState({ text: "Yuklanmoqda...", err: false });
  const timer = useRef();
  // A refresh that started before (or while) a change was being saved must not overwrite the screen with old data,
  // otherwise a job that was just moved jumps back to its previous column.
  const writes = useRef(0);
  const epoch = useRef(0);

  const fetchAll = useCallback(async () => {
    const ep = epoch.current;
    const [a, b, m] = await Promise.all([
      sb.from("jobs").select("*").order("pos", { ascending: true }),
      sb.from("customers").select("*"),
      sb.from("materials").select("*").then(
        (r) => r,
        () => ({ error: true })
      ),
    ]);
    if (writes.current > 0 || ep !== epoch.current) return; // stale snapshot: a change is being saved
    const error = a.error || b.error;
    if (error) {
      setStatus({ text: "Xato: " + error.message, err: true });
      return;
    }
    setJobs(sortJobs(a.data.map(fromRow)));
    try {
      if (!m.error && m.data) {
        const mp = {};
        m.data.forEach((x) => (mp[x.name] = Number(x.price) || 0));
        // First run: put the standard materials into the table once, so the list can be edited on the Materiallar page.
        if (m.data.length === 0) {
          DEFAULT_MATERIALS.forEach((n) => (mp[n] = 0));
          sb.from("materials").upsert(DEFAULT_MATERIALS.map((name) => ({ name, price: 0 }))).then(() => {});
        }
        setMaterialPrices(mp);
        localStorage.setItem("ish-kuzatuv-mat", JSON.stringify(mp));
      }
    } catch (e) {}
    const map = {};
    b.data.forEach((c) => (map[c.name] = { phone: c.phone || "" }));
    setCustomers(map);
    setStatus({ text: "Onlayn", err: false });
  }, []);

  useEffect(() => {
    fetchAll();
    const later = () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(fetchAll, 400);
    };
    const channel = sb
      .channel("ish-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "jobs" }, later)
      .on("postgres_changes", { event: "*", schema: "public", table: "customers" }, later)
      .subscribe();
    const poll = setInterval(() => {
      if (!document.hidden) fetchAll();
    }, 20000);
    const onVisible = () => {
      if (!document.hidden) fetchAll();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      sb.removeChannel(channel);
      clearInterval(poll);
      clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [fetchAll]);

  const run = async (promise) => {
    writes.current++;
    epoch.current++;
    let error = null;
    try {
      ({ error } = await promise);
    } catch (e) {
      error = e;
    }
    writes.current--;
    epoch.current++;
    // Re-sync with the database once the write is done (on failure this also shows what was really saved).
    clearTimeout(timer.current);
    timer.current = setTimeout(fetchAll, error ? 100 : 600);
    if (error) {
      console.error(error);
      setStatus({ text: "Xato: " + (error.message || error), err: true });
      return false;
    }
    setStatus({ text: "Saqlandi", err: false });
    return true;
  };

  // If an optional column (area, rate, mat_ours, mat_price) is not in Supabase yet, save without it instead of losing the job.
  const OPTIONAL = ["area", "rate", "mat_ours", "mat_price", "color", "file_name", "file_path", "price_mode", "lists", "created_by"];
  const upsertJobs = async (rows) => {
    let cur = rows;
    for (let i = 0; i <= OPTIONAL.length; i++) {
      const r = await sb.from("jobs").upsert(cur);
      const col = r.error && OPTIONAL.find((c) => (r.error.message || "").includes(c));
      if (!col) return r;
      console.warn(`jobs.${col} ustuni yo'q — supabase-yangilash-area.sql ni ishga tushiring`);
      const strip = (x) => {
        const { [col]: _drop, ...rest } = x;
        return rest;
      };
      cur = Array.isArray(cur) ? cur.map(strip) : strip(cur);
    }
    return { error: { message: "Saqlab bo'lmadi" } };
  };

  const saveJob = (j) => {
    setJobs((list) => {
      const i = list.findIndex((x) => x.id === j.id);
      if (i >= 0) {
        const copy = list.slice();
        copy[i] = j;
        return sortJobs(copy);
      }
      return sortJobs([...list, j]);
    });
    return run(upsertJobs(toRow(j)));
  };

  // A move (next/back/finish/restore/up/down) writes only these three columns, so a worker's move
  // can never change anything else about the job. The database enforces the same rule.
  const moveJob = (j, patch) => {
    const n = { ...j, ...patch };
    setJobs((list) => sortJobs(list.map((x) => (x.id === n.id ? n : x))));
    const row = {};
    if ("stage" in patch) row.stage = n.stage;
    if ("done" in patch) row.done = n.done || "";
    if ("pos" in patch) row.pos = n.pos;
    return run(sb.from("jobs").update(row).eq("id", n.id));
  };

  const removeJob = (id) => {
    setJobs((list) => list.filter((x) => x.id !== id));
    return run(sb.from("jobs").delete().eq("id", id));
  };

  const removeMany = (ids) => {
    setJobs((list) => list.filter((x) => !ids.includes(x.id)));
    return run(sb.from("jobs").delete().in("id", ids));
  };

  const saveMaterialPrice = async (name, price) => {
    name = (name || "").trim();
    if (!name) return;
    setMaterialPrices((m) => {
      const n = { ...m, [name]: price };
      try {
        localStorage.setItem("ish-kuzatuv-mat", JSON.stringify(n));
      } catch (e) {}
      return n;
    });
    return run(sb.from("materials").upsert({ name, price }));
  };

  const storeMats = (fn) =>
    setMaterialPrices((m) => {
      const n = fn(m);
      try {
        localStorage.setItem("ish-kuzatuv-mat", JSON.stringify(n));
      } catch (e) {}
      return n;
    });
  const findMat = (m, name) => Object.keys(m).find((k) => k.toLowerCase() === name.toLowerCase());

  // Adds a material name to the list (keeps the price if it is already there).
  const addMaterial = async (name, price = 0) => {
    name = (name || "").trim();
    if (!name || findMat(materialPrices, name)) return;
    storeMats((m) => ({ ...m, [name]: Number(price) || 0 }));
    return run(sb.from("materials").upsert({ name, price: Number(price) || 0 }));
  };
  const removeMaterial = async (name) => {
    storeMats((m) => {
      const n = { ...m };
      delete n[name];
      return n;
    });
    return run(sb.from("materials").delete().eq("name", name));
  };
  // Jobs keep the material text they were saved with; only the list entry is renamed.
  const renameMaterial = async (from, to) => {
    to = (to || "").trim();
    if (!to || to === from) return;
    const price = materialPrices[from] || 0;
    storeMats((m) => {
      const n = { ...m, [to]: price };
      delete n[from];
      return n;
    });
    await run(sb.from("materials").upsert({ name: to, price }));
    return run(sb.from("materials").delete().eq("name", from));
  };

  const savePhone = (name, phone) => {
    setCustomers((c) => ({ ...c, [name]: { ...(c[name] || {}), phone } }));
    return run(sb.from("customers").upsert({ name, phone }));
  };

  const reorder = (j, dir) => {
    const same = jobs.filter((x) => x.stage === j.stage);
    const i = same.findIndex((x) => x.id === j.id);
    const k = dir < 0 ? i - 1 : i + 1;
    if (k < 0 || k >= same.length) return;
    const o = same[k];
    const pj = j.pos;
    let po = o.pos;
    if (pj === po) po = pj + (dir < 0 ? -1 : 1);
    const a = { ...j, pos: po };
    const b = { ...o, pos: pj };
    setJobs((list) => sortJobs(list.map((x) => (x.id === a.id ? a : x.id === b.id ? b : x))));
    run(sb.from("jobs").update({ pos: a.pos }).eq("id", a.id));
    run(sb.from("jobs").update({ pos: b.pos }).eq("id", b.id));
  };

  const restore = async (d) => {
    const base = Date.now();
    const rows = d.jobs.map((j, i) =>
      toRow({
        ...j,
        id: j.id || uid(),
        img: j.img || (d.imgs && d.imgs[j.id]) || null,
        pos: j.pos || base + i,
      })
    );
    setStatus({ text: "Yuklanmoqda...", err: false });
    for (let i = 0; i < rows.length; i += 20) {
      if (!(await run(upsertJobs(rows.slice(i, i + 20))))) return;
    }
    const crows = Object.keys(d.customers || {}).map((n) => ({
      name: n,
      phone: (d.customers[n] || {}).phone || "",
    }));
    if (crows.length) await run(sb.from("customers").upsert(crows));
    await fetchAll();
  };

  const wipe = async () => {
    await run(sb.from("jobs").delete().neq("id", ""));
    await run(sb.from("customers").delete().neq("name", ""));
    await fetchAll();
  };

  const materialNames = Object.keys(materialPrices).length
    ? Object.keys(materialPrices).sort((a, b) => a.localeCompare(b))
    : DEFAULT_MATERIALS;

  return { jobs, customers, moveJob, materialPrices, materialNames, saveMaterialPrice, addMaterial, removeMaterial, renameMaterial, status, saveJob, removeJob, removeMany, savePhone, reorder, restore, wipe };
}
