// Settings for this tool's extras, all in one place. Same shape in every free BY5 tool.
// - analytics: anonymous usage stats sent to PostHog (see js/track.js). The key below is PostHog's
//   public client-side project key, which is meant to sit in front-end code. Set key to '' to turn
//   stats off everywhere, or change host/key to send them to another PostHog project.
// - ads: an empty, hidden sponsor slot below results. Set enabled: true only once an ad or sponsor
//   card is ready to drop into <aside id="sponsor-slot"> (and update privacy.html and the Play
//   Data safety form first). No ad network code is loaded today.
// - onboarding: the three steps on the first-run "How it works" card.

export const CONFIG = {
  app: 'receipt-box',
  appName: "Receipt Box",
  version: '1.1.0',
  url: 'https://wheelereli94-blip.github.io/receipt-box/',
  analytics: {
    host: 'https://us.i.posthog.com',
    key: 'phc_vw5Kr6upsKuYpKASdLhazjaT5trsWjWCBMFCuCWiPPxC',
  },
  ads: { enabled: false },
  onboarding: {
    steps: [
      "Snap a receipt, pick a photo or type one in. Log work trips on the Mileage tab.",
      "Optional: add your own free Gemini key in Settings and receipt photos fill in the store, date and total for you.",
      "At tax time, open Totals to download CSV files, print a summary or share it with your tax pro.",
    ],
    keyNote: "Optional: you can type receipts in without one.",
    buttonClass: 'btn small',
  },
};
