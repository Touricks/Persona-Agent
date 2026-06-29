# Fixture Data Handling

Prompt migration fixtures are classified before they can be used in external
prompt tooling.

| Data Class | External Workspace Use | Rule |
| --- | --- | --- |
| `synthetic` | Allowed after review | Created for testing and contains no real conversation text. |
| `redacted` | Allowed after review | Derived from conversation-like data with personal details and raw message content removed. |
| `local_only` | Not allowed | May be useful for local replay but must stay inside the repository boundary. |
| `prohibited_external` | Not allowed | Cannot be copied or summarized into external prompt tooling. |

Every fixture set must list coverage areas for the gates it exercises. External
experiments require approved fixture metadata and local evaluation records.
