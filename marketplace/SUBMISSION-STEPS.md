# From account to publication in Partner Center

Status: 25 December 2026. Steps come from Microsoft's current pages (codes in `README.md`, section 4). I could not sign in, so screen texts may differ. **None of these steps has been done.** They can only be done by people of the publishing company.

## 1. Order and waiting times

| Phase | Who | Waiting time | Source |
|---|---|---|---|
| 0. Rights and publisher decision | Sponsor, lawyer | Unknown | - |
| 1. Account and verification | Global Administrator of the company | Usually three to five business days, some checks longer | [VER] |
| 2. Preparation and lab tests | Team | Depends on the test tenant and Azure subscription | - |
| 3. Offer draft in Partner Center | Offer owner | - | [GUI] |
| 4. Review by Microsoft | Microsoft | Microsoft's own pages say 24 hours for SPFx validation, three to five working days for a review, and four to six weeks in total, often with several submissions. **Plan six weeks** | [SUB][GUI] |
| 5. Visible in the store | Microsoft | Usually within one hour after certification | [SUB] |

**Start phase 0 and 1 now.** They need no finished product and nobody in the team can speed them up.

## 2. Phase 0: decisions that cannot be repaired later

- [ ] **Written rights** to publish a product rebuilt from the sample. With the publisher account you confirm to Microsoft that you have all consents (Publisher Agreement 8.0, section 6(d)). *No submission without this.*
- [ ] **Publisher.** The offer cannot move to another publisher later [GUI].
- [ ] **`{API_NAME}`**, name of the Entra app at each customer. Fixed from the first submission. The working value in `app/src/product.json` contains the working name, so it must be replaced **before** the first submission.
- [ ] **Free functions.** Existing users keep what they received free (policy 1100.8). Decide what is free forever.
- [x] **E-mail permission** in the first release: yes (D12, replaces the decision of 27 December 2026).
- [ ] **Azure permission** (Resource Manager) in the Marketplace package: decide whether Microsoft's reviewers should see it. See `04-permission-justifications.md`, section 1.
- [ ] **Own terms or Standard Contract.** The Standard Contract cannot be reversed [GUI].
- [ ] **Question to Microsoft partner support.** Text:
  > We plan a free SharePoint Framework solution. An optional AI function needs an API that the customer's administrator installs in the customer's own Azure subscription and registers in the customer's own Entra tenant after deploying the solution. The package contains a webApiPermissionRequest for this API by its fixed display name. (1) Does this satisfy policy 1170.2, although the API does not exist when the package is deployed? (2) Is a link from the solution's admin screen to an Azure template, with the resources and costs disclosed in the listing, acceptable for this offer type? (3) How should we provide test access when the Azure portal step requires multifactor authentication?

## 3. Phase 1: account

1. Check whether an account exists: Partner Center, **Settings > Account settings > Programs**, and **Organization profile > Identifiers > Publisher**. Reuse it if it belongs to the right company [ENR].
2. Prepare: legal name and address exactly as in the register, country, registration number, domain ownership documents, primary contact with a business e-mail address, customer-facing publisher name, and a person who may accept contracts [ENR][VER].
3. New company: a Global Administrator starts the enrolment for **Microsoft 365 and Copilot**; this includes the Microsoft AI Cloud Partner Program [ENR][ACC]. **Check the country twice:** it cannot be changed later [ENR].
4. Existing partner: **Account settings > Programs > Microsoft 365 and Copilot > Get started**. Choose the **location** Partner ID, not the global one [ENR][ACC].
5. Read and accept the agreements. A lawyer should read the Publisher Agreement 8.0 first, above all sections 4(c), 6, 7 and 9(d) and Addendum A section 8 on AI.
6. Finish verification. Only the primary contact receives the e-mails [VER]. Watch that mailbox daily.
7. Give two people the Owner or Manager role for the publisher. Enter technical support contacts with e-mail and phone.
8. Write the location Partner ID into `mpnId`.

No enrolment fee was found on these pages. Treat this as Unverified until the form is open.

## 4. Phase 2: gates before the first submission

| # | Gate | Proof | Owner | Today |
|---|---|---|---|---|
| 1 | Rights in writing | Signed document | Sponsor | Open |
| 2 | L1 to L9 passed | Test report from a real tenant and subscription | qa1, az, spfx | Not run |
| 3 | ST-1 to ST-10 passed | Security report | sec, qa1 | Not run |
| 4 | Dated Azure cost estimate online | `{COST_ESTIMATE_URL}` | az | Open |
| 5 | Five public pages online, also from a private window | Link check | doc, sponsor | Drafts only |
| 6 | Legal review of privacy, terms, support | Approval by the lawyer | Sponsor | Open |
| 7 | Release files online on a host that cannot be overwritten, signed | Hash check from the app | ops, sec | Open |
| 8 | Review environment runs | Sections 3 and 4 of the notes passed there | rdy | Open |
| 9 | Rules in section 7 of the notes checked | Checklist | qa2 | Open |
| 10 | Dependency audit and license list | Report for this exact build | aut, sec | Open |
| 11 | Final screenshots, icons, video | Files | ux, rdy | Plan only |
| 12 | No blank or default text left in the package | Search result, zero hits | tl | Open |

