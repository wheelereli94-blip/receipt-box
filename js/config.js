// Settings for this tool's extras, all in one place. Same shape in every free BY5 tool.
// - analytics: anonymous usage stats sent to PostHog (see js/track.js). The key below is PostHog's
//   public client-side project key, which is meant to sit in front-end code. Set key to '' to turn
//   stats off everywhere, or change host/key to send them to another PostHog project.
// - ads: an empty, hidden sponsor slot below results. Set enabled: true only once an ad or sponsor
//   card is ready to drop into <aside id="sponsor-slot"> (and update privacy.html and the Play
//   Data safety form first). No ad network code is loaded today.
// - onboarding: the three steps on the "How it works" panel.
// - by5CtaText: the wording of the BY5 note after results (see js/cta.js). BY5 does not include this
//   tool inside its app yet, so do not say "Get this free in BY5" until it does. Keep the same text
//   in index.html (#by5-cta-text) so the page reads the same before the script runs.

export const CONFIG = {
  app: 'receipt-box',
  // BY5 free tries server (by5-tools-api/free-tries). '' = off: people need their own key.
  freeTriesUrl: 'https://by5-free-tries.eli-4c5.workers.dev',
  appName: "Receipt Box",
  version: '1.1.0',
  url: 'https://receipt-box.eli-4c5.workers.dev/',
  analytics: {
    host: 'https://us.i.posthog.com',
    key: 'phc_vw5Kr6upsKuYpKASdLhazjaT5trsWjWCBMFCuCWiPPxC',
  },
  ads: { enabled: false },
  by5CtaText: 'Self-employed or run a service business? BY5 is free to start: scheduling, quotes, invoices and more.',
  onboarding: {
    steps: [
      "Snap a receipt, pick a photo or type one in. Log work trips on the Mileage tab.",
      "Tap Read with AI to fill in the store, date and total from the photo. You get 5 free AI tries a day.",
      "At tax time, open Totals to download CSV files, print a summary or share it with your tax pro.",
    ],
    keyNote: "Optional: add one for more than 5 AI reads a day.",
    buttonClass: 'btn small',
  },
};
