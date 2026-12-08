import { useEffect } from "react";
import { SHOP_NAME } from "./company";

// Le serveur (backend/seo.py) écrit déjà title, description, canonical, Open Graph et JSON-LD dans le HTML de chaque URL.
// Ce hook les tient à jour quand on navigue dans le site sans recharger la page.
const FIRST_URL = window.location.pathname + window.location.search;

function setMeta(attr, key, content) {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function setCanonical(path) {
  let el = document.head.querySelector('link[rel="canonical"]');
  if (!path) return el?.remove();
  if (!el) {
    el = document.createElement("link");
    el.rel = "canonical";
    document.head.appendChild(el);
  }
  el.href = window.location.origin + path;
  setMeta("property", "og:url", el.href);
}

/** title sans suffixe : « Nike Air Force 1 '07 » devient « Nike Air Force 1 '07 | Aurora ». */
export function useSeo({ title, description, canonical, noindex = false }) {
  useEffect(() => {
    if (!title) return;
    const full = title.includes(SHOP_NAME) ? title : `${title} | ${SHOP_NAME}`;
    document.title = full;
    setMeta("property", "og:title", full);
    setMeta("name", "twitter:title", full);
    if (description) {
      setMeta("name", "description", description);
      setMeta("property", "og:description", description);
      setMeta("name", "twitter:description", description);
    }
    setMeta("name", "robots", noindex ? "noindex,follow" : "index,follow");
    setCanonical(canonical);
    // Les données structurées du serveur décrivent la première page chargée uniquement
    if (window.location.pathname + window.location.search !== FIRST_URL) document.getElementById("seo-jsonld")?.remove();
  }, [title, description, canonical, noindex]);
}
