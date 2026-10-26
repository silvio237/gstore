import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
 import Logo from "../components/shop/Logo";
import { api, errMsg } from "../lib/api";
import { useAuth } from "../context/AuthContext";

const Shell = ({ title, sub, children }) => (
  <div className="min-h-[70vh] grid lg:grid-cols-2">
    <div className="hidden lg:block relative bg-neutral-950">
      <img src="https://images.pexels.com/photos/30162399/pexels-photo-30162399.jpeg?auto=compress&cs=tinysrgb&w=1200" alt="" className="absolute inset-0 w-full h-full object-cover opacity-60" />
      <div className="absolute bottom-10 left-10"><Logo onDark height={72} /></div>
    </div>
    <div className="flex items-center justify-center p-6 md:p-12">
      <div className="w-full max-w-md fade-up">
        <h1 className="font-display text-5xl">{title}</h1>
        {sub && <p className="text-neutral-500 mt-2 text-sm">{sub}</p>}
        <div className="mt-8">{children}</div>
      </div>
    </div>
  </div>
);

const GOOGLE_CLIENT_ID = process.env.REACT_APP_GOOGLE_CLIENT_ID;

// Bouton officiel "Se connecter avec Google" (Google Identity Services). Masqué si aucun client ID n'est configuré.
const GoogleBtn = () => {
  const { setUser } = useAuth();
  const nav = useNavigate();
  const box = useRef(null);
  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;
    const onCredential = ({ credential }) => {
      api.post("/auth/google/session", { credential })
        .then((r) => { setUser(r.data); nav(r.data.role === "admin" ? "/admin" : "/compte"); })
        .catch((e) => toast.error(errMsg(e)));
    };
    const init = () => {
      if (!window.google?.accounts?.id || !box.current) return;
      window.google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: onCredential });
      window.google.accounts.id.renderButton(box.current, { theme: "outline", size: "large", text: "continue_with", width: 360 });
    };
    if (window.google?.accounts?.id) { init(); return; }
    let script = document.querySelector("script[data-gsi]");
    if (!script) {
      script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.dataset.gsi = "1";
      document.head.appendChild(script);
    }
    script.addEventListener("load", init);
    return () => script.removeEventListener("load", init);
  }, [nav, setUser]);
  if (!GOOGLE_CLIENT_ID) return null;
  return <div ref={box} className="flex justify-center" data-testid="google-login-btn" />;
};

export function Login() {
  const { setUser } = useAuth();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [f, setF] = useState({ email: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const { data } = await api.post("/auth/login", f);
      setUser(data);
      nav(sp.get("next") || (data.role === "admin" ? "/admin" : "/compte"));
    } catch (e2) {
      setErr(errMsg(e2));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Shell title="Connexion" sub="Accédez à vos commandes, retours et à votre espace pro.">
      <form onSubmit={submit} className="space-y-4" data-testid="login-form">
        <div><label className="label">Email</label><input required type="email" className="input" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} data-testid="login-email" /></div>
        <div><label className="label">Mot de passe</label><input required type="password" className="input" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} data-testid="login-password" /></div>
        {err && <p className="text-sm text-[#FF2D2D]" data-testid="login-error">{err}</p>}
        <button className="btn-primary w-full" disabled={busy} data-testid="login-submit">Se connecter</button>
        {GOOGLE_CLIENT_ID && <div className="flex items-center gap-3 text-xs text-neutral-400"><span className="flex-1 h-px bg-neutral-200" />ou<span className="flex-1 h-px bg-neutral-200" /></div>}
        <GoogleBtn />
        <div className="flex justify-between text-sm pt-2">
          <Link to="/mot-de-passe-oublie" className="underline" data-testid="forgot-link">Mot de passe oublié ?</Link>
          <Link to="/inscription" className="font-bold underline" data-testid="register-link">Créer un compte</Link>
        </div>
      </form>
    </Shell>
  );
}

