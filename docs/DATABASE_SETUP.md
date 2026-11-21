# How the SQL Files Relate to VS Code, PostgreSQL and Neon

**Your SQL files live in the VS Code project.** VS Code is an editor, not the
database server. **Neon already runs PostgreSQL in the cloud**, so you do not
have to create a local PostgreSQL database and then upload that database.

1. Extract the ZIP and open the project folder in VS Code.
2. Inspect the `.sql` files under `database/migrations/`.
3. In Neon, create/use a **separate development database branch** and obtain
   its secure connection details. pgAdmin can connect to that cloud database.
4. Test migration `001_initial_schema.sql`, then
   `002_multi_branch_workflows.sql`, then
   `003_warehouse_and_final_decisions.sql` **in order** using pgAdmin Query
   Tool or `psql`. Do not run against the production branch yet.
5. Run `database/checks/verify_schema_v3.sql`. Review all warnings about
   historical rows and missing configuration. On a fresh database, the
   expected count is **40 base tables**, including the 18 original tables.
6. Later, configure a secret `DATABASE_URL` only in each server-side Lambda's
   runtime environment/Secrets Manager. Never put this URL in React/browser
   code or GitHub, and never expose the database directly to the frontend.

If you prefer to practice with PostgreSQL installed locally first, use a
*separate local test database* and run the same SQL files there. Transferring
local data to Neon later requires an explicit export/import or backup restore;
**the easier team workflow is to develop against a dedicated Neon branch from
the start**.

## Caution

These SQL scripts were prepared from the Team 15 schema and agreed design but
have **not been executed on PostgreSQL in this workspace**. Do not assume
that passing JavaScript tests proves the SQL migration is valid. Use a
disposable/development branch and resolve errors before sharing a production
connection. No secrets or database data are included in this ZIP.
