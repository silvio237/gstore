import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Package, FileText, Truck, Percent, BadgeCheck, Clock } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "../components/ui/accordion";
import { api, errMsg } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useSeo } from "../lib/seo";
import { COMPANY as C, COMPANY_INCOMPLETE, SHOP_NAME, SITE_DOMAIN } from "../lib/company";

const CONTACT = "le formulaire de la page Contact du site";
const CO = `L'éditeur du site ${SHOP_NAME}, particulier — joignable via ${CONTACT}`;

const PAGES = {
  "mentions-legales": ["Mentions légales", [["Éditeur du site", `Le site ${SHOP_NAME} (${SITE_DOMAIN}) est édité par un particulier. Contact : via ${CONTACT}.`], ["Hébergement", `Le site est hébergé par ${C.hostName}, ${C.hostAddress} — ${C.hostContact}.`], ["Propriété intellectuelle", `Les contenus du site (textes, visuels, logo ${SHOP_NAME}) sont protégés. Les marques Nike, Adidas, Puma, Jordan, New Balance citées appartiennent à leurs titulaires respectifs ; ${SHOP_NAME} revend des produits authentiques.`]]],
  cgv: ["Conditions générales de vente — Particuliers", [["Objet", `Les présentes CGV régissent les ventes conclues sur ${SHOP_NAME} (${SITE_DOMAIN}) entre l'éditeur du site et tout acheteur.`], ["Prix", "Les prix sont indiqués en euros toutes taxes comprises (TVA 20 %). En cas de réduction, le prix antérieur de référence correspond au prix le plus bas pratiqué au cours des 30 derniers jours."], ["Commande et paiement", "La commande est ferme après paiement par carte bancaire via notre prestataire sécurisé Stripe (3D Secure). Un email de confirmation est envoyé."], ["Livraison", "Livraison en France métropolitaine à domicile ou en point relais sous 48 à 72h après expédition. Livraison offerte dès 80 € d'achat."], ["Droit de rétractation", "Conformément à l'article L221-18 du Code de la consommation, vous disposez de 14 jours à compter de la réception pour exercer votre droit de rétractation, via votre espace client ou le formulaire de contact. Le remboursement intervient sous 14 jours après réception du retour."], ["Garanties légales", "Les produits bénéficient de la garantie légale de conformité (art. L217-3 et s.) et de la garantie des vices cachés (art. 1641 et s. du Code civil)."], ["Litiges", `En cas de difficulté, contactez-nous d'abord via ${CONTACT} : nous chercherons une solution amiable.`]]],
  "cgv-pro": ["Conditions générales de vente — Professionnels", [["Accès", `L'espace professionnel est réservé aux entreprises (revendeurs, clubs, boutiques) dont le compte a été validé par ${SHOP_NAME} sur présentation d'un SIRET valide.`], ["Prix", "Les prix professionnels sont indiqués hors taxes. La TVA au taux en vigueur est ajoutée lors de la commande. Les tarifs dégressifs s'appliquent automatiquement selon les quantités commandées."], ["Quantités minimales", "Chaque référence peut être soumise à une quantité minimale de commande indiquée sur la fiche produit."], ["Paiement", "Paiement par carte bancaire ou par virement / paiement différé selon accord. Pénalités de retard : 3 fois le taux d'intérêt légal, indemnité forfaitaire de recouvrement de 40 €."], ["Livraison", "Expédition par transporteur, en cartons ou sur palette. Le transport palette fait l'objet d'un devis. Les réserves doivent être portées sur le bon de livraison."], ["Retours", "Le droit de rétractation ne s'applique pas aux professionnels. Tout retour doit faire l'objet d'un accord préalable."]]],
  confidentialite: ["Politique de confidentialité (RGPD)", [["Responsable du traitement", `${CO}.`], ["Données collectées", "Identité, coordonnées, adresses de livraison, historique de commandes, informations société (pros). Les données bancaires sont traitées exclusivement par Stripe."], ["Finalités", "Gestion des commandes, livraisons, retours, comptes clients et professionnels, service client, obligations comptables."], ["Durée de conservation", "Données clients : 3 ans après le dernier achat. Données de facturation : 10 ans."], ["Vos droits", `Accès, rectification, effacement, limitation, portabilité, opposition : écrivez-nous via ${CONTACT}. Vous pouvez saisir la CNIL (cnil.fr).`]]],
  retours: ["Politique de retours", [["Délai", "14 jours à compter de la livraison pour demander un retour depuis votre espace client (rubrique Commandes)."], ["Conditions", "Articles non portés, dans leur emballage d'origine, avec étiquettes."], ["Procédure", "1. Demande en ligne — 2. Accusé de réception daté par email — 3. Validation par notre équipe — 4. Renvoi du colis — 5. Remboursement sous 14 jours."], ["Professionnels", "Retours sur accord préalable uniquement."]]],
  cookies: ["Politique cookies", [["Cookies nécessaires", "Indispensables au fonctionnement (session, panier, sécurité). Ils ne nécessitent pas de consentement."], ["Mesure d'audience", "Permettent de comprendre l'utilisation du site. Déposés uniquement avec votre accord."], ["Marketing", "Permettent de personnaliser les publicités. Déposés uniquement avec votre accord."], ["Gérer vos choix", "Vous pouvez modifier vos préférences à tout moment en supprimant les cookies de votre navigateur ; le bandeau réapparaîtra."]]],
};

