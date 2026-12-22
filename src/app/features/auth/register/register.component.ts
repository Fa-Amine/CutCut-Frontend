import { Component, computed, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  AbstractControl,
  FormBuilder,
  FormsModule,
  ReactiveFormsModule,
  ValidationErrors,
  Validators
} from '@angular/forms';
import { Router, RouterLink, ActivatedRoute } from '@angular/router';
import { InputTextModule } from 'primeng/inputtext';
import { PasswordModule } from 'primeng/password';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { SelectButtonModule } from 'primeng/selectbutton';
import { InputNumberModule } from 'primeng/inputnumber';
import { TextareaModule } from 'primeng/textarea';
import { LanguageService } from '../../../core/services/language.service';
import { redirectAfterLogin } from '../../../core/navigation';
import { AuthService, authError } from '../../../core/services/auth.service';
import { EstablishmentActivity } from '../../../core/models/auth.models';
import { PASSWORD_RULE, validPassword } from '../password-rule';
import { PRIVACY_URL } from '../../../shared/legal';
import { AccountSecurityService } from '../../../core/services/account-security.service';
import { GoogleSignInComponent } from '../shared/google-sign-in.component';
import { ErrorAlertComponent } from '../../../shared/components/error-alert/error-alert.component';

type RegisterRole = 'CLIENT' | 'BARBER';

interface PredefinedService {
  id: string;
  name: string;
  nameAr: string;
  icon: string;
  selected: boolean;
}

