# How to set up the payment sandboxes

A **sandbox** is a practice copy of a payment company. It has the same pages and the same API as the real one, but no money moves. This project uses only sandboxes. The server refuses to start with an address for real money.

| | shurjoPay | SSLCommerz |
|---|---|---|
| Do you need an account? | **No.** The login for the sandbox is public, and all developers share it | **Yes**, a free sandbox store |
| Time to set up | about 5 minutes | about 10 minutes, plus waiting for an email |
| Lines in `backend/.env` | 3 | 2 |
| State on 2026-12-15 | **works**: we tried paid, failed and cancelled | **down**: the sandbox did not answer from anywhere |

You can set up one or both. The website shows only the companies that have settings. `Test page` is our own page for developers. It is always there on your PC, and never in production.

## Before you start (one time)

1. Update your development database. This adds two small changes: the company of a payment, and a new reason for a refund.

   ```bash
   cd backend
   npm run db:migrate
   ```

2. Open `backend/.env`. Copy the whole part `---- Payment ----` from `backend/.env.example` to the end of it.

**Never write real values into `.env.example`, a chat or a screenshot.** Only `backend/.env` is safe, because Git ignores it. You can check that: `git check-ignore backend/.env` must answer `backend/.env`.

## shurjoPay sandbox, step by step

1. Open <https://shurjopay.com.bd/frontend-developers/integration-howto>.
2. Find the part **"Sandbox API Information"**. It has four lines. You need three:

   | On their page | In `backend/.env` |
   |---|---|
   | API Username | `SHURJOPAY_USERNAME` |
   | API Password | `SHURJOPAY_PASSWORD` |
   | Transaction Prefix | `SHURJOPAY_PREFIX` |

   You do not need "Sandbox API Url": it is already the default in our code.
3. Write each value **between the quotes**, without spaces. The password has a special character, so keep the quotes.
4. Save the file, and start the server again: press `Ctrl + C` in the window of the backend, then `npm run dev`. (`.env` is read only at the start.)
5. Open <http://localhost:5173>, hold a seat, and look at **"Pay with"**. `shurjoPay` must be there.

You do **not** need to contact shurjoPay. They only give you your own login when you want real payments, and that needs a business. We never do that here.

### Try a payment

1. Choose `shurjoPay`, and click "Proceed to payment". You come to a page of `sandbox.securepay.shurjopayment.com`.
2. Fill in the card. The official pages name no test card, but the page accepts any number with the right form. We used the well-known practice number:

   | Field | Value |
   |---|---|
   | Card number | `4111 1111 1111 1111` |
   | MM / YYYY | `12` / `2030` |
   | CVC/CVV | `111` |
   | Card Owner Name | any invented name |

3. The two buttons become active only when all fields are filled:

   | You click | You must see on our website |
   |---|---|
   | **SUCCESS** | "Your seats are booked" and a booking number |
   | **FAILED** | "The payment did not work", and "Try again" while there is time |
   | "Do you want to cancel...? **Click Here**" | "The payment was cancelled", and "Try again" |

## SSLCommerz sandbox, step by step

You already have keys, so you can start with step 3.

1. Register a sandbox store: <https://developer.sslcommerz.com/registration/>. For the store URL, you can use an invented address. Use no password that you use somewhere else.
2. Wait for the email. It has a **Store ID** and a **Store Password (API/Secret Key)**.
3. Write them into `backend/.env`:

   | In the email | In `backend/.env` |
   |---|---|
   | Store ID | `SSLCOMMERZ_STORE_ID` |
   | Store Password (API/Secret Key) | `SSLCOMMERZ_STORE_PASSWORD` |

   The second value is **not** the password for their website. This is the most common mistake.
4. Save, and start the server again.
5. Hold a seat. `SSLCommerz` must be there under "Pay with".

### Try a payment

These numbers are from the official documentation (<https://developer.sslcommerz.com/doc/v4/>):

| Card | Number | Expiry | CVV |
|---|---|---|---|
| VISA | `4111111111111111` | `12/26` | `111` |
| Mastercard | `5111111111111111` | `12/26` | `111` |
| American Express | `371111111111111` | `12/26` | `111` |

For mobile banking, the documentation gives the code (OTP) `111111` or `123456`. If `12/26` is over, use a later year.

### Is the sandbox down?

Open <https://sandbox.sslcommerz.com> in your browser. If the page never loads, the sandbox is down, and our code cannot change that. Our website then says: "The payment page does not answer right now. You were not charged, and your seats are still held." Choose shurjoPay.

## When something does not work

| What you see | Reason | What to do |
|---|---|---|
| The server stops: `These settings are missing or not correct: ...` | A line of this company is empty or wrong. Fill in **all** lines of a company, or none | Look at the names in the message |
| The company is not under "Pay with" | `.env` was saved after the start, or the lines are in `.env.example` | Check the file, and start the server again |
| "The payment page does not answer right now" | The sandbox is down, or a value is wrong | Read the window of the backend. `Unauthorized` or `Store Credential Error` = wrong login. `timeout` = the sandbox is down |
| Error 500, and the log says `column "provider" does not exist` | The database is old | `npm run db:migrate` in `backend` |
| After the payment, the browser shows an empty page or "cannot connect" | The website runs at another address than `WEBSITE_URL` | Start the website on port 5173, or change `WEBSITE_URL` |
| After the payment, you must log in | You opened the website as `127.0.0.1`, and came back to `localhost`. For the browser, these are two websites | Always use `http://localhost:5173` |
| "We're confirming your payment..." for some minutes | The company has no result yet | Wait. The server asks again every minute |
| "Your other payment is still being checked" | You have chosen another company, but the first payment may still be paid | Wait a moment, so you do not pay twice |

## Safety rules

- **Never type a real card number**, also not in a sandbox.
- **Use an account with invented data** on our website. Name, email, mobile number and IP address of the logged-in user go to the payment company. All developers share the login for the sandbox of shurjoPay, so other people may see them.
- The sandbox of shurjoPay is for practice. Its login is public, but do not copy it into a file that goes to GitHub: tools that search for passwords would give an alarm.

## Good to know: the message from the company (IPN)

On the internet, SSLCommerz also sends a message directly to our server. It cannot reach `localhost`, so on your PC there is none. Nothing is lost: our server asks the company when the browser comes back, and a job asks every minute. The documentation of shurjoPay has no page about such a message, so there we always ask.
