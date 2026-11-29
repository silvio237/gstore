// Informations légales de VOTRE entreprise : à remplir une seule fois ici.
// Elles alimentent automatiquement les mentions légales, CGV, politique de confidentialité, etc.
// Tant qu'un champ est entre crochets [ ... ], un avertissement s'affiche sur les pages légales.
// Nom commercial affiché partout sur le site
export const SHOP_NAME = "Aurora";

export const COMPANY = {
  name: "[Raison sociale]",
  legalForm: "[Forme juridique]",
  capital: "[montant]",
  siret: "[numéro SIRET]",
  rcs: "[ville du RCS]",
  vat: "[numéro de TVA]",
  address: "[adresse du siège]",
  publisher: "[nom du directeur de la publication]",
  email: "[email de contact]",
  phone: "[téléphone]",
  hostName: "[nom de l'hébergeur]",
  hostAddress: "[adresse de l'hébergeur]",
  hostPhone: "[téléphone de l'hébergeur]",
  mediator: "[nom et coordonnées du médiateur de la consommation]",
};

export const COMPANY_INCOMPLETE = Object.values(COMPANY).some((v) => /^\[.*\]$/.test(v));

// Coordonnées de virement (paiement différé des professionnels)
export const BANK = {
  holder: "[titulaire du compte]",
  iban: "[IBAN]",
};
