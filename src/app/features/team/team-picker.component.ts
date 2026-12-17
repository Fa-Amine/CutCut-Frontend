import { Component, inject, Input, OnChanges } from '@angular/core';
import { Router } from '@angular/router';
import { TeamService } from '../../core/services/team.service';
/** Existing centre URLs lead to the dedicated public page, without stacking two profiles. */
@Component({ selector: 'app-team-picker', standalone: true, template: '' })
export class TeamPickerComponent implements OnChanges {
    @Input()
    providerId = 0;
    private router = inject(Router);
    private api = inject(TeamService);
    ngOnChanges() { const id = this.providerId; if (id > 0)
        this.api.publicTeam(id).subscribe({ next: team => { if (team && id === this.providerId)
                void this.router.navigate(['/centres', id], { replaceUrl: true }); }, error: () => { } }); }
}
