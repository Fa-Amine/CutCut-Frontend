import { Component, inject, signal, OnInit } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink, ActivatedRoute } from '@angular/router';
import { InputTextModule } from 'primeng/inputtext';
import { PasswordModule } from 'primeng/password';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { LanguageService } from '../../../core/services/language.service';
import { AuthService, authError } from '../../../core/services/auth.service';
import { redirectAfterLogin } from '../../../core/navigation';
import { GoogleSignInComponent } from '../shared/google-sign-in.component';
import { ErrorAlertComponent } from '../../../shared/components/error-alert/error-alert.component';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [
    CommonModule, ReactiveFormsModule, RouterLink,
    InputTextModule, PasswordModule, ButtonModule, CardModule,
    ErrorAlertComponent, GoogleSignInComponent
  ],
  templateUrl: './login.component.html',
  styleUrl: './login.component.css'
})
export class LoginComponent implements OnInit {
  private fb = inject(FormBuilder);
  private authService = inject(AuthService);
  private router = inject(Router);
  private location = inject(Location);
  private route = inject(ActivatedRoute);
  langService = inject(LanguageService);
  /** Pourquoi la page de connexion s'affiche : session expirée ou compte supprimé. */
  notice = ({
    expired: 'Ta session a expiré. Reconnecte-toi pour continuer.',
    deleted: 'Ton compte a été supprimé.',
  } as Record<string, string>)[this.route.snapshot.queryParamMap.get('notice') ?? ''] ?? '';
  isLoading = signal(false);
  errorMessage = signal('');
  loginForm = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]]
  });
  ngOnInit() {
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }
  get emailControl() { return this.loginForm.get('email'); }
  get passwordControl() { return this.loginForm.get('password'); }
  goBack() {
    const redirect = this.route.snapshot.queryParamMap.get('redirect');
    if (redirect) {
      // Une page privée renverrait aussitôt ici : retour à la fiche consultée, sinon à l'accueil.
      this.router.navigateByUrl(/^\/(?:barbers|centres)\/[1-9]\d*$/.test(redirect) ? redirect : '/');
    } else {
      this.location.back();
    }
  }
  showError(message: string) { this.errorMessage.set(message && this.langService.tr(message)); }
  onSubmit() {
    if (this.loginForm.invalid) {
      this.loginForm.markAllAsTouched();
      return;
    }
    this.isLoading.set(true);
    this.errorMessage.set('');
    this.authService.login({
      email: this.loginForm.value.email!,
      password: this.loginForm.value.password!
    }).subscribe({
      next: (response) => {
        this.isLoading.set(false);
        const requested = this.route.snapshot.queryParamMap.get('redirect');
        void this.router.navigateByUrl(redirectAfterLogin(response.role, requested), { replaceUrl: true });
      },
      error: (error) => {
        this.isLoading.set(false);
        this.errorMessage.set(this.langService.tr(authError(error)));
      }
    });
  }
}