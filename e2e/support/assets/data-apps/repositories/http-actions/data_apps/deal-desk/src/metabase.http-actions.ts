import { defineHttpAction } from "@metabase/embedding-sdk-react/data-app";

import * as dataActions from "../../../collections/data_actions/metabase.http-actions";

export const requestDiscount = defineHttpAction(dataActions.requestDiscount);
