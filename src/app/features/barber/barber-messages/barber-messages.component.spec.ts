import { TestBed } from '@angular/core/testing';
import { computed, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { BarberMessagesComponent } from './barber-messages.component';
import { ChatService } from '../../../core/services/chat.service';
import { WebSocketService } from '../../../core/services/websocket.service';
import { TeamService } from '../../../core/services/team.service';
import { AuthService } from '../../../core/services/auth.service';

describe('BarberMessagesComponent', () => {
  let chat: jasmine.SpyObj<ChatService>;
  let team: { clear: jasmine.Spy };
  let sessionKey = signal('tok-1|1');

  function create() {
    TestBed.configureTestingModule({
      imports: [BarberMessagesComponent],
      providers: [
        provideRouter([]),
        { provide: ChatService, useValue: chat },
        { provide: WebSocketService, useValue: { sessionKey, userId: computed(() => sessionKey() ? Number(sessionKey().split('|')[1]) : null), disconnect: () => {} } },
        { provide: TeamService, useValue: team },
        { provide: AuthService, useValue: { logout: () => {} } },
      ],
    });
    const fixture = TestBed.createComponent(BarberMessagesComponent);
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(() => {
    sessionKey = signal('tok-1|1');
    chat = jasmine.createSpyObj<ChatService>('ChatService', ['getPartners']);
    team = { clear: jasmine.createSpy('clear').and.callFake(() => sessionKey.set('')) };
  });

  it('affiche nom et photo/initiale de l\'interlocuteur, sans e-mail', () => {
    chat.getPartners.and.returnValue(of([
      { id: 2, name: 'Sara Ben', photoUrl: null, email: 'sara@example.test' } as any,
      { id: 3, name: 'Salon Pro', photoUrl: 'https://img.example.test/p.jpg' },
    ]));
    const fixture = create();
    const text: string = fixture.nativeElement.textContent;
    expect(chat.getPartners).toHaveBeenCalledOnceWith(1);
    expect(text).toContain('Sara Ben');
    expect(text).toContain('SB');
    expect(text).not.toContain('sara@example.test');
    expect(fixture.nativeElement.querySelector('img.partner-photo').getAttribute('src')).toBe('https://img.example.test/p.jpg');
    expect(fixture.componentInstance.partners()[0]).toEqual({ id: 2, name: 'Sara Ben', photoUrl: null });
  });

  it('401 : efface la session équipe et invite à se reconnecter', () => {
    chat.getPartners.and.returnValue(throwError(() => new HttpErrorResponse({ status: 401 })));
    const fixture = create();
    fixture.detectChanges();
    expect(team.clear).toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[data-testid="chat-session-required"]')).not.toBeNull();
  });

  it('sans session cohérente : aucun appel et invitation à se reconnecter', () => {
    sessionKey.set('');
    const fixture = create();
    expect(chat.getPartners).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[data-testid="chat-session-required"]')).not.toBeNull();
  });
});
