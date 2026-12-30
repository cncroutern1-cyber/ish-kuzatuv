export const STAGES = ["Navbatda", "Chizilmoqda", "O'yilmoqda", "Tayyor"];
// Stage 4 = ticked off as finished (shown on the "Tugatilgan ishlar" page, not on the board).
export const STAGE_NAMES = [...STAGES, "Tugatilgan"];
export const PAYN = ["To'lanmagan", "Avans berilgan", "To'liq to'langan"];

// Used on the login page only if the "profiles" table can't be read yet (before supabase-foydalanuvchilar.sql is run).
export const FALLBACK_USERS = [
  { username: "Abdulloh", email: "abdulloh@ishkuzatuv.com", role: "admin" },
  { username: "Mirzabek", email: "mirzabek@ishkuzatuv.com", role: "worker" },
];

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export const fmt = (n) =>
  Math.round(n || 0)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, " ");

const pad = (n) => String(n).padStart(2, "0");
export const todayStr = () => {
  const d = new Date();
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
};

export const daysLeft = (due) =>
  Math.round((new Date(due + "T00:00:00") - new Date(todayStr() + "T00:00:00")) / 864e5);

// Ish qo'shilgandan tugatilgunicha o'tgan kunlar (sana bo'yicha).
export const daysTaken = (j) =>
  j.created && j.done ? Math.max(0, Math.round((new Date(j.done + "T00:00:00") - new Date(j.created + "T00:00:00")) / 864e5)) : null;

export const payState = (j) =>
  j.price > 0 ? (j.advance >= j.price ? 2 : j.advance > 0 ? 1 : 0) : j.advance > 0 ? 1 : 0;

export const COLORS = [
  ["Oq", "#f5f5f2"],
  ["Krem", "#efe3c8"],
  ["Bej", "#d9c3a0"],
  ["Tabiiy yog'och", "#c99a62"],
  ["Jigarrang", "#6b4226"],
  ["Qora", "#1a1a1a"],
  ["Kul rang", "#9aa0a6"],
  ["Oltin", "#c9a227"],
];

export const fmtArea = (n) => String(Math.round((n || 0) * 100) / 100);

// Admin hamma ishni tahrirlaydi; ishchi faqat o'zi qo'shgan ishni (egasi yozilmagan eski ishlar faqat admin uchun).
// Only the admin edits or deletes jobs. Every signed-in user can move any job between sections.
export const canEdit = (j, isAdmin) => !!isAdmin;

export const debtOf = (j) => Math.max(0, (j.price || 0) - (j.advance || 0));

export const sortJobs = (list) => list.slice().sort((a, b) => a.pos - b.pos);

export function toRow(j) {
  return {
    id: j.id,
    title: j.title,
    customer: j.customer || "",
    parts: j.parts || 1,
    size: j.size || "katta",
    stage: j.stage || 0,
    material: j.material || "",
    thick: String(j.thick || ""),
    dims: j.dims || "",
    price: j.price || 0,
    advance: j.advance || 0,
    due: j.due || "",
    note: j.note || "",
    created: j.created || todayStr(),
    done: j.done || "",
    img: j.img || null,
    pos: j.pos || Date.now(),
    // "area" is written only when the column exists in the database (or a value is entered), so older databases keep working.
    ...(j.area > 0 || j.hadArea ? { area: j.area || 0 } : {}),
    // New optional columns: rate (so'm per m²), mat_ours (material supplied by us), mat_price. Same rule as "area".
    ...(j.color || j.hadColor ? { color: j.color || "" } : {}),
    ...(j.filePath || j.hadFile ? { file_name: j.fileName || "", file_path: j.filePath || "" } : {}),
    ...(j.priceMode || j.hadMode ? { price_mode: j.priceMode || "", lists: j.lists || 0 } : {}),
    ...(j.createdBy || j.hadBy ? { created_by: j.createdBy || null } : {}),
    ...(j.rate > 0 || j.hadRate ? { rate: j.rate || 0 } : {}),
    ...(j.matOurs || j.hadMat ? { mat_ours: !!j.matOurs } : {}),
    ...(j.matPrice > 0 || j.hadMat ? { mat_price: j.matPrice || 0 } : {}),
  };
}

export function fromRow(r) {
  return {
    ...r,
    parts: Number(r.parts),
    stage: Number(r.stage),
    price: Number(r.price),
    advance: Number(r.advance),
    pos: Number(r.pos),
    area: Number(r.area) || 0,
    hadArea: "area" in r,
    color: r.color || "",
    hadColor: "color" in r,
    fileName: r.file_name || "",
    filePath: r.file_path || "",
    hadFile: "file_path" in r,
    priceMode: r.price_mode || (Number(r.rate) > 0 ? "m2" : ""),
    lists: Number(r.lists) || 0,
    hadMode: "price_mode" in r,
    rate: Number(r.rate) || 0,
    hadRate: "rate" in r,
    matOurs: !!r.mat_ours,
    matPrice: Number(r.mat_price) || 0,
    hadMat: "mat_ours" in r,
    createdBy: r.created_by || "",
    hadBy: "created_by" in r,
  };
}

export function resizeImg(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const im = new Image();
      im.onload = () => {
        const s = Math.min(1, 800 / Math.max(im.width, im.height));
        const c = document.createElement("canvas");
        c.width = Math.round(im.width * s);
        c.height = Math.round(im.height * s);
        c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
        resolve(c.toDataURL("image/jpeg", 0.65));
      };
      im.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export function download(name, text, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
