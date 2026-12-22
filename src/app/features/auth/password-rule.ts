/** Même règle que le serveur : 8 caractères au moins, 72 octets au plus (limite de BCrypt). */
export const PASSWORD_RULE = 'Le mot de passe doit contenir entre 8 et 72 caractères.';
export function validPassword(value: string | null | undefined): boolean {
  return !!value && value.length >= 8 && new TextEncoder().encode(value).length <= 72;
}
