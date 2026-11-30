// Informations légales du site : à remplir une seule fois ici.
// Elles alimentent automatiquement les mentions légales, CGV et la politique de confidentialité.
// Tant qu'un champ est entre crochets [ ... ], un avertissement s'affiche sur les pages légales.

// Nom commercial affiché partout sur le site
export const SHOP_NAME = "Aurora";
export const SITE_DOMAIN = "aurora-sport.fr";

export const COMPANY = {
  // Éditeur du site (particulier, sans société)
  publisher: "[Votre prénom et nom]",
  email: "[email de contact]",
  // Hébergeur
  hostName: "Render Services, Inc.",
  hostAddress: "525 Brannan Street, Suite 300, San Francisco, CA 94107, États-Unis",
  hostContact: "https://render.com",
};

export const COMPANY_INCOMPLETE = Object.values(COMPANY).some((v) => /^\[.*\]$/.test(v));

// Coordonnées de virement (paiement différé des professionnels)
export const BANK = {
  holder: "[titulaire du compte]",
  iban: "[IBAN]",
};
