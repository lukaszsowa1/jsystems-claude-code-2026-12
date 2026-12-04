# Jev questions (documentation)

The authoritative texts are in `src/server/jev/questions.ts` (this file is a human-readable description, not loaded by code).

| Key | Type | Asked when |
|---|---|---|
| `known_issue_match` | boolean | the product has a registry issue with classification other than informational |
| `user_caused_damage` | boolean | always |
| `recommended_decision` | choice: accept, reject, partial_refund | always; criteria summarise C1-C6 (complaint) or R1-R6 (return) |
| `next_step` | choice: decide_automatically, send_to_human, ask_customer | always |

Customer text is passed only inside `<customer_text untrusted="true">`; dates and day counts are never given to Jev, only rule flags computed by the system.
