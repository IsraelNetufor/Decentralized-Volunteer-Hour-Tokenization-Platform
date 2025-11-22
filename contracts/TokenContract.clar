;; contracts/vpoints-token.clar
(impl-trait .sip-010-trait.sip-010-trait)

(define-fungible-token vpoints)

(define-constant CONTRACT-OWNER tx-sender)
(define-constant ERR-NOT-AUTHORIZED u1)
(define-constant ERR-PAUSED u2)
(define-constant ERR-BLACKLISTED-SENDER u3)
(define-constant ERR-BLACKLISTED-RECIPIENT u4)
(define-constant ERR-INVALID-AMOUNT u5)
(define-constant ERR-INVALID-PRINCIPAL u7)
(define-constant ERR-ERR-URI-TOO-LONG u8)
(define-constant ERR-ALREADY-SET-AUTHORITY u9)
(define-constant ERR-MINT-PAUSED u15)
(define-constant ERR-INVALID-MEMO u17)
(define-constant ERR-OWNERSHIP-NOT-INITIATED u18)

(define-data-var contract-owner principal CONTRACT-OWNER)
(define-data-var pending-owner (optional principal) none)
(define-data-var authority-contract (optional principal) none)
(define-data-var paused bool false)
(define-data-var mint-paused bool false)
(define-data-var token-uri (optional (string-utf8 256)) 
  (some u"https://volunteerchain.xyz/metadata/vpoints.json"))
(define-data-var points-per-hour uint u100)

(define-map blacklisted principal bool)

(define-read-only (get-name) (ok "Volunteer Points"))
(define-read-only (get-symbol) (ok "VPT"))
(define-read-only (get-decimals) (ok u6))
(define-read-only (get-total-supply) (ok (ft-get-supply vpoints)))
(define-read-only (get-balance (who principal)) (ok (ft-get-balance vpoints who)))
(define-read-only (get-token-uri) (ok (var-get token-uri)))
(define-read-only (get-points-rate) (ok (var-get points-per-hour)))

(define-private (is-owner)
  (is-eq tx-sender (var-get contract-owner)))

(define-private (is-authority-or-owner)
  (or (is-owner)
      (match (var-get authority-contract) auth (is-eq tx-sender auth) false)))

(define-private (not-paused) (not (var-get paused)))
(define-private (not-mint-paused) (not (var-get mint-paused)))
(define-private (not-blacklisted (account principal))
  (not (default-to false (map-get? blacklisted account))))

(define-public (transfer 
    (amount uint) 
    (sender principal) 
    (recipient principal) 
    (memo (optional (buff 34))))
  (begin
    (asserts! (not-paused) (err ERR-PAUSED))
    (asserts! (is-eq tx-sender sender) (err ERR-NOT-AUTHORIZED))
    (asserts! (not-blacklisted sender) (err ERR-BLACKLISTED-SENDER))
    (asserts! (not-blacklisted recipient) (err ERR-BLACKLISTED-RECIPIENT))
    (asserts! (> amount u0) (err ERR-INVALID-AMOUNT))
    (asserts! (not (is-eq recipient (as-contract tx-sender))) (err ERR-INVALID-PRINCIPAL))
    (try! (ft-transfer? vpoints amount sender recipient))
    (match memo m (print m) true)
    (ok true)))

(define-public (mint-for-hours 
    (hours uint) 
    (volunteer principal) 
    (memo (optional (buff 34))))
  (let ((amount (* hours (var-get points-per-hour))))
    (asserts! (is-authority-or-owner) (err ERR-NOT-AUTHORIZED))
    (asserts! (not-mint-paused) (err ERR-MINT-PAUSED))
    (asserts! (> amount u0) (err ERR-INVALID-AMOUNT))
    (asserts! (not-blacklisted volunteer) (err ERR-BLACKLISTED-RECIPIENT))
    (try! (ft-mint? vpoints amount volunteer))
    (match memo m (print m) true)
    (ok amount)))

(define-public (mint 
    (amount uint) 
    (recipient principal) 
    (memo (optional (buff 34))))
  (begin
    (asserts! (is-owner) (err ERR-NOT-AUTHORIZED))
    (asserts! (> amount u0) (err ERR-INVALID-AMOUNT))
    (asserts! (not-blacklisted recipient) (err ERR-BLACKLISTED-RECIPIENT))
    (try! (ft-mint? vpoints amount recipient))
    (match memo m (print m) true)
    (ok true)))

(define-public (burn 
    (amount uint) 
    (memo (optional (buff 34))))
  (begin
    (asserts! (not-paused) (err ERR-PAUSED))
    (asserts! (not-blacklisted tx-sender) (err ERR-BLACKLISTED-SENDER))
    (asserts! (> amount u0) (err ERR-INVALID-AMOUNT))
    (try! (ft-burn? vpoints amount tx-sender))
    (match memo m (print m) true)
    (ok true)))

(define-public (set-points-rate (new-rate uint))
  (begin
    (asserts! (is-owner) (err ERR-NOT-AUTHORIZED))
    (asserts! (> new-rate u0) (err u14))
    (ok (var-set points-per-hour new-rate))))

(define-public (pause (state bool))
  (begin
    (asserts! (is-owner) (err ERR-NOT-AUTHORIZED))
    (ok (var-set paused state))))

(define-public (pause-mint (state bool))
  (begin
    (asserts! (is-owner) (err ERR-NOT-AUTHORIZED))
    (ok (var-set mint-paused state))))

(define-public (set-token-uri (new-uri (string-utf8 256)))
  (begin
    (asserts! (is-owner) (err ERR-NOT-AUTHORIZED))
    (ok (var-set token-uri (some new-uri)))))

(define-public (set-blacklist (account principal) (blocked bool))
  (begin
    (asserts! (is-owner) (err ERR-NOT-AUTHORIZED))
    (ok (map-set blacklisted account blocked))))

(define-public (set-authority (new-authority principal))
  (begin
    (asserts! (is-owner) (err ERR-NOT-AUTHORIZED))
    (asserts! (is-none (var-get authority-contract)) (err ERR-ALREADY-SET-AUTHORITY))
    (asserts! (not (is-eq new-authority (as-contract tx-sender))) (err ERR-INVALID-PRINCIPAL))
    (ok (var-set authority-contract (some new-authority)))))

(define-public (transfer-ownership (new-owner principal))
  (begin
    (asserts! (is-owner) (err ERR-NOT-AUTHORIZED))
    (asserts! (not (is-eq new-owner (as-contract tx-sender))) (err ERR-INVALID-PRINCIPAL))
    (ok (var-set pending-owner (some new-owner)))))

(define-public (accept-ownership)
  (begin
    (asserts! (is-eq (some tx-sender) (var-get pending-owner)) (err ERR-OWNERSHIP-NOT-INITIATED))
    (var-set contract-owner tx-sender)
    (var-set pending-owner none)
    (ok true)))