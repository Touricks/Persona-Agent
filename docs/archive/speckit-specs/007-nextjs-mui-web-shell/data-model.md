# Data Model: Next.js/MUI Web Shell

## WorkspaceShellRoute

- `label`: route label rendered in the shell.
- `href`: App Router path.
- `description`: short read-only route purpose for the shell.
- `status`: current surface lifecycle status.

## ShellReadModel

- `workspaceName`: display name for the active workspace shell.
- `routes`: list of `WorkspaceShellRoute` values.
- `roleItems`: read-only role lifecycle rows.
- `profileDomains`: read-only profile-domain rows.
- `chatState`: read-only chat shell status.

## RoleShellItem

- `label`: role display label.
- `profileClass`: target/context/other policy label.
- `status`: read-only lifecycle state.
- `sourceCount`: count surfaced from future backend read models.

## ProfileDomainShellItem

- `domain`: PersonaDocument domain label.
- `state`: read-only coverage state.
- `sectionCount`: count surfaced from future backend read models.

## ChatShellState

- `targetLabel`: selected Persona Agent label.
- `activeVersion`: read-only active version label.
- `replyStatus`: current reply-status surface state.
- `toolState`: profile-tool readiness surface state.

## Boundary Rules

- Shell read models are display selectors for route scaffolding only.
- Web pages do not synthesize backend DTOs, provider outputs, profile documents, commits, or trace rows.
- Web pages do not create `/test` routes.
- No custom text input is present in this slice; chat message entry belongs to the later profile-tool/reply-status runtime slice.