export function LegalPage() {
  const { slug } = useParams();
  const page = PAGES[slug];
  useSeo(page ? { title: page[0], description: `${page[0]} du site ${SHOP_NAME}, boutique d'articles de sport de marque pour particuliers et professionnels.`, canonical: `/pages/${slug}` } : { title: "Page introuvable", noindex: true });
  if (!page) return <div className="py-32 text-center font-display text-4xl">Page introuvable</div>;
  return (
    <div className="max-w-3xl mx-auto px-4 py-14" data-testid={`legal-${slug}`}>
      <p className="eyebrow">Informations légales</p>
      <h1 className="font-display text-4xl sm:text-5xl mt-2">{page[0]}</h1>
      {COMPANY_INCOMPLETE && <p className="text-xs bg-amber-50 border border-amber-200 p-3 mt-6">Informations légales en cours de mise à jour.</p>}
      <div className="mt-10 space-y-8">{page[1].map(([t, c]) => <section key={t}><h2 className="font-bold uppercase text-sm tracking-wider">{t}</h2><p className="text-neutral-700 mt-2 leading-relaxed">{c}</p></section>)}</div>
    </div>
  );
}

const FAQ = [
  ["Les produits sont-ils authentiques ?", "Oui, tous nos articles sont 100 % authentiques et proviennent de distributeurs officiels."],
  ["Quels sont les délais de livraison ?", "48 à 72h pour les particuliers (domicile ou point relais), 3 à 7 jours pour les envois professionnels en carton ou palette."],
  ["La livraison est-elle offerte ?", "Oui dès 80 € pour les particuliers, et dès 600 € HT en transport carton pour les professionnels."],
  ["Comment retourner un article ?", "Depuis votre espace client, ouvrez la commande livrée et cliquez sur « Demander un retour ». Vous avez 14 jours."],
  ["Puis-je commander sans créer de compte ?", "Oui, la commande en invité est possible pour les particuliers."],
  ["Comment obtenir un compte professionnel ?", "Créez un compte en choisissant « Professionnel » et renseignez votre SIRET. Notre équipe valide votre compte, vous êtes prévenu par email."],
  ["Quels moyens de paiement acceptez-vous ?", "Carte bancaire (Visa, Mastercard, CB) via Stripe. Les pros validés peuvent aussi payer par virement / paiement différé."],
];

export function FaqPage() {
  useSeo({ title: "Questions fréquentes", description: "Livraison, retours, paiement, tailles, compte professionnel : toutes les réponses aux questions fréquentes sur Aurora.", canonical: "/faq" });
  return (
    <div className="max-w-3xl mx-auto px-4 py-14" data-testid="faq-page">
      <h1 className="font-display text-5xl sm:text-6xl">FAQ</h1>
      <Accordion type="single" collapsible className="mt-10">{FAQ.map(([q, a], i) => <AccordionItem key={i} value={`q${i}`}><AccordionTrigger className="text-left font-semibold" data-testid={`faq-q-${i}`}>{q}</AccordionTrigger><AccordionContent className="text-neutral-700">{a}</AccordionContent></AccordionItem>)}</Accordion>
    </div>
  );
}

