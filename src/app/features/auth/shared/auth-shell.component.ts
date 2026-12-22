import { Component, inject } from '@angular/core';
import { CardModule } from 'primeng/card';
import { LanguageService } from '../../../core/services/language.service';

/** Illustration et carte de la page Connexion, réutilisées par les autres pages du compte. */
@Component({
  selector: 'app-auth-shell',
  standalone: true,
  imports: [CardModule],
  styleUrl: '../login/login.component.css',
  template: `
    <section class="auth-page">
      <div class="auth-container">
        <div class="auth-left">
          <div class="auth-illustration-card">
            <img src="/assets/images/login-illustration.jpg"
              [alt]="lang.isArabic() ? 'رسم توضيحي لأدوات الحلاقة' : 'Illustration salon de coiffure'" />
          </div>
        </div>
        <div class="auth-right"><p-card><ng-content /></p-card></div>
      </div>
    </section>
  `,
})
export class AuthShellComponent { readonly lang = inject(LanguageService); }
