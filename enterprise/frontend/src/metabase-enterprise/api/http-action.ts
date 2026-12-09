import type {
  ActionTestResult,
  GetActionRequest,
  HttpAction,
  TestHttpActionRequest,
} from "metabase-types/api";

import { EnterpriseApi } from "./api";
import { idTag, listTag } from "./tags";

export const httpActionApi = EnterpriseApi.injectEndpoints({
  endpoints: (builder) => ({
    listHttpActions: builder.query<HttpAction[], void>({
      query: () => ({
        method: "GET",
        url: "/api/action",
        params: { type: "http_action" },
      }),
      providesTags: (actions = []) => [
        listTag("action"),
        ...actions.map((action) => idTag("action", action.id)),
      ],
    }),
    getHttpAction: builder.query<HttpAction, GetActionRequest>({
      query: ({ id }) => ({
        method: "GET",
        url: `/api/action/${id}`,
      }),
      // a secret or env write changes the status of an action, and invalidates the list
      providesTags: (action) => [
        listTag("action"),
        ...(action ? [idTag("action", action.id)] : []),
      ],
    }),
    testAction: builder.mutation<ActionTestResult, TestHttpActionRequest>({
      query: (body) => ({
        method: "POST",
        url: "/api/ee/http-action/test",
        body,
      }),
    }),
  }),
});

export const {
  useListHttpActionsQuery,
  useGetHttpActionQuery,
  useTestActionMutation,
} = httpActionApi;
