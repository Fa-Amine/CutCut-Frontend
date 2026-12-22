import { Routes } from '@angular/router';
import { LayoutComponent } from './core/layout/layout/layout.component';
import { HomeComponent } from './features/home/home/home.component';
import { authGuard } from './core/guards/auth.guard';
import { clientGuard } from './core/guards/client.guard';
import { barberGuard } from './core/guards/barber.guard';
import { guestGuard } from './core/guards/guest.guard';
import { adminGuard } from './core/guards/admin.guard';
import { independentGuard, professionalEntryGuard, professionalSpaceGuard } from './core/guards/professional-access.guard';

const team = () => import('./features/team/team.component').then(m => m.TeamComponent);
/** Pages d'un professionnel indépendant : directeurs et employés sont renvoyés vers leur espace. */
const independent = [barberGuard, independentGuard];

export const routes: Routes = [
  // Fiche publique et espaces d'un centre : mise en page propre, sans la navigation du site.
  { path: 'centres/:id', loadComponent: () => import('./features/team/centre-public.component').then(m => m.CentrePublicComponent) },
  { path: 'establishment/dashboard', canActivate: [professionalSpaceGuard], data: { professionalType: 'DIRECTOR' }, loadComponent: team },
  { path: 'employee/dashboard', canActivate: [professionalSpaceGuard], data: { professionalType: 'EMPLOYEE' }, loadComponent: team },
  { path: 'establishment/setup', canActivate: independent, loadComponent: team },
  { path: 'team', loadComponent: team },
  {
    path: 'espace-pro', canActivate: [professionalEntryGuard],
    loadComponent: () => import('./features/professional-access/professional-access.component').then(m => m.ProfessionalAccessComponent),
  },
  {
    path: '',
    component: LayoutComponent,
    children: [
      { path: '', component: HomeComponent },
      { path: 'home-service', loadComponent: () => import('./features/home-service/home-service.component').then(m => m.HomeServiceComponent) },
      { path: 'barbers', loadComponent: () => import('./features/barbers/barber-list/barber-list.component').then(m => m.BarberListComponent) },
      { path: 'barbers/:id', loadComponent: () => import('./features/barbers/barber-details/barber-details.component').then(m => m.BarberDetailsComponent) },
      { path: 'bookings', canActivate: [clientGuard], loadComponent: () => import('./features/bookings/my-bookings/my-bookings.component').then(m => m.MyBookingsComponent) },
      { path: 'profile', canActivate: [clientGuard], loadComponent: () => import('./features/profile/profile/profile.component').then(m => m.ProfileComponent) },
      { path: 'fidelite', canActivate: [clientGuard], loadComponent: () => import('./features/loyalty/loyalty-cards.component').then(m => m.LoyaltyCardsComponent) },
      { path: 'fidelite/rappels', loadComponent: () => import('./features/loyalty/reminders-stop.component').then(m => m.RemindersStopComponent) },
      { path: 'f/:code', loadComponent: () => import('./features/loyalty/loyalty-scan.component').then(m => m.LoyaltyScanComponent) },
      { path: 'barber/loyalty', canActivate: independent, loadComponent: () => import('./features/loyalty/loyalty-shop.component').then(m => m.LoyaltyShopComponent) },
      { path: 'barber/dashboard', canActivate: independent, loadComponent: () => import('./features/barber/dashboard/dashboard.component').then(m => m.DashboardComponent) },
      { path: 'barber/profile', canActivate: independent, loadComponent: () => import('./features/barber/barber-profile/barber-profile.component').then(m => m.BarberProfileComponent) },
      { path: 'barber/home-service', canActivate: independent, loadComponent: () => import('./features/barber/home-service/barber-home-service.component').then(m => m.BarberHomeServiceComponent) },
      { path: 'barber/availability', canActivate: independent, loadComponent: () => import('./features/barber/availability/availability.component').then(m => m.AvailabilityComponent) },
      { path: 'barber/bookings', canActivate: independent, loadComponent: () => import('./features/barber/barber-bookings/barber-bookings.component').then(m => m.BarberBookingsComponent) },
      { path: 'barber/messages', canActivate: [barberGuard], loadComponent: () => import('./features/barber/barber-messages/barber-messages.component').then(m => m.BarberMessagesComponent) },
      { path: 'chat/:id', canActivate: [authGuard], loadComponent: () => import('./features/chat/chat.component').then(m => m.ChatComponent) },
      { path: 'login', canActivate: [guestGuard], loadComponent: () => import('./features/auth/login/login.component').then(m => m.LoginComponent) },
      { path: 'register', canActivate: [guestGuard], loadComponent: () => import('./features/auth/register/register.component').then(m => m.RegisterComponent) },
      { path: 'google-signup', canActivate: [guestGuard], loadComponent: () => import('./features/auth/google-signup/google-signup.component').then(m => m.GoogleSignupComponent) },
      { path: 'confirm-email', canActivate: [authGuard], loadComponent: () => import('./features/auth/confirm-email/confirm-email.component').then(m => m.ConfirmEmailComponent) },
      // Aussi pour un compte connecté : un compte Google peut s'y donner un mot de passe.
      { path: 'forgot-password', loadComponent: () => import('./features/auth/forgot-password/forgot-password.component').then(m => m.ForgotPasswordComponent) },
      { path: 'admin/dashboard', canActivate: [adminGuard], loadComponent: () => import('./features/admin/dashboard/dashboard.component').then(m => m.DashboardComponent) },
      { path: 'about', loadComponent: () => import('./features/about/about.component').then(m => m.AboutComponent) },
    ]
  },
  { path: '**', loadComponent: () => import('./features/not-found/not-found/not-found.component').then(m => m.NotFoundComponent) }
];
