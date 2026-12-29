import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { StompConfig } from '@stomp/stompjs';
import { CHAT_QUEUE, NOTIFICATION_QUEUE, WebSocketService } from './websocket.service';
import { TeamService } from './team.service';
import { SessionService } from './session.service';
import { ChatMessage } from './chat.service';

class FakeClient {
  activate = jasmine.createSpy('activate');
  deactivate = jasmine.createSpy('deactivate').and.returnValue(Promise.resolve());
  subscriptions: { destination: string; callback: (m: { body: string }) => void }[] = [];
  subscribe = jasmine.createSpy('subscribe').and.callFake((destination: string, callback: (m: { body: string }) => void) => {
    this.subscriptions.push({ destination, callback });
    return { unsubscribe() {} };
  });
  constructor(public config: StompConfig) {}
  deliver(destination: string, body: string) {
    this.subscriptions.filter(s => s.destination === destination).forEach(s => s.callback({ body }));
  }
}

function teamSession(userId: number, token: string) {
  return { token, userId, expiresAt: new Date(Date.now() + 3600_000).toISOString(), hasTeam: false };
}

function message(id: number, from: number, to: number): ChatMessage {
  return { id, sender: { id: from, name: 'A' }, receiver: { id: to, name: 'B' }, content: 'x', sentAt: '2026-12-29T10:00:00', read: false };
}

