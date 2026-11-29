import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2, Clock, XCircle } from "lucide-react";
import { api, eur } from "../lib/api";
import { useCart } from "../context/CartContext";
import { BANK } from "../lib/company";

export function PaymentSuccess() {
  const [sp] = useSearchParams();
  const { clear } = useCart();
  const [state, setState] = useState({ phase: "checking" });
  const ran = useRef(false);
  const sid = sp.get("session_id");
  const oid = sp.get("order");

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    if (oid) {
      api.get(`/orders/public/${oid}`).then((r) => {
        clear();
        setState({ phase: "transfer", number: r.data.number, total: r.data.total });
      });
      return;
    }
    let tries = 0;
    const poll = async () => {
      try {
        const { data } = await api.get(`/payments/status/${sid}`);
        if (data.payment_status === "paid") {
          clear();
          return setState({ phase: "paid", number: data.order_number, total: data.order_total });
        }
        if (data.payment_status === "expired") return setState({ phase: "failed" });
      } catch {}
      if (++tries < 15) setTimeout(poll, 2000);
      else setState({ phase: "pending" });
    };
    poll();
  }, [sid, oid, clear]);

  const Icon = { paid: CheckCircle2, transfer: Clock, failed: XCircle, pending: Clock, checking: Clock }[state.phase];
  const title = { checking: "Vérification du paiement…", paid: "Merci pour votre commande !", transfer: "Commande enregistrée", failed: "Paiement non abouti", pending: "Paiement en cours de confirmation" }[state.phase];
  return (
    <div className="max-w-xl mx-auto py-24 px-4 text-center" data-testid="payment-result">
      <Icon className={`w-16 h-16 mx-auto ${state.phase === "paid" ? "text-green-600" : state.phase === "failed" ? "text-[#FF2D2D]" : "text-neutral-400"}`} />
      <h1 className="font-display text-5xl mt-6" data-testid="payment-result-title">{title}</h1>
      {state.number && <p className="mt-4 text-lg">Commande <span className="font-mono font-bold" data-testid="order-number">{state.number}</span> · {eur(state.total)}</p>}
      {state.phase === "paid" && <p className="text-neutral-500 mt-2">Un email de confirmation vous a été envoyé.</p>}
      {state.phase === "transfer" && (
        <div className="bg-neutral-100 p-5 mt-6 text-left text-sm space-y-1" data-testid="transfer-info">
          <p className="font-bold uppercase">Coordonnées de virement</p>
          <p>Bénéficiaire : {BANK.holder} · IBAN : {BANK.iban}</p>
          <p>Référence à indiquer : <b>{state.number}</b></p>
          <p className="text-neutral-500">Votre commande sera préparée dès validation du paiement par notre équipe.</p>
        </div>
      )}
      <div className="flex justify-center gap-3 mt-10">
        <Link to="/compte" className="btn-primary">Mes commandes</Link>
        <Link to="/catalogue" className="btn-outline">Continuer</Link>
      </div>
    </div>
  );
}

export function PaymentCancel() {
  const [sp] = useSearchParams();
  useEffect(() => {
    const o = sp.get("order");
    if (o) api.post(`/payments/cancel/${o}`).catch(() => {});
  }, [sp]);
  return (
    <div className="max-w-xl mx-auto py-24 px-4 text-center" data-testid="payment-cancel">
      <XCircle className="w-16 h-16 mx-auto text-neutral-400" />
      <h1 className="font-display text-5xl mt-6">Paiement annulé</h1>
      <p className="text-neutral-500 mt-3">Votre panier est conservé. Vous pouvez réessayer quand vous voulez.</p>
      <Link to="/panier" className="btn-primary mt-8">Retour au panier</Link>
    </div>
  );
}
