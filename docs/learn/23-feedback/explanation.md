# P6 part 2: feedback and train rating

Branch: `feature/ratings`. Requirements: R11.2 to R11.6. Rules: BR-27, BR-30. Decisions: AD-61, AD-62, AD-63.

## 1. The idea

One hour after the arrival, the passenger gets an email: "How was your journey?" The link opens a form with 5 stars, a review and a complaint. The stars count for the **train**. Everybody sees the average **before** they buy: on the search results and on the train page. The two texts are private: only the admin reads them.

## 2. New words

| Word | Meaning |
|---|---|
| Lost update | Two people read the same old number, both add something, and one change is lost |
| `ON CONFLICT DO UPDATE` | "Create this row. If it is already there, change it." One step for the database |
| Saved total | Sum and count are saved, so we do not add up all ratings for every search |
| Phase | What the passenger can do now: `NONE`, `TOO_EARLY`, `OPEN`, `DONE`, `CLOSED` |
| Enum | A column that accepts only words from a fixed list |

## 3. One example from start to end

1. Rahim pays for train 703 to Dhaka. In the **same transaction**, two emails are saved: the ticket (send now) and the feedback email (send at the arrival + 1 hour).
2. The train arrives at 20:45. The job looks every minute. At 21:45 the time of the row has come.
3. `isStillNeeded()` reads the booking again: paid, not rated yet. So the email goes out.
4. Rahim clicks the link, logs in, and comes back to the form. 4 stars, "The fan was broken".
5. `POST /api/bookings/9/feedback`. The server checks: is it Rahim's booking, is it paid, is the train there, are the 30 days not over?
6. One transaction: save the feedback, then add 4 stars to train 703.
7. Karim searches for a train. The sum is 13 and the count is 3: 13 / 3 = 4.333, shown as **"4.3 out of 5 · 3 ratings"**.

## 4. Beginner version and final version

The beginner version is in [beginner/feedback.service.beginner.js](beginner/feedback.service.beginner.js). It works when one person uses it at a time. I ran the same 38 API tests with both versions: the **beginner version fails 3 of them**, the final version none.

| | Beginner | Final | What goes wrong without it |
|---|---|---|---|
| Add the stars | Read the old sum, add, write it | One SQL statement: `starsSum = starsSum + 4` | 8 passengers rate at the same moment, and some ratings are lost |
| Two clicks | Looks first if there is a feedback | The unique `bookingId` decides, `insertFeedback()` returns false | Both clicks see "nothing there", and the second one ends with error 500 |
| Two tables | Two separate writes | One transaction | The feedback is saved, the stars are not, and the passenger cannot try again |
| Stars of 10 trains | 10 questions to the database | 1 question | The search gets slower with every train |
| Rules about time | `if` inside the service | `getFeedbackPhase()` in `domain/` | The page, the email and the form could have different rules |

A small example of the lost update. The sum is 10:

```text
Rahim reads 10          Karim reads 10
Rahim writes 10 + 5     Karim writes 10 + 4
The sum is 14. It should be 19.
```

With `SET "starsSum" = "starsSum" + 5`, the database locks the row. Karim waits for a moment, and then adds to the **new** number.

## 5. Files

### Backend

