# SPMIS proposal implementation report

## Comparison before implementation

The November feature report inventories a six-role application with five database models. The current working tree already includes Doctor and Delivery Rider accounts, protected React routes, Express endpoints and Mongoose models for all nine requested modules. The proposal prioritizes a two-to-three-branch pilot. The comparison below uses the working tree as the implementation baseline.

| Proposal area | Baseline assessment | Roles and dependencies |
|---|---|---|
| Clinical warnings | Enhancement. POS and online orders use a structured interaction library and clinical decision records. Health profile creation and sharing need explicit consent. | Customers own profiles. Pharmacists review warnings. Assistants use POS under review controls. Depends on medicines, orders and consent. |
| Demand forecasting | Existing. Sales history drives branch and medicine estimates, reorder quantities, stockout, overstock and expiry advice. Limited history is labelled. | Owners and pharmacists use Smart Insights. Admin can compare branches. Depends on recorded sales, inventory and plan entitlements. |
| Refill reminders | Partial. Configurable schedules, history and in-app delivery exist. Eligibility and consent need enforcement at the API. | Customers schedule against purchases. Assigned staff can validate. |
| Customer subscriptions | Enhancement. Free and Premium rules cover delivery, family profiles, reminders and preorder priority. The stored-history benefit needs an accessible archive. | Customers manage plans. Admin configures terms. Depends on orders and billing records. |
| Pharmacy subscriptions | Enhancement. Configurable Basic, Standard and Premium tiers, branch limits, assignment, billing and expiry exist. An entitlement lookup error currently permits access. | Admin controls assignments. Owners see their branch plan. |
| Advertising | Existing with scope for enhancement. Approved campaigns, dates, budget, Rx exclusions, impressions, clicks and attribution exist. | Owners manage branch campaigns. Admin reviews. Customers see sponsored content. |
| Doctor chambers | Existing. Profiles, registration review, branch schedules and directory filters are implemented. | Owners manage their chambers. Doctors manage their profile. Admin verifies. Customers browse. |
| Appointments | Existing. Slot creation, conflict index, booking changes, walk-in queue and reminder scheduling exist. | Customer, assigned doctor, branch staff and admin. Depends on verified chamber schedules and notifications. |
| Preorders | Partial. The interface supports Rx verification, priority, restocking and conversion. Stock holds, procurement retries and cross-branch changes need transactional safeguards. | Customers reserve. Branch staff fulfill. Pharmacists verify. Suppliers see linked procurement. |
| Notification centre | Enhancement. Persistent recipient-scoped notifications exist. External channel status and expiry events need attention. | All authenticated roles receive their own events. |
| Bulk inventory | Existing preview, validation, confirmation, import and CSV reporting. Scope and consistency must be checked across preview and commit. | Branch staff with inventory permissions and admin. |
| Audit | Existing persistent events and read-only dashboard. Compare route denials and sensitive branches with the audit service. | Admin reads system events. Application services record them. |

There is no completely new standalone module among the nine priority requests. New work belongs inside these existing workflows.

## Pilot implementation

