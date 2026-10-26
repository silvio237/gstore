import { useState } from "react";
import { Link } from "react-router-dom";

const KEY = "gstore_cookie_consent";

export const CookieBanner = () => {
  const [done, setDone] = useState(() => !!localStorage.getItem(KEY));
  const [custom, setCustom] = useState(false);
  const [prefs, setPrefs] = useState({ analytics: false, marketing: false });
  if (done) return null;
  const save = (p) => {
    localStorage.setItem(KEY, JSON.stringify({ necessary: true, ...p, at: new Date().toISOString() }));
    setDone(true);
  };
  return (
    <div className="fixed bottom-0 inset-x-0 z-40 p-4 md:p-6" data-testid="cookie-banner">
      <div className="max-w-3xl mx-auto bg-neutral-950 text-white p-6 shadow-2xl fade-up">
        <p className="font-display text-xl">Cookies</p>
        <p className="text-sm text-neutral-300 mt-2">
          Nous utilisons des cookies nécessaires au fonctionnement du site et, avec votre accord, des cookies de mesure d'audience et marketing. <Link to="/pages/cookies" className="underline">En savoir plus</Link>
        </p>
        {custom && (
          <div className="mt-4 space-y-2 text-sm" data-testid="cookie-custom-panel">
            <label className="flex items-center gap-2 opacity-60"><input type="checkbox" checked disabled /> Nécessaires (toujours actifs)</label>
            {[["analytics", "Mesure d'audience"], ["marketing", "Marketing & publicité"]].map(([k, l]) => (
              <label key={k} className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" data-testid={`cookie-${k}-toggle`} checked={prefs[k]} onChange={(e) => setPrefs({ ...prefs, [k]: e.target.checked })} /> {l}
              </label>
            ))}
          </div>
        )}
        <div className="mt-5 flex flex-wrap gap-3">
          <button className="btn-volt btn-sm" data-testid="cookie-accept-btn" onClick={() => save({ analytics: true, marketing: true })}>Accepter</button>
          <button className="btn btn-sm border border-white text-white hover:bg-white hover:text-neutral-950" data-testid="cookie-refuse-btn" onClick={() => save({ analytics: false, marketing: false })}>Refuser</button>
          {custom ? (
            <button className="btn btn-sm text-white underline" data-testid="cookie-save-btn" onClick={() => save(prefs)}>Enregistrer mes choix</button>
          ) : (
            <button className="btn btn-sm text-white underline" data-testid="cookie-customize-btn" onClick={() => setCustom(true)}>Personnaliser</button>
          )}
        </div>
      </div>
    </div>
  );
};
