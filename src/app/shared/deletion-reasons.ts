/** Espace d'où part la demande : les raisons et les solutions ne sont pas les mêmes. */
export type AccountSpace = 'client' | 'independent' | 'director' | 'employee';

export type QuickFix =
  | { kind: 'link'; to: string }
  /** Section de l'espace du centre. */
  | { kind: 'section'; to: 'planning' | 'loyalty' | 'bookings' | 'centre' }
  /** Ouvre la modification du profil, sur la même page. */
  | { kind: 'edit' }
  /** Coupe tout de suite les rappels de rendez-vous. */
  | { kind: 'reminders' }
  | { kind: 'support' }
  | { kind: 'privacy' };

export interface DeletionReason { code: string; label: string; advice: string; button?: string; fix?: QuickFix; }

const SUPPORT = { button: 'Écrire à CutCut sur WhatsApp', fix: { kind: 'support' } as QuickFix };
const TECHNICAL: DeletionReason = { code: 'TECHNICAL', label: 'L’application bugue ou est compliquée', advice: 'Dis-nous ce qui bloque. Nous pouvons souvent le régler avec toi en quelques minutes.', ...SUPPORT };
const PRIVACY: DeletionReason = { code: 'PRIVACY', label: 'Je m’inquiète pour mes données', advice: 'Regarde quelles informations nous gardons et pourquoi. Tu peux aussi les corriger dans ton profil sans supprimer ton compte.', button: 'Lire la politique de confidentialité', fix: { kind: 'privacy' } };
const CHANGE: DeletionReason = { code: 'CHANGE_ACCOUNT', label: 'Je veux changer d’e-mail ou de téléphone', advice: 'Pas besoin de supprimer ton compte : change ton e-mail ou ton téléphone et garde ton historique.', button: 'Modifier mes informations', fix: { kind: 'edit' } };
const OTHER: DeletionReason = { code: 'OTHER', label: 'Autre raison', advice: 'Explique-nous en quelques mots si tu veux. Ne mets pas d’information personnelle.', ...SUPPORT };

const booking = (to: string): DeletionReason => ({ code: 'BOOKING_PROBLEM', label: 'J’ai eu un problème avec un rendez-vous', advice: 'Tu peux annuler ou suivre tes rendez-vous ici. Si le problème continue, écris-nous sur WhatsApp.', button: 'Voir mes rendez-vous', fix: { kind: 'link', to } });
const few = (fix: QuickFix): DeletionReason => ({ code: 'FEW_CLIENTS', label: 'Je n’ai pas assez de clients', advice: 'Active la fidélité : la 5e et la 10e visite offertes donnent une raison de revenir, et tes clients reçoivent un rappel toutes les deux semaines.', button: 'Régler la fidélité', fix });
const commission: DeletionReason = { code: 'COMMISSION', label: 'La commission est trop élevée', advice: 'Écris-nous avant de partir : ton avis compte pour faire évoluer nos tarifs. Les visites sans rendez-vous validées par QR code sont déjà sans commission.', ...SUPPORT };
const schedule = (fix: QuickFix): DeletionReason => ({ code: 'SCHEDULE', label: 'Mon agenda est difficile à gérer', advice: 'Garde seulement les créneaux qui te conviennent. Les clients ne voient que ceux que tu ouvres.', button: 'Gérer mes créneaux', fix });
const pause = (fix: QuickFix): DeletionReason => ({ code: 'BREAK', label: 'Je fais une pause', advice: 'Retire tes créneaux libres : personne ne pourra réserver, et tu gardes ton profil et tes avis pour ton retour.', button: 'Gérer mes créneaux', fix });

/** shops : page qui liste ou montre les salons, différente sur le site et dans l'application. */
export function deletionReasons(space: AccountSpace, shops: string): DeletionReason[] {
  switch (space) {
    case 'client': return [
      { code: 'NOTIFICATIONS', label: 'Je reçois trop de messages', advice: 'Tu peux couper les rappels de rendez-vous tout de suite. Tu recevras encore les messages sur tes propres réservations.', button: 'Couper les rappels', fix: { kind: 'reminders' } },
      { code: 'NO_SHOP', label: 'Je ne trouve pas de salon qui me convient', advice: 'Regarde les salons autour de toi ou dans une autre ville avant de partir.', button: 'Voir les salons', fix: { kind: 'link', to: shops } },
      booking('/bookings'), TECHNICAL, PRIVACY, CHANGE,
      { code: 'BREAK', label: 'J’ai besoin d’une pause', advice: 'Ton compte est gratuit et peut rester sans rien faire. Coupe les rappels et reviens quand tu veux.', button: 'Couper les rappels', fix: { kind: 'reminders' } },
      { code: 'NOT_NEEDED', label: 'Je ne l’utilise plus', advice: 'En supprimant ton compte, tu perds tes cartes de fidélité et tes cadeaux gagnés. Vérifie s’il t’en reste un.', button: 'Voir mes cartes', fix: { kind: 'link', to: '/fidelite' } },
      OTHER,
    ];
    case 'independent': return [
      few({ kind: 'link', to: '/barber/loyalty' }), commission, schedule({ kind: 'link', to: '/barber/availability' }), booking('/barber/bookings'),
      { code: 'MOVING', label: 'Je change de salon ou d’adresse', advice: 'Change le nom et l’adresse de ton salon : tu gardes tes avis, tes photos et tes clients fidèles.', button: 'Modifier mon salon', fix: { kind: 'edit' } },
      pause({ kind: 'link', to: '/barber/availability' }), TECHNICAL, PRIVACY, CHANGE, OTHER,
    ];
    case 'director': return [
      few({ kind: 'section', to: 'loyalty' }), commission, schedule({ kind: 'section', to: 'planning' }),
      { code: 'MOVING', label: 'Le centre change de nom ou d’adresse', advice: 'Modifie la fiche du centre : tu gardes ton équipe et ton historique.', button: 'Modifier la fiche du centre', fix: { kind: 'section', to: 'centre' } },
      pause({ kind: 'section', to: 'planning' }), TECHNICAL, PRIVACY, OTHER,
    ];
    case 'employee': return [
      { code: 'LEAVING_CENTRE', label: 'Je quitte ce centre', advice: 'Demande à ton directeur de te retirer de l’équipe. Tu gardes ton compte et tu pourras rejoindre un autre centre.' },
      schedule({ kind: 'section', to: 'planning' }), pause({ kind: 'section', to: 'planning' }), TECHNICAL, PRIVACY, OTHER,
    ];
  }
}

export function supportUrl(message: string): string { return 'https://wa.me/212676886387?text=' + encodeURIComponent(message); }
