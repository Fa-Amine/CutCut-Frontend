import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { computed, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, Subject, of } from 'rxjs';
import { ChatComponent } from './chat.component';
import { ChatMessage, ChatPartner, ChatService } from '../../core/services/chat.service';
import { WebSocketService } from '../../core/services/websocket.service';
import { TeamService } from '../../core/services/team.service';
import { AuthService } from '../../core/services/auth.service';

function msg(id: number, from: number, to: number, content = 'm' + id): ChatMessage {
  return { id, sender: { id: from, name: 'U' + from }, receiver: { id: to, name: 'U' + to }, content, sentAt: '2026-12-29T10:00:00', read: false };
}

describe('ChatComponent', () => {
  let fixture: ComponentFixture<ChatComponent>;
  let component: ChatComponent;
  let conversations: Subject<ChatMessage[]>[];
  let sends: Subject<ChatMessage>[];
  let chat: jasmine.SpyObj<ChatService>;
  let ws: any;
  let team: { clear: jasmine.Spy };

  beforeEach(() => {
    conversations = [];
    sends = [];
    chat = jasmine.createSpyObj<ChatService>('ChatService', ['getConversation', 'sendMessage', 'markAsRead', 'getPartners']);
    chat.getConversation.and.callFake(() => { const s = new Subject<ChatMessage[]>(); conversations.push(s); return s; });
    chat.sendMessage.and.callFake(() => { const s = new Subject<ChatMessage>(); sends.push(s); return s; });
    chat.markAsRead.and.returnValue(of(undefined));
    chat.getPartners.and.returnValue(of([] as ChatPartner[]));
    const sessionKey = signal('tok-1|1');
    ws = {
      sessionKey,
      userId: computed(() => sessionKey() ? Number(sessionKey().split('|')[1]) : null),
      connectionEpoch: signal(1),
      authFailed: signal(false),
      chatMessages$: new Subject<ChatMessage>(),
      disconnect: jasmine.createSpy('disconnect'),
    };
    team = { clear: jasmine.createSpy('clear').and.callFake(() => sessionKey.set('')) };

    TestBed.configureTestingModule({
      imports: [ChatComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: new BehaviorSubject(convertToParamMap({ id: '2' })) } },
        { provide: ChatService, useValue: chat },
        { provide: WebSocketService, useValue: ws },
        { provide: TeamService, useValue: team },
        { provide: AuthService, useValue: { logout: jasmine.createSpy('logout') } },
      ],
    });
    fixture = TestBed.createComponent(ChatComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  const ids = () => Array.from(fixture.nativeElement.querySelectorAll('[data-testid="chat-message"]'))
    .map((el: any) => Number(el.getAttribute('data-id')));
  const render = () => fixture.detectChanges();

  it('charge la conversation de la session vérifiée et marque comme lu, sans polling', fakeAsync(() => {
    expect(chat.getConversation).toHaveBeenCalledOnceWith(1, 2);
    conversations[0].next([msg(2, 2, 1), msg(1, 1, 2)]);
    render();
    tick(60);
    expect(ids()).toEqual([1, 2]);
    expect(chat.markAsRead).toHaveBeenCalledWith(1, 2);
    tick(20000);
    expect(chat.getConversation).toHaveBeenCalledTimes(1);
  }));

  it('met en tampon les messages temps réel reçus pendant le chargement puis les fusionne', fakeAsync(() => {
    ws.chatMessages$.next(msg(3, 2, 1));
    render();
    expect(ids()).toEqual([]);
    conversations[0].next([msg(1, 1, 2), msg(3, 2, 1)]);
    render();
    tick(60);
    expect(ids()).toEqual([1, 3]);
  }));

  it('ignore les messages temps réel d\'une autre conversation et marque lu ceux de l\'interlocuteur', fakeAsync(() => {
    conversations[0].next([]);
    render();
    tick(60);
    chat.markAsRead.calls.reset();
    ws.chatMessages$.next(msg(10, 3, 1));
    ws.chatMessages$.next(msg(11, 1, 3));
    render();
    expect(ids()).toEqual([]);
    ws.chatMessages$.next(msg(12, 2, 1));
    render();
    tick(60);
    expect(ids()).toEqual([12]);
    expect(chat.markAsRead).toHaveBeenCalledOnceWith(1, 2);
  }));

  it('fusionne la réponse POST et l\'écho temps réel sans doublon, sans senderId', fakeAsync(() => {
    conversations[0].next([]);
    render();
    component.newMessage.set('  bonjour  ');
    component.sendMessage();
    expect(chat.sendMessage).toHaveBeenCalledOnceWith(2, 'bonjour');
    ws.chatMessages$.next(msg(5, 1, 2, 'bonjour'));
    sends[0].next(msg(5, 1, 2, 'bonjour'));
    sends[0].complete();
    render();
    tick(60);
    expect(ids()).toEqual([5]);
    expect(component.newMessage()).toBe('');
  }));

  it('recharge complètement à chaque nouvelle époque de connexion et fusionne par id', fakeAsync(() => {
    conversations[0].next([msg(1, 1, 2)]);
    render();
    tick(60);
    ws.connectionEpoch.set(2);
    render();
    expect(chat.getConversation).toHaveBeenCalledTimes(2);
    expect(chat.getConversation.calls.mostRecent().args).toEqual([1, 2]);
    ws.chatMessages$.next(msg(6, 2, 1));
    conversations[1].next([msg(1, 1, 2), msg(4, 2, 1)]);
    render();
    tick(60);
    expect(ids()).toEqual([1, 4, 6]);
  }));

  it('échec d\'envoi : aucune bulle, texte conservé, erreur visible, aucune nouvelle tentative', fakeAsync(() => {
    conversations[0].next([]);
    render();
    component.newMessage.set('salut');
    component.sendMessage();
    sends[0].error(new HttpErrorResponse({ status: 500 }));
    render();
    tick(30000);
    render();
    expect(ids()).toEqual([]);
    expect(component.newMessage()).toBe('salut');
    const error = fixture.nativeElement.querySelector('[data-testid="chat-error"]');
    expect(error.textContent).toContain('Message non envoyé');
    expect(error.getAttribute('role')).toBe('status');
    expect(chat.sendMessage).toHaveBeenCalledTimes(1);
  }));

  it('erreur 400 : affiche le message du serveur', () => {
    conversations[0].next([]);
    component.newMessage.set('x');
    component.sendMessage();
    sends[0].error(new HttpErrorResponse({ status: 400, error: { message: 'Le message ne peut pas être vide.' } }));
    render();
    expect(fixture.nativeElement.querySelector('[data-testid="chat-error"]').textContent).toContain('Le message ne peut pas être vide.');
  });

  it('désactive l\'envoi pendant l\'envoi et pour un contenu vide ou trop long', () => {
    conversations[0].next([]);
    render();
    const button = () => fixture.nativeElement.querySelector('[data-testid="chat-send"]') as HTMLButtonElement;
    component.newMessage.set('   ');
    render();
    expect(button().disabled).toBeTrue();
    component.newMessage.set('a'.repeat(1001));
    render();
    expect(button().disabled).toBeTrue();
    component.newMessage.set('ok');
    component.sendMessage();
    render();
    expect(button().disabled).toBeTrue();
    component.sendMessage();
    expect(chat.sendMessage).toHaveBeenCalledTimes(1);
  });

  it('401 : efface la session équipe et invite à se reconnecter', () => {
    conversations[0].next([msg(1, 1, 2)]);
    component.newMessage.set('x');
    component.sendMessage();
    sends[0].error(new HttpErrorResponse({ status: 401 }));
    render();
    expect(team.clear).toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[data-testid="chat-session-required"]')).not.toBeNull();
    expect(ids()).toEqual([]);
  });

  it('changement de compte : conversation effacée puis rechargée pour le nouveau compte', () => {
    conversations[0].next([msg(1, 1, 2)]);
    render();
    component.newMessage.set('brouillon');
    ws.sessionKey.set('tok-5|5');
    render();
    expect(ids()).toEqual([]);
    expect(component.newMessage()).toBe('');
    expect(chat.getConversation.calls.mostRecent().args).toEqual([5, 2]);
    // Réponse tardive de l'ancien compte ignorée.
    conversations[0].next([msg(9, 1, 2)]);
    render();
    expect(ids()).toEqual([]);
  });

  const q = (selector: string) => fixture.nativeElement.querySelector(selector) as HTMLElement | null;
  const retryButton = () => q('[data-testid="chat-retry"]') as HTMLButtonElement | null;
  const sendButton = () => q('[data-testid="chat-send"]') as HTMLButtonElement;

  it('échec du rechargement après reconnexion : erreur, « Réessayer » recharge une seule fois et fusionne sans doublon', fakeAsync(() => {
    conversations[0].next([msg(1, 1, 2), msg(2, 2, 1)]);
    render();
    tick(60);
    ws.connectionEpoch.set(2);
    render();
    conversations[1].error(new HttpErrorResponse({ status: 503 }));
    render();
    const error = q('[data-testid="chat-load-error"]');
    expect(error).not.toBeNull();
    expect(error!.getAttribute('role')).toBe('status');
    expect(ids()).toEqual([1, 2]);
    // Conversation déjà chargée : l'envoi reste possible pendant l'erreur.
    component.newMessage.set('ok');
    render();
    expect(sendButton().disabled).toBeFalse();
    component.newMessage.set('');
    // Aucune nouvelle tentative automatique.
    tick(60000);
    expect(chat.getConversation).toHaveBeenCalledTimes(2);

    const retry = retryButton()!;
    expect(retry.disabled).toBeFalse();
    retry.click();
    retry.click();
    render();
    expect(chat.getConversation).toHaveBeenCalledTimes(3);
    expect(chat.getConversation.calls.mostRecent().args).toEqual([1, 2]);
    expect(retryButton()!.disabled).toBeTrue();
    retryButton()!.click();
    expect(chat.getConversation).toHaveBeenCalledTimes(3);

    ws.chatMessages$.next(msg(5, 2, 1));
    conversations[2].next([msg(1, 1, 2), msg(2, 2, 1), msg(3, 2, 1), msg(4, 1, 2)]);
    render();
    tick(60);
    expect(ids()).toEqual([1, 2, 3, 4, 5]);
    expect(q('[data-testid="chat-load-error"]')).toBeNull();
    expect(retryButton()).toBeNull();
    expect(chat.sendMessage).not.toHaveBeenCalled();
  }));

  it('nouvelle époque après une erreur réseau : rechargement relancé', fakeAsync(() => {
    conversations[0].next([msg(1, 1, 2)]);
    render();
    tick(60);
    ws.connectionEpoch.set(2);
    render();
    conversations[1].error(new HttpErrorResponse({ status: 0 }));
    render();
    expect(retryButton()).not.toBeNull();
    ws.connectionEpoch.set(3);
    render();
    expect(chat.getConversation).toHaveBeenCalledTimes(3);
    conversations[2].next([msg(1, 1, 2), msg(2, 2, 1)]);
    render();
    tick(60);
    expect(ids()).toEqual([1, 2]);
    expect(q('[data-testid="chat-load-error"]')).toBeNull();
    expect(chat.sendMessage).not.toHaveBeenCalled();
  }));

  it('échec du chargement initial (429) : envoi désactivé avec raison visible, « Réessayer » disponible', fakeAsync(() => {
    conversations[0].error(new HttpErrorResponse({ status: 429 }));
    render();
    expect(q('[data-testid="chat-load-error"]')).not.toBeNull();
    expect(q('#chat-send-blocked')).not.toBeNull();
    component.newMessage.set('ok');
    render();
    expect(sendButton().disabled).toBeTrue();
    expect(q('[data-testid="chat-input"]')!.getAttribute('aria-describedby')).toBe('chat-send-blocked');
    retryButton()!.click();
    render();
    expect(chat.getConversation).toHaveBeenCalledTimes(2);
    conversations[1].next([msg(1, 1, 2)]);
    render();
    tick(60);
    expect(ids()).toEqual([1]);
    expect(sendButton().disabled).toBeFalse();
    expect(chat.sendMessage).not.toHaveBeenCalled();
  }));

  it('403 : état bloquant sans bouton « Réessayer », aucune relance à la reconnexion', () => {
    conversations[0].error(new HttpErrorResponse({ status: 403 }));
    render();
    expect(q('[data-testid="chat-load-error"]')!.textContent).toContain('Accès refusé');
    expect(retryButton()).toBeNull();
    component.newMessage.set('ok');
    render();
    expect(sendButton().disabled).toBeTrue();
    ws.connectionEpoch.set(2);
    render();
    expect(chat.getConversation).toHaveBeenCalledTimes(1);
  });

  it('404 : « Conversation introuvable » sans bouton « Réessayer »', () => {
    conversations[0].error(new HttpErrorResponse({ status: 404 }));
    render();
    expect(q('[data-testid="chat-load-error"]')!.textContent).toContain('Conversation introuvable');
    expect(retryButton()).toBeNull();
  });

  it('sans session cohérente : aucune donnée chargée, invitation à se reconnecter', () => {
    ws.sessionKey.set('');
    render();
    expect(fixture.nativeElement.querySelector('[data-testid="chat-session-required"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="chat-input"]')).toBeNull();
  });
});
