---
name: api-contract-auditor
description: Audit REST and JSON-RPC schemas for breaking changes and missing error docs. Use when reviewing API pull requests.
version: 1.2.0
allowed-tools:
  - read_file
  - search_files
---

# API Contract Auditor

## Checklist

- Verify backwards compatibility of required fields.
- Ensure every endpoint documents error codes.
- Confirm request size limits are enforced.
