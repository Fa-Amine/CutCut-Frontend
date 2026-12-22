import { Pipe, PipeTransform, inject } from '@angular/core';
import { LanguageService } from '../core/services/language.service';

/** Traduit un texte écrit en français : {{ 'Réessayer' | tr }} ou {{ '{n} avis' | tr:{ n: 3 } }}. */
@Pipe({ name: 'tr', standalone: true, pure: false })
export class TrPipe implements PipeTransform {
  private readonly lang = inject(LanguageService);

  transform(text: string | null | undefined, params?: Record<string, string | number>): string {
    return text ? this.lang.tr(text, params) : '';
  }
}