export function ContactPage() {
  const [f, setF] = useState({ name: "", email: "", subject: "", message: "" });
  const [sent, setSent] = useState(false);
  useSeo({ title: "Contact", description: "Une question sur une commande, un produit ou l'espace professionnel ? Écrivez-nous via le formulaire de contact Aurora.", canonical: "/contact" });
  const submit = async (e) => {
    e.preventDefault();
    try { await api.post("/contact", f); setSent(true); } catch (e2) { toast.error(errMsg(e2)); }
  };
  return (
    <div className="max-w-2xl mx-auto px-4 py-14" data-testid="contact-page">
      <h1 className="font-display text-5xl sm:text-6xl">Contact</h1>
      <p className="text-neutral-500 mt-2">Une question sur une commande, un devis, un partenariat ? Réponse sous 24h ouvrées.</p>
      {sent ? <p className="mt-10 bg-green-50 border border-green-200 p-5" data-testid="contact-sent">Message envoyé, merci ! Nous revenons vers vous rapidement.</p> : (
        <form onSubmit={submit} className="mt-10 space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <input required className="input" placeholder="Nom" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="contact-name" />
            <input required type="email" className="input" placeholder="Email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} data-testid="contact-email" />
          </div>
          <input className="input" placeholder="Objet" value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} data-testid="contact-subject" />
          <textarea required minLength={5} className="textarea min-h-[160px]" placeholder="Votre message" value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} data-testid="contact-message" />
          <button className="btn-primary" data-testid="contact-submit">Envoyer</button>
        </form>
      )}
    </div>
  );
}

export function ProLanding() {
  const { user, isPro } = useAuth();
  useSeo({ title: "Espace pro : grossiste articles de sport en lots et palettes", description: "Revendeurs, clubs et boutiques : achetez des articles de sport de marque en lots et palettes, prix HT dégressifs, paiement différé et devis palette.", canonical: "/espace-pro" });
  return (
    <div data-testid="pro-landing">
      <section className="bg-neutral-950 text-white">
        <div className="max-w-[1440px] mx-auto px-4 md:px-8 py-20 grid lg:grid-cols-2 gap-12 items-center">
          <div>
            <p className="eyebrow text-blue-400">Espace professionnel</p>
            <h1 className="font-display text-6xl sm:text-7xl mt-4 leading-[0.95]">Grossistes,<br />revendeurs,<br /><span className="text-[#D4FF00]">clubs.</span></h1>
            <p className="text-neutral-400 mt-6 max-w-md">Prix HT dégressifs, quantités minimales adaptées, lots, packs et palettes, devis personnalisés et paiement différé.</p>
            <div className="mt-10 flex flex-wrap gap-3">
              {isPro ? <Link to="/lots-palettes" className="btn-volt">Voir les lots & palettes</Link> : user ? <Link to="/compte" className="btn-volt" data-testid="pro-landing-request-btn">Faire ma demande pro</Link> : <Link to="/inscription?pro=1" className="btn-volt" data-testid="pro-landing-register-btn">Créer mon compte pro</Link>}
              {!user && <Link to="/connexion" className="btn border-2 border-white text-white hover:bg-white hover:text-neutral-950">J'ai déjà un compte</Link>}
            </div>
          </div>
          <img src="https://images.pexels.com/photos/4487383/pexels-photo-4487383.jpeg?auto=compress&cs=tinysrgb&w=1200" alt="Cartons d'articles de sport prêts à l'expédition" loading="lazy" className="w-full aspect-[4/3] object-cover" />
        </div>
      </section>
      <section className="max-w-[1440px] mx-auto px-4 md:px-8 mt-20 grid sm:grid-cols-2 lg:grid-cols-3 gap-px bg-neutral-200 border border-neutral-200">
        {[[BadgeCheck, "1. Inscription", "Raison sociale, SIRET, n° de TVA, activité."], [Clock, "2. Validation", "Notre équipe vérifie et valide votre compte — email de confirmation."], [Percent, "3. Prix HT dégressifs", "Paliers appliqués automatiquement selon les quantités."], [Package, "4. Lots & palettes", "Achat en lots, packs ou palettes complètes."], [FileText, "5. Devis", "Demande de devis depuis une fiche produit ou votre panier."], [Truck, "6. Expédition", "Transport carton ou palette, suivi dans votre espace."]].map(([I, t, s]) => (
          <div key={t} className="bg-white p-8"><I className="w-6 h-6" /><p className="font-display text-2xl mt-4">{t}</p><p className="text-sm text-neutral-600 mt-2">{s}</p></div>
        ))}
      </section>
    </div>
  );
}
