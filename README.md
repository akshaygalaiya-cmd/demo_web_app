# demo_web_app · Lloyds Wealth

Shared orders API and mobile web client for the synthetic Lloyds Wealth demo (business wealth: investments, cash
reserves, director ISA/SIPP). See `AGENTS.md` for commands, `docs/UI-SPEC.md` for the shared UI and
`.agents/skills/lloyds-wealth-incident-fix/SKILL.md` for the incident playbook.

Demo flow: **Log on → Review order → Confirm order** fails with `LWM-ORD-4031 · Ref: <requestId>` because the
orders API (release 26.12, CTL-WM-207) now requires a Key Information Document acknowledgement that no client
sends yet.