function passwordMatchValidator(control: AbstractControl): ValidationErrors | null {
  const password = control.get('password')?.value;
  const confirmPassword = control.get('confirmPassword')?.value;
  if (!password || !confirmPassword) return null;
  return password === confirmPassword ? null : { passwordMismatch: true };
}

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [
    CommonModule, FormsModule, ReactiveFormsModule, RouterLink,
    InputTextModule, PasswordModule, ButtonModule, CardModule,
    SelectButtonModule, InputNumberModule, TextareaModule,
    ErrorAlertComponent, GoogleSignInComponent
  ],
  templateUrl: './register.component.html',
  styleUrl: './register.component.css'
})
export class RegisterComponent implements OnInit {
  private fb = inject(FormBuilder);
  private authService = inject(AuthService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private security = inject(AccountSecurityService);
  langService = inject(LanguageService);

  selectedRole = signal<RegisterRole>('CLIENT');
  isLoading = signal(false);
  errorMessage = signal('');
  fromBarberButton = signal(false);

  /** Professionnel seul, ou centre avec une équipe. */
  isEstablishment = signal(false);
  readonly activities: { value: EstablishmentActivity; label: string }[] = [
    { value: 'COIFFURE', label: 'Coiffure / Barber' }, { value: 'ESTHETIQUE', label: 'Esthétique' },
    { value: 'ONGLERIE', label: 'Onglerie' }, { value: 'SPA', label: 'Spa' }, { value: 'MULTI', label: 'Centre multi-activités' }
  ];
  readonly passwordRule = PASSWORD_RULE;
  readonly privacyUrl = PRIVACY_URL;

  // ✅ Ajout de l'option BOTH (Les deux)
  selectedCategory = signal<'HOMME' | 'FEMME' | 'BOTH'>('HOMME');

  predefinedServices = signal<PredefinedService[]>([
    {
      id: 'coupe',
      name: 'Coupe de cheveux',
      nameAr: 'قصة شعر',
      icon: '/images/services/service-coupe.png',
      selected: false
    },
    {
      id: 'barbe',
      name: 'Barbe',
      nameAr: 'حلاقة اللحية',
      icon: '/images/services/service-barbe.png',
      selected: false
    },
    {
      id: 'brushing',
      name: 'Brushing',
      nameAr: 'مكواة الشعر',
      icon: '/images/services/service-brushing.png',
      selected: false
    },
    {
      id: 'keratine',
      name: 'Keratine / Proteine',
      nameAr: 'كيراتين / بروتين',
      icon: '/images/services/service-keratine.png',
      selected: false
    },
    {
      id: 'soin',
      name: 'Soin du visage',
      nameAr: 'عناية بالوجه',
      icon: '🧖',
      selected: false
    }
  ]);

  // ✅ Prix stockés séparément (objet normal, pas signal) pour éviter le reset curseur
  servicePrices: Record<string, number | null> = {};

  customServices = signal<{ name: string; price: number | null }[]>([]);
  showAddCustomService = signal(false);
  newCustomServiceName = '';
  newCustomServicePrice: number | null = null;

  registerForm = this.fb.group(
    {
      name: ['', [Validators.required]],
      email: ['', [Validators.required, Validators.email]],
      phone: ['', [Validators.required]],
      password: ['', [Validators.required, (c: AbstractControl) => !c.value || validPassword(c.value) ? null : { passwordRule: true }]],
      confirmPassword: ['', [Validators.required]],
      shopName: [''],
      bio: [''],
      photoUrl: [''],
      price: [null as number | null],
      activity: ['COIFFURE' as EstablishmentActivity]
    },
    { validators: passwordMatchValidator }
  );

  translatedRoleOptions = computed(() => [
    { label: this.langService.t().client, value: 'CLIENT' as RegisterRole },
    { label: this.langService.t().barber, value: 'BARBER' as RegisterRole }
  ]);

  ngOnInit() {
    this.security.load();
    const role = this.route.snapshot.queryParamMap.get('role');
    if (role === 'barber' || role === 'centre') {
      this.isEstablishment.set(role === 'centre');
      this.selectedRole.set('BARBER');
      this.fromBarberButton.set(true);
      this.applyRoleValidators('BARBER');
    } else {
      this.applyRoleValidators('CLIENT');
    }
  }

  setRole(role: RegisterRole) {
    this.selectedRole.set(role);
    this.applyRoleValidators(role);
  }

  // ✅ Accepte HOMME / FEMME / BOTH
  setCategory(category: 'HOMME' | 'FEMME' | 'BOTH') {
    this.selectedCategory.set(category);
  }

  toggleService(serviceId: string) {
    this.predefinedServices.update((services: PredefinedService[]) =>
      services.map((s: PredefinedService) =>
        s.id === serviceId ? { ...s, selected: !s.selected } : s
      )
    );
  }

  addCustomService() {
    if (!this.newCustomServiceName) return;
    this.customServices.update(services => [
      ...services,
      { name: this.newCustomServiceName, price: this.newCustomServicePrice }
    ]);
    this.newCustomServiceName = '';
    this.newCustomServicePrice = null;
    this.showAddCustomService.set(false);
  }

  removeCustomService(index: number) {
    this.customServices.update(services => services.filter((_, i) => i !== index));
  }

  isImagePath(icon: string): boolean {
    return icon.startsWith('/');
  }

  private applyRoleValidators(role: RegisterRole) {
    const shopName = this.registerForm.get('shopName');
    const price = this.registerForm.get('price');
    const bio = this.registerForm.get('bio');
    const photoUrl = this.registerForm.get('photoUrl');

    if (role === 'BARBER') {
      shopName?.setValidators([Validators.required]);
      bio?.clearValidators();
      photoUrl?.clearValidators();
      price?.clearValidators();
      price?.setValue(null);
    } else {
      shopName?.clearValidators();
      bio?.clearValidators();
      photoUrl?.clearValidators();
      price?.clearValidators();
      shopName?.setValue('');
      bio?.setValue('');
      photoUrl?.setValue('');
      price?.setValue(null);
    }

    shopName?.updateValueAndValidity();
    bio?.updateValueAndValidity();
    photoUrl?.updateValueAndValidity();
    price?.updateValueAndValidity();
  }

  get nameControl() { return this.registerForm.get('name'); }
  get emailControl() { return this.registerForm.get('email'); }
  get phoneControl() { return this.registerForm.get('phone'); }
  get passwordControl() { return this.registerForm.get('password'); }
  get confirmPasswordControl() { return this.registerForm.get('confirmPassword'); }
  get shopNameControl() { return this.registerForm.get('shopName'); }
  get bioControl() { return this.registerForm.get('bio'); }
  get priceControl() { return this.registerForm.get('price'); }

  get passwordMismatch() {
    return this.registerForm.hasError('passwordMismatch') &&
      this.confirmPasswordControl?.touched;
  }

  get currentSubtitle() {
    return this.selectedRole() === 'CLIENT'
      ? this.langService.t().clientRegisterSubtitle
      : this.langService.t().barberRegisterSubtitle;
  }

  onSubmit() {
    if (this.registerForm.invalid) {
      this.registerForm.markAllAsTouched();
      return;
    }

    this.isLoading.set(true);
    this.errorMessage.set('');

    const formValue = this.registerForm.getRawValue();

    if (this.selectedRole() === 'BARBER') {
      const selectedPredefined = this.predefinedServices()
        .filter((s: PredefinedService) => s.selected && this.servicePrices[s.id])
        .map((s: PredefinedService) => ({
          name: s.name,
          price: this.servicePrices[s.id]!,
          description: ''
        }));

      const customServicesFormatted = this.customServices()
        .filter(s => s.name && s.price)
        .map(s => ({
          name: s.name,
          price: s.price!,
          description: ''
        }));

      const allServices = [...selectedPredefined, ...customServicesFormatted];
      const globalPrice = allServices.length > 0 ? allServices[0].price : 0;

      const account = {
        name: formValue.name!.trim(),
        email: formValue.email!,
        phone: formValue.phone!.trim(),
        password: formValue.password!,
        shopName: formValue.shopName!.trim(),
        bio: formValue.bio || '',
        photoUrl: '',
        price: globalPrice,
        category: this.selectedCategory(),
        services: allServices
      };
      const request = this.isEstablishment()
        ? this.authService.registerEstablishment({ ...account, establishmentName: account.shopName, activity: formValue.activity! })
        : this.authService.registerBarber(account);
      request.subscribe({
        next: () => {
          this.isLoading.set(false);
          void this.router.navigateByUrl(this.afterSignup('/espace-pro'), { replaceUrl: true });
        },
        error: (error) => this.fail(error)
      });
      return;
    }

    this.authService.registerClient({
      name: formValue.name!,
      email: formValue.email!,
      phone: formValue.phone!,
      password: formValue.password!
    }).subscribe({
      next: () => {
        this.isLoading.set(false);
        void this.router.navigateByUrl(this.afterSignup(redirectAfterLogin('CLIENT', this.route.snapshot.queryParamMap.get('redirect'))), { replaceUrl: true });
      },
      error: (error) => this.fail(error)
    });
  }

  /** L'email se confirme juste après l'inscription, sans bloquer l'accès au compte. */
  private afterSignup(home: string): string {
    return this.security.config().emailEnabled ? '/confirm-email?next=' + encodeURIComponent(home) : home;
  }

  showError(message: string) { this.errorMessage.set(message && this.langService.tr(message)); }

  private fail(error: unknown) {
    this.isLoading.set(false);
    this.errorMessage.set(this.langService.tr(authError(error)));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}