| File | Lines | What it does |
|---|---|---|
| `prisma/migrations/20261216020000_add_feedback` | all | Two tables, two new enum values, and the rules of the database: 1 to 5 stars, not everything empty, at most 1,000 letters |
| `prisma/migrations/20261216020100_save_feedback_emails` | all | The feedback email for tickets that are already paid, when the journey is not over |
| `src/domain/feedback.js` | 15-27 | `getFeedbackPhase()`: may this passenger rate now? Used by the form, the page and the email |
| | 35-47 | `toRating()`: sum and count become 4.3 and 3 |
| `src/repositories/feedback.repository.js` | 13-22 | `insertFeedback()`: false when there is already one |
| | 34-41 | `addRating()`: create the row of the train, or add to it |
| | 50-61 | `findRatings()`: many trains, one question |
| | 72-91 | `findFeedback()`: the list of the admin, "20 rows after this one" |
| `src/services/feedback.service.js` | 34-66 | `submit()`: check, then both writes in one transaction |
| | 77-81 | `getRatings()` for search and train page |
| | 102-113 | `list()` for the admin |
| `src/validators/feedback.validator.js` | all | Whole stars from 1 to 5, trimmed texts, at least one of the three |
| `src/services/bookingLifecycle.service.js` | 129-143 | `giveTicket()`: now saves both emails |
| `src/services/emailOutbox.service.js` | 47-48 | `isStillNeeded()`: no email for a cancelled or rated journey |
| `src/repositories/emailOutbox.repository.js` | 26-31 | `changeAddress()`: the waiting emails go to the new address |
| `src/services/trainInfo.service.js` | 84-89 | Timetable from the cache, stars from the database |
| `src/services/tripSearch.service.js` | 154-158 | The same for the search |
| `src/routes/booking.routes.js`, `src/routes/admin.routes.js` | 70-75, 38-42 | `POST /api/bookings/:id/feedback` and `GET /api/admin/feedback` |

### Website

| File | What it does |
|---|---|
| `features/feedback/FeedbackPage.jsx` | The form, the thanks, and the reason when there is no form |
| `features/feedback/StarPicker.jsx` | 5 stars. Under the pictures are normal radio buttons, so the arrow keys and screen readers work |
| `components/TrainRating.jsx` | "4.3 out of 5 · 128 ratings" or "No ratings yet" |
| `features/admin/FeedbackListPage.jsx` | The list of the admin. The filter is in the URL, so a reload keeps it |
| `features/booking/BookingRow.jsx` | "Rate this journey" and "Make a complaint" at past tickets, for people who miss the email. After 30 days: "Feedback is closed" |
| `routes/rolePages.js` | One role can now have several pages |

## 6. Why it is done this way

- **Why is the rating not in the cache?** It must be new at the next request (R11.6). The timetable stays in the cache for 1 hour, and the stars are added after it. The question to the database is very small.
- **Why save sum and count, and not calculate them?** The search is used much more often than the form. The single ratings stay in `Feedback`, so the totals can always be calculated again.
- **Why look at the booking again before the email?** The email waits for up to 11 days. In this time, the ticket can be cancelled (P7).
- **Why two migrations?** PostgreSQL cannot use a new enum value in the same transaction that adds it.
- **Why can a text hurt a page?** Somebody could write `<script>` into a complaint, and the admin opens it. React shows every text as text, never as HTML. A test checks this.

## 7. Security

| Risk | Protection |
|---|---|
| Rating the journey of somebody else | The user is part of the question to the database. A foreign booking is "not found" (404) |
| Many ratings from one person | Only with a paid ticket, once per booking, guarded by the database |
| Other roles read complaints | `requireRole('ADMIN')` for the whole admin API: 403 |
| Private data in the email | Only name, train, stations and time. No PNR, no NID, no phone |
| Very long texts | 1,000 letters, checked by the form, the server and the database |

## 8. Tests

| File | What it checks |
|---|---|
| `backend/tests/unit/feedback.test.js` | The exact limits of time, the rounding, the input |
| `backend/tests/api/feedback.test.js` | Email with a fake clock (1 ms too early, exact, only once), 5 clicks and 8 passengers at the same moment, all roles, the cache, the pages of the list |
| `frontend/src/features/feedback/feedback.test.jsx` | Form, thanks, every phase, admin list |
| `e2e/tests/feedback.spec.js` | Everything in a real browser: email, login, stars with the keyboard, search, admin |

The **fake clock** is a variable in the test. The app asks `now()`, and the test decides what time it is. So a test can wait 30 days in 0 seconds.

**Planted bugs:** I put 31 small mistakes into a copy of the code, one at a time, and ran the tests. The tests caught all 31. One of them (the passenger sees the texts) changed nothing at first, because the database question does not even read the texts. So I planted it again in another place.

## 9. Try it

In the folder `backend`, after `npm run db:migrate`:

```powershell
npx jest tests/unit/feedback.test.js tests/api/feedback.test.js
```
