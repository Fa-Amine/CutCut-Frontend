import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

/** Limite serveur du contenu d'un message (points de code, après suppression des espaces de bord). */
export const CHAT_MAX_LENGTH = 1000;

export interface ChatParticipant {
  id: number;
  name: string;
}

/** Vue publique d'un message (contrat lots 8-9) : aucune coordonnée privée. */
export interface ChatMessage {
  id: number;
  sender: ChatParticipant;
  receiver: ChatParticipant;
  content: string;
  sentAt: string;
  read: boolean;
}

/** Interlocuteur : photoUrl uniquement pour un compte professionnel, sinon null. */
export interface ChatPartner {
  id: number;
  name: string;
  photoUrl: string | null;
}

/** Vérifie la forme minimale d'un message reçu (REST ou temps réel). */
export function isChatMessage(value: unknown): value is ChatMessage {
  const m = value as ChatMessage | null;
  return !!m && Number.isSafeInteger(m.id) && m.id > 0
    && !!m.sender && Number.isSafeInteger(m.sender.id)
    && !!m.receiver && Number.isSafeInteger(m.receiver.id)
    && typeof m.content === 'string';
}

/**
 * L'identité de l'expéditeur provient exclusivement de la session X-Team-Token,
 * ajoutée par l'intercepteur : aucun senderId n'est envoyé.
 */
@Injectable({ providedIn: 'root' })
export class ChatService {
  private http = inject(HttpClient);
  private readonly baseUrl = environment.apiBaseUrl;

  sendMessage(receiverId: number, content: string): Observable<ChatMessage> {
    return this.http.post<ChatMessage>(`${this.baseUrl}/chat/send`, { receiverId, content });
  }

  getConversation(me: number, partner: number): Observable<ChatMessage[]> {
    return this.http.get<ChatMessage[]>(`${this.baseUrl}/chat/${me}/${partner}`);
  }

  getPartners(me: number): Observable<ChatPartner[]> {
    return this.http.get<ChatPartner[]>(`${this.baseUrl}/chat/partners/${me}`);
  }

  markAsRead(me: number, partner: number): Observable<void> {
    return this.http.put<void>(`${this.baseUrl}/chat/read/${me}/${partner}`, {});
  }
}