If gate 2 fails only for AI, the sponsor may decide to launch the helpdesk without AI. The listing changes for this are in `01-listing.md`, section 3.

## 5. Phase 3: create the offer

Reserve the name only when submission is less than three months away; the reservation expires then [RES].

| Page | Entry | Watch out |
|---|---|---|
| **Marketplace offers > Microsoft 365 and Copilot > New offer** | **SharePoint solution** | If the tab is missing, the account is not in the program [GUI] |
| Name | `{PRODUCT}`, "Check availability"; choose the publisher | Publisher is final. Name as in the package |
| Product setup: Apple store | No | - |
| Product setup: Microsoft Entra ID or single sign-on | **Yes** | The app uses the Entra sign-in of the user |
| Product setup: additional purchases | **Yes** with AI, no without | Policy 1100.1. The store then shows "Additional purchase might be required" [SUB] |
| Product setup: lead management | Optional. Recommendation: leave empty at first | Every lead is personal data |
| Packages | The `.sppkg` from the release build | The version equals the form. Status must be "Complete" |
| Properties: categories | IT/admin; Workflow & Process Management | Two, not three |
| Properties: industry | None | - |
| Properties: legal | `{TERMS_URL}` as EULA link, or Standard Contract | See phase 0 |
| Properties: links | `{PRIVACY_URL}`, `{SUPPORT_URL}` | https, no sign-in, no e-mail address |
| Marketplace listings: language | English (United States) only | Must match `supportedLocales` |
| Marketplace listings: text | Summary, `listing-description.html`, keywords | There is no preview [PRE]. Open the HTML file in a browser first |
| Marketplace listings: images | Logo 300 x 300; five screenshots; video link | See `02-screenshot-plan.md` |
| Availability | As soon as possible | The schedule cannot be changed after first publication [GUI] |
| Additional certification info | PDF with parts A to D | Kept for later submissions |
| Notes for certification | Section 1 of `03-certification-notes.md`, plus the test accounts | **Passwords only here** |
| Cryptography question | Section 4 of `04-permission-justifications.md` | Policy 1100.6. The place in the form was not visible |

Save the draft on every page. Then two people compare listing, package and test report before **Review and publish**.

## 6. Phase 4: during the review

1. Freeze the review environment. Check it daily. Keep the AI budget available.
2. Watch the status: Pre-processing, Certification, Published, or **Attention needed** with "View report" [SUB]. Messages go to the account owner and the Action Center [FAQ].
3. After a rejection: list every point, fix all, test again, raise the version, install the new package in the review environment first, answer each point in the notes, resubmit.
4. Never change the listing to hide a failed function without changing the package.

**Most likely questions (my judgement):** the pending API permission; how to test AI without the Azure portal; the product name; links or blanks.

## 7. Phase 5: after publication

| When | What |
|---|---|
| Day 1 | Get the app from the public listing in a clean tenant. Check texts, links, images, installation. Record the listing link in `app/src/product.json` |
| First weeks | Answer support and reviews. Start **Publisher Attestation**; the program is optional [SUB] |
| Always | Keep test accounts, links, contacts and review environment working. Microsoft tests listed SharePoint apps every day, and can remove an app that fails or whose publisher does not answer [AFT] |
| Every app update | New version, **same solution ID**, full review again. Install in the review environment first. **Do not schedule a future date:** the current app would be unpublished until then [FAQ] |
| Azure files only | No new review for a change to a web service [FAQ]. New files, new `release.json`. Whether this rule covers files installed at the customer is **Inferred**; ask partner support. If the listing or the installed resources change, submit again |
| New permission | Needs a new package, a justification and a new approval at each customer |
| Security problem | Fix, signed notice in `release.json`, message on the support page, notify Microsoft (Publisher Agreement 7(d); policy 100.11) |
| End of the product | **Product overview > Stop selling**, then inform customers. Installed copies stay with them [AFT] |

Customers do not get app updates automatically. The app catalog administrator updates the app; the store has no version check, so our app shows its own notice [AFT].

## 8. What the team cannot do here

Sign in to Partner Center, accept agreements, verify the company, publish pages, deploy to Azure, install in a tenant, or submit. All of these need the sponsor, the sponsor's accounts and written approval.
