# Database SQL

The only implemented code in this starter is SQL.

Migrations must be executed **in order** on PostgreSQL 16+:

1. `migrations/001_initial_schema.sql` — original 18 tables.
2. `migrations/002_multi_branch_workflows.sql` — original v2 extensions.
3. `migrations/003_warehouse_and_final_decisions.sql` — final central
   warehouse, cashier assignments, pricing, reservation, return, transfer,
   damaged-stock, replenishment and outbox design.

`checks/verify_schema_v2.sql` and `checks/verify_schema_v3.sql` are
**read-only**. They are not substitutes for migration execution tests.

Do not connect the React frontend directly to PostgreSQL. Later, the three
domain Lambdas will use `DATABASE_URL` as a server-side secret.
