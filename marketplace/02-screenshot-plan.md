# Screenshots, icons and video

Status: plan. No final image exists, because final screenshots need the real app in a SharePoint tenant.

## 1. Rules

| Topic | Rule | Source |
|---|---|---|
| Number | At least one is required. The package takes up to five. The Partner Center maximum was not visible without an account (Unverified), so we plan five | [PRE][SCH] |
| Size | The policy says 1280 x 720 PNG. The image guide asks for at least one of 1366 x 768 and at most 1,024 KB. **Make both sizes** and use what the form accepts | 100.3, [IMG] |
| Content | Current and accurate, one message per image, short caption, no unrelated interface or empty areas | 100.3, [IMG] |
| People and data | Invented people only; no client data, no real e-mail address | 100.6, [IMG] |
| Text | No advertising, competitors, prices or partner badges | 100.1.3, 100.7, [CHK] |

## 2. The five images

Show only features that passed the tests for the submitted version.

| # | Screen and state | Caption | Point it proves |
|---|---|---|---|
| 1 | Employee home: search box, two articles, "Create ticket", own open tickets | Find an answer or ask IT for support in one place | What the product is |
| 2 | Agent queue with status, priority and due state; one overdue, one at risk | See which ticket needs you first | Daily work |
| 3 | Ticket detail: conversation, internal note clearly marked, due date | Work with the requester, keep notes private | Depth |
| 4 | Assistant answer with two sources, "Create ticket", notice that answers can be wrong | Optional AI: answers from your approved articles, with sources | AI value and honesty |
| 5 | Admin, "AI and Azure": the steps, what will be installed, cost and data notice | Install the AI in your own Azure subscription | Main difference |

Spare: supervisor dashboard; article approval. **Launch without AI:** use the two spares instead of 4 and 5.

## 3. How to take them

1. Install the exact package that will be submitted on a site in the review tenant. Enter sample data by hand (`contoso.com`, invented names); the app has no demo data function.
2. Set ticket dates so that due states look natural. Put no question text on screen that looks like a real case.
3. Browser at 100% zoom, light theme, window 1280 x 720, then 1366 x 768. Crop to the app; keep only enough SharePoint frame to show where it runs.
4. Add the caption in a strip outside the interface. Never cover content.
5. Check: no tenant address, account photo, browser tab, real ID or subscription number visible. Image 5 needs special care.
6. Alternative text for each image is written for our own product page.

Images from the local demo in `/home/user/helpdesk-ai/demo` are useful as **drafts** for wording and layout. Do not submit them: they show an in-memory copy, not the installed product.

## 4. Icons

| Item | Size | Needed for | Status |
|---|---|---|---|
| Listing logo | PNG, 216 to 350 pixels square; make 300 | Partner Center, policy 100.3 | Missing, needs the final name |
| Small listing logo | 48 pixels square, optional | Search results | Missing |
| Web part icon | 64 x 64, transparent | SharePoint, recommended [CHK] | Missing |
| Full-page image | 193 x 158 | Single-part app page, recommended [CHK] | Missing |
| Teams icons | 192 x 192 colour, 32 x 32 outline | Teams tab [CHK] | The new solution holds default SPFx images; replace |

One symbol for all sizes. It shows the purpose, not a company logo [LST], and it is not taken from the sample.

## 5. Video (60 to 90 seconds)

Hosted on YouTube or Vimeo, public, with a direct link, not a playlist or short address (100.3). It also serves as the functional demonstration that policy 1170.5 accepts.

| Seconds | Shown | Spoken text |
|---|---|---|
| 0-10 | Employee home | "Your employees find answers and ask for support inside Microsoft 365." |
| 10-25 | Search, article, new ticket | "Search approved articles. Not solved? Create a ticket." |
| 25-45 | Agent queue, reply, due date | "Agents see what is due next, reply, and keep internal notes private." |
| 45-60 | Approve an article | "Supervisors approve knowledge before anyone sees it." |
| 60-80 | AI answer with sources, then the Azure section | "AI is optional. It runs in your own Azure subscription, shows its sources, and can be wrong, so check the answer. Azure costs are billed to you." |
| 80-90 | Support link | "Installation steps are in the documentation." |

**A second, longer video for reviewers only** records the full Azure installation, because a reviewer cannot do it with a test account (see `03-certification-notes.md`, section 2). Hide subscription and tenant numbers. Add subtitles to both videos.