| Workflow | What changed and how to use it |
|---|---|
| Clinical checks | Customers grant or revoke consent in their profile. A staff member looking up another customer's allergy information needs a branch care relationship. The checker uses the customer's primary profile. Staff can search the medicine catalogue by product or generic name. POS and online fulfillment retain the pharmacist review gate. Pharmacists can view the attached image or download the PDF during review. Older local uploads are resolved through authorized records. |
| Demand and restocking | Smart Insights counts completed sales at the selected branch. It recognizes earlier POS records, excludes approved returns and separates observed sales from projected units. The medicine forecast uses observations for that medicine. The service smooths 30 days of daily values with a seven-period exponential moving average and projects a linear trend. Restock estimates use up to 60 days of consumption, a 14-day replenishment target, lead time and safety stock. Fewer than two observed orders for a batch yields zero suggested reorder units. Expiry and stock alerts still work without sales history. |
| Refill reminders | Customers select an actual medicine from a completed purchase and explicitly opt in. They choose a whole interval from 1–365 days and can edit, pause, snooze or cancel it. The scheduler checks linked-profile consent, records delivery history and creates an in-app notification. Staff can validate schedules within their branch. Concurrent creations and reactivation share the same plan quota. |
| Customer plans | Free and Premium benefits control delivery charges, profile and reminder limits, preorder priority and the closed-order archive, including attached prescriptions. Open orders and open return requests stay accessible. A renewal extends the active term. Expiry returns the customer to Free and produces an in-app event. The archive window controls access and preserves the underlying records. |
| Pharmacy plans and billing | Super Admin can edit customer and pharmacy terms in the existing billing dashboard, assign tiers, renew terms and suspend or expire a branch. Advanced features check the branch subscription on the server. Branch creation and reassignment check the owner's limit. A chargeable term creates a pending invoice. An administrator can record a received payment with a receipt reference. The ledger records the administrator and time and prevents a second settlement. |
| Advertising | Owners submit campaigns against their branch. A sponsored listing requires a catalogue medicine. Serving, approval and tracking check eligibility, including prescription status and the pharmacy's entitlement. Spending stops at the budget. Customers see labelled promotions. Campaign metrics and invoice information are restricted to management workflows. Attribution is limited to orders carrying a qualifying campaign reference. |
| Doctor chambers | The directory and direct profile view enforce verification and reviewer scope. Branch owners can link an eligible doctor account or create one with an individual password. Doctors use their own profile and schedule. Super Admin reviews registration details. Verification records an administrator's decision. |
| Appointments | Customer and walk-in bookings use the chamber's visiting days, hours and slot duration. A database constraint prevents two active bookings for the same slot. Queue allocation, scoped rescheduling and status updates protect against competing changes. Customers see their own appointments and doctors see their own chamber queue. |
| Preorders | A pending prescription goes to branch review before procurement or allocation. Requests for a batch can share a supplier order when a supplier is assigned. Supplier receipt increments stock once. Confirmed stock is held against other sales and the preorder becomes available for pickup or delivery. Customers see a supplier ETA when provided, a hold deadline after allocation, and an availability notification. Conversion creates one order, carries the prescription forward and applies delivery benefits. Cash remains due until collection. |
| Notifications, CSV and audit | The in-app centre stores recipient-specific events for orders, appointments, reminders, stock, expiry, preorders and subscription expiry. Inventory alerts use branch thresholds. CSV preview and import reject invalid prices and fractional stock counts and enforce branch scope. Inventory reports offer CSV export. The audit dashboard reads backend events, including access denials and subscription settlement. |

## Architecture and permissions

The application still uses React and Vite, Express, Mongoose and MongoDB. Login, the catalogue, cart, POS, supplier purchase orders, reporting and the existing dashboards remain the entry points. This pass reused the eight-role system already present in the checkout. Doctor and Delivery Rider are the two additions relative to the six-role analysis document.

| Role | Access relevant to the pilot |
|---|---|
| Customer | Own purchases, prescriptions, consented profiles, reminders, plan, preorders, bookings and notifications. Can browse verified doctors and approved campaigns. |
| Pharmacist | Assigned-branch stock and orders, prescription and clinical review, reminder validation, reservation fulfillment and entitled forecasts. |
| Store Assistant | Assigned-branch operational work, including POS, fulfillment and chamber queue operations. A flagged sale requires an authorized clinical reviewer. |
| Pharmacy Owner | Assigned-branch operations, subscription and billing visibility, permitted clinical reviews, supplier work, chambers, campaigns and reports. |
| Supplier | Assigned procurement orders and delivery updates. A delivered receipt updates the corresponding branch inventory. |
| Doctor | Own chamber profile, appointment queue and appointment prescription entry. |
| Delivery Rider | Assigned delivery jobs, recipient confirmation and collection status. |
| Super Admin | Cross-branch administration, plan terms and assignment, manual settlement, doctor verification, campaign approval and audit review. |

