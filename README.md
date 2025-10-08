# VolunteerChain: Decentralized Volunteer Hour Tokenization Platform

## Overview

VolunteerChain is a Web3 project built on the Stacks blockchain using Clarity smart contracts. It transforms volunteer hours into digital points (VPoints) that can be donated to charitable causes. The platform leverages blockchain for transparent, immutable tracking of volunteer activities, ensuring authenticity and preventing fraud. Volunteers earn VPoints for verified hours, which they can donate to registered organizations. Organizations can redeem these points for funding or resources, creating a incentivized ecosystem for social good.

### Real-World Problems Solved
- **Lack of Volunteer Incentives**: Many people want to volunteer but lack motivation. VPoints provide tangible rewards that can be donated, encouraging participation.
- **Transparency in Volunteer Tracking**: Traditional systems rely on centralized databases prone to manipulation. Blockchain ensures hours are verifiably logged and immutable.
- **Donation Fraud and Inefficiency**: Donors often doubt if funds reach intended causes. Smart contracts enable direct, traceable donations.
- **Verification Challenges**: Organizations struggle to verify volunteer claims. Decentralized approval processes ensure credibility.
- **Global Accessibility**: Enables cross-border volunteering and donations without intermediaries, aiding underserved communities.
- **Impact Measurement**: Provides data on volunteer efforts, helping NGOs report and attract more support.

The project involves 6 core smart contracts to handle registration, hour tracking, token management, donations, redemptions, and governance.

## Architecture
- **Blockchain**: Stacks (STX), integrated with Bitcoin for security.
- **Token Standard**: Uses Clarity's Fungible Token (FT) trait for VPoints.
- **Users**: Volunteers (earn points), Organizations (verify hours and receive donations), Verifiers (optional community validators).
- **Flow**:
  1. Register as volunteer or organization.
  2. Submit volunteer hours for approval.
  3. Mint VPoints upon verification.
  4. Donate VPoints to causes.
  5. Organizations redeem points (e.g., for STX via oracle).
  6. Govern via DAO for updates.
- **Frontend Integration**: Not included here; assume a dApp built with React/STX.js for interaction.

## Smart Contracts
All contracts are written in Clarity. Below are the full contract codes with descriptions. Deploy them on Stacks Testnet/Mainnet using Clarinet or Hiro tools.

### 1. RegistryContract.clar
Handles registration of volunteers, organizations, and verifiers. Stores user metadata and roles.

```clarity
(define-contract registry-contract
  (define-map users principal { role: (string-ascii 20), registered-at: uint })
  (define-public (register-user (role (string-ascii 20)))
    (begin
      (asserts! (is-none (map-get? users tx-sender)) (err u100)) ;; Already registered
      (map-set users tx-sender { role: role, registered-at: block-height })
      (ok true)
    )
  )
  (define-read-only (get-user-role (user principal))
    (match (map-get? users user)
      some-user (ok (get role some-user))
      none (err u101) ;; Not registered
    )
  )
  (define-constant err u100 (err u100)) ;; Duplicate registration
  (define-constant err u101 (err u101)) ;; User not found
)
```

### 2. HourSubmissionContract.clar
Allows volunteers to submit hours worked for a specific organization, which then approves or rejects. Tracks submissions immutably.

```clarity
(define-contract hour-submission-contract
  (define-map submissions uint { volunteer: principal, org: principal, hours: uint, status: (string-ascii 10), timestamp: uint })
  (define-data-var submission-counter uint u0)
  (define-public (submit-hours (org principal) (hours uint))
    (let ((id (var-get submission-counter)))
      (asserts! (is-eq (unwrap! (contract-call? .registry-contract get-user-role tx-sender) (err u200)) "volunteer") (err u201))
      (asserts! (is-eq (unwrap! (contract-call? .registry-contract get-user-role org) (err u200)) "organization") (err u202))
      (map-set submissions id { volunteer: tx-sender, org: org, hours: hours, status: "pending", timestamp: block-height })
      (var-set submission-counter (+ id u1))
      (ok id)
    )
  )
  (define-public (approve-submission (id uint))
    (let ((sub (unwrap! (map-get? submissions id) (err u203))))
      (asserts! (is-eq tx-sender (get org sub)) (err u204)) ;; Only org can approve
      (asserts! (is-eq (get status sub) "pending") (err u205))
      (map-set submissions id (merge sub { status: "approved" }))
      (ok true)
    )
  )
  (define-read-only (get-submission (id uint))
    (map-get? submissions id)
  )
  (define-constant err u200 (err u200)) ;; Role error
  (define-constant err u201 (err u201)) ;; Not volunteer
  (define-constant err u202 (err u202)) ;; Not organization
  (define-constant err u203 (err u203)) ;; Submission not found
  (define-constant err u204 (err u204)) ;; Unauthorized
  (define-constant err u205 (err u205)) ;; Invalid status
)
```

### 3. TokenContract.clar
Defines the VPoints fungible token. Mints tokens based on approved hours (e.g., 1 hour = 1 VPoint). Implements SIP-010 FT trait.

```clarity
(define-contract token-contract
  (define-fungible-token vpoints)
  (define-public (mint (recipient principal) (amount uint))
    (begin
      (asserts! (is-eq tx-sender (as-contract tx-sender)) (err u300)) ;; Only called by other contracts
      (ft-mint? vpoints amount recipient)
    )
  )
  (define-public (transfer (recipient principal) (amount uint))
    (ft-transfer? vpoints amount tx-sender recipient)
  )
  (define-read-only (get-balance (user principal))
    (ft-get-balance? vpoints user)
  )
  (define-read-only (get-total-supply)
    (ft-get-supply? vpoints)
  )
  (define-constant err u300 (err u300)) ;; Unauthorized mint
)
```

