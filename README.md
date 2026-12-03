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

```sh
npm test
npm --prefix pharmcare-app run lint
npm --prefix pharmcare-app run build
```

The payment and inventory tests start a temporary MongoDB replica set on localhost and simulate gateway responses. The first run may need to download a MongoDB binary.

Run `npm run test:e2e` from the root to build the frontend and test a prescription order through delivery in headless Google Chrome. The test starts the API with a temporary database and signs in as a customer, pharmacist, and delivery rider. Install Chrome first, or set `E2E_BROWSER_CHANNEL=msedge` to use an installed Edge browser.

## Online payment configuration

Set `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD`, and `PUBLIC_APP_URL` to enable online checkout. The public URL must serve the frontend and forward `/api` to the backend so the gateway can deliver callbacks. Sandbox mode is the default. Set `SSLCOMMERZ_MODE=live` for a production merchant account.
