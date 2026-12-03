# SL Marketplace Enhancer

[![Firefox Add-ons version](https://img.shields.io/amo/v/sl-marketplace-enhancer.svg?label=Firefox%20Add-ons)](https://addons.mozilla.org/en-US/firefox/addon/sl-marketplace-enhancer/) [![Chrome Web Store version](https://img.shields.io/chrome-web-store/v/kpakiohanmcbpimlnahedhbggapnbnph?label=Chrome%20Web%20Store)](https://chromewebstore.google.com/detail/sl-marketplace-enhancer/kpakiohanmcbpimlnahedhbggapnbnph) [![Microsoft Edge Add-ons version](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fmicrosoftedge.microsoft.com%2Faddons%2Fgetproductdetailsbycrxid%2Figilingjcjfjfejpihidhhlfalmknbdd&query=%24.version&label=Edge%20Add-ons)](https://microsoftedge.microsoft.com/addons/detail/sl-marketplace-enhancer/igilingjcjfjfejpihidhhlfalmknbdd)

Customize how you browse the Second Life Marketplace in Firefox, Chrome, or Edge. Each badge links to the version currently available in that store.

## Features

- See product tags and estimated listing dates on product pages, and dates on search and store cards. Dates come from the listing image and can change when a merchant replaces it.
- Click the main photo on a product page to open a larger preview. Enable this in **Products**, where you can also turn off **Show Related Items**.
- Save search filters for Copy, Modify, Transfer, limited quantities, and demos. You can also hide featured items on the homepage and in search results.
- Enable blocking in **Stores** to hide selected stores from discovery pages and Related Items. Right-click a store or product link to block its store, or paste a Marketplace store URL into the popup. Review or remove entries in **Stores**. On a blocked store or product page, choose **Show once** or **Unblock store**. Favorites remain accessible.

The blocked list stays in your browser profile. Pausing blocking keeps the list for later. When a visible card omits its seller, the extension can look up the seller on the public listing.

## Build

Install Node.js 24.15 or later in the 24.x series, or Node.js 26+, with npm. From the project directory, run

```sh
npm ci
npm run package
```

The build writes two ZIPs to `artifacts/` and unpacked extensions to `dist/firefox/` and `dist/chromium/`. Chrome and Edge share the Chromium build.

To test locally, load `dist/firefox/manifest.json` using **Load Temporary Add-on** in Firefox’s `about:debugging`. For Chrome or Edge, open the extensions page, enable **Developer mode**, choose **Load unpacked**, and select `dist/chromium/`.

## Checks

Run `npm run check` and `npm test` before opening a pull request. CI also loads the packaged Manifest V3 extension in Chrome for Testing.

## License

[MIT](LICENSE)
