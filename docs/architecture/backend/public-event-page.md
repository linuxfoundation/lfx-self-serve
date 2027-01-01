# Public Event Page

`/events/:slug` shows one open event to any visitor, signed in or not (#7936), and links to the register page (#7938), or to Cvent for an event without LFX registration (#7994). It is server rendered, has no app shell and sits behind the `event-public-page` LaunchDarkly flag.

## Request path

| Step  | Where                                                                                                                                  |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Route | `events/:slug` (`pathMatch: 'full'`) in `app.routes.ts`; `/events/:slug/register` and `/events/:slug/share-kit` keep their own routes. |
| Auth  | `auth.middleware.ts` treats a one-segment `/events/{slug}` as optional auth. No silent login, so clients without cookies get the page. |
| BFF   | `GET /public/api/events/:slug` (`public-event.controller.ts`), with no session required.                                               |
| Read  | `GET /events/{slug}/public` on the event service, called with no bearer token. It serves from its own cache.                           |

## Behaviour

- **Flag.** Evaluated in the BFF for the signed-in user, or for an anonymous context when signed out, so signed-out visitors follow the flag's default rule. A missing or unreadable flag is off.
- **Status.** 404 when the flag is off for the caller, the slug is not served, or the event service has no such endpoint. 503 when the event cannot be read, without the upstream message. The page sends the same status on the server render.
- **Caching.** The BFF response is `private, no-store` with `Vary: Cookie`, because the flag makes it depend on the caller.
- **Fields.** The BFF copies only the fields of the `PublicEvent` interface and keeps only https URLs. An absent field renders nothing.
- **Images.** `cover_url` (the page banner), `logo_url` (the event's white logo) and `share_image_url` come from the events website, matched by the event service. The BFF keeps them only on `events.linuxfoundation.org`; the browser loads them from there, unproxied. The app sets no Content-Security-Policy.
- **Banner.** A cover at least 2.5 times as wide as it is tall (`PUBLIC_EVENT_BANNER_MIN_RATIO`) carries the page's heading (the logo, or the name), the days and the city; it is uncropped from `md` up and 220px high and centred below. A narrower cover, whose artwork often has text drawn in, is shown whole with the heading under it. An event without a cover, or whose cover does not load, shows its name on the brand colour.
- **Google Wallet pass (#8049).** The pass read takes the event's banner (`cover_url`) and colour (`menu_color`, used only where the pass text meets AA) from this same public read and puts them on the event's Google class; the logo stays the LF one and the QR is unchanged. Updating the class also updates passes already saved. When the page cannot be read, a stored banner and colour are left as they are; the read waits at most 3 seconds. A banner Google refuses is left off. Apple passes are unchanged.
- **Maps.** The Location card links to a Google Maps search for the venue, or to Apple Maps in Safari on an Apple device, chosen in the browser. Nothing is loaded from either until the link is followed.
- **Rate limit.** `publicApiRateLimiter` skips this read only over loopback, where the server render calls it. Callers from outside keep the limit.

## Website slug

An event the events website also has is served under the website's slug too, for example `/events/{website-slug}`, along with its LFX event ID and Cvent link code. Register and the signed-in reads keep the address visited, which the event service resolves.

## Events without LFX registration

The event service also answers for every other open, public Cvent event, under its LFX event ID or Cvent link code, and sends its `registration_url` ([its rules](https://github.com/linuxfoundation/lfx-v2-event-service#public-page-for-every-event)). Register on such a page goes to that Cvent page in the same tab. The BFF never builds the URL, and `?code=` is left off because Cvent's link takes none.

For an event with LFX registration, the register page and its API take every key this page does (#8001). A page slug is lowercased there. A key with capitals or `_` keeps its case when the event service serves it as written, or could not be asked about it as an LFX event ID, and the warehouse is never searched with it.

## Discount codes

A share link may carry `?code=`. The page never shows or logs it: it only passes it to the register and sign-in links. The code is removed from the address bar before analytics load, redacted from telemetry (`credential-redaction.utils.ts`, mirrored in `otel.mjs`) and a page request that carries it is answered with `Referrer-Policy: strict-origin`. Links that carry it are masked from session replay.

## Link previews and Share

A served event's server render writes `description`, the canonical link, Open Graph and Twitter tags and a schema.org `Event` JSON-LD block (#7940). The canonical URL is `environment.urls.home` plus `/events/{slug}`, with no query; `{slug}` is the event's website slug when the event service sends one (`preferred_slug`), however the page was visited (#8000). Only public facts are written: name, date and city line, dates, location and URL, plus `share_image_url` as the image, else `cover_url`, else the default LFX card at `/images/event-card-default.png`, exported from the SVG beside it (#8006). Nothing about a code, a company or a viewer goes in. A page that is not served gets `noindex` and none of these tags.

"Share this event" opens the share sheet on a touch device and copies the canonical URL elsewhere. It never carries `?code=`.

## Signed-in states

For a signed-in visitor who is not impersonating, the browser adds (#7939):

| Piece                              | Read                                                        | Flag that gates the read       |
| ---------------------------------- | ----------------------------------------------------------- | ------------------------------ |
| Ticket card, cancel and colleagues | `GET /api/events/:slug/register/setup` (`registered` state) | `event-registration`           |
| Wallet button                      | `GET /api/events/:slug/my-pass`                             | `event-wallet-pass`            |
| Company code row                   | `GET /api/events/company-codes/mine`                        | `event-company-codes`          |
| Discounted price                   | `POST /api/events/:slug/register/discount-check`            | `event-registration-discounts` |

A read that does not answer leaves its piece out. The code row also needs the setup read to return a form that takes codes (`event-registration` and `event-registration-discounts`), and is left out when the visitor came with a share link's `?code=`. An event registered on Cvent asks none of them. The server render and the signed-out page are unchanged. The code itself is never written into the page: Register does a full page load to the path the read returns. An impersonated session sees the event with no Register, cancel or code.
