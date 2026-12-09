import { defineHttpAction } from "@metabase/embedding-sdk-react/data-app";

import * as dataActions from "../../../collections/data_actions/metabase.http-actions";

export const addDealTags = defineHttpAction(dataActions.addDealTags);
export const getDeal = defineHttpAction(dataActions.getDeal);
export const listDealActivity = defineHttpAction(dataActions.listDealActivity);
export const postDealUpdate = defineHttpAction(dataActions.postDealUpdate);
export const requestDiscount = defineHttpAction(dataActions.requestDiscount);
