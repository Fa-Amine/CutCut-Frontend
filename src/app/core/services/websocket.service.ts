import { Injectable, effect, inject, signal } from '@angular/core';
import { Subject } from 'rxjs';
import type { Client } from '@stomp/stompjs';
import { SessionService } from './session.service';
import { environment } from '../../../environments/environment';

/**
 * Notifications en direct. La connexion suit la session : ouverte à la connexion, fermée à la déconnexion.
 * Le jeton est envoyé dans l'en-tête STOMP ; le serveur n'autorise que les sujets du compte.
 */
@Injectable({ providedIn: 'root' })
export class WebSocketService {
  private readonly session = inject(SessionService);
  private client: Client | null = null;
  private generation = 0;
  private audioContext: AudioContext | null = null;

  readonly notifications = signal<string[]>([]);
  readonly unreadCount = signal(0);
  /** Un message de discussion est arrivé : relire la conversation par l'API. */
  readonly chat$ = new Subject<void>();

  constructor() {
    effect(() => {
      const token = this.session.token();
      const id = this.session.userId();
      const role = this.session.role();
      this.close();
      this.clearNotifications();
      if (token && id && role !== 'ADMIN') void this.open(token, id, role === 'BARBER' ? 'barber' : 'client');
    });
  }

  private async open(token: string, id: number, kind: 'barber' | 'client'): Promise<void> {
    const generation = this.generation;
    const [{ Client }, { default: SockJS }] = await Promise.all([
      import('@stomp/stompjs'), import('sockjs-client/dist/sockjs.min.js'),
    ]);
    // Déconnexion ou changement de compte pendant le chargement.
    if (generation !== this.generation) return;
    const client = new Client({
      webSocketFactory: () => new SockJS(environment.wsUrl),
      connectHeaders: { Authorization: `Bearer ${token}` },
      reconnectDelay: 5000,
      onConnect: () => {
        client.subscribe(`/topic/${kind}/${id}`, message => {
          this.addNotification(message.body);
          this.showBrowserNotification(message.body);
          this.playNotificationSound(kind);
        });
        client.subscribe(`/topic/chat/${id}`, () => this.chat$.next());
      },
      // Accès refusé : inutile de réessayer en boucle, les pages restent à jour par l'API.
      onStompError: () => void client.deactivate(),
    });
    this.client = client;
    client.activate();
  }

  private close(): void {
    this.generation++;
    void this.client?.deactivate();
    this.client = null;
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
