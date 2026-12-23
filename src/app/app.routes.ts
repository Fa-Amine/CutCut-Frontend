import { Routes } from '@angular/router';
import { LayoutComponent } from './core/layout/layout/layout.component';
import { HomeComponent } from './features/home/home/home.component';
import { NotFoundComponent } from './features/not-found/not-found/not-found.component';
import { LoginComponent } from './features/auth/login/login.component';
import { RegisterComponent } from './features/auth/register/register.component';
import { ForgotPasswordComponent } from './features/auth/forgot-password/forgot-password.component';
import { BarberListComponent } from './features/barbers/barber-list/barber-list.component';
import { BarberDetailsComponent } from './features/barbers/barber-details/barber-details.component';
import { MyBookingsComponent } from './features/bookings/my-bookings/my-bookings.component';
import { ProfileComponent } from './features/profile/profile/profile.component';
import { DashboardComponent } from './features/barber/dashboard/dashboard.component';
import { BarberProfileComponent } from './features/barber/barber-profile/barber-profile.component';
import { AvailabilityComponent } from './features/barber/availability/availability.component';
import { BarberBookingsComponent } from './features/barber/barber-bookings/barber-bookings.component';
import { authGuard } from './core/guards/auth.guard';
import { clientGuard, clientProfileGuard } from './core/guards/client.guard';
import { barberGuard } from './core/guards/barber.guard';
import { guestGuard } from './core/guards/guest.guard';
import { professionalEntryGuard, professionalSpaceGuard } from './core/guards/professional-access.guard';
import { DashboardComponent as AdminDashboardComponent } from './features/admin/dashboard/dashboard.component';
import { adminGuard } from './core/guards/admin.guard';
import { AboutComponent } from './features/about/about.component';
import { ChatComponent } from './features/chat/chat.component';
import { BarberMessagesComponent } from './features/barber/barber-messages/barber-messages.component';

export const routes: Routes = [
  {path:'centres/:id',loadComponent:()=>import('./features/team/centre-public.component').then(m=>m.CentrePublicComponent)},
  {path:'establishment/dashboard',canActivate:[professionalSpaceGuard],data:{professionalType:'DIRECTOR'},loadComponent:()=>import('./features/team/team.component').then(m=>m.TeamComponent)},
  {path:'establishment/setup',loadComponent:()=>import('./features/team/team.component').then(m=>m.TeamComponent)},
  {path:'employee/dashboard',canActivate:[professionalSpaceGuard],data:{professionalType:'EMPLOYEE'},loadComponent:()=>import('./features/team/team.component').then(m=>m.TeamComponent)},
  {path:'team-provider-refresh',loadComponent:()=>import('./features/team/team-refresh.component').then(m=>m.TeamRefreshComponent)},
  {path:'team',loadComponent:()=>import('./features/team/team.component').then(m=>m.TeamComponent)},
  {
    path: '',
    component: LayoutComponent,
    children: [
      { path: '', component: HomeComponent },
{
  path: 'home-service',
  loadComponent: () =>
    import('./features/home-service/home-service.component')
      .then((module) => module.HomeServiceComponent),
},
      { path: 'barbers', component: BarberListComponent },
      { path: 'barbers/:id', component: BarberDetailsComponent },
      { path: 'bookings', component: MyBookingsComponent, canActivate: [clientGuard] },
      { path: 'profile', component: ProfileComponent, canActivate: [clientProfileGuard] },
      { path: 'barber/dashboard', component: DashboardComponent, canActivate: [barberGuard] },
      { path: 'barber/profile', component: BarberProfileComponent, canActivate: [barberGuard] },
      {
        path: 'barber/home-service',
        canActivate: [barberGuard],
        loadComponent: () => import('./features/barber/home-service/barber-home-service.component')
          .then(module => module.BarberHomeServiceComponent),
      },
      { path: 'barber/availability', component: AvailabilityComponent, canActivate: [barberGuard] },
      { path: 'barber/bookings', component: BarberBookingsComponent, canActivate: [barberGuard] },
      { path: 'barber/messages', component: BarberMessagesComponent, canActivate: [barberGuard] },
      { path: 'chat/:id', component: ChatComponent, canActivate: [authGuard] },
      { path: 'login', component: LoginComponent, canActivate: [guestGuard] },
      { path: 'register', component: RegisterComponent, canActivate: [guestGuard] },
      // ✅ Mot de passe oublié
      { path: 'forgot-password', component: ForgotPasswordComponent, canActivate: [guestGuard] },
      { path: 'admin/dashboard', component: AdminDashboardComponent, canActivate: [adminGuard] },
      { path: 'about', component: AboutComponent },
      {
        path: 'espace-pro',
        canActivate: [professionalEntryGuard],
        loadComponent: () => import('./features/professional-access/professional-access.component')
          .then(module => module.ProfessionalAccessComponent),
      },
    ]
  },
  { path: '**', component: NotFoundComponent }
];