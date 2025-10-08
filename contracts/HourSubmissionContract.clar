(define-trait registry-trait
  (
    (get-user-role (principal) (response (string-ascii 20) uint))
  )
)

(define-constant ERR-NOT-AUTHORIZED u200)
(define-constant ERR-NOT-VOLUNTEER u201)
(define-constant ERR-NOT-ORGANIZATION u202)
(define-constant ERR-SUBMISSION-NOT-FOUND u203)
(define-constant ERR-UNAUTHORIZED u204)
(define-constant ERR-INVALID-STATUS u205)
(define-constant ERR-INVALID-HOURS u206)
(define-constant ERR-INVALID-TIMESTAMP u207)
(define-constant ERR-SUBMISSION-ALREADY-EXISTS u208)
(define-constant ERR-INVALID-DESCRIPTION u209)
(define-constant ERR-INVALID-EVIDENCE u210)
(define-constant ERR-MAX-SUBMISSIONS-EXCEEDED u211)
(define-constant ERR-INVALID-REJECTION-REASON u212)
(define-constant ERR-AUTHORITY-NOT-VERIFIED u213)
(define-constant ERR-INVALID-UPDATE-PARAM u214)
(define-constant ERR-UPDATE-NOT-ALLOWED u215)
(define-constant ERR-INVALID-MAX-HOURS u216)
(define-constant ERR-INVALID-MIN-HOURS u217)
(define-constant ERR-INVALID-LOCATION u218)
(define-constant ERR-INVALID-CATEGORY u219)
(define-constant ERR-INVALID-START-TIME u220)
(define-constant ERR-INVALID-END-TIME u221)

(define-data-var next-submission-id uint u0)
(define-data-var max-submissions uint u10000)
(define-data-var submission-fee uint u10)
(define-data-var authority-contract (optional principal) none)
(define-data-var max-hours-per-submission uint u100)
(define-data-var min-hours-per-submission uint u1)

(define-map submissions
  uint
  {
    volunteer: principal,
    org: principal,
    hours: uint,
    status: (string-ascii 10),
    timestamp: uint,
    description: (string-utf8 256),
    evidence-url: (string-ascii 100),
    location: (string-utf8 100),
    category: (string-ascii 50),
    start-time: uint,
    end-time: uint
  }
)

(define-map submission-updates
  uint
  {
    update-hours: uint,
    update-description: (string-utf8 256),
    update-timestamp: uint,
    updater: principal
  }
)

(define-map rejection-reasons
  uint
  (string-utf8 256)
)

(define-read-only (get-submission (id uint))
  (map-get? submissions id)
)

(define-read-only (get-submission-updates (id uint))
  (map-get? submission-updates id)
)

(define-read-only (get-rejection-reason (id uint))
  (map-get? rejection-reasons id)
)

(define-private (validate-hours (hours uint))
  (let (
    (max-h (var-get max-hours-per-submission))
    (min-h (var-get min-hours-per-submission))
  )
    (if (and (>= hours min-h) (<= hours max-h))
      (ok true)
      (err ERR-INVALID-HOURS)
    )
  )
)

(define-private (validate-description (desc (string-utf8 256)))
  (if (and (> (len desc) u0) (<= (len desc) u256))
    (ok true)
    (err ERR-INVALID-DESCRIPTION)
  )
)

(define-private (validate-evidence-url (url (string-ascii 100)))
  (if (<= (len url) u100)
    (ok true)
    (err ERR-INVALID-EVIDENCE)
  )
)

(define-private (validate-location (loc (string-utf8 100)))
  (if (<= (len loc) u100)
    (ok true)
    (err ERR-INVALID-LOCATION)
  )
)

(define-private (validate-category (cat (string-ascii 50)))
  (if (or (is-eq cat "education") (is-eq cat "health") (is-eq cat "environment") (is-eq cat "community"))
    (ok true)
    (err ERR-INVALID-CATEGORY)
  )
)

(define-private (validate-times (start uint) (end uint))
  (if (and (> start u0) (> end start) (>= start block-height))
    (ok true)
    (err ERR-INVALID-START-TIME)
  )
)

(define-private (validate-rejection-reason (reason (string-utf8 256)))
  (if (and (> (len reason) u0) (<= (len reason) u256))
    (ok true)
    (err ERR-INVALID-REJECTION-REASON)
  )
)

