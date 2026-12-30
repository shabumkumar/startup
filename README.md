# StayEase — Full-stack booking platform

A starter full-stack platform for hotels, resorts, hostels and home-cleaning services.

## Included
- Responsive modern hotel-booking website
- Express API and SQLite database
- User registration, password hashing, email OTP verification and login
- User booking history and cancellation for unpaid bookings
- Admin dashboard, listing creation and booking status management
- Optional Stripe-hosted card checkout (card details are never stored by StayEase)
- Optional SMTP email for verification codes

## Requirements
- Node.js 20+
- npm

## Run locally
1. Extract the ZIP and open a terminal in the `stayease` folder.
2. Install packages:
   ```bash
   npm install
   ```
3. Copy `.env.example` to `.env`.
4. Set a strong `JWT_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD`.
5. Start:
   ```bash
   npm start
   ```
6. Open `http://localhost:3000`.

The database is created automatically at `data/stayease.sqlite`. Sample listings are seeded on first start.

## Email OTP
Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and `MAIL_FROM` in `.env`.
In development only, if SMTP is not configured, the API returns a `dev_otp` value so the flow can be tested. In production, configure SMTP; OTPs are never returned in the API response.

## Card payments
Card data must be handled by a PCI-compliant payment provider, not stored in this app.
To enable Stripe Checkout, add `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` to `.env`, set `APP_URL` to your public HTTPS URL, and configure a Stripe webhook endpoint:
`https://YOUR_DOMAIN/api/payments/webhook`
Subscribe to `checkout.session.completed`.
Stripe account availability and PKR settlement support depend on your country/account. If Stripe is not available for your business, replace the checkout adapter with a supported local provider such as a bank-approved payment gateway. Do not collect card numbers or CVV in a custom form.

## Admin
The first server start creates the admin user from `ADMIN_EMAIL` and `ADMIN_PASSWORD` if it does not already exist. Sign in with that account to access the admin dashboard.

## Production checklist
- Use HTTPS and a strong unique `JWT_SECRET`.
- Configure SMTP and verify delivery.
- Configure a payment provider account, webhook signing secret and production return URLs.
- Add privacy policy, terms, refund/cancellation rules and customer support details.
- Add database backups, monitoring, rate limiting and stronger session storage before high-traffic launch.
- Confirm local legal, tax and payment-provider requirements before accepting real payments.

## Current scope / important notes
This is a functional starter project, not a deployed live business. It creates booking requests but does not yet prevent overlapping reservations, calculate taxes/discounts, issue refunds, or provide provider/staff accounts. The demo catalogue uses sample properties and service listings; replace them with verified business information and images before launch.
