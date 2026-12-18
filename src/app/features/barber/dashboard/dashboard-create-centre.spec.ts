import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { DashboardComponent } from './dashboard.component';
import { ProfessionalAccessService, ProfessionalAccessState } from '../../../core/services/professional-access.service';

describe('DashboardComponent – lien « Créer mon centre »', () => {
  const state = signal<ProfessionalAccessState>('LOADING');
  const access = { state: state.asReadonly(), resolve: jasmine.createSpy('resolve').and.resolveTo('INDEPENDENT') };

  function render(value: ProfessionalAccessState): HTMLElement {
    state.set(value);
    const fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();
    return fixture.nativeElement;
  }
  const link = (root: HTMLElement) => root.querySelector<HTMLAnchorElement>('a.create-centre-entry');

  beforeEach(() => {
    access.resolve.calls.reset();
    TestBed.configureTestingModule({
      imports: [DashboardComponent],
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        { provide: ProfessionalAccessService, useValue: access },
      ]
    });
  });

  it('visible pour INDEPENDENT et pointe vers /establishment/setup sans paramètre', () => {
    const root = render('INDEPENDENT');
    const anchor = link(root);
    expect(anchor).toBeTruthy();
    expect(anchor!.textContent).toContain('Créer mon centre');
    expect(anchor!.getAttribute('href')).toBe('/establishment/setup');
    expect(access.resolve).toHaveBeenCalled();
  });

  for (const value of ['LOADING', 'ERROR', 'DIRECTOR', 'EMPLOYEE', 'AUTH_REQUIRED', 'TEAM_AUTH_REQUIRED'] as ProfessionalAccessState[]) {
    it(`absent pour ${value}`, () => {
      expect(link(render(value))).toBeNull();
    });
  }
});
