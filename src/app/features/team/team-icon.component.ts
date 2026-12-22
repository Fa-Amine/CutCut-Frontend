import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
const paths: Record<string, string[]> = {
 overview:['M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z'],
 bookings:['M8 2v4 M16 2v4 M3 10h18','M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2','m9 15 2 2 4-4'],
 planning:['M8 2v4 M16 2v4 M3 10h18','M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2','M7 14h2 M12 14h2 M17 14h.01 M7 18h2 M12 18h2'],
 team:['M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M22 21v-2a4 4 0 0 0-3-3.87','M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M16 3.13a4 4 0 0 1 0 7.75'],
 services:['M8 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0 M8 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0 M7.5 7.5 21 21 M7.5 16.5 21 3 M12 12l-4.5 4.5'],
 centre:['M3 10v10h18V10 M2 10l2-7h16l2 7 M2 10a3 3 0 0 0 5 1 3 3 0 0 0 5 0 3 3 0 0 0 5 0 3 3 0 0 0 5-1 M9 20v-6h6v6'],
 wallet:['M21 8H5a2 2 0 0 1 0-4h14v4 M3 6v12a2 2 0 0 0 2 2h16V8 M21 12h-5v4h5 M18 14h.01'],
 loyalty:['M3 11h18v10H3z M2 7h20v4H2z M12 7v14','M12 7H8a2.5 2.5 0 1 1 2.500-2.500L12 7l1.500-2.500A2.500 2.500 0 1 1 16 7z'],
 more:['M5 12h.01 M12 12h.01 M19 12h.01'],
 refresh:['M20 7v5h-5 M4 17v-5h5','M6.1 7a7 7 0 0 1 11.6-2L20 8 M4 16l2.3 3A7 7 0 0 0 18 17'],
 logout:['M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4 M16 17l5-5-5-5 M21 12H9'],
 plus:['M12 5v14 M5 12h14'],close:['M6 6l12 12 M6 18 18 6'],arrow:['M5 12h14 M13 6l6 6-6 6'],
 camera:['M14 4h-4l-2 3H3v13h18V7h-5z','M16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0'],
 location:['M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0','M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0'],
 copy:['M9 9h12v12H9z M15 5V3H3v12h2']
};
@Component({selector:'cutcut-icon',standalone:true,imports:[CommonModule],template:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path *ngFor="let path of shapes" [attr.d]="path"/></svg>`,styles:[`:host{display:inline-flex;flex-shrink:0;width:21px;height:21px}svg{width:100%;height:100%;display:block}`]})
export class TeamIconComponent { @Input() name='overview';get shapes(){return paths[this.name]||paths['overview'];} }
