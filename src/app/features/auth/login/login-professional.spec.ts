import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';
import { LoginComponent } from './login.component';
import { AuthService } from '../../../core/services/auth.service';
import { AuthResponse } from '../../../core/models/auth.models';
import { TeamService } from '../../../core/services/team.service';
import { ProfessionalAccessResult, ProfessionalAccessService } from '../../../core/services/professional-access.service';

describe('LoginComponent – destination professionnelle vérifiée', () => {
  let router: jasmine.SpyObj<Router>;
  let access: jasmine.SpyObj<ProfessionalAccessService>;
  let team: jasmine.SpyObj<TeamService>;

  function create(redirect: string | null, role = 'BARBER') {
    router = jasmine.createSpyObj<Router>('Router', ['navigateByUrl', 'navigate', 'createUrlTree', 'serializeUrl'], { events: of() });
    router.navigateByUrl.and.resolveTo(true);
    router.navigate.and.resolveTo(true);
    access = jasmine.createSpyObj<ProfessionalAccessService>('ProfessionalAccessService', ['resolve']);
    team = jasmine.createSpyObj<TeamService>('TeamService', ['joinStatus']);
    team.joinStatus.and.returnValue(of(null as never));
    const auth = jasmine.createSpyObj<AuthService>('AuthService', ['login']);
    auth.login.and.returnValue(of({ id: 7, role, name: 'Pro', email: 'pro@test.ma' } as unknown as AuthResponse));
    TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        { provide: Router, useValue: router },
        { provide: AuthService, useValue: auth },
        { provide: TeamService, useValue: team },
        { provide: ProfessionalAccessService, useValue: access },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(redirect ? { redirect } : {}) } } },
      ],
    }).overrideComponent(LoginComponent, { set: { template: '', imports: [] } });
    const component = TestBed.createComponent(LoginComponent).componentInstance;
    component.loginForm.setValue({ email: 'pro@test.ma', password: 'secret123' });
    return component;
  }
  async function submit(component: LoginComponent) {
    component.onSubmit();
    for (let i = 0; i < 10; i++) await Promise.resolve();
  }
  function answer(result: ProfessionalAccessResult) { access.resolve.and.resolveTo(result); }

  it('directeur : ouvre /establishment/dashboard', async () => {
    const component = create(null); answer('DIRECTOR');
    await submit(component);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/establishment/dashboard');
  });

  it('suit un retour interne autorisé, la garde vérifiant ensuite le type', async () => {
    const component = create('/establishment/dashboard?section=wallet'); answer('DIRECTOR');
    await submit(component);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/establishment/dashboard?section=wallet');
  });

  for (const redirect of ['//evil.com', 'https://evil.com', '/\\evil', '/admin/dashboard']) {
    it('ignore le retour non autorisé ' + redirect, async () => {
      const component = create(redirect); answer('INDEPENDENT');
      await submit(component);
      expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/barber/dashboard');
    });
  }

  for (const result of ['AUTH_REQUIRED', 'TEAM_AUTH_REQUIRED', 'ERROR'] as ProfessionalAccessResult[]) {
    it(result + ' : reste sur la connexion avec un message, jamais l’espace indépendant', async () => {
      const component = create('/barber/dashboard'); answer(result);
      await submit(component);
      expect(router.navigateByUrl).not.toHaveBeenCalled();
      expect(router.navigate).not.toHaveBeenCalled();
      expect(component.errorMessage()).toContain(result === 'ERROR' ? 'réessayez' : 'Reconnectez-vous');
      expect(component.isLoading()).toBeFalse();
    });
  }

  it('client : comportement inchangé, aucune classification', async () => {
    const component = create('/centres/4', 'CLIENT');
    await submit(component);
    expect(access.resolve).not.toHaveBeenCalled();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/centres/4', { replaceUrl: true });
  });

  it('client : retour vers /profile après reconnexion (route interne fixe)', async () => {
    const component = create('/profile', 'CLIENT');
    await submit(component);
    expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/profile', { replaceUrl: true });
  });

  for (const redirect of ['/profile/../admin/dashboard', '//evil.com/profile', '/barber/profile']) {
    it('client : retour non autorisé ignoré ' + redirect, async () => {
      const component = create(redirect, 'CLIENT');
      await submit(component);
      expect(router.navigateByUrl).not.toHaveBeenCalled();
      expect(router.navigate).toHaveBeenCalledOnceWith(['/']);
    });
  }
});
