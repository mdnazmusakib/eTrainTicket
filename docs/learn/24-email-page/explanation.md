# Emails in the app

Branch: `feature/ratings`. Decision: AD-64. Rules: "Emails in the app" in `docs/BUSINESS_RULES.md`.

## 1. The idea

The page `/email` shows each user the emails that the app has sent to them in the last 3 days. It is like `/sms`. The real emails still go to the mailbox.

## 2. New words

| Word | Meaning |
|---|---|
| IDOR | "Insecure direct object reference": I change the id in the address, and see the data of somebody else |
| Log table | A table where we only add rows: what happened, and when |
| Wrapper | A function around another one, which adds something. Here: send, **and** save a copy |

## 3. One example from start to end

1. Rahim pays. The outbox job takes the ticket email and calls `emailSender.send()`.
2. The mail server accepts the email.
3. A copy goes into the table `EmailLog`, with the user id of Rahim and the status `SENT`.
4. Rahim opens `/email`. The website asks `GET /api/emails`.
5. The server takes the user id **from the login**, never from the address. So Rahim cannot ask for the emails of Karim.
6. The database gives the emails of Rahim that are newer than 72 hours.

## 4. The most important decision: no codes

Registration works like this: you type an email address, we send a code to it, and you type the code. This proves that you can open this mailbox.

Now imagine that `/email` shows the code. Somebody registers with the address of **your** teacher, opens `/email`, reads the code, and the address is "verified". The proof is worth nothing.

So `codeEmail()` writes two texts: the real one for the mailbox, and one with `******` that we save. The code is not in the database as text, only as a hash (AD-22).

**Why does `/sms` show codes?** No real SMS exists in this project. Without the page, nobody could read the code (AD-25).

## 5. Files

### Backend

| File | Lines | What it does |
|---|---|---|
| `prisma/migrations/20261216030000_add_email_log` | all | The table, and an index for "the newest emails of this user" |
| `src/lib/emailSender.js` | 39-57 | `send()`: the mail server first, then the copy |
| | 17-26 | `save()`: an error is only logged |
| `src/lib/messages.js` | 15-29 | `codeEmail()`: one text with the code, one without |
| `src/repositories/emailLog.repository.js` | 13-28 | `findEmails()`: only this user, only new enough, the newest first |
| `src/services/profile.service.js` | 201-214 | `listEmails()`: 3 days, 20 at a time |
| `src/services/emailOutbox.service.js` | 115-124 | `listWaiting()`: what goes out later |
| `src/repositories/emailOutbox.repository.js` | 82-101 | `findWaiting()`: not for cancelled or rated journeys |
| `src/routes/profile.routes.js` | 61-66 | `GET /api/emails` and `GET /api/emails/waiting` |

### Website

| File | What it does |
|---|---|
| `features/email/EmailPage.jsx` | The page. `<details>` opens and closes an email |
| `components/PagedList.jsx` | "Show more". The list of the admin had the same code, so now both use this one |
| `lib/dates.js` | `formatMoment()`: the time in Bangladesh, now also for `/sms` |
| `features/booking/BookingRow.jsx` | "Make a complaint" at past tickets |
| `features/feedback/FeedbackPage.jsx` | After this link, the complaint is the first field |

## 6. Why is an error while saving only logged?

```js
await mailer.send({ to, subject, text });   // the email is out
await save({ ...data, status: 'SENT' });    // the copy fails
```

If `save()` gave an error, the outbox would think "the email did not go out", and send it again. The user would get the ticket email 6 times. A missing copy is the smaller problem.

And when the **mail server** fails? The outbox tries 5 more times. Only the last try saves a row with `FAILED`. Until then, the email is in "Not sent yet".

## 7. Beginner and industrial

There is only one version here: read some rows and show them. A beginner version would look almost the same.

## 8. Security

| Risk | Protection |
|---|---|
| Reading the emails of somebody else | The user id comes from the login. `?userId=2` gives 400 |
| Verifying the address of a stranger | The code is never saved or shown |
| Code inside of an email text | React shows text, never HTML. Only `http://` and `https://` become links |
| A copy stays on a shared PC | `Cache-Control: no-store` |

## 9. Tests

| File | What it checks |
|---|---|
| `backend/tests/api/emails.test.js` | Same text as the real email, no code in the database, 6 failed tries make 1 row, 3 days minus 1 ms and exactly 3 days, only the own emails, parts of 20 |
| `frontend/src/features/email/EmailPage.test.jsx` | Opening an email, links, HTML stays text, waiting and failed emails |
| `frontend/src/features/feedback/feedback.test.jsx` | The links at past tickets, the complaint first |
| `e2e/tests/ticket.spec.js`, `feedback.spec.js` | The same in a real browser, on a phone size |

**Planted bugs:** 27 small mistakes, one at a time, in a copy of the code. The tests caught all 27.

## 10. Try it

In the folder `backend`:

```powershell
npx jest tests/api/emails.test.js
```
