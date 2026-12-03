# PharmCare

PharmCare combines a React and Vite frontend with an Express API and MongoDB for pharmacy ordering, inventory, fulfillment, and branch administration.

## Local development

Use Node.js 24 and run these commands from the repository root.

```sh
npm ci
npm --prefix pharmcare-app ci
```

Set `MONGO_URI` and `JWT_SECRET` in a root `.env` file. Use a MongoDB replica set or a transaction-capable Atlas cluster. Order allocation, payment recovery, and reminders use multi-document transactions.

On Windows, `npm run dev` starts the API on port 5000 and the Vite frontend. For separate terminals, use `npm start` and `npm --prefix pharmcare-app run dev`. Open the local URL printed by Vite.

## Checks

### Local two-branch pilot

Run `npm run pilot` and open **http://127.0.0.1:4173**. The built frontend, API, scheduler and a single-node MongoDB replica set run on this computer. The pilot creates synthetic records on first launch and preserves them on restart in the Git-ignored `.local-pilot/mongo` directory. The web server uses port 4173 and the replica set uses port 41739. The pilot uses its own database and signing key. Online payment is disabled. Use synthetic data for this local demonstration.

All demo accounts use the local password `Local-Pilot-495`.

| Login | Role and branch |
|---|---|
| customer@pilot.test | Customer with a completed sample purchase for refill reminders |
| pharmacist@pilot.test | Pilot North pharmacist |
| south@pilot.test | Pilot South pharmacist |
| rider@pilot.test | Pilot North delivery rider |
| supplier@pilot.test | Supplier for the sample batches |
| owner@pilot.test | Pilot North pharmacy owner |
| admin@pilot.test | Super Admin |

To rehearse the demo, use separate browser profiles for each role. As the customer, select Pilot North and order the Demo Rx item with a sample image. Confirm the cash order, approve the prescription as the North pharmacist, dispatch it to the rider, then record delivery. Use the delivered purchase to schedule a refill. For the stock demonstration, preorder the out-of-stock Demo preorder item at North. The supplier's receipt and the resulting reservation apply to North. South starts with 12 units of the same product in its own batch.

Stop the pilot with `npm run pilot:stop`, or use Ctrl+C in its foreground terminal. Restart with `npm run pilot`. Each restart requires a fresh login.

### Backup and restore rehearsal

With the pilot stopped and a frontend build available, run `node backend/pilot/start.js --verify-backup`. Put MongoDB Database Tools on PATH or point `MONGODB_TOOLS_DIR` to their executable directory. Before accepting traffic or running the scheduler, the pilot dumps its database to `.local-pilot/backups`, restores the archive into a fresh, temporary MongoDB replica set, then compares collection names, counts, hashes of the BSON documents and index definitions. This includes prescription attachments embedded in order records. Files held separately by older deployments need their own backup. The pilot serves the local site after the comparison succeeds. [MongoDB Database Tools installation](https://www.mongodb.com/docs/database-tools/installation/)

The pilot creates a backup on request. Production backup schedules, off-machine storage and restoration of production data require separate deployment configuration. The pharmacist can record the outstanding clinical assessment in [the review worksheet](CLINICAL_PILOT_REVIEW.md).

### Automated checks

```sh
npm test
npm --prefix pharmcare-app run lint
npm --prefix pharmcare-app run build
```

The payment and inventory tests start a temporary MongoDB replica set on localhost and simulate gateway responses. The first run may need to download a MongoDB binary.

Run `npm run test:e2e` from the root to build the frontend and test a prescription order through delivery in headless Google Chrome. The test starts the API with a temporary database and signs in as a customer, pharmacist, and delivery rider. Install Chrome first, or set `E2E_BROWSER_CHANNEL=msedge` to use an installed Edge browser.

## Online payment configuration

Set `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD`, and `PUBLIC_APP_URL` to enable online checkout. The public URL must serve the frontend and forward `/api` to the backend so the gateway can deliver callbacks. Sandbox mode is the default. Set `SSLCOMMERZ_MODE=live` for a production merchant account.
