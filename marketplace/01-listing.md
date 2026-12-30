# Listing text

Status: ready to paste after the blanks are filled. Source codes such as [POL] are explained in `README.md`, section 4. The listing uses American spelling, because its language is en-US.

**Rule for changes.** The listing may promise only what the submitted package does (policy 100.12). Before each submission, qa1 compares every line with the test results. A feature that failed is removed from the listing, not explained away.

## 1. Name

**Rules (Confirmed)**
- At most 50 characters, 30 recommended [LST]. The same or nearly the same name in the package [GUI].
- No words that name SharePoint or Teams features. Microsoft's list includes Help, List, Page, Files, Chat, Activity, Apps and SharePoint [CHK]. No Microsoft product names. No "free" or "sale" [LST].
- A common word needs a distinctive name beside it [CHK].
- The two rules on brand names conflict: the SPFx checklist asks for the company name with common words, but policy 1100.7 forbids a brand or service name in the title unless the offer targets larger organisations [POL][FAQ].

**Options.** `{BRAND}` = a brand or company name the sponsor owns.

| # | Name | Length | For | Against |
|---|---|---|---|---|
| **A** | `IT Service Desk for {BRAND}` | 20 + brand | Microsoft's own pattern "function for brand" [LST]; clear in search | Needs the "larger organisations" declaration |
| B | `{BRAND} Service Desk` | 13 + brand | Short; matches the pattern in the SPFx checklist ("Contoso Orders") | Same declaration; less clear that it is for IT |
| C | `Answerlane IT Service Desk` | 26 | Example of an invented product name; independent of the company | One web search found no product with this name. That is **not** a trademark check |
| D | `IT Support Tickets and Answers` | 30 | No brand at all, so no declaration | Common words only; the checklist asks for a company name |

**Recommendation: A**, after a trademark check by a lawyer and "Check availability" in Partner Center. Avoid "Help Desk" and "Helpdesk": existing listings use them, but "Help" is on Microsoft's list, and a rejection for the name costs a full review round (Inferred). The working name in the code, "Helpdesk Hub", is for development only: it contains "Help" and is close to an existing listing. Also avoid names close to existing products in this category (see `01-discovery/04-market-research.md` in the archive folder, section 3).

**Consequence the sponsor should know.** Options A and B need the statement in `03-certification-notes.md`, section 1, that the app targets larger organisations. Such an app does **not** appear on the Marketplace home pages; it is found by search and by our own links [FAQ]. For a product that an administrator must install, I consider this acceptable.

**Three names, do not mix them**

| Name | Can it change? |
|---|---|
| `{PRODUCT}`: listing and package title | Yes, with a new submission |
| `{API_NAME}`: Entra app in the customer's tenant, named in the package's permission request | **No.** Existing customers have an app with the old name |
| Publisher of the offer | **No.** Fixed when the offer is created [GUI] |

## 2. Summary

Limit 100 characters, 70 recommended, most important words first [LST][POL 100.1.2].

| Use | Text | Length |
|---|---|---|
| **Launch with AI** | IT tickets and knowledge in your SharePoint, with optional AI in your own Azure | 79 |
| Launch without AI | IT support tickets and approved answers, in your own SharePoint | 63 |

## 3. Description

Paste `listing-description.html`. It has about 490 words and 3,600 characters including tags; Microsoft's page names both 4,000 and 10,000 as the limit, so it fits either [LST].

| Must be in the description | Rule | Where it is |
|---|---|---|
| Audience, value, supported Microsoft products, prerequisites | 100.1.3 | First paragraphs, "You need" |
| Component types in the package | 1170.1 | "In the package" |
| Extra charges and other services, with links to get them | 100.4, 1100.1, [PRE] | "Cost and optional AI" |
| Limits, before the customer installs | 100.1.3 | "Limits" |
| Software that is installed outside SharePoint | 100.11 | "Cost and optional AI" |
| No advertising, competitors, partner programs or other marketplaces | 100.1.3, 100.4, 100.7, 1170.4 | Not present; keep it so |

- **Limits.** Seven of the eight limits in the architecture (section 2) are used word for word, in American spelling. "Installations of earlier versions are not converted" is left out, because the public listing has no earlier version. It stays in the documentation.
- **If the launch is without AI,** remove: the "Optional" bullet; the paragraph "Cost and optional AI"; the sentence about Azure in "Your data"; the AI limits; the last line about AI answers. In the package, remove the request for `{API_NAME}`. In Partner Center, do not tick "additional purchases".
- **Cost link.** It must lead to a page with a date, assumptions, region and currency. No figure exists today. Do not submit with this blank, and do not replace it with a guess.

## 4. Categories, industry, keywords

| Field | Entry | Reason |
|---|---|---|
| Category 1 | IT/admin | Exact value in the package schema [SCH]; Partner Center may word it differently (Unverified) |
| Category 2 | Workflow & Process Management | Ticket flow and approvals |
| Industry | None | "If your product isn't specific to an industry, don't select one" [GUI] |

Policy 100.2.1 allows two categories, the submission guide three [POL][GUI]. **Use two.** In the store the app always appears under SharePoint [AFT].

**Keywords** (optional field; policy 100.2.2: relevant, no competitor names, no category or title words). In order of priority, because the number of fields was not visible without an account:
1. ticketing 2. knowledge base 3. employee support 4. SLA 5. self-service 6. AI answers *(only with AI)*

Remove any keyword that repeats a word of the final title.

## 5. Package metadata

For `app/src/product.json` and `app/config/package-solution.json` (owner tl). Field names were checked in the schema of version 1.24.2 [SCH]. Locale, categories and isolation were already set there when I looked on 25 December.

```json
"solution": {
  "title": "{PRODUCT}",
  "supportedLocales": ["en-US"],
  "skipFeatureDeployment": true,
  "isDomainIsolated": false,
  "developer": {
    "name": "{PUBLISHER}",
    "websiteUrl": "{WEBSITE_URL}",
    "privacyUrl": "{PRIVACY_URL}",
    "termsOfUseUrl": "{TERMS_URL}",
    "mpnId": "{PARTNER_ID}"
  },
  "metadata": {
    "shortDescription": { "default": "<summary from section 2>" },
    "longDescription": { "default": "<content of listing-description.html>" },
    "screenshotPaths": ["<up to five, see 02-screenshot-plan.md>"],
    "videoUrl": "{VIDEO_URL}",
    "categories": ["IT/admin", "Workflow & Process Management"]
  }
}
```

- `isDomainIsolated`: the schema calls it deprecated and ignored, but policy 1170 still asks for `false`. Keep it.
- `{PUBLISHER}` must be the same or nearly the same as the publisher name in Partner Center [GUI].
- `solution.name` must be a readable name in the same pattern as the title [CHK].
- `solution.id` never changes after the first submission. `solution.version` has four parts and matches the form [FAQ].

**Web part texts**

| Field | Text |
|---|---|
| Web part title | `{PRODUCT}` |
| Web part description | Create and follow IT support tickets, search approved knowledge articles and manage the support queue. |
| Library component description | Lets other SharePoint Framework solutions in your tenant create tickets, read the user's own tickets and search knowledge. |
| Release notes, first version | First release. |

**Contact inside the app.** An app that targets larger organisations must have an e-mail contact or website link in its interface (policy 1100.5). The app needs a visible "Support" link to `{SUPPORT_URL}`, taken from `app/src/product.json`.
