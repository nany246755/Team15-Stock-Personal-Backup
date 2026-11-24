# Sales: Neon testing checklist

> **Temporary file.** Delete it after every Neon test below has passed.

- **Passed** means it passed. **Pending** means it has not been tested.
- Local = throwaway PostgreSQL 16 in Docker (`team15_test`), with migrations 001–003.
- Neon = project `Team15_ShopInventory`, branch `development`, database `team15_inventory`.
- Last updated: 2026-11-23.

## 1. Before any test sale on Neon

| Needed | Who | Status |
|---|---|---|
| Confirm `backend/.env` uses the `development` branch | Andro | Pending |
| A cashier in `app_users`, with an active shop assignment | Team | Pending |
| Products with prices and barcodes | Nany | Pending (4 test products exist) |
| Stock in `MAIN`, in both stock tables | Zeinab | Pending |
| Explain or replace the 4 warehouse rows with no global row, and 30 reserved items with no reservation | Zeinab | Pending |
| Real Cognito user pool and client | Team | Pending |
| Nany and Zeinab agree to a marked test sale, and to how it is cleaned up | Team | Pending |

**Rules for testing on Neon**

- Never run `npm --prefix backend test` against Neon. Those tests erase their database and refuse to run there.
- Never run the migrations again. Never use the `production` branch.
- Mark test data with the prefix `TEST-SALES-`, and only touch that data.
- Sales, movements and audit rows are permanent records. Agree on the cleanup first.

## 2. Connection and schema

| Test | Neon |
|---|---|
| Backend connects, encrypted | Passed (2026-11-22, read-only) |
| 40 tables | Passed (2026-11-22, read-only) |
| `MAIN` and `CENTRAL_WAREHOUSE` exist and are active | Passed (2026-11-22, read-only) |
| Columns that checkout needs exist | Passed (2026-11-22, read-only) |
| Cashier permissions `SALE_CHECKOUT` and `RETURN_REQUEST` exist | Passed (2026-11-22, read-only) |
| Every shop stock row has a global row | **Failed (2026-11-22): 4 rows have none** |
| Connection still works after Neon goes to sleep and wakes up | Pending |
| Pooled Neon address works with transactions and the 5-second lock limit | Pending |

`v_branch_stock_reconciliation` cannot find a shop row that has no global row. Check that case separately.

## 3. Login and access

| Test | Local | Neon |
|---|---|---|
| No token or a bad token is refused | Passed | Pending |
| A real Cognito token is accepted | Pending | Pending |
| Unknown or disabled user is refused | Passed | Pending |
| Owner and Product Manager cannot check out | Passed | Pending |
| Cashier with no shop, or a closed shop, is refused | Passed | Pending |
| A shop sent in the request is ignored | Passed | Pending |

## 4. Stock reservations

| Test | Local | Neon |
|---|---|---|
| A hold reserves stock in both tables | Passed | Pending |
| A hold lasts at most 10 minutes | Passed | Pending |
| One short item rejects the whole basket | Passed | Pending |
| Stock of another shop or the warehouse cannot be reserved | Passed | Pending |
| Archived or unknown products are refused | Passed | Pending |
| A retry returns the first hold | Passed | Pending |
| A changed basket with the same request ID is refused | Passed | Pending |
| Releasing gives stock back once | Passed | Pending |
| Another cashier cannot release the hold | Passed | Pending |
| An overdue hold stops blocking stock | Passed | Pending |
| Two cashiers want the last item: one gets it | Passed | Pending |
| 30 requests for 5 items: exactly 5 succeed | Passed | Pending |
| Opposite-order baskets in two shops do not deadlock | Passed | Pending |

## 5. Checkout and completing sales

| Test | Local | Neon |
|---|---|---|
| Cash sale | Passed | Pending |
| Card-machine sale with a reference | Passed | Pending |
| A card number as reference is refused | Passed | Pending |
| Price and cost are saved with the sale | Passed | Pending |
| Later price or cost changes do not alter the sale | Passed | Pending |
| Same checkout sent 10 times makes one sale | Passed | Pending |
| One hold can be sold only once | Passed | Pending |
| Checkout and release together: only one wins | Passed | Pending |
| Expired hold is refused | Passed | Pending |
| Another cashier's hold is refused | Passed | Pending |
| Hold from another shop is refused | Passed | Pending |
| Changed price is refused until accepted | Passed | Pending |
| Product archived during the hold is refused | Passed | Pending |
| A failure in the middle saves nothing | Passed | Pending (read results only, do not force failures on Neon) |
| The cashier never receives a cost | Passed | Pending |

## 6. Stock updates

| Test | Local | Neon |
|---|---|---|
| Shop `on_hand` and `reserved` both go down after a sale | Passed | Pending |
| Global `on_hand` and `reserved` both go down | Passed | Pending |
| Stock movement has the right shop, user and negative quantity | Passed | Pending |
| Reservation becomes `COMMITTED` | Passed | Pending |
| Audit row is written | Passed | Pending |
| `SaleCompleted` event is saved, not yet sent | Passed | Pending |
| `v_branch_stock_reconciliation` has no problems after the test | Passed | Pending |
| No stock row is without a global row after the test | Pending | Pending |

## 7. Sales history

Built and passed locally on 2026-11-23: `GET /api/sales` and `GET /api/sales/:id`.

