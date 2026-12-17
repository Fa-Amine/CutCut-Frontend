import { firstValueFrom } from 'rxjs';
import { TeamService } from '../../../core/services/team.service';
import { Component, inject, signal, OnInit } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink, ActivatedRoute } from '@angular/router';
import { InputTextModule } from 'primeng/inputtext';
import { PasswordModule } from 'primeng/password';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { LanguageService } from '../../../core/services/language.service';
import { AuthService } from '../../../core/services/auth.service';
import { ErrorAlertComponent } from '../../../shared/components/error-alert/error-alert.component';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [
    CommonModule, ReactiveFormsModule, RouterLink,
    InputTextModule, PasswordModule, ButtonModule, CardModule,
    ErrorAlertComponent
  ],
  templateUrl: './login.component.html',
  styleUrl: './login.component.css'
})
export class LoginComponent implements OnInit {
  private team=inject(TeamService);
  private fb = inject(FormBuilder);
  private authService = inject(AuthService);
  private router = inject(Router);
  private location = inject(Location);
  private route = inject(ActivatedRoute);
  langService = inject(LanguageService);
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
      this.router.navigate([redirect]);
    } else {
      this.location.back();
    }
  }
  onSubmit() {
    if(this.isLoading())return;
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
      next: async (response) => {
        try {
          if(this.team.session()?.hasTeam){await firstValueFrom(this.team.me());await this.router.navigateByUrl(this.team.professionalHome());return;}
          const join=await firstValueFrom(this.team.joinStatus());
          if(join?.status==='PENDING'){await this.router.navigateByUrl('/team?mode=join');return;}
          const redirect=this.route.snapshot.queryParamMap.get('redirect');
          if(response.role==='CLIENT'&&redirect&&/^\/centres\/[1-9]\d*$/.test(redirect)){await this.router.navigateByUrl(redirect,{replaceUrl:true});return;}
          if(response.role==='BARBER'&&(redirect==='/establishment/setup'||redirect==='/team?mode=join')){await this.router.navigateByUrl(redirect);return;}
          if(response.role==='ADMIN'){await this.router.navigate(['/admin/dashboard']);return;}
          await this.router.navigate([response.role==='BARBER'?'/barber/dashboard':'/']);
        } catch(error:any){this.errorMessage.set(error?.error?.message||'Impossible de charger votre espace professionnel. Réessayez.');}
        finally{this.isLoading.set(false);}
      },
      error: (error) => {
        this.isLoading.set(false);
        this.errorMessage.set(
          error?.error?.message || 'Connexion impossible. Veuillez reessayer.'
        );
      }
    });
  }
}