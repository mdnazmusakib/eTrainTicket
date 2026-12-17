# Task 32: eye button for passwords

Date: 2026-12-16. Asked by Sakib. It has no own R-number. It helps with R1.1, R1.4 and R21.2 (register, login, change password).

## 1. What it does

Every password field has an eye at its right end. One click shows the letters, the next click hides them. At the start, they are always hidden.

| Page | Fields |
|---|---|
| `LoginPage.jsx`, line 32 | Password |
| `RegisterPage.jsx`, line 68 | Password |
| `ProfilePage.jsx`, lines 54 and 60 | Current password, New password |
| `ChangeWithCode.jsx`, line 64 | Current password (to change the email or phone) |

## 2. How it works (`components/PasswordField.jsx`)

An input with `type="password"` shows dots. The browser still has the real text. So the button only changes the type:

| Line | Code | Why |
|---|---|---|
| 15 | `useState(false)` | remembers "shown or hidden", for this field only |
| 21 | `type={isShown ? 'text' : 'password'}` | dots or letters |
| 24 | `autoCapitalize="none"` | a phone must not change the first letter to a capital letter |
| 25 | `spellCheck={false}` | some browsers send text to their server for the spelling check. A password must not go there |
| 29 | `type="button"` | **important:** without it, a click sends the form |
| 30 | `aria-label` | a picture has no words. A screen reader now says "Show current password" |

**Example:** you type `abc`. You see three dots. Click the eye: React sets `isShown` to true, draws the input again with `type="text"`, and you see `abc`. Nothing is sent to the server.

## 3. The change in `components/TextField.jsx`

- Line 42: `children` is the place for a button in the input.
- Line 38: with a button, the input has more space at the right, so long passwords do not go under the eye.
- Line 37: Microsoft Edge shows its own eye. `::-ms-reveal` hides it, or there would be two.

## 4. One version only

A beginner version would be almost the same code, so there is only one version. **Alternative:** copy the button into all five places. Then every later change must be made five times.

**Why no `aria-pressed`:** the name of the button changes already ("Show" and "Hide"). With both, a screen reader says "Hide password, pressed", and nobody knows what that means.

## 5. Tests

| File | What it checks |
|---|---|
| `PasswordField.test.jsx` | shows and hides the same text, does not send the form, two fields are independent, the settings for the password manager stay |
| `e2e/tests/account.spec.js` | the same in a real browser, on the login page |

The browser tests looked for "Password" in any name. Now the eye has "password" in its name too. So these tests use `{ exact: true }`: they mean the input only.
