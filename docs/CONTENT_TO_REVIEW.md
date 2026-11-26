# Legal Content & Public Policy Review Inventory

This document flags all draft legal documents, owner fee disclosures, and regulatory copy in `apps/web` that require formal legal counsel review prior to live production deployment.

---

## 1. Public Legal Pages (Draft Status)

All legal pages currently render a prominent notice:
> **"DRAFT FOR LEGAL REVIEW — This agreement is a placeholder draft for TurfHub development and testing. It must be reviewed and certified by formal legal counsel before commercial launch."**

| Page Route | Document Title | Statutory Frameworks Referenced | Action Required |
| :--- | :--- | :--- | :--- |
| `/terms` | Terms of Service | Information Technology Act 2000, Consumer Protection (E-Commerce) Rules 2020 | Counsel review of player liability waivers, rainout policy, and dispute arbitration in Bengaluru, Karnataka. |
| `/privacy` | Privacy Policy | Digital Personal Data Protection (DPDP) Act 2023, IT SPDI Rules 2011 | Verification of data fiduciary contact details, Grievance Officer disclosure, and data retention windows. |
| `/refund-policy` | Cancellation & Refund Policy | Consumer Protection Act 2019 | Review of automated cancellation tier percentages (24h/12h cutoffs) and gateway processing refund speeds. |

---

## 2. Mandatory Owner Platform Fee Disclosure (`/for-owners`)

### Statutory Transparency Requirement
Under Indian e-commerce consumer protection guidelines, platform fee structures must be transparent and clearly disclosed to prospective commercial partners.

### Current Implementation on `/for-owners`:
- **Disclosed Commission Rate**: Flat **2.5%** platform fee (250 basis points) on completed online bookings.
- **Transparent Worked Example Displayed**:
  ```
  Player Pays:                 ₹2,000
  TurfHub Platform Fee (2.5%):   - ₹50
  Owner Net Bank Settlement:   ₹1,950
  ```
- **Guarantees Highlighted**:
  - Zero upfront setup fees.
  - Zero listing fees.
  - T+1 daily settlements straight to owner bank accounts via Razorpay Route.