describe('WebSocketService', () => {
  let clients: FakeClient[];

  function setup(accountId: number | null, session: ReturnType<typeof teamSession> | null) {
    if (accountId != null) localStorage.setItem('auth_user', JSON.stringify({ id: accountId, role: 'CLIENT' }));
    if (session) sessionStorage.setItem('cutcut_team_session', JSON.stringify(session));
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const service = TestBed.inject(WebSocketService);
    clients = [];
    spyOn(service as any, 'createClient').and.callFake((config: StompConfig) => {
      const client = new FakeClient(config);
      clients.push(client);
      return client;
    });
    spyOn(service, 'showBrowserNotification');
    spyOn(service, 'playNotificationSound');
    TestBed.flushEffects();
    return service;
  }

  afterEach(() => {
    localStorage.removeItem('auth_user');
    sessionStorage.removeItem('cutcut_team_session');
  });

  it('se connecte avec le jeton de session dans les en-têtes STOMP et les heartbeats', () => {
    const service = setup(7, teamSession(7, 'tok-7'));
    expect(clients.length).toBe(1);
    expect(clients[0].config.connectHeaders).toEqual({ 'X-Team-Token': 'tok-7' });
    expect(clients[0].config.heartbeatIncoming).toBe(10000);
    expect(clients[0].config.heartbeatOutgoing).toBe(10000);
    expect(clients[0].config.reconnectDelay).toBe(5000);
    expect(clients[0].activate).toHaveBeenCalledTimes(1);
    expect(service.userId()).toBe(7);
  });

  it('ne s\'abonne que dans onConnect, à chaque (re)connexion, et incrémente l\'époque', () => {
    const service = setup(7, teamSession(7, 'tok-7'));
    const client = clients[0];
    expect(client.subscribe).not.toHaveBeenCalled();
    client.config.onConnect!({} as any);
    expect(client.subscriptions.map(s => s.destination)).toEqual([CHAT_QUEUE, NOTIFICATION_QUEUE]);
    expect(service.connectionEpoch()).toBe(1);
    client.config.onConnect!({} as any);
    expect(client.subscribe).toHaveBeenCalledTimes(4);
    expect(service.connectionEpoch()).toBe(2);
    expect(client.subscriptions.some(s => s.destination.startsWith('/topic'))).toBeFalse();
  });

  it('me() qui recrée l\'objet session ne reconnecte pas (clé inchangée)', () => {
    setup(7, teamSession(7, 'tok-7'));
    const team = TestBed.inject(TeamService);
    team.session.set({ ...team.session()!, hasTeam: true });
    TestBed.flushEffects();
    expect(clients.length).toBe(1);
    expect(clients[0].deactivate).not.toHaveBeenCalled();
  });

  it('changement de compte : ancienne connexion fermée et notifications purgées avant la nouvelle', () => {
    const service = setup(7, teamSession(7, 'tok-7'));
    clients[0].config.onConnect!({} as any);
    clients[0].deliver(NOTIFICATION_QUEUE, 'Nouvelle réservation');
    expect(service.unreadCount()).toBe(1);

    TestBed.inject(TeamService).session.set(teamSession(9, 'tok-9'));
    TestBed.inject(SessionService).setSession({ id: 9, role: 'CLIENT' } as any);
    TestBed.flushEffects();

    expect(clients[0].deactivate).toHaveBeenCalled();
    expect(service.notifications()).toEqual([]);
    expect(service.unreadCount()).toBe(0);
    expect(clients.length).toBe(2);
    expect(clients[1].config.connectHeaders).toEqual({ 'X-Team-Token': 'tok-9' });
    // L'ancien client ne peut plus rien publier dans l'application.
    clients[0].deliver(NOTIFICATION_QUEUE, 'ancien compte');
    expect(service.unreadCount()).toBe(0);
  });

  it('session équipe d\'un autre compte que localStorage : aucune connexion', () => {
    const service = setup(8, teamSession(7, 'tok-7'));
    expect(service.sessionKey()).toBe('');
    expect(service.userId()).toBeNull();
    expect(clients.length).toBe(0);
  });

  it('session nulle : fermeture et purge', () => {
    const service = setup(7, teamSession(7, 'tok-7'));
    service.addNotification('x');
    TestBed.inject(TeamService).session.set(null);
    TestBed.flushEffects();
    expect(clients[0].deactivate).toHaveBeenCalled();
    expect(service.unreadCount()).toBe(0);
    expect(service.connected()).toBeFalse();
  });

  it('erreur STOMP au CONNECT : reconnexions arrêtées et état authFailed, sans boucle', () => {
    const service = setup(7, teamSession(7, 'tok-7'));
    clients[0].config.onStompError!({ headers: { message: 'Session absente ou expirée' }, body: '' } as any);
    expect(service.authFailed()).toBeTrue();
    expect(clients[0].deactivate).toHaveBeenCalled();
    service.connect();
    expect(clients.length).toBe(1);
  });

  it('diffuse uniquement les messages de chat valides qui concernent le compte connecté', () => {
    const service = setup(7, teamSession(7, 'tok-7'));
    const received: ChatMessage[] = [];
    service.chatMessages$.subscribe(m => received.push(m));
    clients[0].config.onConnect!({} as any);
    clients[0].deliver(CHAT_QUEUE, JSON.stringify(message(1, 3, 7)));
    clients[0].deliver(CHAT_QUEUE, JSON.stringify(message(2, 3, 4)));
    clients[0].deliver(CHAT_QUEUE, 'pas du json');
    expect(received.map(m => m.id)).toEqual([1]);
  });

  it('notification reçue sur /user/queue/notifications : ajoutée en tête de liste, compteur incrémenté', () => {
    const service = setup(7, teamSession(7, 'tok-7'));
    expect(NOTIFICATION_QUEUE).toBe('/user/queue/notifications');
    service.addNotification('ancienne');
    clients[0].config.onConnect!({} as any);
    clients[0].deliver(NOTIFICATION_QUEUE, 'Nouvelle réservation');
    expect(service.notifications()).toEqual(['Nouvelle réservation', 'ancienne']);
    expect(service.unreadCount()).toBe(2);
    expect(service.showBrowserNotification).toHaveBeenCalledOnceWith('Nouvelle réservation');
    clients[0].deliver(NOTIFICATION_QUEUE, '');
    expect(service.notifications().length).toBe(2);
  });

  it('connect() est idempotent et disconnect() ferme et purge', () => {
    const service = setup(7, teamSession(7, 'tok-7'));
    service.connect();
    service.connect();
    expect(clients.length).toBe(1);
    service.addNotification('x');
    service.disconnect();
    expect(clients[0].deactivate).toHaveBeenCalled();
    expect(service.notifications()).toEqual([]);
  });
});
