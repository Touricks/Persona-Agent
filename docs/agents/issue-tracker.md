# Issue tracker: GitHub

Issues and PRDs for this repo live in GitHub Issues for `Touricks/Persona-Agent`.
Use the `gh` CLI for issue operations when an engineering skill asks to publish,
fetch, label, comment on, or close a ticket.

## Conventions

- Create an issue with `gh issue create --title "..." --body "..."`.
- Read an issue with `gh issue view <number> --comments`.
- List issues with `gh issue list --state open --json number,title,body,labels,comments`.
- Comment on an issue with `gh issue comment <number> --body "..."`.
- Apply or remove labels with `gh issue edit <number> --add-label "..."` or `--remove-label "..."`.
- Close an issue with `gh issue close <number> --comment "..."`.

Run these commands from this clone so `gh` infers the repository from `origin`.

## Skill routing

When a skill says to publish to the issue tracker, create a GitHub issue.
When a skill says to fetch the relevant ticket, run `gh issue view <number> --comments`.
