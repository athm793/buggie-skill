# Brief for every fixer on this round

## Contracts between units, with exact names
Columns, helpers and their signatures that one unit adds and another uses. Nobody invents a name that isn't here.

## This project's habits
How it binds parameters, checks sign-in, opens transactions, words an error. Read the neighbouring code too.

## Rules
- Edit only the files listed for your unit. Other fixers are editing the rest right now.
- No build, no tests, no git, no new dependencies. One shared check runs after everyone.
- The least new code that fixes it. Never by dropping a check, an error message or a permission.
- Inside a transaction use only the transaction's own connection, in helpers too.
- **The other half.** If a fix needs a change in a file that isn't yours, put it in `handed_off` with the exact text that must end up in that file (`look_for`; pick text that isn't there yet), or the text that must be gone (`gone`). "Somebody should also..." in prose gets lost. A script checks every entry against the code before the round can end.

## Your answer
The JSON object from your agent file, nothing else.