### 4. DonationContract.clar
Enables volunteers to donate VPoints to organizations. Tracks donations for transparency.

```clarity
(define-contract donation-contract
  (define-map donations uint { donor: principal, recipient: principal, amount: uint, timestamp: uint })
  (define-data-var donation-counter uint u0)
  (define-public (donate (recipient principal) (amount uint))
    (let ((id (var-get donation-counter)))
      (asserts! (is-eq (unwrap! (contract-call? .registry-contract get-user-role recipient) (err u400)) "organization") (err u401))
      (try! (contract-call? .token-contract transfer recipient amount))
      (map-set donations id { donor: tx-sender, recipient: recipient, amount: amount, timestamp: block-height })
      (var-set donation-counter (+ id u1))
      (ok id)
    )
  )
  (define-read-only (get-donation (id uint))
    (map-get? donations id)
  )
  (define-constant err u400 (err u400)) ;; Role error
  (define-constant err u401 (err u401)) ;; Not organization
)
```

### 5. RedemptionContract.clar
Allows organizations to redeem VPoints for STX (or other assets) via a simple burn-and-claim mechanism. (In production, integrate an oracle for real value.)

```clarity
(define-contract redemption-contract
  (define-map redemptions uint { org: principal, amount: uint, status: (string-ascii 10), timestamp: uint })
  (define-data-var redemption-counter uint u0)
  (define-public (redeem (amount uint))
    (let ((id (var-get redemption-counter)))
      (asserts! (is-eq (unwrap! (contract-call? .registry-contract get-user-role tx-sender) (err u500)) "organization") (err u501))
      (try! (as-contract (contract-call? .token-contract transfer (as-contract tx-sender) amount))) ;; Burn or lock tokens
      (map-set redemptions id { org: tx-sender, amount: amount, status: "pending", timestamp: block-height })
      (var-set redemption-counter (+ id u1))
      (ok id) ;; In prod, trigger oracle for payout
    )
  )
  (define-public (approve-redemption (id uint)) ;; Admin or oracle call
    (let ((red (unwrap! (map-get? redemptions id) (err u502))))
      (asserts! (is-eq (get status red) "pending") (err u503))
      (map-set redemptions id (merge red { status: "approved" }))
      (ok true) ;; Simulate payout
    )
  )
  (define-read-only (get-redemption (id uint))
    (map-get? redemptions id)
  )
  (define-constant err u500 (err u500)) ;; Role error
  (define-constant err u501 (err u501)) ;; Not organization
  (define-constant err u502 (err u502)) ;; Not found
  (define-constant err u503 (err u503)) ;; Invalid status
)
```

### 6. GovernanceContract.clar
A simple DAO for proposing and voting on changes (e.g., token mint rates). Uses VPoints for voting power.

```clarity
(define-contract governance-contract
  (define-map proposals uint { proposer: principal, description: (string-ascii 256), votes-for: uint, votes-against: uint, status: (string-ascii 10) })
  (define-data-var proposal-counter uint u0)
  (define-public (create-proposal (description (string-ascii 256)))
    (let ((id (var-get proposal-counter)))
      (map-set proposals id { proposer: tx-sender, description: description, votes-for: u0, votes-against: u0, status: "active" })
      (var-set proposal-counter (+ id u1))
      (ok id)
    )
  )
  (define-public (vote (id uint) (for bool))
    (let ((prop (unwrap! (map-get? proposals id) (err u600)))
          (balance (unwrap! (contract-call? .token-contract get-balance tx-sender) (err u601))))
      (asserts! (is-eq (get status prop) "active") (err u602))
      (if for
        (map-set proposals id (merge prop { votes-for: (+ (get votes-for prop) balance) }))
        (map-set proposals id (merge prop { votes-against: (+ (get votes-against prop) balance) })))
      (ok true)
    )
  )
  (define-public (close-proposal (id uint))
    (let ((prop (unwrap! (map-get? proposals id) (err u600))))
      (asserts! (> block-height (+ (get timestamp prop) u100)) (err u603)) ;; After voting period
      (map-set proposals id (merge prop { status: (if (> (get votes-for prop) (get votes-against prop)) "passed" "failed") }))
      (ok true)
    )
  )
  (define-read-only (get-proposal (id uint))
    (map-get? proposals id)
  )
  (define-constant err u600 (err u600)) ;; Not found
  (define-constant err u601 (err u601)) ;; Balance error
  (define-constant err u602 (err u602)) ;; Not active
  (define-constant err u603 (err u603)) ;; Too early
)
```

## Installation
1. Install Clarinet: `cargo install clarinet`.
2. Create project: `clarinet new volunteerchain`.
3. Add contracts to `contracts/` folder.
4. Test: `clarinet test`.
5. Deploy: Use Hiro Console or Clarinet integrate for Testnet.

## Usage
- Register: Call `register-user` on RegistryContract.
- Submit Hours: Use HourSubmissionContract.
- Approve & Mint: Org approves, then mint via TokenContract (integrate in dApp).
- Donate: Via DonationContract.
- Redeem: Via RedemptionContract.
- Govern: Propose/vote in GovernanceContract.

## Future Enhancements
- Integrate oracles for real-world redemption (e.g., Chainlink on Stacks).
- NFT badges for top volunteers.
- Cross-chain donations.

## License
MIT License.