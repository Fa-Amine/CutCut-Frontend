import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Client, IFrame, StompConfig } from '@stomp/stompjs';
import { Observable, Subject } from 'rxjs';
import { SessionService } from './session.service';
import { TeamService } from './team.service';
import { ChatMessage, isChatMessage } from './chat.service';
import { environment } from '../../../environments/environment';

/** Destinations personnelles autorisées par le serveur (contrat lots 8-9). */
export const CHAT_QUEUE = '/user/queue/chat';
export const NOTIFICATION_QUEUE = '/user/queue/notifications';

/**
 * Connexion STOMP unique de l'application, pilotée par la session équipe vérifiée (X-Team-Token).
 * Clé = `token|userId`, active seulement si le compte de la session équipe est celui de SessionService.
 * Changement de clé : fermeture de l'ancienne connexion et purge avant toute nouvelle connexion.
 */
@Injectable({ providedIn: 'root' })
export class WebSocketService {
  private sessionService = inject(SessionService);
  private team = inject(TeamService);
  private client: Client | null = null;
  private activeKey = '';
  private audioContext: AudioContext | null = null;
  private readonly chatSubject = new Subject<ChatMessage>();

  /** Clé de connexion : chaîne vide sans session cohérente. Égalité sur la chaîne (me() recrée l'objet session). */
  readonly sessionKey = computed(() => {
    const session = this.team.session();
    const accountId = this.sessionService.userId();
    if (!session || typeof session.token !== 'string' || !session.token) return '';
    if (!Number.isSafeInteger(session.userId) || session.userId !== accountId) return '';
    return `${session.token}|${session.userId}`;
  }, { equal: (a, b) => a === b });

  /** Identité vérifiée pour le chat (null si pas de session cohérente). */
  readonly userId = computed(() => {
    const key = this.sessionKey();
    return key ? Number(key.slice(key.lastIndexOf('|') + 1)) : null;
  });

  notifications = signal<string[]>([]);
  unreadCount = signal(0);
  /** Incrémenté à chaque connexion STOMP établie (première connexion et reconnexions). */
  readonly connectionEpoch = signal(0);
  readonly connected = signal(false);
  /** Le serveur a refusé la session STOMP : reconnexions arrêtées, l'utilisateur doit se reconnecter. */
  readonly authFailed = signal(false);
  /** Messages de chat reçus en temps réel (expéditeur et destinataire, tous onglets). */
  readonly chatMessages$: Observable<ChatMessage> = this.chatSubject.asObservable();

  constructor() {
    effect(() => {
      const key = this.sessionKey();
      untracked(() => this.apply(key));
    });
  }

  /** Idempotent : (re)lance la connexion pour la session courante si elle n'est pas déjà ouverte. */
  connect() {
    this.apply(this.sessionKey());
  }

  /** Fermeture explicite (déconnexion) : connexion coupée et données affichées purgées. */
  disconnect() {
    this.teardown();
    this.activeKey = '';
    this.authFailed.set(false);
  }

  private apply(key: string) {
    if (key === this.activeKey && (!key || this.client || this.authFailed())) return;
    this.teardown();
    this.activeKey = key;
    this.authFailed.set(false);
    if (key) this.open(key);
  }

  private teardown() {
    const previous = this.client;
    this.client = null;
    this.connected.set(false);
    if (previous) void previous.deactivate();
    this.clearNotifications();
  }

  private open(key: string) {
    const token = key.slice(0, key.lastIndexOf('|'));
    const wsUrl = environment.production ? 'https://cutcut.online/ws' : '/ws';
    const client: Client = this.createClient({
      webSocketFactory: () => {
        const SockJS = (window as any).SockJS;
        return new SockJS(wsUrl);
      },
      connectHeaders: { 'X-Team-Token': token },
      heartbeatIncoming: 10000,
      heartbeatOutgoing: 10000,
      reconnectDelay: 5000,
      onConnect: () => {
        if (this.client !== client) return;
        // Abonnements refaits à chaque (re)connexion.
        client.subscribe(CHAT_QUEUE, message => this.onChat(client, message.body));
        client.subscribe(NOTIFICATION_QUEUE, message => this.onNotification(client, message.body));
        this.connected.set(true);
        this.connectionEpoch.update(epoch => epoch + 1);
      },
      onStompError: (frame: IFrame) => {
        if (this.client !== client) return;
        // Refus au CONNECT (ou session refusée) : pas de boucle de reconnexion.
        if (!this.connected() || isAuthError(frame)) {
          this.authFailed.set(true);
          this.connected.set(false);
          this.client = null;
          void client.deactivate();
        }
      },
      onWebSocketClose: () => {
        if (this.client === client) this.connected.set(false);
      },
    });
    this.client = client;
    client.activate();
  }

  /** Point d'extension pour les tests. */
  protected createClient(config: StompConfig): Client {
    return new Client(config);
  }

  private onChat(client: Client, body: string) {
    if (this.client !== client) return;
    let message: unknown;
    try { message = JSON.parse(body); } catch { return; }
    const me = this.userId();
    if (!isChatMessage(message) || me == null) return;
    if (message.sender.id !== me && message.receiver.id !== me) return;
    this.chatSubject.next(message);
  }

  private onNotification(client: Client, body: string) {
    if (this.client !== client || typeof body !== 'string' || !body) return;
    this.addNotification(body);
    this.showBrowserNotification(body);
    this.playNotificationSound(this.sessionService.isBarber() ? 'barber' : 'client');
  }

  addNotification(message: string) {
    this.notifications.update(n => [message, ...n].slice(0, 10));
    this.unreadCount.update(c => c + 1);
  }

  clearNotifications() {
    this.notifications.set([]);
    this.unreadCount.set(0);
  }

  playNotificationSound(type: 'barber' | 'client') {
    try {
      if (!this.audioContext) {
        this.audioContext = new AudioContext();
      }

      const ctx = this.audioContext;

      if (type === 'barber') {
        // Son pour barbier — nouvelle réservation (2 bips montants)
        this.playTone(ctx, 440, 0.0, 0.15);
        this.playTone(ctx, 660, 0.2, 0.15);
      } else {
        // Son pour client — confirmation/refus (3 bips)
        this.playTone(ctx, 523, 0.0, 0.1);
        this.playTone(ctx, 659, 0.15, 0.1);
        this.playTone(ctx, 784, 0.3, 0.2);
      }
    } catch (e) {
      console.error('Audio error:', e);
    }
  }

  private playTone(ctx: AudioContext, frequency: number, startTime: number, duration: number) {
    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();

    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(frequency, ctx.currentTime + startTime);

    gainNode.gain.setValueAtTime(0.3, ctx.currentTime + startTime);
    gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startTime + duration);

    oscillator.start(ctx.currentTime + startTime);
    oscillator.stop(ctx.currentTime + startTime + duration);
  }

  showBrowserNotification(message: string) {
    if ('Notification' in window) {
      if (Notification.permission === 'granted') {
        new Notification('CutCut ✂️', {
          body: message,
          icon: '/assets/images/logo.png'
        });
      } else if (Notification.permission !== 'denied') {
        Notification.requestPermission().then(permission => {
          if (permission === 'granted') {
            new Notification('CutCut ✂️', {
              body: message,
              icon: '/assets/images/logo.png'
            });
          }
        });
      }
    }
  }
}

function isAuthError(frame: IFrame): boolean {
  const text = `${frame.headers?.['message'] ?? ''} ${frame.body ?? ''}`;
  return /session|reconnect|auth|token|jeton|expir|401|403|refus|denied|unauthori/i.test(text);
}
