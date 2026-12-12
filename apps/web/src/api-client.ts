export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function apiClient(csrf: () => string | undefined) {
  return async function api<T = unknown>(
    path: string,
    options: RequestInit = {},
  ): Promise<T> {
    const response = await fetch(path, {
      ...options,
      headers: {
        ...(options.body != null ? { "Content-Type": "application/json" } : {}),
        "x-csrf-token": csrf() ?? "",
        ...options.headers,
      },
    });
    const body = await response.json();
    if (!response.ok)
      throw new ApiError(
        response.status,
        body.message ?? body.error ?? "Request failed.",
      );
    return body as T;
  };
}
