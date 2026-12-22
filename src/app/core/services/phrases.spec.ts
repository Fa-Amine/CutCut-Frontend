import { TestBed } from '@angular/core/testing';
import { LanguageService } from './language.service';
import { PHRASES } from './phrases';

describe('Traductions', () => {
  const slots = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join();

  it('chaque texte a un arabe et un anglais, avec les mêmes variables', () => {
    for (const [fr, { ar, en }] of Object.entries(PHRASES)) {
      expect(ar.trim() && en.trim()).withContext(fr).toBeTruthy();
      expect(slots(ar)).withContext('ar : ' + fr).toBe(slots(fr));
      expect(slots(en)).withContext('en : ' + fr).toBe(slots(fr));
    }
  });

  it('un texte inconnu reste en français', () => {
    expect(TestBed.inject(LanguageService).tr('Texte jamais traduit')).toBe('Texte jamais traduit');
  });
});
