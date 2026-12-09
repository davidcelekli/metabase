# Metabase HTTP actions test backend

A fake 3rd-party backend for the HTTP actions e2e tests: a CRM that checks the signed identity of the caller.
It logs every request, so a test can check exactly what Metabase sent.

It runs in the Cypress process: the e2e specs start a fresh one per test with the `startHttpActionsTestBackend` task,
on `http://127.0.0.1:4600` with the e2e JWT shared secret, and stop it with `stopHttpActionsTestBackend`.

| Endpoint | What it does |
| --- | --- |
| `POST /api/v2/deals/:dealId/discounts` | Needs `Authorization: Bearer crm-test-token`, and refuses an invalid `X-Metabase-Identity`. Deals 1 to 999 exist. A JSON `discount` that isn't a number (a placeholder lost its type) or is over 50 is 422 `{error: {message}}`. Over 15 is `pending_approval`, unless the identity's `groups` has `Finance`. 201 `{...body, id, deal_id, source, status, approved_by}`. |
| `GET /__requests` | The log, oldest first: `{method, path, query, headers, body, identity, status}` per request. `body` is the parsed JSON, `identity` `{status: "absent" \| "valid" \| "invalid", claims?, reason?}`. |

Metabase needs:
- `MB_HTTP_REQUEST_ALLOWED_NETWORKS=allow-all`, since the default blocks localhost. The e2e runner sets it.
- The CRM service of `services/crm.yaml`, with its secret `crm_api_token` = `crm-test-token` with allowed origin
  `http://127.0.0.1:4600`, and its env value `crm_base_url` = `http://127.0.0.1:4600`. Use `127.0.0.1`, not `localhost`,
  which can resolve to `::1`.
- JWT SSO with the same shared secret, and `http://127.0.0.1:4600` in `http-request-identity-allowed-origins`, since
  the CRM service sends the user's identity (`sign_identity`) with every action's call.
- Read on the Data actions root for the viewers' groups, so they can run the actions there in the apps that list them.

`services/` holds the CRM service, which `syncHttpActionsRepository` copies to the synced repository's `services/`, and
`data_actions/` holds HTTP actions of it, which it copies to the Data actions root (`collections/data_actions/`):
- `request_discount.yaml`: the signed identity, an idempotency key per submission, and the CRM's own refusal over 50

The Deal desk app runs them through their definitions in its repository,
`e2e/support/assets/data-apps/repositories/http-actions/collections/data_actions/metabase.http-actions.ts`, and their
services' entity ids in its `services/metabase.services.ts`. A change to an action's YAML file changes its definition
too.
