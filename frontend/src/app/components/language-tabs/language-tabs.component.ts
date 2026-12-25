import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { PickupLanguageService } from '../../services/pickup-language.service';
import { PickupLanguage } from '../../services/pickup-text';

/** Gujarati / English tabs at the top of the customer pickup screens. */
@Component({
  selector: 'app-language-tabs',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './language-tabs.component.html',
  styleUrls: ['../../pages/sample-pickup/pickup-shared.css', './language-tabs.component.css']
})
export class LanguageTabsComponent {
  readonly language = inject(PickupLanguageService);

  // Each name is written in its own language so it can be found from either screen.
  readonly options: { key: PickupLanguage; name: string }[] = [
    { key: 'gu', name: 'ગુજરાતી' },
    { key: 'en', name: 'English' }
  ];
}
