import { addMapTiles } from './map-tiles';
import { AfterViewInit, Component, ElementRef, EventEmitter, Input, NgZone, OnChanges, OnDestroy, Output, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { LanguageService } from '../core/services/language.service';
import type * as Leaflet from 'leaflet';
@Component({
  selector: 'app-salon-location-map', standalone: true, imports: [CommonModule],
  template: `<div #canvas class="salon-map" dir="ltr" role="region" [attr.aria-label]="lang.copy().mapLabel"></div>
    <p *ngIf="failed" role="alert">{{ lang.copy().mapUnavailable }}</p>
    <p>{{ lang.copy().mapHint }}</p>`,
  styles: [`.salon-map{height:240px;border-radius:16px;overflow:hidden;margin-block:12px}p{font-size:12px;line-height:1.5;color:#526075}`]
})
export class SalonLocationMapComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input() latitude: number | null = null;
  @Input() longitude: number | null = null;
  @Output() positionChange = new EventEmitter<{latitude: number; longitude: number}>();
  @ViewChild('canvas', {static:true}) canvas!: ElementRef<HTMLElement>;
  readonly lang = inject(LanguageService);
  private zone = inject(NgZone);
  private map?: Leaflet.Map;
  private marker?: Leaflet.Marker;
  private leaflet?: typeof Leaflet;
  private destroyed = false;
  private resize?: ResizeObserver;
  failed = false;
  async ngAfterViewInit(): Promise<void> {
    try {
      const L = await import('leaflet');
      if (this.destroyed) return;
      this.leaflet = L;
      this.map = L.map(this.canvas.nativeElement).setView([31.79,-7.09],5);
      addMapTiles(L, this.map);
      this.map.on('click', (event: Leaflet.LeafletMouseEvent) => this.choose(event.latlng));
      this.resize = new ResizeObserver(() => this.map?.invalidateSize());
      this.resize.observe(this.canvas.nativeElement);
      this.ngOnChanges();
    } catch { this.failed = true; }
  }
  ngOnChanges(): void {
    const L = this.leaflet;
    if (!L || !this.map || this.latitude === null || this.longitude === null) return;
    const point = L.latLng(this.latitude,this.longitude);
    if (!this.marker) {
      this.marker = L.marker(point,{draggable:true,icon:L.divIcon({
        html:'<span style="display:block;background:#101d18;border:3px solid white;border-radius:50%;width:24px;height:24px;box-shadow:0 2px 8px #555"></span>',
        iconSize:[30,30],iconAnchor:[15,15],className:'salon-pin'
      })}).addTo(this.map);
      this.marker.on('dragend', () => this.choose(this.marker!.getLatLng()));
    } else this.marker.setLatLng(point);
    this.map.setView(point,16);
  }
  private choose(point: Leaflet.LatLng): void {
    this.zone.run(() => {
      this.latitude=point.lat;this.longitude=point.lng;this.ngOnChanges();
      this.positionChange.emit({latitude:point.lat,longitude:point.lng});
    });
  }
  ngOnDestroy(): void { this.destroyed=true;this.resize?.disconnect();this.map?.remove(); }
}
