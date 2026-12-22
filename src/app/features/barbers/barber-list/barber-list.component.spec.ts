import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../environments/environment';
import { BarberListComponent } from './barber-list.component';

const card = { id: 1, name: 'Y', shopName: 'Salon', price: 80, category: 'HOMME', latitude: 34, longitude: -5, professionalType: 'INDEPENDENT' };

describe('BarberListComponent', () => {
  function create(cards: object[]) {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [BarberListComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations()],
    });
    const fixture = TestBed.createComponent(BarberListComponent);
    TestBed.inject(HttpTestingController).expectOne(`${environment.apiBaseUrl}/barbers`).flush(cards);
    fixture.detectChanges();
    return fixture;
  }

  it('affiche les noms saisis par les professionnels comme du texte, jamais comme du HTML', () => {
    const attack = '<img src=x class="injected">';
    const fixture = create([{ ...card, name: attack, shopName: attack, photoUrl: '"><img class="injected">' }]);
    const popup: HTMLElement = (fixture.componentInstance as any).barberPopup(fixture.componentInstance.barbers()[0], null);
    expect(popup.querySelector('.injected')).toBeNull();
    expect(popup.textContent).toContain(attack);
    const pin = fixture.componentInstance.createBarberIcon(fixture.componentInstance.barbers()[0]).options.html as HTMLElement;
    expect(pin.querySelector('.injected')).toBeNull();
  });

  it('filtre les centres et garde les salons mixtes dans les deux catégories', () => {
    const page = create([card, { ...card, id: 2, category: 'BOTH' }, { ...card, id: 3, category: 'FEMME', professionalType: 'CENTRE' }]).componentInstance;
    page.setCategory('HOMME');
    expect(page.filteredBarbers().map(b => b.id)).toEqual([1, 2]);
    page.setCategory('ALL');
    page.selectedType.set('CENTRE');
    expect(page.filteredBarbers().map(b => b.id)).toEqual([3]);
  });
});
