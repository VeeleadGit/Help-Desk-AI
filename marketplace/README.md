# Marketplace pack: index, blanks and open points

Owner: Marketplace readiness lead (rdy). Date: 25 December 2026. Status: **prepared for submission, not submitted.** Nobody has signed in to Partner Center, and nothing here has been tested in a Microsoft 365 tenant or in Azure.

| File | Use |
|---|---|
| `SUBMISSION-STEPS.md` | From account to publication, step by step. **Start here** |
| `01-listing.md` | Name options, summary, categories, keywords, package metadata |
| `listing-description.html` | Description to paste into Partner Center and the package |
| `02-screenshot-plan.md` | Screenshots, icons, video |
| `03-certification-notes.md` | Text and instructions for Microsoft's reviewers |
| `04-permission-justifications.md` | Why each permission is needed; the cryptography answer |
| `05-privacy-DRAFT.md`, `06-terms-DRAFT.md`, `07-support-DRAFT.md` | Texts for the public pages. **Drafts for legal review, not legal advice** |

## 1. Blanks to fill

Nothing about the company was invented. Every blank is written `{LIKE_THIS}`. Find what is left with `grep -rnoE '\{[A-Z][A-Z0-9_]+\}' .` in this folder. In the code, the same values are set in one place, `app/src/product.json`; `npm run sync-product` copies them into the package settings (prepared by tl).

| Blank | Meaning | Who supplies it |
|---|---|---|
| `{PRODUCT}`, `{BRAND}` | Final marketplace name; brand or company name inside it. The code uses the working name "Helpdesk Hub", which must not be submitted: see `01-listing.md`, section 1 | Sponsor |
| `{API_NAME}` | Name of the customer's Entra app, such as "`{PRODUCT}` AI API". **Can never change after the first submission** | Sponsor, tl |
| `{PUBLISHER}` | Publisher name that customers see in Partner Center | Sponsor |
| `{PUBLISHER_LEGAL_NAME}`, `{PUBLISHER_ADDRESS}`, `{COUNTRY}` | Registered company details | Sponsor |
| `{PARTNER_ID}` | Location Partner ID for the package field `mpnId` | Partner Center account owner |
| `{WEBSITE_URL}`, `{PRIVACY_URL}`, `{TERMS_URL}`, `{SUPPORT_URL}`, `{DOCS_URL}` | Public https pages that need no sign-in | Sponsor, doc |
| `{RELEASE_HOST}` | Host of the signed release files | ops |
| `{PRIVACY_CONTACT}`, `{SECURITY_CONTACT}`, `{SUPPORT_CONTACT}` | Monitored contact routes. Not one person's mailbox | Sponsor |
| `{SUPPORT_HOURS}`, `{RESPONSE_TARGET}` | Only what the company can really keep | Sponsor |
| `{COST_ESTIMATE_URL}` | Page with a dated Azure cost estimate. **No figure exists yet** | az |
| `{EFFECTIVE_DATE}`, `{GOVERNING_LAW}`, `{LIABILITY_TEXT}`, `{TRANSFER_TEXT}`, `{LEGAL_BASIS}`, `{DPO_OR_NONE}`, `{HOST_LOG_DAYS}`, `{SUPPORT_RETENTION}`, `{HOST_PROVIDER}` | Legal and data protection details | Lawyer, sponsor |
| `{VERSION}` | Four-part package version, the same in package and form | tl |
| `{REVIEW_SITE}`, `{REVIEW_PLAIN_SITE}`, `{VIDEO_URL}` | Review environment and video | rdy, ops |

Passwords for reviewers are typed **only** into Partner Center. They never go into this folder, the PDF or the code.

## 2. Findings from today's check of Microsoft's pages

| # | Finding | Effect |
|---|---|---|
| 1 | The language field that the design left open is `solution.supportedLocales`, in the form `en-US` [SCH]. A package without it is not accepted [FAQ]. **Confirmed** | tl sets it |
| 2 | The package schema requires all five developer values, **including `mpnId`**. The checklist page writes `termOfUseUrl`; the real name is `termsOfUseUrl` [SCH][CHK]. **Confirmed** | tl sets them |
| 3 | A brand name in the title is allowed only if the offer targets larger organisations. If we declare that, the app is **not shown on the Marketplace home pages**, only in search [FAQ]. **Confirmed** | Sponsor should know; see `01-listing.md` |
| 4 | A reserved name expires **three months** after reservation without a submission [RES]. **Confirmed** | Reserve late, not today |
| 5 | Every account that installs in the Azure portal must pass multifactor authentication, and exclusions no longer apply [MFA]. **Confirmed.** A reviewer therefore cannot do the Azure step with a password alone (Inferred) | The Azure step is shown by PDF and video; its result is ready in the review tenant |
| 6 | When an administrator clicks "Install" or "Check for updates", our release host receives a web request, including an IP address (Inferred, normal web behaviour). "Nothing is sent to the publisher" is too broad for a legal text | The privacy draft says this exactly. sec and arch informed |
| 7 | Microsoft's pages now call Azure AI Search "**Foundry IQ (Azure AI Search)**" [IQ]. **Confirmed** | Listing uses both names |
| 8 | If an **update** is scheduled for a future date, the existing app is unpublished until then [FAQ]. Written for Office add-ins; assume it applies | Never schedule an update |

## 3. What still blocks submission

1. **Written rights** to sell a product rebuilt from the sample (sponsor).
2. Publisher decision, Partner Center enrolment and verification (sponsor).
3. Tests L1 to L9 and ST-1 to ST-10 in a real tenant and Azure subscription. None has run.
4. Dated Azure cost estimate (az). The listing must not be submitted with a blank.
5. Final name, the five public pages online, legal review of the three drafts.
6. Permanent review environment, and final screenshots taken from the real app.
7. One question to Microsoft partner support: does an API that the customer creates later satisfy policy 1170.2? Text in `SUBMISSION-STEPS.md`, step 2.

## 4. Sources

Read 25 December 2026. "ms" = `https://learn.microsoft.com/en-us/`; "pc" = ms`partner-center/marketplace-offers/`; "sp" = ms`sharepoint/dev/spfx/`.
[POL] Certification policies: ms`legal/marketplace/certification-policies` · [CHK] sp`publish-to-marketplace-checklist` · [AFT] sp`publish-to-marketplace-after-publishing` · [SFQ] sp`publish-to-marketplace-faq` · [SCH] Schema inside npm package `@microsoft/spfx-heft-plugins` 1.24.2, also at `https://developer.microsoft.com/json-schemas/spfx-build/package-solution.schema.json` · [GUI] pc`add-in-submission-guide` · [PRE] pc`checklist` · [FAQ] pc`appsource-submission-faq` · [SUB] pc`submit-to-appsource-via-partner-center` · [LST] pc`create-effective-office-store-listings` · [IMG] pc`craft-effective-appsource-store-images` · [RES] pc`reserve-solution-name` · [ACC] pc`open-a-developer-account` · [STD] pc`standard-contract` · [ENR] ms`partner-center/account-settings/create-account` · [VER] ms`partner-center/enroll/understand-the-verification-process` · [MFA] ms`entra/identity/authentication/concept-mandatory-multifactor-authentication` · [IQ] ms`azure/search/search-sku-manage-costs` · [API] ms`sharepoint/api-access`, sp`use-aadhttpclient` · [PRM] ms`graph/permissions-reference` · [PRV] ms`azure/foundry/responsible-ai/openai/data-privacy` · [AZS] ms`azure/cost-management-billing/manage/create-subscription`
