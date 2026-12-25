import { ChangeDetectionStrategy, Component, Input, inject } from '@angular/core';
import { PickupLanguageService } from '../../services/pickup-language.service';
import { PickupText } from '../../services/pickup-text';
import { PickupItem } from '../../services/sample-pickup.service';

/**
 * The paper-tag summary of a pickup: one chip per packet, what each part costs and the total.
 * The chip text is also what the customer writes on the packet, next to the order number.
 */
@Component({
  selector: 'app-sample-slip',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sample-slip.component.html',
  styleUrls: ['../../pages/sample-pickup/pickup-shared.css', './sample-slip.component.css']
})
export class SampleSlipComponent {
  private readonly language = inject(PickupLanguageService);

  /** Empty until the order is placed. */
  @Input() slipNo = '';
  @Input({ required: true }) items: PickupItem[] = [];
  /** Null until the PIN code has been checked. */
  @Input() delivery: number | null = null;
  @Input() total = 0;
  @Input() totalLabel = '';
  @Input() name = '';
  @Input() addressText = '';

  get t(): PickupText {
    return this.language.text();
  }

  get packets(): { label: string; type: string }[] {
    const counts: Record<string, number> = {};
    return this.items.flatMap((item) =>
      Array.from({ length: item.quantity }, () => {
        counts[item.sampleType] = (counts[item.sampleType] || 0) + 1;
        return { label: `${this.t.typeName(item)} ${this.t.digits(counts[item.sampleType])}`, type: item.sampleType };
      })
    );
  }
}
