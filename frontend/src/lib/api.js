import axios from "axios";

export const API = `${process.env.REACT_APP_BACKEND_URL}/api`;
export const api = axios.create({ baseURL: API, withCredentials: true });

// Token fallback for browsers that block cookies (e.g. iOS Safari in iframes)
const TK = "gstore_tokens";
export const tokens = {
  get: () => { try { return JSON.parse(localStorage.getItem(TK)) || {}; } catch { return {}; } },
  save: (d) => {
    if (!d) return;
    const cur = tokens.get();
    localStorage.setItem(TK, JSON.stringify({ access: d.access_token || cur.access, refresh: d.refresh_token || cur.refresh }));
  },
  clear: () => localStorage.removeItem(TK),
};

api.interceptors.request.use((cfg) => {
  const t = tokens.get().access;
  if (t && !cfg.headers.Authorization) cfg.headers.Authorization = `Bearer ${t}`;
  return cfg;
});

export const refreshSession = async () => {
  const { data } = await api.post("/auth/refresh", { refresh_token: tokens.get().refresh || "" });
  tokens.save(data);
  return data;
};

let refreshing = null;
api.interceptors.response.use(
  (r) => {
    if (r.data && typeof r.data === "object" && r.data.access_token) tokens.save(r.data);
    return r;
  },
  async (error) => {
    const cfg = error.config || {};
    if (error.response?.status === 401 && !cfg._retry && !String(cfg.url).includes("/auth/")) {
      cfg._retry = true;
      try {
        refreshing = refreshing || refreshSession();
        await refreshing;
        refreshing = null;
        delete cfg.headers.Authorization;
        return api(cfg);
      } catch (e) {
        refreshing = null;
      }
    }
    return Promise.reject(error);
  }
);

// Prevent background request failures from surfacing as unhandled rejections
window.addEventListener("unhandledrejection", (e) => {
  if (e.reason?.isAxiosError) e.preventDefault();
});

export function errMsg(e) {
  const d = e?.response?.data?.detail;
  if (d == null) return e?.message || "Une erreur est survenue";
  if (typeof d === "string") return d;
  if (Array.isArray(d)) return d.map((x) => (x && typeof x.msg === "string" ? x.msg : JSON.stringify(x))).join(" ");
  if (typeof d.msg === "string") return d.msg;
  return String(d);
}

export const eur = (n) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(n || 0);
export const dateFr = (s) => (s ? new Date(s).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" }) : "");

export const CATEGORIES = [
  { slug: "maillots", name: "Maillots", img: "https://images.unsplash.com/photo-1778454288878-9b3c0c975589?crop=entropy&cs=srgb&fm=jpg&q=80&w=700" },
  { slug: "survetements", name: "Survêtements", img: "https://images.pexels.com/photos/5692478/pexels-photo-5692478.jpeg?auto=compress&cs=tinysrgb&w=700" },
  { slug: "nike-tech", name: "Nike Tech", img: "https://images.pexels.com/photos/30162399/pexels-photo-30162399.jpeg?auto=compress&cs=tinysrgb&w=700" },
  { slug: "sneakers", name: "Sneakers", img: "https://images.unsplash.com/photo-1608379743498-ac08f6d022ba?crop=entropy&cs=srgb&fm=jpg&q=80&w=700" },
  { slug: "ensembles-shorts", name: "Ensembles & Shorts", img: "https://images.unsplash.com/photo-1784137893789-cb62081b3169?crop=entropy&cs=srgb&fm=jpg&q=80&w=700" },
  { slug: "accessoires", name: "Accessoires", img: "https://images.unsplash.com/photo-1723020956214-89421e64aaeb?crop=entropy&cs=srgb&fm=jpg&q=80&w=700" },
  { slug: "lots-palettes", name: "Lots & Palettes", img: "https://images.unsplash.com/photo-1553413077-190dd305871c?crop=entropy&cs=srgb&fm=jpg&q=80&w=700" },
];

export const ORDER_STATUS = {
  pending_payment: "En attente de paiement",
  paid: "Payée",
  preparing: "En préparation",
  shipped: "Expédiée",
  delivered: "Livrée",
  cancelled: "Annulée",
};

export const BADGES = {
  new: { label: "Nouveau", cls: "bg-[#D4FF00] text-neutral-950" },
  promo: { label: "Promo", cls: "bg-[#FF2D2D] text-white" },
  last_sizes: { label: "Dernières tailles", cls: "bg-white text-neutral-950 border border-neutral-950" },
  destock: { label: "Déstockage", cls: "bg-neutral-950 text-white" },
  pro_lot: { label: "Lot pro", cls: "bg-blue-600 text-white" },
};

export const OFFER_LABEL = { unit: "À l'unité", lot: "Lot", pack: "Pack", palette: "Palette" };
