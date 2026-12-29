---
id: a.doc-keyserver
title: "Keyserver export: Corvid release keys"
type: keyserver-dump
date: "2026-10-12T09:00:00Z"
source: "Liquidator's IT inventory, item 14"
meta:
  exported-by: "Halden & Moss Insolvency"
  format: "plain text export"
---

# Corvid release keys

| key  | fingerprint         | status   | issued     | revoked    |
| ---- | ------------------- | -------- | ---------- | ---------- |
| RK-5 | `7E:02:B1:94:0A:3C` | revoked  | 2025-02-11 | 2026-01-15 |
| RK-6 | `3A:91:0C:7E:55:D2` | revoked  | 2026-01-15 | 2026-09-01 |
| RK-7 | `C0:4F:17:9B:E2:08` | **active** | 2026-09-01 | (never)  |

## RK-7 custody

- Ceremony: 2026-09-01, witnessed by Ines Okafor (CTO)
- Passphrase custodian: [[redaction:Dev Malhotra, release engineering|removable]]
- Copies: one. CTO copy destroyed at the ceremony.
- Used by: ci.corvid.crv release pipeline, manual builds only with the custodian present

RK-7 was never revoked. As of this export it can still sign.
