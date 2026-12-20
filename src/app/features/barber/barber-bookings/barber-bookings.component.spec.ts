import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { BarberBookingsComponent } from './barber-bookings.component';

describe('BarberBookingsComponent', () => {
  let component: BarberBookingsComponent;
  let fixture: ComponentFixture<BarberBookingsComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [BarberBookingsComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()]
    })
    .compileComponents();

    fixture = TestBed.createComponent(BarberBookingsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
