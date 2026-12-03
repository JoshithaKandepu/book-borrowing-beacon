<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture rules
- Lost/damaged reports at the desk use a librarian-only atomic RPC that closes the loan with existing overdue fine logic, records its condition, and makes the copy unavailable; no replacement charge is inferred. Why: loan slots and stock must stay consistent.
- Circulation rules (issue, return, holds, limits, fines) live in SECURITY DEFINER Postgres functions called via `supabase.rpc`; UI pre-checks are cosmetic. Why: rules must hold even if the client is bypassed.
- Errors raised by issue_book prefixed `OVERRIDE:` are soft blocks the librarian may override via a confirm dialog; all others are hard blocks shown as red banners. Why: single source of truth for block reasons.
- Hold expiry is lazy (`expire_holds()` runs at the start of RPCs and page loads), no cron. Why: avoids recurring backend cost.
- `place_hold` rejects students (member_type = 'student'); holds are staff-only. Why: school policy — students borrow at the desk.
- Librarian role is in `user_roles`; first signup becomes librarian. Why: bootstrap without manual DB edits.
- Signed-in pages live under `src/routes/_authenticated/`; librarian pages wrap in `LibrarianShell`, members in `MemberShell`.
- Reading recommendations use an authenticated server function with AI Gateway; eligibility and catalogue membership are validated server-side, and book details always come from catalogue rows. Why: prevents bypassed access checks and invented book results.
- Member accounts are created with the Auth service, but profile IDs are updated through the authenticated librarian client. Why: the profile guard must validate the acting librarian before saving sign-in IDs and member details.
