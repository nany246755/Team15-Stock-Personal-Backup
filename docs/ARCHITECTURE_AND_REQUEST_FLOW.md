# Architecture and Request Flow

## Agreed technology

- **Frontend:** React + Tailwind CSS, one app with three role dashboards.
- **Backend:** Node.js + Express **inside** AWS Lambda via `serverless-http`.
- **Entry point:** one API Gateway base URL with domain-based paths.
- **Application design:** MVC-inspired *layered* design: routes → controllers
  → services (business logic) → repositories (SQL) → Neon PostgreSQL.
- **Authentication:** AWS Cognito signs users in. The backend checks app roles
  and assigned shop from Neon. IAM grants Lambdas permission to AWS resources;
  IAM is **not** the Owner/Cashier/Product Manager app-role system.
- **Development:** Floci simulates AWS resources locally; Neon remains real
  cloud-hosted PostgreSQL.
- **Future deployment:** Vercel is an optional React frontend host; AWS
  API Gateway/Lambda/Cognito/EventBridge host the backend services.

## What happens when a Cashier presses “Complete sale”?

1. React submits a request using a shared API service with the user's Cognito
   token, sale items, shop context, payment confirmation and unique request ID.
2. API Gateway forwards `/api/sales/*` to **Sales Lambda**.
3. `serverless-http` passes the Lambda event into **Express** routing.
4. Authorization validates Cognito identity and current shop assignment.
5. The controller parses/validates the request and calls a **service**.
6. The service opens **one PostgreSQL transaction**, locks required inventory
   rows, checks stock and 10-minute reservation validity, then asks repository
   methods to write the sale, sale items, stock balances, audit and outbox.
7. A successful database `COMMIT` makes the result final. The service returns
   a structured result to controller → Express → Lambda → API Gateway → React.
8. A separate publisher sends committed outbox events to EventBridge after
   the transaction. Event publishing failure must **not** undo a completed sale.

## Why the layered MVC-inspired style?

- Routes define HTTP paths; controllers handle HTTP input/output; services own
  the actual business rules; repositories contain database queries.
- It keeps each teammate's rules testable without mixing them into UI code.
- A more elaborate Clean Architecture is possible, but the team chose this
  smaller layered design to fit the labs, the project scale and the three
  domain Lambda functions. It also keeps Express inside Lambda as agreed.

## Business-sensitive invariant

**Global sellable stock = sum of sellable warehouse and shop stocks.**
For one product, `stock_balances.on_hand` must equal the sum of
`branch_stock_balances.on_hand`. Reserved counts must match too. A warehouse
dispatch and receiving confirmation happen at different times: shipped stock
is **in transit** and must not become shop sellable stock early. Services must
coordinate global/location balances and in-transit records transactionally.
During dispatch, decrease the warehouse and global *location-total* on-hand
counts and increase in-transit quantity; during confirmed receipt, increase
the shop and global counts and decrease in transit. Company-owned sellable
units including those currently shipping are therefore **global on-hand plus
in-transit** (damaged/quarantined units are tracked separately). The eventual
receipt/cost service must account for in-transit ownership consistently when
calculating the company-wide moving average.
