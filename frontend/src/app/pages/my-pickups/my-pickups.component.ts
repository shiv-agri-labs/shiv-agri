import { Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LanguageTabsComponent } from '../../components/language-tabs/language-tabs.component';
import { PickupLanguageService } from '../../services/pickup-language.service';
import { PickupText, pickupStatusText } from '../../services/pickup-text';
import { PICKUP_STATUS_META, PickupOrder, SamplePickupService } from '../../services/sample-pickup.service';

/** The signed-in customer's pickups, newest first. */
@Component({
  selector: 'app-my-pickups',
  standalone: true,
  imports: [RouterLink, LanguageTabsComponent],
  templateUrl: './my-pickups.component.html',
  styleUrls: ['../sample-pickup/pickup-shared.css', './my-pickups.component.css']
})
export class MyPickupsComponent implements OnInit {
  readonly statusMeta = PICKUP_STATUS_META;
  readonly language = inject(PickupLanguageService);
  readonly statusText = pickupStatusText;

  orders: PickupOrder[] = [];
  isLoading = false;
  failed = false;
  hasMore = false;
  private page = 0;

  constructor(public pickups: SamplePickupService) {}

  get t(): PickupText {
    return this.language.text();
  }

  ngOnInit(): void {
    this.pickups.loadConfig().subscribe({ error: () => { /* only hides the booking button */ } });
    this.loadMore();
  }

  loadMore(): void {
    if (this.isLoading) return;
    this.isLoading = true;
    this.failed = false;
    this.pickups.listMine(this.page + 1).subscribe({
      next: ({ data, pagination }) => {
        this.page = pagination.page;
        this.orders = [...this.orders, ...data];
        this.hasMore = pagination.page < pagination.totalPages;
        this.isLoading = false;
      },
      error: () => {
        this.isLoading = false;
        this.failed = true;
      }
    });
  }
}