| Test | Local | Neon |
|---|---|---|
| Cashier sees only the current shop, whatever is asked | Passed | Pending |
| Reassigned cashier sees the new shop only | Passed | Pending |
| Owner sees all shops, or one | Passed | Pending |
| Product Manager is refused | Passed | Pending |
| Unfinished sales are not shown | Passed | Pending |
| Date, payment and search filters | Passed | Pending |
| Wrong filters and impossible dates are refused | Passed | Pending |
| Totals match all results, not only the page | Passed | Pending |
| Next page has no repeated or missing sale | Passed | Pending |
| Returned and waiting quantities | Passed | Pending |
| A return does not change the original total | Passed | Pending |
| A new checkout appears first | Passed | Pending |
| No cost is returned | Passed | Pending |
| Speed with many sales | Pending | Pending |

## 8. Returns

Return requests built and passed locally on 2026-11-23: `POST /api/sales/returns`, `GET /api/sales/returns`, `GET /api/sales/returns/:id`.

| Test | Local | Neon |
|---|---|---|
| A request is saved as waiting, with audit and event | Passed | Pending |
| A request changes no stock | Passed | Pending |
| Waiting, approved and processed returns never exceed the sale | Passed | Pending |
| 10 requests at once for 3 items: exactly 3 succeed | Passed | Pending |
| The same request sent 10 times makes one return | Passed | Pending |
| A used request ID is refused for anything different | Passed | Pending |
| Only the original shop accepts a return | Passed | Pending |
| Unfinished or unknown sales are refused | Passed | Pending |
| Owner and Product Manager cannot send a request | Passed | Pending |
| A failure in the middle saves nothing | Passed | Pending (read results only, do not force failures on Neon) |
| Lists follow the shop, status and role | Passed | Pending |
| Next page has no repeated or missing request | Passed | Pending |
| No cost is returned | Passed | Pending |
| Owner approves: good items go back to stock | Pending (not built) | Pending |
| Owner approves: damaged items go to `damaged_stock` only | Pending (not built) | Pending |
| Owner rejects: no stock change | Pending (not built) | Pending |
| Handoff of damaged items to Zeinab's transfer | Pending (not built) | Pending |

## 8b. Profit reports

Built and passed locally on 2026-11-23: `GET /api/sales/reports/overview`, `/products`, `/trends` and `/export`. Owner only.

| Test | Local | Neon |
|---|---|---|
| Team agrees on the shop timezone (now `Africa/Cairo`, setting `SHOP_TIMEZONE`) | Pending | Pending |
| Profit uses saved price and cost, never today's | Passed | Pending |
| Four-decimal costs are exact | Passed | Pending |
| A return lowers the month it was processed, not the sale's month | Passed | Pending |
| Only processed returns count, each once | Passed | Pending |
| Damaged return cost is shown apart | Passed | Pending |
| Unfinished sales never count | Passed | Pending |
| Months follow the timezone, in winter and summer | Passed | Pending |
| A running month is compared with the same part of the month before | Passed | Pending |
| Shops, products and months add up to the total | Passed | Pending |
| Reports agree with sales history | Passed | Pending |
| Cashier and Product Manager are refused | Passed | Pending |
| CSV has Arabic letters and no formulas | Passed | Pending |
| CSV opened in Excel itself | Pending | Pending |
| A return approved by the real Owner decision lowers profit | Pending (not built) | Pending |
| Speed with many sales | Pending | Pending |

## 9. Frontend integration

The pages pass their own tests with demo data only. Nothing here has been tested with the backend.

| Test | Status |
|---|---|
| Replace demo data with requests to `/api/sales` | Pending |
| Send the Cognito token; go to login when it ends | Pending |
| Checkout: hold, release, complete, and retry after a lost connection | Pending |
| Checkout: send the prices shown, and handle "price changed" | Pending |
| Checkout: product list and barcode from Nany's and Zeinab's routes | Pending |
| Error messages from the backend appear correctly | Pending |
| Sales history: filters, totals, next page (cursor) and receipt | Pending |
| Returns: find a sale, send, and track | Pending |
| Profit reports: totals, months, products and CSV | Pending |
| Cashier Dashboard: page shows the backend's numbers instead of demo data | Pending |
| Product availability page reads the shop's real stock | Pending |
| A real sale made in Checkout appears in Sales history | Pending |
| Allowed website address (CORS) | Pending |

## 9b. Cashier Dashboard (GET /api/dashboard/cashier)

| Test | Status |
|---|---|
| Name, role and shop come from app_users and employee_shop_assignments | Passed locally, Neon pending |
| Today (Cairo day) counts only this cashier's completed sales in this shop | Passed locally, Neon pending |
| Returns today, active holds (expired ones hidden), five recent sales with status | Passed locally, Neon pending |
| Stock alerts use the shop's reorder point, then the product's | Passed locally, Neon pending |
| No cost or profit in the answer; Owner and others refused; shop in the address ignored | Passed locally, Neon pending |

## 10. AWS

| Test | Status |
|---|---|
| A Lambda event reaches Express | Passed locally (simulated event) |
| Real Lambda behind API Gateway, or Floci | Pending |
| `DATABASE_URL` from Secrets Manager | Pending |
| Error logs in CloudWatch, without secrets | Pending |
| Scheduled cleanup of expired holds | Pending (team decision) |
| Event publisher to EventBridge | Pending (team decision) |

## When everything above is Passed

Delete this file: `docs/sales-neon-testing-checklist.md`