export function Register() {
  const { setUser } = useAuth();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [isProReq, setIsProReq] = useState(sp.get("pro") === "1");
  const [f, setF] = useState({ name: "", email: "", password: "", company: "", siret: "", vat_number: "", activity: "", phone: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const body = { name: f.name, email: f.email, password: f.password };
      if (isProReq) body.pro = { company: f.company, siret: f.siret, vat_number: f.vat_number, activity: f.activity, phone: f.phone };
      const { data } = await api.post("/auth/register", body);
      setUser(data);
      toast.success(isProReq ? "Compte créé — votre demande pro est en cours de validation" : "Bienvenue sur g_store !");
      nav("/compte");
    } catch (e2) {
      setErr(errMsg(e2));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Shell title="Créer un compte" sub="Particulier ou professionnel, un seul compte.">
      <form onSubmit={submit} className="space-y-4" data-testid="register-form">
        <div className="grid grid-cols-2 border-2 border-neutral-950">
          {[[false, "Particulier"], [true, "Professionnel"]].map(([v, l]) => (
            <button type="button" key={l} onClick={() => setIsProReq(v)} className={`h-11 text-sm font-bold uppercase ${isProReq === v ? "bg-neutral-950 text-white" : ""}`} data-testid={`register-type-${v ? "pro" : "b2c"}`}>{l}</button>
          ))}
        </div>
        <div><label className="label">Nom complet</label><input required className="input" value={f.name} onChange={set("name")} data-testid="register-name" /></div>
        <div><label className="label">Email</label><input required type="email" className="input" value={f.email} onChange={set("email")} data-testid="register-email" /></div>
        <div><label className="label">Mot de passe (8 caractères min.)</label><input required minLength={8} type="password" className="input" value={f.password} onChange={set("password")} data-testid="register-password" /></div>
        {isProReq && (
          <div className="space-y-4 border-l-4 border-blue-600 pl-4" data-testid="register-pro-fields">
            <div><label className="label">Raison sociale</label><input required className="input" value={f.company} onChange={set("company")} data-testid="register-company" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label">SIRET</label><input required minLength={9} className="input" value={f.siret} onChange={set("siret")} data-testid="register-siret" /></div>
              <div><label className="label">N° TVA</label><input className="input" value={f.vat_number} onChange={set("vat_number")} data-testid="register-vat" /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label">Activité</label><input className="input" value={f.activity} onChange={set("activity")} placeholder="Boutique, club…" data-testid="register-activity" /></div>
              <div><label className="label">Téléphone</label><input className="input" value={f.phone} onChange={set("phone")} data-testid="register-phone" /></div>
            </div>
          </div>
        )}
        {err && <p className="text-sm text-[#FF2D2D]" data-testid="register-error">{err}</p>}
        <button className="btn-primary w-full" disabled={busy} data-testid="register-submit">{isProReq ? "Envoyer ma demande pro" : "Créer mon compte"}</button>
        <GoogleBtn />
        <p className="text-sm text-center">Déjà inscrit ? <Link to="/connexion" className="font-bold underline">Se connecter</Link></p>
      </form>
    </Shell>
  );
}

export function Forgot() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    await api.post("/auth/forgot-password", { email, origin_url: window.location.origin }).catch(() => {});
    setSent(true);
  };
  return (
    <Shell title="Mot de passe oublié">
      {sent ? <p data-testid="forgot-sent">Si un compte existe pour cet email, un lien de réinitialisation vient d'être envoyé.</p> : (
        <form onSubmit={submit} className="space-y-4">
          <input required type="email" className="input" placeholder="Votre email" value={email} onChange={(e) => setEmail(e.target.value)} data-testid="forgot-email" />
          <button className="btn-primary w-full" data-testid="forgot-submit">Envoyer le lien</button>
        </form>
      )}
    </Shell>
  );
}

export function Reset() {
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const [pw, setPw] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    try {
      await api.post("/auth/reset-password", { token: sp.get("token"), password: pw });
      toast.success("Mot de passe modifié");
      nav("/connexion");
    } catch (e2) {
      toast.error(errMsg(e2));
    }
  };
  return (
    <Shell title="Nouveau mot de passe">
      <form onSubmit={submit} className="space-y-4">
        <input required minLength={8} type="password" className="input" value={pw} onChange={(e) => setPw(e.target.value)} data-testid="reset-password" />
        <button className="btn-primary w-full" data-testid="reset-submit">Valider</button>
      </form>
    </Shell>
  );
}
