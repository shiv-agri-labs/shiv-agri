import { Routes } from '@angular/router';
import { HomeComponent } from './pages/home/home';
import { EventsComponent } from './pages/events/events';
import { EventDetailsComponent } from './pages/event-details/event-details';
import { CausesComponent } from './pages/causes/causes';
import { CausesDetailsComponent } from './pages/causes-details/causes-details';
import { BlogComponent } from './pages/blog/blog';
import { BlogDetailsComponent } from './pages/blog-details/blog-details';
import { ShopComponent } from './pages/shop/shop';
import { ShopDetailsComponent } from './pages/shop-details/shop-details';
import { TeamComponent } from './pages/team/team';
import { TeamDetailsComponent } from './pages/team-details/team-details';
import { GalleryComponent } from './pages/gallery/gallery';
import { TestimonialsComponent } from './pages/testimonials/testimonials';
import { DonationComponent } from './pages/donation/donation';
import { MyAccountComponent } from './pages/my-account/my-account';
import { ContactComponent } from './pages/contact/contact';
import { NotFoundComponent } from './pages/not-found/not-found';
import { LoginComponent } from './pages/login/login';
import { SoilTestingComponent } from './pages/soil-testing/soil-testing';
import { WaterTestingComponent } from './pages/water-testing/water-testing';
import { FertilizerTestingComponent } from './pages/fertilizer-testing/fertilizer-testing';
import { LabTestingComponent } from './pages/lab-testing/lab-testing';
import { UserManagementComponent } from './pages/admin/user-management/user-management.component';
import { WhatsappDeliveryComponent } from './pages/admin/whatsapp-delivery/whatsapp-delivery.component';
import { ReportDeliveryComponent } from './pages/admin/report-delivery/report-delivery.component';
import { ReportLinkComponent } from './pages/report-link/report-link.component';
import { reportLinkMatcher } from './pages/report-link/report-link.matcher';
import { ManagerialWorkComponent } from './pages/managerial-work/managerial-work';
import { ReceiptsComponent } from './pages/managerial-work/receipts/receipts';
import { InvoicesComponent } from './pages/managerial-work/invoices/invoices';
import { LettersComponent } from './pages/managerial-work/letters/letters';
import { FarmManagementComponent } from './pages/farm-management/farm-management';
import { FarmProjectDetailsComponent } from './pages/farm-project-details/farm-project-details';
import { FarmRegistrationPageComponent } from './pages/farm-registration/farm-registration';
import { CompleteProfileComponent } from './pages/complete-profile/complete-profile';
import { PrivacyPolicyComponent } from './pages/privacy-policy/privacy-policy';
import { TermsAndConditionsComponent } from './pages/terms-and-conditions/terms-and-conditions';
import { authGuard } from './guards/auth.guard';
import { profileCompleteGuard } from './guards/profile-complete.guard';

export const routes: Routes = [
  { path: '', redirectTo: '/home', pathMatch: 'full' },
  { path: 'home', component: HomeComponent },
  { path: 'login', component: LoginComponent },
  { path: 'complete-profile', component: CompleteProfileComponent, canActivate: [authGuard] },
  { path: 'about', redirectTo: '/contact', pathMatch: 'full' },
  { path: 'events', component: EventsComponent },
  { path: 'event-details/:id', component: EventDetailsComponent },
  { path: 'causes', component: CausesComponent },
  { path: 'causes-details/:id', component: CausesDetailsComponent },
  { path: 'blog', component: BlogComponent },
  { path: 'blog-details/:id', component: BlogDetailsComponent },
  { path: 'shop', component: ShopComponent },
  { path: 'shop-details/:id', component: ShopDetailsComponent },
  { path: 'team', component: TeamComponent },
  { path: 'team-details/:id', component: TeamDetailsComponent },
  { path: 'gallery', component: GalleryComponent },
  { path: 'testimonials', component: TestimonialsComponent },
  { path: 'donation', component: DonationComponent },
  {
    path: 'lab-testing',
    component: LabTestingComponent,
    canActivate: [authGuard, profileCompleteGuard],
    children: [
      { path: '', redirectTo: 'soil-testing', pathMatch: 'full' },
      { path: 'soil-testing', component: SoilTestingComponent },
      { path: 'soil-testing/session/:sessionId', component: SoilTestingComponent },
      { path: 'fertilizer-testing', component: FertilizerTestingComponent },
      { path: 'fertilizer-testing/session/:sessionId', component: FertilizerTestingComponent },
      { path: 'water-testing', component: WaterTestingComponent },
      { path: 'water-testing/session/:sessionId', component: WaterTestingComponent },
    ],
  },
  {
    path: 'managerial-work',
    component: ManagerialWorkComponent,
    canActivate: [authGuard, profileCompleteGuard],
    children: [
      { path: '', redirectTo: 'receipts', pathMatch: 'full' },
      { path: 'receipts', component: ReceiptsComponent },
      { path: 'invoices', component: InvoicesComponent },
      { path: 'letters', component: LettersComponent },
    ],
  },
  { path: 'farm-management', component: FarmManagementComponent, canActivate: [authGuard, profileCompleteGuard] },
  { path: 'farm-management/new', component: FarmRegistrationPageComponent, canActivate: [authGuard, profileCompleteGuard] },
  { path: 'farm-management/project/:id', component: FarmProjectDetailsComponent, canActivate: [authGuard, profileCompleteGuard] },
  { path: 'admin/users', component: UserManagementComponent, canActivate: [authGuard, profileCompleteGuard] },
  { path: 'admin/whatsapp-delivery', component: WhatsappDeliveryComponent, canActivate: [authGuard, profileCompleteGuard] },
  { path: 'admin/report-delivery', component: ReportDeliveryComponent, canActivate: [authGuard, profileCompleteGuard] },
  { path: 'admin/sample-pickups', loadComponent: () => import('./pages/admin/sample-pickups/sample-pickups.component').then((m) => m.SamplePickupsAdminComponent), canActivate: [authGuard, profileCompleteGuard] },
  // Public, token-gated lab report (target of the WhatsApp "View Report in App" button).
  // Also opened inside the native app via App Links / Universal Links. The matcher also accepts
  // /r/r/<token> and /r%2F<token>, which the WhatsApp URL button can produce.
  { matcher: reportLinkMatcher, component: ReportLinkComponent },
  // Home sample pickup. Booking is public (sign-in happens inside it); the rest needs a session.
  { path: 'sample-pickup', loadComponent: () => import('./pages/sample-pickup/sample-pickup.component').then((m) => m.SamplePickupComponent) },
  { path: 'my-pickups', loadComponent: () => import('./pages/my-pickups/my-pickups.component').then((m) => m.MyPickupsComponent), canActivate: [authGuard] },
  { path: 'my-pickups/:id', loadComponent: () => import('./pages/my-pickups/pickup-detail/pickup-detail.component').then((m) => m.PickupDetailComponent), canActivate: [authGuard] },
  { path: 'my-account', component: MyAccountComponent, canActivate: [authGuard, profileCompleteGuard] },
  { path: 'contact', component: ContactComponent },
  { path: 'privacy-policy', component: PrivacyPolicyComponent },
  { path: 'terms-and-conditions', component: TermsAndConditionsComponent },
  { path: '404', component: NotFoundComponent },
  { path: '**', redirectTo: '/404' }
];
