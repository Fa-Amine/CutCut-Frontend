import { inject } from '@angular/core';
import { WebSocketService } from './core/services/websocket.service';
import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, CommonModule],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css'
})
export class AppComponent {
  // Suit la session sur toutes les pages, y compris l'espace équipe.
  private readonly live = inject(WebSocketService);

  title = 'barber-web-app';
}