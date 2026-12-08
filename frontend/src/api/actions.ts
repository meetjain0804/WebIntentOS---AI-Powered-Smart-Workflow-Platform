import { request } from "./client";
import type { Action } from "@/types";
export const actionsApi = { list: () => request<Action[]>("/actions") };
