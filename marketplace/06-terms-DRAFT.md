# DRAFT for legal review: terms of use for {PRODUCT}

> **Not published. Not legal advice.** A lawyer must review and complete it for {COUNTRY}. `{LIABILITY_TEXT}` and `{GOVERNING_LAW}` are left blank on purpose.

## A. First decision: own terms or Microsoft's Standard Contract

| | Own terms (this draft) | Microsoft's Standard Contract |
|---|---|---|
| For | Fits a free app, the customer-run Azure part and the AI limits | No drafting; some customers know it |
| Against | Needs a lawyer | Cannot be reversed after publication [GUI]. Microsoft's page on the contract does not list SharePoint solutions among its offer types, although the submission guide shows the checkbox [STD][GUI] |

**Recommendation:** own terms. If we provide none, the Standard Contract applies automatically (Publisher Agreement 8.0, section 3(d)). In both cases the package still needs `{TERMS_URL}` [SCH].

## B. Draft text

**Terms of use for {PRODUCT}**
Between {PUBLISHER_LEGAL_NAME}, {PUBLISHER_ADDRESS} ("we") and the organization that installs the app ("you"). Effective: {EFFECTIVE_DATE}.

1. **What you get.** A SharePoint Framework solution for ticket handling and knowledge articles, and optional installation files for an AI service in your own Azure subscription.
2. **License.** You may install and use the app in your own Microsoft 365 tenant for your internal purposes, free of charge, for as long as these terms apply. The license is not exclusive and cannot be transferred. You may not resell the app or remove notices. Open-source parts keep their own licenses; a list is in the documentation.
3. **Price.** The app is free. Functions that you received free of charge stay free for you when we add paid functions later.
4. **Your Azure costs.** AI needs an Azure subscription. You order and pay for it at Microsoft. Costs depend on your settings and use, and can also arise without use. Estimates are not a price promise. A budget alert informs you; it does not stop spending.
5. **Your part.** You decide who installs, approves and uses the app. You need the rights to do so in Microsoft 365, Entra ID and Azure. You keep the app and the Azure part up to date, set permissions, back up your data and follow the law that applies to you, including the information of your employees.
6. **AI answers.** AI answers are created automatically and can be wrong, incomplete or out of date. A person must check them. Do not use them for emergencies, medical, legal or safety decisions, or for decisions about people. You may not use the AI for practices that the law prohibits.
7. **Your data.** Your data stays yours. How data is handled is described in the privacy statement: {PRIVACY_URL}.
8. **Support and changes.** Support is described at {SUPPORT_URL}. We may change or end the app. We announce important changes there. Installed copies keep working as long as the Microsoft services they need are available.
9. **Warranty and liability.** {LIABILITY_TEXT}
10. **End.** You may stop at any time by removing the app. You then remove the lists, approvals and Azure resources yourself; the documentation explains how. We may end the license if you seriously break these terms.
11. **Microsoft.** Microsoft is not a party to these terms and does not provide support for the app.
12. **Law and courts.** {GOVERNING_LAW}

## C. Questions for the lawyer

1. **Rights.** The product is rebuilt from an existing sample. The Publisher Agreement makes the publisher confirm that it has all required consents, including written consents of third parties (section 6(d)), and answer for infringement claims (section 9(d)). Which written document from the owner of the sample is enough?
2. **Clause 3.** It turns Microsoft policy 1100.8 (existing users keep their free functions) into a promise to customers. Is this wanted?
3. **AI rules.** The Publisher Agreement, Addendum A section 8, has duties for offers with AI systems: no prohibited practices under the EU AI Act, required documentation, cooperation with inquiries. What applies to an assistant that answers IT questions, and who is provider and who is deployer when the customer runs it?
4. **Consumers.** The app is for organizations only. Should the text exclude consumers?
5. **Export.** Is a classification needed (see `04-permission-justifications.md`, section 4)?
6. **Support contacts.** Microsoft requires technical support contacts by e-mail **and phone** (section 4(c)). Who is named?

Source: Microsoft Publisher Agreement 8.0, July 2026 update, `https://learn.microsoft.com/en-us/legal/marketplace/msft-publisher-agreement`, read 25 December 2026.
