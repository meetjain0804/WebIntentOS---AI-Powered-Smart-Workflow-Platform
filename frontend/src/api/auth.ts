import { request } from "./client";
import type { Token, User } from "@/types";
export const authApi = {
  login: (input: { email: string; password: string }) =>
    request<Token>("/auth/login", { method: "POST", body: input }),
  register: (input: { name: string; email: string; password: string }) =>
    request<User>("/auth/register", { method: "POST", body: input }),
  me: () => request<User>("/auth/me"),
};
