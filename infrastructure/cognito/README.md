# Cognito on Floci

Sign-in for all three roles uses one Cognito user pool. Floci emulates it on this computer.

Cognito proves **who** someone is. **What** they may do is decided by the backend from `app_users`,
`role_permissions` and `employee_shop_assignments`. The Cognito groups only choose the menus in the page.

## Create the pool (once)

From the project folder, with Floci running:

```powershell
powershell -ExecutionPolicy Bypass -File infrastructure\cognito\setup-floci.ps1
```

It creates `team15-users`, the app client `team15-web` (no secret), and the groups `OWNER`,
`PRODUCT_MANAGER` and `CASHIER`. Running it again reuses what exists. Copy the printed
`VITE_COGNITO_CLIENT_ID` line into `frontend/.env.local` (copy `frontend/.env.example` first).

## Add people

```powershell
powershell -ExecutionPolicy Bypass -File infrastructure\cognito\add-user.ps1 -Email owner@team15.test -Role OWNER
```

You type a temporary password; the person chooses their own at first sign-in. The script prints
the Cognito ID (`sub`). Each person also needs a row in `app_users` with that `cognito_sub` and the
same role, and a cashier needs an active row in `employee_shop_assignments`.

## Settings and limits

| Setting | Value | Why |
|---|---|---|
| Sign-in | Email and password (`USER_PASSWORD_AUTH`) | Simple on Floci. Real AWS should use SRP. |
| App client secret | None | A browser cannot keep a secret |
| Access and ID tokens | 60 minutes | The page renews them before they end |
| Refresh token | 12 hours, kept only until the tab closes | |
| Password | 8+ characters, capital, small letter and number | |
| Sign-up | Off: only the Owner adds people | |

Floci limits (from its documentation): refresh tokens are not rotated, and disabling a user does
not end sign-ins that already happened. Floci must keep its data between restarts, or the Cognito
IDs change and no longer match `app_users`.
