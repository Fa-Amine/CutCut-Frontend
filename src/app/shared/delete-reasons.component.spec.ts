import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { environment } from '../../environments/environment';
import { PHRASES } from '../core/services/phrases';
import { storeSession } from '../testing/session';
import { DeleteReasonsComponent, DeletionFeedback } from './delete-reasons.component';
import { AccountSpace, deletionReasons } from './deletion-reasons';

const API = environment.apiBaseUrl;

describe('Raisons de suppression', () => {
  function open(space: AccountSpace) {
    localStorage.clear();
    storeSession('CLIENT');
    TestBed.configureTestingModule({ imports: [DeleteReasonsComponent], providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const fixture = TestBed.createComponent(DeleteReasonsComponent);
    fixture.componentRef.setInput('space', space);
    fixture.detectChanges();
    const sent: DeletionFeedback[] = [];
    fixture.componentInstance.proceed.subscribe(value => sent.push(value));
    const press = (text: string) => {
      const button = [...fixture.nativeElement.querySelectorAll('button')].find(item => item.textContent.includes(text));
      expect(button).withContext(text).toBeDefined();
      button.click();
      fixture.detectChanges();
    };
    return { fixture, sent, press, page: fixture.componentInstance };
  }
  afterEach(() => localStorage.clear());

  it('chaque raison est traduite et laisse toujours continuer la suppression', () => {
    for (const space of ['client', 'independent', 'director', 'employee'] as const) {
      const { sent, press } = open(space);
      const reasons = deletionReasons(space, '/x');
      expect(new Set(reasons.map(reason => reason.code)).size).toBe(reasons.length);
      for (const reason of reasons) {
        for (const text of [reason.label, reason.advice, reason.button]) if (text) expect(PHRASES[text]).withContext(text).toBeDefined();
        expect(!!reason.fix).toBe(!!reason.button);
        press(reason.label);
        press('Continuer la suppression');
        expect(sent[sent.length - 1]).toEqual({ reason: reason.code });
        press('Choisir une autre raison');
      }
      press('Continuer sans répondre');
      expect(sent[sent.length - 1]).toEqual({});
      TestBed.resetTestingModule();
    }
  });

  it('coupe les rappels sur place, puis propose de garder le compte', () => {
    const { fixture, press, page } = open('client');
    const http = TestBed.inject(HttpTestingController);
    press('trop de messages');
    press('Couper les rappels');
    const request = http.expectOne(API + '/loyalty/reminders');
    expect(request.request.body).toEqual({ enabled: false });
    request.flush({ message: 'panne' }, { status: 500, statusText: 'x' });
    expect(page.fixed()).toBeFalse();
    expect(page.error()).not.toBe('');
    fixture.detectChanges();
    press('Couper les rappels');
    http.expectOne(API + '/loyalty/reminders').flush({ enabled: false });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('C’est fait');
  });

  it('ouvre la bonne solution et referme la suppression', () => {
    const { press, page } = open('independent');
    const go = spyOn(TestBed.inject(Router), 'navigateByUrl').and.resolveTo(true);
    const events: string[] = [];
    page.keep.subscribe(() => events.push('keep'));
    page.edit.subscribe(() => events.push('edit'));
    press('pas assez de clients');
    press('Régler la fidélité');
    expect(go).toHaveBeenCalledOnceWith('/barber/loyalty');
    press('Choisir une autre raison');
    press('changer d’e-mail');
    press('Modifier mes informations');
    expect(events).toEqual(['keep', 'keep', 'edit']);
  });

  it('le commentaire libre n’est envoyé qu’avec « Autre raison »', () => {
    const { press, page, sent } = open('client');
    page.comment = '  Trop lent  ';
    press('Autre raison');
    press('Continuer la suppression');
    expect(sent).toEqual([{ reason: 'OTHER', comment: 'Trop lent' }]);
    press('Choisir une autre raison');
    press('bugue');
    press('Continuer la suppression');
    expect(sent[sent.length - 1]).toEqual({ reason: 'TECHNICAL' });
  });
});
