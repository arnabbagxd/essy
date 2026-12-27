# Script errors

Essy can tell you when a script on your website breaks in a visitor's browser: which error, on which page, in which
browser, and how often.

It's off until you turn it on, and your tracking code stays the same.

## How it works

- Once your page has loaded, the tracking script loads one more small file, `script.errors.js` (about 1 kB compressed).
  It's only loaded when error reports are on.
- It reports errors that no code on your page caught, and rejected promises that nothing handled.
- At most 5 different errors are reported for each page view. The first few that happen before the file is there are
  kept for it.
- It only listens. It doesn't change how your page works or hide errors from the browser's console.

## What is kept

| Kept | Example |
| --- | --- |
| The first line of the message, up to 200 characters | `TypeError: cart is undefined` |
| The script's address and line, without the query string | `https://example.com/app.js:120` |
| The page's path | `/checkout` |
| The browser's name | `Safari` |
| How often, per hour | `14` |

The browser removes email addresses, long numbers, long quoted text and query strings before anything is sent. Your
server does it once more. The stack, what's on the page, and what someone typed are never sent. The totals have no
visitor in them, so you can't look up who had an error.

## Who is left out

Errors aren't reported for:

- visitors whose browser sends Do Not Track or Global Privacy Control;
- pages, countries and addresses you [exclude](exclusions.md);
- visits Essy didn't count, such as bots;
- scripts of browser extensions, and errors for which the browser gives no details. It does that for scripts from another
  website, unless they're loaded with `crossorigin="anonymous"` and their server allows it.

If a visitor takes back their consent, errors that weren't sent yet are dropped.

## Limits

- Each website keeps up to 500 different errors a day. More of the same error still count; new ones wait for the next day.
- Errors are kept for 90 days.
- Reports come from browsers, and anyone can send some to a website they visit. Treat them as hints, not as proof.

If the script reaches Essy through your own domain, [forward this file too](proxy.md#files-and-addresses-for-optional-features).