### Database changes

The documented core models are User, Pharmacy, Medicine, Order and RestockOrder. The checkout also contains HealthProfile, DrugInteraction, RefillReminder, SubscriptionPlan, CustomerSubscription, PharmacySubscription, BillingRecord, AdCampaign, DoctorProfile, Appointment, Preorder, Notification and AuditLog. These already held proposal data when this comparison began. The implementation reuses them without a new collection.

Order now recognizes the optional sale channel and legacy POS timeline marker. SubscriptionPlan validates prices and benefit limits. BillingRecord stores a manual settlement reference, actor and time. Existing preorder and restock references, inventory document versions and MongoDB transactions coordinate holds and receipts. No bulk data migration or production seed is required. Transactions require a replica set or a transaction-capable Atlas cluster.

### API and navigation

All paths in the API column are relative to `/api`. The new manual settlement endpoint is `PATCH /subscriptions/billing/:id/settle`. It takes a receipt `reference` and requires Super Admin. The other changes extend routes that already existed in the working tree.

| Area | Main affected API contracts | Existing frontend entry points |
|---|---|---|
| Clinical and purchase records | `POST /clinical/check-interactions`, `GET/POST /clinical/health-profiles`, `PATCH /clinical/health-profiles/:id`, `GET /orders`, `GET /orders/:id`, `POST /orders/pos` | `/profile`, `/clinical`, `/pos`, `/checkout`, `/orders`, `/prescriptions/:id` |
| Demand and inventory | `GET /ml/forecast`, `/ml/insights`, `/ml/restock`, `POST /medicines/bulk-validate`, `/medicines/bulk-import`, `PATCH/DELETE /medicines/:id` | `/smart-insights`, `/inventory`, `/inventory/reports`, `/suppliers` |
| Reminders | `GET /refills/eligible-purchases`, `GET/POST /refills`, `PATCH/DELETE /refills/:id`, `POST /refills/process-due` | `/refills`, `/notifications` |
| Subscriptions | `GET/POST /subscriptions/plans`, `GET /subscriptions/customer/me`, `/subscriptions/customer/delivery-preview`, `POST /subscriptions/customer/change`, `GET /subscriptions/pharmacy/me`, `/subscriptions/pharmacy/all`, `POST /subscriptions/pharmacy/assign`, settlement route above | `/subscription`, `/pharmacy-subscription`, `/superadmin/subscriptions` |
| Advertising | `GET/POST /ads`, `GET /ads/active`, `PATCH /ads/:id`, `PATCH /ads/:id/review`, `POST /ads/:id/track` | `/advertising`, `/superadmin/advertising`, `/search`, `/home` |
| Doctors and appointments | `GET/POST /doctors`, `GET/PATCH /doctors/:id`, `PATCH /doctors/:id/verify`, `GET /appointments/slots`, `GET/POST /appointments`, `PATCH /appointments/:id/status` and `/:id/reschedule` under the same group | `/doctors`, `/appointments`, `/chamber-doctors`, `/doctor/dashboard`, `/doctor/schedule`, `/superadmin/doctors` |
| Reservations | `GET/POST /preorders`, `PATCH /preorders/:id/verify`, `POST /preorders/:id/convert`, `DELETE /preorders/:id`, `PATCH /suppliers/orders/:id` | `/preorders`, `/search`, `/supplier/orders` |
| Supporting operations | `GET /notifications`, `POST /notifications/sync`, `GET /audit-logs`, `POST /pharmacies`, `PATCH /pharmacies/:id` | `/notifications`, `/superadmin/audit`, `/superadmin/pharmacies` |

