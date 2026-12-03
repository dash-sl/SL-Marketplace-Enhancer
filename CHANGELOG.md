# Changelog

## 1.0.8

Version 1.0.8 updates SL Marketplace Enhancer for the current Second Life Marketplace layout. Since 1.0.7 (2024), the extension has gained three browsing options and fixes for listing dates and saved searches.

### New browsing options

- **Block stores.** Turn on **Stores → Enable store blocking**, then right-click a store or product link and choose **Block this store**. You can also paste a store URL into the popup. Matching results disappear from search, categories, the homepage, the store directory, and Related Items. The remaining cards close the gaps. Favorites stay visible.
- **Manage blocked stores.** Review or remove entries in **Stores**. Pausing blocking keeps the list in your browser profile. If you follow a direct link to a blocked store or product, **Show once** opens it for that visit and **Unblock store** removes it from the list.
- **Enlarge product photos.** Enable **Products → Click the main image to enlarge**, then click the main photo on a product page. The preview loads the original image when available. Press Escape to return to the listing.
- **Hide Related Items.** Turn off **Products → Show Related Items** to hide the whole section on product pages. Related Items are shown by default. Image previews and store blocking are both off by default.

### Marketplace compatibility fixes

- Estimated listing dates appear on the current search and category cards, on store listings, and on cards added after the page loads. The estimate comes from the listing image and can change when a merchant replaces it.
- Product dates and tags update on the open page when you change their settings. The **Hide Featured Items** setting works with the current homepage and search layouts.
- Saved Copy, Modify, Transfer, Hide limited quantities, and Hide demos filters apply when you follow a search link, submit a search, or open a search URL directly. Filters already specified in the URL take precedence. Store searches keep their own filters.

### Browser builds

Firefox has its own package. Chrome and Edge share a Manifest V3 package. This first GitHub release includes both browser builds and a ZIP of the corresponding source.