(define-private (validate-principal (p principal))
  (if (not (is-eq p 'SP000000000000000000002Q6VF78))
    (ok true)
    (err ERR-NOT-AUTHORIZED)
  )
)

(define-public (set-authority-contract (contract-principal principal))
  (begin
    (try! (validate-principal contract-principal))
    (asserts! (is-none (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set authority-contract (some contract-principal))
    (ok true)
  )
)

(define-public (set-max-submissions (new-max uint))
  (begin
    (asserts! (> new-max u0) (err ERR-INVALID-UPDATE-PARAM))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set max-submissions new-max)
    (ok true)
  )
)

(define-public (set-submission-fee (new-fee uint))
  (begin
    (asserts! (>= new-fee u0) (err ERR-INVALID-UPDATE-PARAM))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set submission-fee new-fee)
    (ok true)
  )
)

(define-public (set-max-hours-per-submission (new-max uint))
  (begin
    (asserts! (> new-max u0) (err ERR-INVALID-MAX-HOURS))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set max-hours-per-submission new-max)
    (ok true)
  )
)

(define-public (set-min-hours-per-submission (new-min uint))
  (begin
    (asserts! (> new-min u0) (err ERR-INVALID-MIN-HOURS))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set min-hours-per-submission new-min)
    (ok true)
  )
)

(define-public (submit-hours
  (org principal)
  (hours uint)
  (description (string-utf8 256))
  (evidence-url (string-ascii 100))
  (location (string-utf8 100))
  (category (string-ascii 50))
  (start-time uint)
  (end-time uint)
)
  (let (
    (next-id (var-get next-submission-id))
    (current-max (var-get max-submissions))
    (authority (var-get authority-contract))
  )
    (asserts! (< next-id current-max) (err ERR-MAX-SUBMISSIONS-EXCEEDED))
    (asserts! (is-eq (unwrap! (contract-call? .registry-contract get-user-role tx-sender) (err ERR-NOT-AUTHORIZED)) "volunteer") (err ERR-NOT-VOLUNTEER))
    (asserts! (is-eq (unwrap! (contract-call? .registry-contract get-user-role org) (err ERR-NOT-AUTHORIZED)) "organization") (err ERR-NOT-ORGANIZATION))
    (try! (validate-hours hours))
    (try! (validate-description description))
    (try! (validate-evidence-url evidence-url))
    (try! (validate-location location))
    (try! (validate-category category))
    (try! (validate-times start-time end-time))
    (let ((authority-recipient (unwrap! authority (err ERR-AUTHORITY-NOT-VERIFIED))))
      (try! (stx-transfer? (var-get submission-fee) tx-sender authority-recipient))
    )
    (map-set submissions next-id
      {
        volunteer: tx-sender,
        org: org,
        hours: hours,
        status: "pending",
        timestamp: block-height,
        description: description,
        evidence-url: evidence-url,
        location: location,
        category: category,
        start-time: start-time,
        end-time: end-time
      }
    )
    (var-set next-submission-id (+ next-id u1))
    (print { event: "submission-created", id: next-id })
    (ok next-id)
  )
)

(define-public (approve-submission (id uint))
  (let ((sub (unwrap! (map-get? submissions id) (err ERR-SUBMISSION-NOT-FOUND))))
    (asserts! (is-eq tx-sender (get org sub)) (err ERR-UNAUTHORIZED))
    (asserts! (is-eq (get status sub) "pending") (err ERR-INVALID-STATUS))
    (map-set submissions id (merge sub { status: "approved" }))
    (print { event: "submission-approved", id: id })
    (ok true)
  )
)

(define-public (reject-submission (id uint) (reason (string-utf8 256)))
  (let ((sub (unwrap! (map-get? submissions id) (err ERR-SUBMISSION-NOT-FOUND))))
    (asserts! (is-eq tx-sender (get org sub)) (err ERR-UNAUTHORIZED))
    (asserts! (is-eq (get status sub) "pending") (err ERR-INVALID-STATUS))
    (try! (validate-rejection-reason reason))
    (map-set submissions id (merge sub { status: "rejected" }))
    (map-set rejection-reasons id reason)
    (print { event: "submission-rejected", id: id })
    (ok true)
  )
)

(define-public (update-submission (id uint) (new-hours uint) (new-description (string-utf8 256)))
  (let ((sub (unwrap! (map-get? submissions id) (err ERR-SUBMISSION-NOT-FOUND))))
    (asserts! (is-eq tx-sender (get volunteer sub)) (err ERR-UNAUTHORIZED))
    (asserts! (is-eq (get status sub) "pending") (err ERR-INVALID-STATUS))
    (try! (validate-hours new-hours))
    (try! (validate-description new-description))
    (map-set submissions id
      (merge sub
        {
          hours: new-hours,
          description: new-description,
          timestamp: block-height
        }
      )
    )
    (map-set submission-updates id
      {
        update-hours: new-hours,
        update-description: new-description,
        update-timestamp: block-height,
        updater: tx-sender
      }
    )
    (print { event: "submission-updated", id: id })
    (ok true)
  )
)

(define-public (get-submission-count)
  (ok (var-get next-submission-id))
)