Two reusable frontend components were added in this pass. SubscriptionPlanEditor edits terms within the administration page. PrescriptionAttachment shows permitted images or provides a PDF download in order and preorder review. Both use existing role-specific navigation. The checkout already contained separate pages for chambers, appointments, advertising, subscriptions, reminders, preorders, notifications, delivery and accounts.

## Later proposal phases and external dependencies

| Proposal item | Current delivery or dependency |
|---|---|
| Online payments and refunds | The existing SSLCommerz adapter supports initiation, validation, callback reconciliation and inventory release. Automated tests use simulated gateway responses. A merchant sandbox account and public callback URL are needed for provider acceptance. Returns record the review and refund due. Actual money movement for refunds and subscriptions is a separate integration. |
| Riders and e-prescriptions | Assigned-rider dispatch, proof of delivery and cash collection work in the browser flow. Doctors can record a prescription on an appointment. Digitally signed prescriptions, pharmacy transmission and external registration verification require a later integration. |
| Customer health profiles and generic substitution | Consent, family limits and the existing catalogue generic-match lookup are available. Clinical checks depend on the coverage and maintenance of the local rule library. The optional openFDA adapter retrieves label context. A comprehensive interaction database, professional validation and individual clinical assessment remain necessary for wider clinical use. |
| Loyalty and accounting | Rewards and coupons, branch expenses and sales reporting already exist. Full financial accounting, settlement reconciliation and provider-driven recurring billing remain later work. |
| Ratings, help desk and chatbot | Customers can find branch support contacts. Moderation, case ownership and escalation are prerequisites for ratings, a ticketed help desk and automated support. |
| Transfers, scanning and backup | Inter-branch transfers require source and destination stock transactions and receiving controls. Barcode or QR scanning requires an identifier and device workflow. Scheduled backups and restore drills belong to the deployment. These were deferred. |
| External notifications | In-app events are persistent. SMS, email and push have no configured delivery transport. Provider setup, delivery receipts and retry handling are required for those channels. |
| Graphical reporting | Existing analytics and Smart Insights show sales and demand. A full sales-versus-received-supply comparison, validated against consistent supplier history, remains a later reporting item. |

The API process must be running for scheduled reminders and expiration jobs. Supplier ETAs depend on supplier input. Forecasts estimate demand from recorded sales and do not capture unmet demand directly. Branches without an explicit subscription retain the existing 30-day Premium pilot trial. Charging a subscription and recording a plan entitlement are separate operations in this pilot. Advertising event counts measure observed application events and have no external fraud or attribution verification.

## Running and verifying the project

On 3 December 2026, all 15 backend tests and all three reported browser checks passed. Frontend lint, the production build and the Git whitespace check also passed. The configured MongoDB cluster answered a separate read-only ping. Test orders, invoices and reservations were created in disposable databases.

Use Node.js 24 from the repository root. Install both dependency trees, configure `MONGO_URI` and `JWT_SECRET` in the root `.env`, then start the stack.

```sh
npm ci
npm --prefix pharmcare-app ci
npm run dev
```

On Windows this starts the API on port 5000 and Vite on its printed local URL. For separate terminals use `npm start` and `npm --prefix pharmcare-app run dev`. The README lists optional SSLCommerz settings. A merchant account is unnecessary for cash orders.

```sh
npm test
npm --prefix pharmcare-app run lint
npm run test:e2e
```

The backend suite starts a disposable MongoDB replica set and exercises authenticated HTTP requests, database writes and concurrent operations. Coverage includes membership limits and archive access, manual billing, prescription consent, branch scope, actual-sales forecasting, CSV validation, appointments, competing preorders, expiration, supplier delivery, notifications, audit, campaign budgets, payment callbacks and recovery. The browser suite builds the production frontend and drives a prescription order from checkout to delivery, schedules a reminder for that purchase and edits plan terms as an administrator. It needs installed Chrome or Edge and a MongoDB test binary. These checks use isolated test data. A production migration, a real payment, external notification delivery and clinical dataset validation are outside this verification.
